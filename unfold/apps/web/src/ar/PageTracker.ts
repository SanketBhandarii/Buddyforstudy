// Capture-seeded page tracking built on MindAR's tracker (per-frame template matching on WebGL) and matcher
// (feature matching in a worker, used only to re-acquire the page after it is lost).
//
//  1. prewarm(video): compiles the WebGL kernels with a dummy target while the user frames the page.
//  2. seedFromCapture(grey): the captured frame is the target; templates are extracted on-device and tracking
//     starts from the known capture pose (the page fills the frame exactly as captured).
//  3. loadDetectionData(buffer): server-compiled MindAR data enables automatic re-acquisition.
//  Or, for a page whose lesson was made before (a library page on the reader's own printed book):
//  2'. startFromTarget(buffer): the server-compiled data of the page image is the target; there is no capture, so
//      detection finds the page in the live video first and tracking follows it from there.
//  Each tracked frame yields the four page corners in video pixels; the presentation layer turns them into CSS.
import * as tf from '@tensorflow/tfjs';
import { decode as msgpackDecode } from '@msgpack/msgpack';
import { Tracker } from 'mind-ar/src/image-target/tracker/tracker.js';
import { InputLoader } from 'mind-ar/src/image-target/input-loader.js';
import { CropDetector } from 'mind-ar/src/image-target/detector/crop-detector.js';
import { buildModelViewProjectionTransform, computeScreenCoordiate } from 'mind-ar/src/image-target/estimation/utils.js';
import MindWorker from 'mind-ar/src/image-target/controller.worker.js?worker&inline';
import ExtractWorker from './extract.worker?worker';

import { detectionLevelsFit, type MV, type TrackerState, type Corners } from './geometry';
export { cornersToMatrix3d, type MV, type TrackerState, type Corners } from './geometry';

const MISS_TOLERANCE = 10;        // frames of failed local tracking before we declare the page lost
const SEARCH_EVERY_MS = 400;      // while lost without detection data: how often to try a pose search around the last pose
const MIN_TRACK_POINTS = 6;       // below this the pose refinement is not trusted
const REVALIDATE_EVERY_MS = 1500; // while tracking with detection data: re-match periodically to cancel drift
const UPGRADE_KF = 448;           // second, finer template set extracted in the background after the fast seed
const SEARCH_PER_FRAME = 3;       // poses of a search tried per frame while lost (11 in a search)

export class PageTracker {
  state: TrackerState = 'idle';
  video!: HTMLVideoElement;
  vw = 0; vh = 0;
  targetW = 0; targetH = 0;
  K: number[][] = [];
  private loader: any = null;
  private cropDetector: any = null;
  private tracker: any = null;
  private mindWorker: Worker | null = null;
  private extractWorker: Worker | null = null;
  private mv: MV | null = null;
  private seedMv: MV | null = null;
  private misses = 0;
  private hasMatching = false;
  private running = false;
  private busy = false;
  private seeding = false;
  private pendingTrack: ((mv: MV | null) => void) | null = null;
  private pendingMatch: ((r: any) => void) | null = null;
  private reqId = 0;
  private filter = makeOneEuro(0.0015, 0.02); // tuned for corner coordinates in pixels (see makeOneEuro)
  private input!: HTMLCanvasElement;           // tracking input: the video scaled down for speed
  private inputCtx!: CanvasRenderingContext2D;
  private inputScale = 1;                      // input px = video px × inputScale
  private lastReacquireAt = 0;
  private lastSearchAt = 0;
  private lastRevalidateAt = 0;
  private seedGrey: Uint8Array | null = null;
  private upgraded = false;
  private epoch = 0;                           // a new target makes work still running for the old one void
  private homeMv: MV | null = null;            // where the page was first found: one of the places a lost page is looked for
  private homeFound = false;
  private search: { queue: MV[]; best: { mv: MV; n: number } | null } | null = null; // a pose search in progress while lost
  private searchRound = 0;
  /** the lesson's detection data is not of this page (see useMatching) */
  badDetection = false;
  metrics = { losses: 0, reacquisitions: 0, searches: 0, searchHits: 0, framesTracked: 0, framesLost: 0 };
  trackedPts = 0;
  fps = 0; private frames = 0; private fpsT = 0;
  lostAt = 0;
  /** corners of the page in video pixels, and how a point raised above the page shifts against it (see liftOf) */
  onCorners: ((c: Corners | null, state: TrackerState, lift?: [number, number] | null) => void) | null = null;
  onLog: ((msg: string) => void) | null = null;
  kf = 256;

  private log(msg: string) { this.onLog?.(msg); }

  /** Compile kernels for a video of this size and a target of the given canonical width. */
  async prewarm(video: HTMLVideoElement, targetW: number) {
    this.video = video;
    this.vw = video.videoWidth; this.vh = video.videoHeight;
    video.setAttribute('width', String(this.vw)); video.setAttribute('height', String(this.vh)); // MindAR's loader reads these attributes
    this.state = 'prewarming';
    const t0 = performance.now();
    await tf.setBackend('webgl'); await tf.ready();
    // tracking runs on a downscaled copy of the frame (≤ 720 px on the long side): 2-4× cheaper per frame on phones
    this.inputScale = Math.min(1, 720 / Math.max(this.vw, this.vh));
    const iw = Math.round(this.vw * this.inputScale), ih = Math.round(this.vh * this.inputScale);
    this.input = document.createElement('canvas'); this.input.width = iw; this.input.height = ih;
    this.input.setAttribute('width', String(iw)); this.input.setAttribute('height', String(ih));
    this.inputCtx = this.input.getContext('2d', { willReadFrequently: false })!;
    const fovy = 45 * Math.PI / 180;
    const f = (ih / 2) / Math.tan(fovy / 2);
    this.K = [[f, 0, iw / 2], [0, f, ih / 2], [0, 0, 1]];
    this.targetW = targetW; this.targetH = Math.round(targetW * this.vh / this.vw);
    this.loader = new InputLoader(iw, ih);
    this.cropDetector = new CropDetector(iw, ih);
    this.extractWorker = new ExtractWorker();
    const mw = new MindWorker();
    mw.onmessage = (e) => this.onMindMessage(e);
    mw.postMessage({ type: 'setup', inputWidth: iw, inputHeight: ih, projectionTransform: this.K, debugMode: false, matchingDataList: [] });
    this.mindWorker = mw;
    // sparse-blob dummy target of the canonical size: same shader sources as the real one, cheap to extract
    const grey = new Uint8Array(this.targetW * this.targetH).fill(235);
    let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let b = 0; b < 400; b++) { const cx = (rnd() * this.targetW) | 0, cy = (rnd() * this.targetH) | 0, r = 3 + rnd() * 10, v = (rnd() * 120) | 0; for (let y = Math.max(0, cy - r); y < Math.min(this.targetH, cy + r); y++) for (let x = Math.max(0, cx - r); x < Math.min(this.targetW, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) grey[y * this.targetW + x] = v; }
    const { tracking } = await this.extract(grey);
    const dummy = new Tracker([[this.targetW, this.targetH]], [tracking], this.K, iw, ih);
    this.drawInput();
    const inputT = this.loader.loadInput(this.input);
    dummy.dummyRun(inputT); this.cropDetector.detect(inputT); this.cropDetector.detectMoving(inputT);
    inputT.dispose();
    this.state = 'ready';
    this.log(`tracker prewarmed in ${Math.round(performance.now() - t0)} ms (video ${this.vw}x${this.vh}, tracking input ${iw}x${ih}, target ${this.targetW}x${this.targetH})`);
    this.running = true;
    void this.loop();
  }

  private extract(grey: Uint8Array): Promise<{ tracking: any; ms: number; points: number[] }> {
    return new Promise((resolve) => {
      const reqId = ++this.reqId;
      const w = this.extractWorker!;
      const handler = (e: MessageEvent) => { if (e.data.reqId !== reqId) return; w.removeEventListener('message', handler); resolve(e.data); };
      w.addEventListener('message', handler);
      w.postMessage({ grey, width: this.targetW, height: this.targetH, kf: this.kf, reqId });
    });
  }

  /** Draw the current frame at the canonical size and return its greyscale pixels plus a JPEG for upload. */
  captureFrame(): { grey: Uint8Array; canvas: HTMLCanvasElement } {
    const c = document.createElement('canvas'); c.width = this.targetW; c.height = this.targetH;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(this.video, 0, 0, this.targetW, this.targetH);
    const img = ctx.getImageData(0, 0, this.targetW, this.targetH).data;
    const grey = new Uint8Array(this.targetW * this.targetH);
    for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = (img[j]! * 0.299 + img[j + 1]! * 0.587 + img[j + 2]! * 0.114) | 0;
    return { grey, canvas: c };
  }

  /** Start tracking from the capture pose. */
  async seedFromCapture(grey: Uint8Array) {
    const t0 = performance.now();
    this.seeding = true;
    try { await this.seedInner(grey, t0); } finally { this.seeding = false; }
  }
  private async seedInner(grey: Uint8Array, t0: number) {
    const epoch = this.epoch;
    while (this.busy) await new Promise((r) => setTimeout(r, 5));
    const { tracking, ms, points } = await this.extract(grey);
    if (epoch !== this.epoch) return;
    this.tracker = new Tracker([[this.targetW, this.targetH]], [tracking], this.K, this.input.width, this.input.height);
    const s = this.input.width / this.targetW, f = this.K[0]![0]!;
    this.seedMv = [[1, 0, 0, -this.targetW / 2], [0, 1, 0, -this.targetH / 2], [0, 0, 1, f / s]];
    this.mv = this.seedMv; this.misses = 0; this.filter.reset(); this.lostAt = performance.now();
    // the hand has moved a little since the capture: look around the seed for the best starting pose
    this.drawInput();
    const inputT = this.loader.loadInput(this.input);
    try { const best = await this.searchPose(inputT, this.seedMv, 2); if (best) this.mv = best; } finally { inputT.dispose(); }
    if (epoch !== this.epoch) return;
    this.homeMv = this.mv; this.homeFound = true; this.search = null;
    this.state = 'tracking';
    this.seedGrey = grey;
    this.log(`templates ${points.join('/')} in ${ms} ms; tracking seeded ${Math.round(performance.now() - t0)} ms after capture`);
    void this.upgradeTemplates();
  }

  /** Finer templates (more points, steadier pose) extracted off-thread and swapped in without losing the pose. */
  private async upgradeTemplates() {
    if (this.upgraded || !this.seedGrey) return;
    const epoch = this.epoch;
    const saveKf = this.kf; this.kf = UPGRADE_KF;
    try {
      const { tracking, ms, points } = await this.extract(this.seedGrey);
      this.kf = saveKf;
      if (!this.running || !this.mv || epoch !== this.epoch) return;
      while (this.busy) await new Promise((r) => setTimeout(r, 5));
      if (epoch !== this.epoch) return;
      this.tracker = new Tracker([[this.targetW, this.targetH]], [tracking], this.K, this.input.width, this.input.height);
      this.upgraded = true;
      this.log(`templates upgraded to ${points[1]} points (kf ${UPGRADE_KF}) in ${ms} ms`);
    } catch (e: any) { this.kf = saveKf; this.log(`template upgrade failed: ${e?.message || e}`); }
  }

  /** Server-compiled MindAR data: enables re-acquisition. */
  loadDetectionData(buffer: ArrayBuffer) {
    const content: any = msgpackDecode(new Uint8Array(buffer));
    const d = content?.dataList?.[0];
    if (!d?.matchingData || !this.mindWorker) return;
    this.useMatching(d.matchingData, d.targetImage?.width, d.targetImage?.height);
    if (this.hasMatching) this.log('detection data loaded; re-acquisition enabled');
  }

  /** A known page instead of the captured frame: `buffer` is the server-compiled MindAR data of the page image (its
   *  tracking templates and its detection features, at the page's own size). Detection looks for the page in every
   *  frame; once it is found, tracking follows it as after a capture. `image`, the page itself: its finer templates
   *  are extracted here (the server's set has only a few points at the size the tracker reads, measured 11 and 3 on a
   *  text page, so tracking kept slipping and leaned on detection every frame). Call after prewarm. */
  async startFromTarget(buffer: ArrayBuffer, image?: CanvasImageSource | null) {
    const target: any = msgpackDecode(new Uint8Array(buffer));
    const t = target?.dataList?.[0];
    if (!t?.trackingData || !t?.matchingData || !t?.targetImage || !this.mindWorker) throw new Error('this page cannot be tracked');
    const epoch = ++this.epoch; // a capture seed or a template upgrade still running must not take the tracker back
    this.targetW = t.targetImage.width; this.targetH = t.targetImage.height;
    while (this.busy) await new Promise((r) => setTimeout(r, 5));
    if (epoch !== this.epoch) return;
    // the server's templates start at once; the finer ones of the page image replace them when they are ready
    this.tracker = new Tracker([[this.targetW, this.targetH]], [t.trackingData], this.K, this.input.width, this.input.height);
    this.useMatching(t.matchingData, this.targetW, this.targetH);
    // until the page is found: a guess with the page across the middle of the frame (only a pose search starts there)
    const s = this.input.width / this.targetW, f = this.K[0]![0]!;
    this.seedMv = null; this.seedGrey = null; this.upgraded = true;
    this.mv = [[1, 0, 0, -this.targetW / 2], [0, 1, 0, -this.targetH / 2], [0, 0, 1, (f / s) * 1.15]];
    this.homeMv = this.mv; this.homeFound = false; this.search = null;
    this.misses = 0; this.filter.reset(); this.lostAt = performance.now();
    this.state = 'searching';
    this.log(`looking for the page (${this.targetW}x${this.targetH}, ${t.trackingData.map((l: any) => l.points.length).join('/')} tracking points)`);
    if (image) void this.finerTemplates(image, epoch);
  }

  /** The page image's own templates (the server's set has only a few points at the size the tracker reads, measured 11
   *  and 3 on a text page, so tracking kept slipping and leaned on detection every frame), extracted off-thread
   *  while the reader is already being looked for, and swapped in without losing the pose. */
  private async finerTemplates(image: CanvasImageSource, epoch: number) {
    try {
      const c = document.createElement('canvas'); c.width = this.targetW; c.height = this.targetH;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(image, 0, 0, this.targetW, this.targetH);
      const px = ctx.getImageData(0, 0, this.targetW, this.targetH).data, grey = new Uint8Array(this.targetW * this.targetH);
      for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = (px[j]! * 0.299 + px[j + 1]! * 0.587 + px[j + 2]! * 0.114) | 0;
      const saveKf = this.kf; this.kf = UPGRADE_KF;
      let r: Awaited<ReturnType<PageTracker['extract']>>;
      try { r = await this.extract(grey); } finally { this.kf = saveKf; }
      if (epoch !== this.epoch || !this.running) return;
      while (this.busy) await new Promise((res) => setTimeout(res, 5));
      if (epoch !== this.epoch) return;
      this.tracker = new Tracker([[this.targetW, this.targetH]], [r.tracking], this.K, this.input.width, this.input.height);
      this.log(`page templates: ${r.points[1]} points (kf ${UPGRADE_KF}) in ${r.ms} ms`);
    } catch (e: any) { this.log(`page templates not extracted: ${e?.message || e}`); }
  }

  /** Detection data for re-acquisition. Data whose levels are not all this page (lessons compiled before the fix in
   *  apps/server/src/tracking.ts) can never match: it is set aside, and a lost page is looked for with pose searches. */
  private useMatching(matchingData: any[], w: number, h: number) {
    if (!detectionLevelsFit(matchingData, w, h)) {
      this.hasMatching = false; this.badDetection = true;
      this.log('detection data is not of this page; re-acquisition uses pose searches only');
      return;
    }
    this.mindWorker!.postMessage({ type: 'setup', inputWidth: this.input.width, inputHeight: this.input.height, projectionTransform: this.K, debugMode: false, matchingDataList: [matchingData] });
    this.hasMatching = true; this.badDetection = false;
  }

  /** Corners of the page for the capture pose (used by photo mode). */
  seedCorners(): Corners | null { return this.seedMv ? this.project(this.seedMv) : null; }

  private project(mv: MV): Corners {
    const mvp = buildModelViewProjectionTransform(this.K, mv);
    const out: number[] = [];
    for (const [x, y] of [[0, 0], [this.targetW, 0], [this.targetW, this.targetH], [0, this.targetH]]) { const p = computeScreenCoordiate(mvp, x, y, 0); out.push(p.x / this.inputScale, p.y / this.inputScale); }
    return out as Corners;
  }

  /** Parallax for things that float above the paper: where a point raised h above the page centre appears, read back
   *  as a point on the page, divided by h. Page-unit shift per unit of height, the same in any units; (0, 0) seen from
   *  straight above, growing as the phone tilts. */
  private liftOf(mv: MV): [number, number] | null {
    try {
      const m = buildModelViewProjectionTransform(this.K, mv) as number[][];
      const cx = this.targetW / 2, cy = this.targetH / 2, h = this.targetW * 0.08;
      // raised means nearer the camera: the sign of z that makes the point's depth smaller
      const depth = (z: number) => m[2]![0]! * cx + m[2]![1]! * cy + m[2]![2]! * z + m[2]![3]!;
      const z = depth(h) < depth(-h) ? h : -h;
      const p = computeScreenCoordiate(m, cx, cy, z);
      // invert the page plane's homography (z = 0) at that screen point
      const a = m[0]![0]!, b = m[0]![1]!, c = m[0]![3]!, d = m[1]![0]!, e = m[1]![1]!, f = m[1]![3]!, g = m[2]![0]!, hh = m[2]![1]!, i = m[2]![3]!;
      const sx = p.x, sy = p.y;
      const A = a - g * sx, B = b - hh * sx, C = i * sx - c, D = d - g * sy, E = e - hh * sy, F = i * sy - f;
      const det = A * E - B * D; if (Math.abs(det) < 1e-9) return null;
      const u = (C * E - B * F) / det, v = (A * F - C * D) / det;
      return [(u - cx) / h, (v - cy) / h];
    } catch { return null; }
  }

  private drawInput() { this.inputCtx.drawImage(this.video, 0, 0, this.input.width, this.input.height); }

  /** A grid of poses around `center` (translations and scales) to try the local tracker from. */
  private poseCandidates(center: MV, radius: number): MV[] {
    const z = center[2]![3]!;
    const stepPx = 0.08 * this.input.width; // 8 % of the frame per grid step (in target units via the depth ratio)
    const f = this.K[0]![0]!;
    const unit = stepPx * z / f; // target units that move the projection by stepPx
    const candidates: MV[] = [];
    for (let sy = -radius; sy <= radius; sy++) for (let sx = -radius; sx <= radius; sx++) for (const zs of [1, 0.88, 1.14]) {
      if (zs !== 1 && (sx !== 0 || sy !== 0)) continue;
      candidates.push([[center[0]![0]!, center[0]![1]!, center[0]![2]!, center[0]![3]! + sx * unit], [center[1]![0]!, center[1]![1]!, center[1]![2]!, center[1]![3]! + sy * unit], [center[2]![0]!, center[2]![1]!, center[2]![2]!, z * zs]]);
    }
    return candidates;
  }
  /** Try the candidates on one frame; the refined pose with most matches, if any has enough. */
  private async tryPoses(inputT: any, candidates: MV[], best: { mv: MV; n: number } | null = null) {
    for (const mv of candidates) {
      const r = this.tracker.track(inputT, mv, 0);
      const n = r.worldCoords.length;
      if (n >= MIN_TRACK_POINTS && (!best || n > best.n)) {
        const refined = await this.workerTrackUpdate(mv, r.worldCoords, r.screenCoords);
        if (refined) best = { mv: refined, n };
      }
    }
    return best;
  }
  /** Search around `center` on this frame (used once, right after a capture). */
  private async searchPose(inputT: any, center: MV, radius: number): Promise<MV | null> {
    this.metrics.searches++;
    const best = await this.tryPoses(inputT, this.poseCandidates(center, radius));
    if (best) this.metrics.searchHits++;
    return best?.mv ?? null;
  }
  /** While lost: the same search, a few poses per frame (all of them in one frame held the main thread ~55 ms every
   *  SEARCH_EVERY_MS, measured on a desktop GPU), alternating between the last pose and the pose where the page was
   *  first found: a reader who looked away tends to bring the page back to the same place, not where it left. */
  private async searchStep(inputT: any, now: number): Promise<MV | null> {
    if (!this.search) {
      if (now - this.lastSearchAt <= SEARCH_EVERY_MS || !this.mv) return null;
      this.metrics.searches++;
      const center = this.homeMv && this.searchRound++ % 2 === 1 ? this.homeMv : this.mv;
      this.search = { queue: this.poseCandidates(center, 2), best: null };
    }
    const s = this.search;
    s.best = await this.tryPoses(inputT, s.queue.splice(0, SEARCH_PER_FRAME), s.best);
    if (s.queue.length) return null;
    this.search = null; this.lastSearchAt = now;
    if (s.best) this.metrics.searchHits++;
    return s.best?.mv ?? null;
  }

  private onMindMessage(e: MessageEvent) {
    const d = e.data;
    if (d.type === 'trackUpdateDone' && this.pendingTrack) { const r = this.pendingTrack; this.pendingTrack = null; r(d.modelViewTransform); }
    if (d.type === 'matchDone' && this.pendingMatch) { const r = this.pendingMatch; this.pendingMatch = null; r(d); }
  }
  // an answer the worker never sends (a message lost while it was set up again for a new target) must not stop the
  // loop for good: after a second the frame counts as not tracked
  private workerTrackUpdate(last: MV, worldCoords: any[], screenCoords: any[]): Promise<MV | null> {
    return new Promise((resolve) => {
      const t = setTimeout(() => { if (this.pendingTrack === done) { this.pendingTrack = null; this.log('the tracking worker did not answer'); resolve(null); } }, 1000);
      const done = (mv: MV | null) => { clearTimeout(t); resolve(mv); };
      this.pendingTrack = done; this.mindWorker!.postMessage({ type: 'trackUpdate', modelViewTransform: last, worldCoords, screenCoords });
    });
  }
  private workerMatch(featurePoints: any): Promise<any> {
    return new Promise((resolve) => {
      const t = setTimeout(() => { if (this.pendingMatch === done) { this.pendingMatch = null; this.log('the matching worker did not answer'); resolve({ targetIndex: -1 }); } }, 1000);
      const done = (r: any) => { clearTimeout(t); resolve(r); };
      this.pendingMatch = done; this.mindWorker!.postMessage({ type: 'match', featurePoints, targetIndexes: [0] });
    });
  }

  private async loop() {
    while (this.running) {
      if (!this.busy && !this.seeding && this.tracker && this.video.readyState >= 2) {
        this.busy = true;
        try { await this.step(); } catch (e: any) { this.log(`tracker error: ${e?.message || e}`); this.state = 'lost'; }
        this.busy = false;
      }
      this.frames++; const now = performance.now();
      if (now - this.fpsT >= 1000) { this.fps = Math.round(this.frames * 1000 / (now - this.fpsT)); this.frames = 0; this.fpsT = now; }
      await tf.nextFrame();
    }
  }

  private async step() {
    this.drawInput();
    const inputT = this.loader.loadInput(this.input);
    try {
      if (this.state === 'tracking' && this.mv) {
        const r = this.tracker.track(inputT, this.mv, 0);
        this.trackedPts = r.worldCoords.length;
        let next: MV | null = null;
        if (r.worldCoords.length >= MIN_TRACK_POINTS) next = await this.workerTrackUpdate(this.mv, r.worldCoords, r.screenCoords);
        if (next) {
          this.mv = next; this.misses = 0; this.metrics.framesTracked++;
          // drift control: every so often ask the detector where the page really is and nudge towards it
          const now = performance.now();
          if (this.hasMatching && now - this.lastRevalidateAt > REVALIDATE_EVERY_MS) {
            this.lastRevalidateAt = now;
            const { featurePoints } = this.cropDetector.detectMoving(inputT);
            const res = await this.workerMatch(featurePoints);
            if (res.targetIndex === 0 && res.modelViewTransform) {
              const a = this.project(this.mv), b = this.project(res.modelViewTransform);
              let d = 0; for (let i = 0; i < 8; i++) d = Math.max(d, Math.abs(a[i]! - b[i]!));
              if (d > 6) { this.mv = res.modelViewTransform; this.metrics.reacquisitions++; }
            }
          }
        }
        else if (++this.misses > MISS_TOLERANCE) { this.state = this.hasMatching ? 'searching' : 'lost'; this.lostAt = performance.now(); this.metrics.losses++; this.log(`lost (${this.trackedPts} pts)`); }
      } else if (this.state !== 'tracking' && this.mv) {
        this.metrics.framesLost++;
        const now = performance.now();
        let found: MV | null = null;
        if (this.hasMatching) {
          this.state = 'searching';
          const { featurePoints } = this.cropDetector.detectMoving(inputT);
          const res = await this.workerMatch(featurePoints);
          if (res.targetIndex === 0 && res.modelViewTransform) found = res.modelViewTransform;
        }
        if (!found) found = await this.searchStep(inputT, now);
        if (found) {
          this.mv = found; this.state = 'tracking'; this.misses = 0; this.metrics.reacquisitions++; this.search = null;
          if (!this.homeFound) { this.homeMv = found; this.homeFound = true; }
          const quick = now - this.lostAt < 800; // a brief dropout keeps the smoothing state so the layer does not jump
          if (!quick) this.filter.reset();
          this.lastReacquireAt = now;
          this.log(`re-acquired after ${Math.round(now - this.lostAt)} ms`);
        } else if (!this.hasMatching) this.state = 'lost';
      }
    } finally { inputT.dispose(); }
    if (this.state === 'tracking' && this.mv) this.onCorners?.(this.filter.filter(performance.now(), this.project(this.mv)) as Corners, this.state, this.liftOf(this.mv));
    else this.onCorners?.(null, this.state);
  }

  stop() {
    this.running = false;
    try { this.mindWorker?.postMessage({ type: 'dispose' }); } catch { /* ok */ }
    this.extractWorker?.terminate();
    this.mindWorker = null; this.extractWorker = null; this.tracker = null;
    this.state = 'idle';
  }
}

/** One-euro filter over an array of pixel coordinates. te is in ms: minCutoff 0.0015 ≈ 1.5 Hz smoothing at rest,
 *  beta 0.02 per px/ms opens the cutoff quickly under real motion so the layer never lags the page. */
function makeOneEuro(minCutoff: number, beta: number) {
  let xPrev: number[] | null = null, dxPrev: number[] = [], tPrev = 0;
  const alpha = (te: number, cutoff: number) => { const r = 2 * Math.PI * cutoff * te; return r / (r + 1); };
  return {
    reset() { xPrev = null; },
    filter(t: number, x: number[]) {
      if (!xPrev) { xPrev = x.slice(); dxPrev = x.map(() => 0); tPrev = t; return x; }
      const te = Math.max(t - tPrev, 1);
      const ad = alpha(te, 0.001);
      const out: number[] = [];
      for (let i = 0; i < x.length; i++) {
        const dx = (x[i]! - xPrev[i]!) / te;
        const dxHat = ad * dx + (1 - ad) * dxPrev[i]!;
        const a = alpha(te, minCutoff + beta * Math.abs(dxHat));
        out[i] = a * x[i]! + (1 - a) * xPrev[i]!;
        dxPrev[i] = dxHat;
      }
      xPrev = out; tPrev = t;
      return out;
    },
  };
}
