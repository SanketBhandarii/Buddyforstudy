// The library as a place: one round hall, a bookcase against each wall, the reader's eye in the middle of it.
//
// The reader stands in front of one bookcase at a time. Turning to another class is a turn of the whole view round
// the room (a long way round first steps back towards the middle, then walks in again). Dragging does the same by
// hand, with a flick and a soft stop at the nearest bookcase. Stepping back shows the hall.
//
// This class owns the scene, the camera and the gestures. The screen around it (Stage3D.tsx) owns everything a
// reader can read or press as real elements, and tells this class where to go.
import { Matrix4, Quaternion, Raycaster, Vector2, Vector3, type Mesh } from 'three';
import { clamp, ease, lerp, smooth, type Tween } from '../../../three/motion';
import { fontsReady } from '../../../three/pencil';
import { PictureLoader } from '../../../three/pictures';
import { createStage, type Stage } from '../../../three/stage';
import type { Tier } from '../../../three/support';
import { caseInnerWidth, type Place, type Wing } from '../plan';
import { Shelves, type Placement } from './books';
import { DIM, HALL_FIRST, nearestCase, planHall, turn, type HallPlan, type Segment } from './hall';
import { Hero } from './hero';
import { buildScenery, type Scenery } from './scenery';
import { DustBeam } from '../../../three/ambient';

export type Insets = { top: number; right: number; bottom: number; left: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type WorldEvents = {
  /** the reader now stands at this bookcase (they turned there by hand, or a move ended) */
  onPlace?(key: string): void;
  /** the book under the pointer, or null */
  onHover?(p: Placement | null): void;
  /** the reader pressed a book */
  onPress?(p: Placement): void;
  /** the camera came to rest, or the layout changed: positions on screen can be read again */
  onSettle?(): void;
  /** something on screen moved this frame */
  onFrame?(): void;
  /** the view stepped back to the hall, or forward to a bookcase */
  onView?(view: 'case' | 'hall'): void;
  onLost?(): void;
  onSlow?(): void;
  /** the first frame with the hall in it has been drawn */
  onReady?(): void;
};
export type WorldOptions = WorldEvents & {
  tier: Tier;
  wings: Wing[];
  /** the bookcase to arrive at; none: the hall */
  start: string | null;
  insets: Insets;
  /** no journeys: views change at once */
  calm: boolean;
  /** play the walk into the hall (a first visit) */
  intro: boolean;
  /** a small window on the hall inside a scrolling page (the homepage): vertical swipes and the wheel scroll the
   *  page, sideways drags turn the room, and the view never steps back to the hall */
  inPage?: boolean;
};

/** How far above the middle of the bookcase the eye is, as a share of its distance: the reader looks a little down. */
const PITCH = 0.085;

export class World {
  readonly stage: Stage;
  hall!: HallPlan;
  shelves!: Shelves;
  hero: Hero;
  private scenery!: Scenery;
  private pictures = new PictureLoader(4);
  private wings: Wing[];
  private ev: WorldEvents;
  private insets: Insets;
  private calm: boolean;
  private maxCols = 0;
  private compact = false;

  // the reader's eye: an angle round the room, a distance from the wall, a height, and how far they have stepped back
  private cam = { angle: 0, dist: 2, y: 1, zoom: 0 };
  private current: Segment | null = null;
  private view: 'case' | 'hall' = 'case';
  private camTween: Tween | null = null;
  private dive = { k: 0, pos: new Vector3(), quat: new Quaternion() };
  private sway = { x: 0, y: 0, tx: 0, ty: 0 };
  private frames = new Map<number, { dist: number; yHome: number; yMin: number; yMax: number }>();
  private hallView = { dist: 6, eye: 1.5, look: 1.1 };
  private hover: Placement | null = null;
  private focused: Placement | null = null;
  private ready = false;
  private disposed = false;
  private offs: (() => void)[] = [];
  private ray = new Raycaster();
  private v = new Vector3(); private v2 = new Vector3(); private ndc = new Vector2();

  constructor(private host: HTMLElement, opts: WorldOptions) {
    this.wings = opts.wings; this.ev = opts; this.insets = opts.insets; this.calm = opts.calm; this.inPage = !!opts.inPage;
    this.stage = createStage(host, { tier: opts.tier, touch: this.inPage ? 'pan-y' : 'none', onLost: () => this.ev.onLost?.(), onSlow: () => this.ev.onSlow?.(), beforeDraw: () => this.beforeDraw() });
    this.stage.motion.speed = this.calm ? 0 : 1;
    // dust in a beam of light in front of the reader's bookcase: only on the full step
    if (opts.tier === 'full') { this.dust = new DustBeam(this.stage.shared, { count: this.inPage ? 40 : 70, height: 1.15, width: 0.6 }); this.stage.scene.add(this.dust.group); }
    this.hero = new Hero({
      stage: this.stage, pictures: this.pictures,
      restCamera: (pos, quat) => this.restCamera(pos, quat),
      freeRect: () => this.freeRect(),
      setTaken: (p, taken) => this.shelves.setTaken(p, taken),
      setDive: (k, pos, quat) => { this.dive.k = k; this.dive.pos.copy(pos); this.dive.quat.copy(quat); },
      noteFor: (p) => (p.place.cls ? `From the class ${p.place.cls} shelf` : `From ${p.place.label}`),
    });
    this.hero.calm = this.calm;
    this.build();
    const start = this.segOf(opts.start);
    if (start) {
      this.current = start; this.view = 'case';
      const f = this.frames.get(start.index)!;
      this.cam = { angle: start.angle, dist: f.dist, y: f.yHome, zoom: 0 };
      // a first visit walks in: from a step back and a little to the side, to the reader's bookcase
      if (opts.intro && !this.calm) { this.cam.zoom = 0.62; this.cam.angle = start.angle - 0.5; this.goTo(start.cas!.place.key, { seconds: 1.9 }); }
    } else {
      this.view = 'hall';
      const first = this.hall.cases[Math.min(this.hall.cases.length - 1, HALL_FIRST)] ?? this.hall.cases[0];
      this.current = first ?? null;
      this.cam = { angle: first?.angle ?? 0, dist: 2, y: 1, zoom: 1 };
    }
    if (opts.intro && !this.calm) this.drawIn();
    this.listen();
    this.stage.onResize.add(this.onResize);
    this.stage.onTheme.add(this.onTheme);
    this.offs.push(this.stage.loop.add((dt) => this.tick(dt)));
    this.wantSkins();
    // the lettering needs the handwritten fonts; the hall is drawn without it until they are here
    void fontsReady([`700 32px ${this.stage.theme.fontHead}`, `400 32px ${this.stage.theme.fontBody}`]).then(() => { if (!this.disposed) { this.scenery.letter(); this.lettered = true; this.shelves.canPaint = true; this.wantSkins(); } });
    this.stage.loop.invalidate();
    this.wake();
    this.listenTilt();
  }
  private lettered = false;
  private inPage: boolean;
  private dust: DustBeam | null = null;

  // ---- arriving, and the small life of the room

  private intro: Tween | null = null;
  /** The hall draws itself: pencil lines rise from the floor, the colour follows them, then the lamplight comes on. */
  private drawIn() {
    const d = this.stage.shared.uDraw.value, top = this.hall.wallH + 0.6, pool = this.stage.shared.uPool.value;
    d.set(-0.3, -0.6, 0.45); pool.w = 0;
    this.intro = this.stage.motion.to(2.1, (_k, t) => {
      const s = t * 2.1;
      d.x = lerp(-0.3, top, ease.inOut(clamp(s / 1.0)));
      d.y = lerp(-0.6, top, ease.inOut(clamp((s - 0.45) / 1.15)));
      this.poolLevel = ease.out(clamp((s - 1.2) / 0.9));
    }, ease.linear, () => { this.intro = null; d.set(1e4, 1e4, 0.45); this.poolLevel = 1; this.stage.loop.invalidate(); });
  }
  private poolLevel = 1;
  private awakeUntil = 0;
  private flick = 0;
  /** The reader did something: the room moves a little for a while, then rests (a still room costs nothing). */
  private wake() {
    if (this.calm || !this.active) return;
    this.awakeUntil = performance.now() + (this.inPage ? 6000 : 12000);
    this.stage.loop.invalidate();
  }
  private get alive() { return !this.calm && this.active && performance.now() < this.awakeUntil; }
  /** The phone's tilt moves the eye a little, as the pointer does on a desk (Android; iOS asks first, so not there). */
  private tilt0: { b: number; g: number } | null = null;
  private listenTilt() {
    if (!matchMedia('(pointer: coarse)').matches || typeof DeviceOrientationEvent === 'undefined') return;
    const on = (e: DeviceOrientationEvent) => {
      if (this.calm || e.beta == null || e.gamma == null || this.gesture) return;
      if (!this.tilt0) this.tilt0 = { b: e.beta, g: e.gamma };
      // the resting hold drifts with the hand: follow it slowly, so only a deliberate tilt moves the eye
      this.tilt0.b += (e.beta - this.tilt0.b) * 0.01; this.tilt0.g += (e.gamma - this.tilt0.g) * 0.01;
      const tx = clamp((e.gamma - this.tilt0.g) / 18, -1, 1), ty = clamp(-(e.beta - this.tilt0.b) / 18, -1, 1);
      if (Math.abs(tx - this.sway.tx) + Math.abs(ty - this.sway.ty) < 0.02) return;
      this.sway.tx = tx; this.sway.ty = ty;
      if (Math.abs(tx) + Math.abs(ty) > 0.15) this.wake();
      this.stage.loop.invalidate();
    };
    window.addEventListener('deviceorientation', on);
    this.offs.push(() => window.removeEventListener('deviceorientation', on));
  }
  /** Where the dust beam stands: in front of the bookcase the reader faces, a little to its left. */
  private placeDust() {
    if (!this.dust || !this.current) return;
    const a = this.current.angle, R = this.hall.R, c = this.current.cas!, d = 0.32;
    const off = -c.outer * 0.12;
    this.dust.group.position.set(Math.sin(a) * (R - d) + Math.cos(a) * off, 0, -Math.cos(a) * (R - d) + Math.sin(a) * off);
    this.dust.group.rotation.y = -a;
  }

  // ---- building

  private measure() {
    const { w, h } = this.stage.size, free = this.freeRect();
    this.compact = w < 640;
    const cam = this.stage.camera, aspect = w / h;
    cam.fov = aspect < 0.8 ? 46 : aspect < 1.35 ? 42 : 38;
    // how many books fit side by side at a size a finger (or an eye at a desk) is comfortable with
    // a window inside a page shows a whole bookcase at a glance: smaller books, more of them on a shelf
    const fill = this.compact ? 0.95 : 0.7, bookPx = this.inPage ? (this.compact ? 54 : 76) : this.compact ? 88 : 108;
    const room = (free.w * fill) / (bookPx / 0.2);
    let cols = 3;
    while (cols < 8 && caseInnerWidth(cols + 1) + 2 * DIM.side <= room) cols++;
    return { cols, fill };
  }

  private build() {
    const { cols } = this.measure();
    this.maxCols = cols;
    const widest = caseInnerWidth(cols) + 2 * DIM.side;
    this.hall = planHall(this.wings, cols, { gap: this.compact ? 0.1 : 0.34, bannerW: this.compact ? 0.74 : 1.15, minR: this.distFor(widest) * (this.inPage ? 2.2 : 1) + (this.compact ? 0.9 : 1.3) }); // a window in a page steps back to see a whole bookcase: a larger room
    this.frame();
    this.scenery = buildScenery(this.stage, this.hall, { extras: this.stage.tier === 'full', ink: this.stage.tier === 'full' ? 1 : 0.72 });
    this.stage.scene.add(this.scenery.group);
    const dpr = this.stage.size.dpr, bookPx = this.inPage ? (this.compact ? 54 : 76) : this.compact ? 88 : 108;
    const skinScale = clamp(Math.round(((bookPx * dpr) / 188) * 4) / 4, 0.75, this.stage.tier === 'full' ? 1.5 : 1);
    this.shelves = new Shelves(this.stage, this.hall, this.scenery.frames, this.pictures, { skinScale, maxSkins: this.stage.tier === 'full' ? (this.compact ? 72 : 110) : 48, tinted: this.inPage }); // about 0.4 MB of picture memory each on a phone
    this.shelves.onChange = () => this.ev.onFrame?.();
    this.shelves.canPaint = this.lettered;
    this.stage.scene.add(this.shelves.group);
    if (this.lettered) this.scenery.letter();
  }
  /** The distance from which a bookcase `width` metres wide takes its share of the free width of the screen. */
  private distFor(width: number) {
    const { fill } = this.measure(), cam = this.stage.camera, free = this.freeRect();
    return (this.stage.size.h * width) / (2 * Math.tan((cam.fov * Math.PI) / 360) * free.w * fill);
  }
  /** From where each bookcase is seen, for this size of screen. The hall itself stays as it is. */
  private frame() {
    const cam = this.stage.camera, { w, h } = this.stage.size, free = this.freeRect(), R = this.hall.R;
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    // every bookcase is seen from the same distance, so books are the same size everywhere; a tall one may be seen
    // from a little further on a wide screen, and is moved up and down on a narrow one
    const distW = Math.min(R - 0.45, this.distFor(caseInnerWidth(this.maxCols) + 2 * DIM.side));
    const slack = this.compact ? 1 : 1.3;
    this.frames.clear();
    for (const s of this.hall.cases) {
      const c = s.cas!, bottom = -0.05, withSign = c.height + DIM.signGap + DIM.signH + 0.05;
      // A narrow screen gives the books all its room. A low bookcase is shown whole, with its sign; a tall one starts
      // at its crown, with its sign above the picture under the heading (which says the same), and is moved by hand.
      const seenNear = (free.h / h) * 2 * distW * tan;
      const top = !this.inPage && this.compact && withSign - bottom > seenNear ? c.height + 0.035 : withSign, tall = top - bottom;
      const distH = (h * tall) / (2 * tan * free.h * 0.97);
      const dist = Math.min(R - 0.45, this.inPage ? Math.max(distW, distH) : Math.max(distW, Math.min(distH, distW * slack)));
      const seen = (free.h / h) * 2 * dist * tan;
      const fits = tall <= seen + 0.001;
      // shown whole with its sign: in the middle. Else its crown sits at the top of the free part of the screen.
      const yMax = fits && top === withSign ? (top + bottom) / 2 : top - seen / 2, yMin = fits ? yMax : bottom + seen / 2;
      this.frames.set(s.index, { dist, yHome: yMax, yMin, yMax });
    }
    this.hallView = { dist: Math.min(2 * R - 0.7, R * 1.66), eye: 1.8, look: Math.min(1.0, this.hall.wallH * 0.4) };
    cam.near = 0.04; cam.far = Math.max(60, R * 4);
    cam.setViewOffset(w, h, -(this.insets.left - this.insets.right) / 2, -(this.insets.top - this.insets.bottom) / 2, w, h);
    cam.updateProjectionMatrix();
  }
  /** The screen changed shape but bookcases keep their width: stand at the same bookcase, at its new distance. */
  private reframe() {
    this.frame();
    const f = this.current ? this.frames.get(this.current.index) : undefined;
    if (f && !this.camTween) { this.cam.dist = f.dist; this.cam.y = clamp(this.cam.y, f.yMin, f.yMax); }
    if (this.hero.state === 'held' && this.hero.book) this.hero.hold(this.hero.book, true);
    this.settle();
  }
  private unbuild() {
    this.stage.scene.remove(this.scenery.group, this.shelves.group);
    this.scenery.dispose(); this.shelves.dispose();
    this.frames.clear();
  }
  /** The plan changed (new books arrived), or the screen is so much wider or narrower that bookcases hold a different
   *  number of books: build the hall again and stand where the reader stood. */
  private rebuild() {
    const at = this.current?.cas?.place.key ?? null, view = this.view;
    const held = this.hero.state === 'held' ? this.hero.book?.id ?? null : null;
    this.hover = null; this.focused = null;
    this.hero.forget();
    this.unbuild(); this.build();
    const seg = this.segOf(at) ?? this.hall.cases[0] ?? null;
    this.current = seg;
    if (seg) { const f = this.frames.get(seg.index)!; this.cam = { angle: seg.angle, dist: f.dist, y: f.yHome, zoom: view === 'hall' ? 1 : 0 }; }
    const again = held ? this.shelves.byId.get(held) : null;
    if (again) this.hero.hold(again);
    this.wantSkins();
    this.settle();
  }

  setWings(wings: Wing[]) { this.wings = wings; this.rebuild(); }
  setInsets(i: Insets) {
    if (i.top === this.insets.top && i.bottom === this.insets.bottom && i.left === this.insets.left && i.right === this.insets.right) return;
    this.insets = i; this.reframe();
  }
  setCalm(on: boolean) { this.calm = on; this.stage.motion.speed = on ? 0 : 1; this.hero.calm = on; if (on) { this.awakeUntil = 0; this.intro?.finish(); if (this.dust) this.dust.fade = 0; this.sway.tx = this.sway.ty = 0; } this.stage.loop.invalidate(); }
  setTier(t: Tier) { this.stage.setTier(t); this.rebuild(); }
  /** The scene is behind another screen (a book's page, the reader): nothing is drawn. A journey that is still
   *  playing is played to its end first. */
  setActive(on: boolean) {
    this.active = on;
    if (on) this.wake();
    if (on) this.stage.loop.setPaused(false); else if (!this.hero.busy) this.stage.loop.setPaused(true);
  }
  private active = true;
  /** The books of a bookcase shelf by shelf, with where each stands along its shelf (for the arrow keys). */
  rowsOf(key: string): { id: string; x: number }[][] {
    const seg = this.segOf(key);
    if (!seg) return [];
    return seg.cas!.rows.map((row) => row.flatMap((s) => (s.kind === 'book' ? [{ id: s.book.id, x: s.x + s.w / 2 }] : []))).filter((r) => r.length);
  }

  private onResize = () => {
    const { cols } = this.measure();
    // so much wider or narrower that bookcases hold a different number of books: build again. Else only the view changes.
    if (cols !== this.maxCols || (this.stage.size.w < 640) !== this.compact) this.rebuild(); else this.reframe();
  };
  private onTheme = () => { this.scenery.retheme(); this.shelves.retheme(); this.hero.retheme(); this.wantSkins(); };

  // ---- the reader's eye

  freeRect() { const { w, h } = this.stage.size; return { w: Math.max(80, w - this.insets.left - this.insets.right), h: Math.max(80, h - this.insets.top - this.insets.bottom) }; }
  private segOf(key: string | null | undefined): Segment | undefined { return key ? this.hall.cases.find((s) => s.cas!.place.key === key) : undefined; }
  private pose(pos: Vector3, target: Vector3) {
    const { angle, dist, y } = this.cam, R = this.hall.R, z = smooth(0, 1, this.cam.zoom);
    const d = lerp(dist, this.hallView.dist, z), sin = Math.sin(angle), cos = Math.cos(angle);
    pos.set(sin * (R - d), lerp(y + dist * PITCH, this.hallView.eye, z), -cos * (R - d));
    target.set(sin * R, lerp(y, this.hallView.look, z), -cos * R);
    return d;
  }
  /** The camera as it rests: where the eye is and how it is turned, without sway or dive. */
  private restCamera(pos: Vector3, quat: Quaternion) {
    const cam = this.stage.camera, keepP = cam.position.clone(), keepQ = cam.quaternion.clone();
    this.pose(pos, this.v2);
    cam.position.copy(pos); cam.lookAt(this.v2); quat.copy(cam.quaternion);
    cam.position.copy(keepP); cam.quaternion.copy(keepQ);
  }
  private beforeDraw() {
    const cam = this.stage.camera;
    if (!this.ready) { this.ready = true; requestAnimationFrame(() => { if (!this.disposed) { this.ev.onReady?.(); this.settle(); } }); }
    const d = this.pose(this.v, this.v2);
    // the pool of lamplight lies on the floor where the reader stands; it breathes a little while the room is awake
    const pool = this.stage.shared.uPool.value, R = this.hall.R, a = this.cam.angle, standAt = R - Math.min(d, R) * 0.55;
    const breathe = this.dust ? 1 + Math.sin(this.dust.time * 0.5) * 0.06 : 1;
    // far bookcases sink into the paper, the way far things are drawn lighter: measured from where the eye is now
    this.stage.shared.uFog.value.set(d * 1.25, d * 1.25 + R * 1.5, 0.6);
    pool.set(Math.sin(a) * standAt, -Math.cos(a) * standAt, Math.max(1.6, this.hall.maxCaseW * 1.25), (this.stage.theme.highContrast ? 0.4 : 1) * this.poolLevel * breathe);
    // a little sway with the pointer: the nearer things move more than the far ones, and the room has depth
    if (this.sway.x || this.sway.y) { const a = this.cam.angle; this.v.x += Math.cos(a) * this.sway.x * d * 0.022; this.v.z += Math.sin(a) * this.sway.x * d * 0.022; this.v.y += this.sway.y * d * 0.014; }
    cam.position.copy(this.v); cam.lookAt(this.v2);
    if (this.dive.k > 0) { cam.position.lerp(this.dive.pos, this.dive.k); cam.quaternion.slerp(this.dive.quat, this.dive.k); }
    cam.updateMatrixWorld();
  }
  /** Device pixels are not used here: CSS pixels per metre at the wall the reader faces. */
  private pxPerMetre() {
    const cam = this.stage.camera, z = smooth(0, 1, this.cam.zoom), d = lerp(this.cam.dist, this.hallView.dist, z);
    return this.stage.size.h / (2 * d * Math.tan((cam.fov * Math.PI) / 360));
  }

  private tick(dt: number): boolean {
    let moving = false;
    const s = this.sway;
    if (Math.abs(s.tx - s.x) > 0.002 || Math.abs(s.ty - s.y) > 0.002) { const k = 1 - Math.exp(-7 * dt); s.x += (s.tx - s.x) * k; s.y += (s.ty - s.y) * k; moving = true; }
    else { s.x = s.tx; s.y = s.ty; }
    if (this.coast) moving = this.coasting(dt) || moving;
    // the dust turns in its beam while the room is awake, and fades out gently when it goes to rest
    let ambient = false;
    if (this.dust) {
      const settled = this.view === 'case' && this.hero.state === 'idle' && !this.intro && !this.camTween && !this.coast && !this.gesture;
      const want = this.alive && settled ? 1 : 0;
      const f = this.dust.fade, next = Math.abs(want - f) < 0.01 ? want : f + (want - f) * (1 - Math.exp((want ? -1.6 : -5) * dt));
      if (next < 0.02) this.placeDust(); // moved only while it cannot be seen
      if (next !== f) { this.dust.fade = next; ambient = true; }
      if (next > 0.001) { this.dust.step(dt); ambient = true; }
    }
    // while the room is awake the eye drifts a hair, as a person standing still never quite does
    if (this.alive && !this.gesture) {
      this.flick += dt;
      const dx = Math.sin(this.flick * 0.37) * 0.16, dy = Math.sin(this.flick * 0.23 + 1) * 0.1;
      this.sway.x += (this.sway.tx + dx - this.sway.x) * (1 - Math.exp(-1.5 * dt));
      this.sway.y += (this.sway.ty + dy - this.sway.y) * (1 - Math.exp(-1.5 * dt));
      ambient = true;
    }
    if (moving || this.camTween || this.hero.busy) this.ev.onFrame?.();
    if (!this.active && !this.hero.busy) this.stage.loop.setPaused(true);
    return moving || ambient;
  }

  /** Walk to a bookcase. */
  goTo(key: string, o: { seconds?: number; instant?: boolean } = {}) {
    const seg = this.segOf(key);
    if (!seg) return;
    this.stopCamera();
    const f = this.frames.get(seg.index)!, from = { ...this.cam };
    const to = { angle: from.angle + turn(from.angle, seg.angle), dist: f.dist, y: f.yHome, zoom: 0 };
    const walls = Math.abs(to.angle - from.angle) / ((Math.PI * 2) / this.hall.segments.length);
    // a long way round: step back towards the middle of the room, turn there, and walk in again
    const hump = from.zoom < 0.5 ? clamp((walls - 1.3) * 0.1, 0, 0.55) : 0;
    const seconds = o.instant ? 0 : o.seconds ?? clamp(0.44 + 0.075 * walls + Math.abs(from.zoom) * 0.3, 0.44, 1.1);
    this.setCurrent(seg);
    this.setView('case');
    this.camTween = this.stage.motion.to(seconds, (k) => {
      this.cam.angle = lerp(from.angle, to.angle, k); this.cam.dist = lerp(from.dist, to.dist, k); this.cam.y = lerp(from.y, to.y, k);
      this.cam.zoom = lerp(from.zoom, to.zoom, k) + hump * Math.sin(Math.PI * k);
      this.wantSkinsSoon();
    }, ease.inOut, () => { this.camTween = null; this.settle(); });
    if (this.camTween.done) this.camTween = null;
    this.stage.loop.invalidate();
  }
  /** Step back to see the hall, or forward again to the bookcase in front. */
  lookAround(on: boolean) {
    if (!on) { if (this.current) this.goTo(this.current.cas!.place.key); return; }
    this.stopCamera();
    const from = this.cam.zoom;
    this.setView('hall');
    this.camTween = this.stage.motion.to(0.8, (k) => { this.cam.zoom = lerp(from, 1, k); this.wantSkinsSoon(); }, ease.inOut, () => { this.camTween = null; this.settle(); });
    if (this.camTween.done) this.camTween = null;
  }
  get lookingAround() { return this.view === 'hall'; }
  get place(): Place | null { return this.current?.cas?.place ?? null; }

  private stopCamera() { this.camTween?.cancel(); this.camTween = null; this.coast = null; }
  private setCurrent(seg: Segment | null) {
    if (seg === this.current) return;
    this.current = seg;
    if (seg) this.ev.onPlace?.(seg.cas!.place.key);
  }
  private setView(v: 'case' | 'hall') { if (v !== this.view) { this.view = v; this.ev.onView?.(v); } }
  private settle() {
    this.wake();
    this.wantSkins();
    this.stage.loop.invalidate();
    this.ev.onSettle?.();
  }
  private skinsAt = 0;
  private wantSkinsSoon() { const now = performance.now(); if (now - this.skinsAt > 180) this.wantSkins(); }
  private wantSkins() {
    this.skinsAt = performance.now();
    // the pictures are asked for at once; spines and drawn covers are lettered, so painting waits for the fonts
    this.shelves.want(this.cam.angle, this.cam.zoom > 0.3 ? (this.stage.tier === 'full' ? 4 : 2) : 1);
  }

  // ---- gestures: drag to turn the room or to move along a tall bookcase, flick, pinch to step back, tap to take

  private pointers = new Map<number, { x: number; y: number }>();
  private gesture: { kind: 'wait' | 'turn' | 'pan' | 'pinch'; x0: number; y0: number; t0: number; cam0: { angle: number; y: number; zoom: number }; ppm: number; span0: number; moved: boolean; stopped: boolean; trail: { t: number; x: number; y: number }[] } | null = null;
  private coast: { va: number; vy: number; target: number | null; yLock: boolean } | null = null;
  private lastTap = 0;
  private wheelTimer = 0;

  private local(e: { clientX: number; clientY: number }) { const r = this.host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  private listen() {
    const h = this.host;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => { h.addEventListener(type, fn, opts); this.offs.push(() => h.removeEventListener(type, fn, opts)); };
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.up(e, true));
    on('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.setHover(null); this.sway.tx = this.sway.ty = 0; this.stage.loop.invalidate(); } });
    on('wheel', (e) => this.wheel(e), { passive: false });
    // a press that was a drag must not also be a click on whatever lies under it
    on('click', (e) => { if (performance.now() - this.dragEndedAt < 350) { e.preventDefault(); e.stopPropagation(); } }, { capture: true });
  }
  private dragEndedAt = 0;

  private down(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.wake();
    if (this.intro) { this.intro.finish(); this.camTween?.finish(); }
    if (this.hero.busy) { this.hero.finish(); this.lastTap = performance.now(); return; }
    if (this.hero.state !== 'idle') return;
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    // a finger on a moving scene stops it, and that touch does not open anything
    const stopped = !!this.camTween || !!this.coast;
    if (this.pointers.size === 1) {
      this.stopCamera();
      this.gesture = { kind: 'wait', x0: p.x, y0: p.y, t0: performance.now(), cam0: { angle: this.cam.angle, y: this.cam.y, zoom: this.cam.zoom }, ppm: this.pxPerMetre(), span0: 0, moved: false, stopped, trail: [{ t: performance.now(), x: p.x, y: p.y }] };
    } else if (this.pointers.size === 2 && this.gesture && !this.inPage) {
      const [a, b] = [...this.pointers.values()];
      this.gesture.kind = 'pinch'; this.gesture.moved = true; this.gesture.span0 = Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1; this.gesture.cam0.zoom = this.cam.zoom;
    }
  }
  private move(e: PointerEvent) {
    const p = this.local(e);
    if (!this.pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse' && this.hero.state === 'idle') { this.pointAt(p.x, p.y); }
      return;
    }
    this.pointers.set(e.pointerId, p);
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      const [a, b] = [...this.pointers.values()];
      if (!a || !b) return;
      const span = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      // fingers together: step back to the hall. Fingers apart: walk to the bookcase.
      this.cam.zoom = clamp(g.cam0.zoom - Math.log2(span / g.span0) * 0.75, 0, 1);
      this.stage.loop.invalidate(); this.wantSkinsSoon();
      return;
    }
    const dx = p.x - g.x0, dy = p.y - g.y0;
    if (g.kind === 'wait') {
      const slop = e.pointerType === 'mouse' ? 4 : 9;
      if (Math.hypot(dx, dy) < slop) return;
      g.moved = true;
      // one direction per stroke: sideways turns the room, up and down moves along a tall bookcase
      const f = this.current ? this.frames.get(this.current.index) : undefined;
      const canPan = !this.inPage && !!f && f.yMax - f.yMin > 0.02 && this.cam.zoom < 0.3;
      g.kind = Math.abs(dy) > Math.abs(dx) * 1.2 && canPan ? 'pan' : 'turn';
      try { this.host.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      this.setHover(null);
      this.host.classList.add('is-dragging');
    }
    g.trail.push({ t: performance.now(), x: p.x, y: p.y });
    if (g.trail.length > 8) g.trail.shift();
    if (g.kind === 'turn') {
      this.cam.angle = g.cam0.angle - dx / (g.ppm * this.hall.R);
      const near = nearestCase(this.hall, this.cam.angle);
      if (near && near !== this.current) this.setCurrent(near);
    } else if (g.kind === 'pan' && this.current) {
      const f = this.frames.get(this.current.index)!, want = g.cam0.y + dy / g.ppm;
      // past the ends the bookcase follows the finger less and less
      const over = want > f.yMax ? want - f.yMax : want < f.yMin ? want - f.yMin : 0;
      this.cam.y = clamp(want, f.yMin, f.yMax) + over * 0.3;
    }
    this.stage.loop.invalidate(); this.wantSkinsSoon();
  }
  private up(e: PointerEvent, cancelled = false) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.local(e);
    this.pointers.delete(e.pointerId);
    const g = this.gesture;
    if (!g) return;
    if (this.pointers.size > 0) return; // the other finger of a pinch is still down
    this.gesture = null;
    this.host.classList.remove('is-dragging');
    if (g.kind === 'pinch') { this.dragEndedAt = performance.now(); if (this.cam.zoom > 0.45) this.lookAround(true); else if (this.current) this.goTo(this.current.cas!.place.key); return; }
    if (!g.moved) {
      if (cancelled || g.stopped || performance.now() - g.t0 > 700) { if (g.stopped) this.snap(0, 0); return; }
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // the browser's own way with a link (a new tab)
      this.lastTap = performance.now();
      this.tap(p.x, p.y);
      return;
    }
    this.dragEndedAt = performance.now();
    // how fast the finger was going when it left: the last tenth of a second of its trail
    const now = performance.now(), recent = g.trail.filter((s) => now - s.t < 110);
    const a = recent[0], b = recent[recent.length - 1];
    const dt = a && b && b.t > a.t ? (b.t - a.t) / 1000 : 0;
    const vx = dt ? (b!.x - a!.x) / dt : 0, vy = dt ? (b!.y - a!.y) / dt : 0;
    if (g.kind === 'turn') this.snap(-vx / (g.ppm * this.hall.R), 0);
    else this.snap(0, vy / g.ppm);
  }
  /** Was the latest press handled here as a tap? (an element under the pointer must not handle it a second time) */
  tappedJustNow() { return performance.now() - this.lastTap < 450; }

  /** After a drag: carry on with the finger's speed, then come to rest at a bookcase. */
  private snap(va: number, vy: number) {
    this.coast = { va, vy, target: null, yLock: false };
    this.stage.loop.invalidate();
  }
  private coasting(dt: number): boolean {
    const c = this.coast!;
    const wallAngle = (Math.PI * 2) / this.hall.segments.length;
    if (c.target === null) {
      // where would the flick end? the bookcase nearest to that is where the view comes to rest
      const ahead = this.cam.angle + c.va * 0.28;
      const near = nearestCase(this.hall, clampTurn(this.cam.angle, ahead, wallAngle * 2.4));
      c.target = near ? this.cam.angle + turn(this.cam.angle, near.angle) : this.cam.angle;
      if (near) this.setCurrent(near);
    }
    const f = this.current ? this.frames.get(this.current.index) : undefined;
    // the angle is pulled to its bookcase like a weight on a soft spring that does not bounce
    const k = 1 - Math.exp(-9 * dt);
    c.va *= Math.exp(-6 * dt);
    this.cam.angle += (c.target - this.cam.angle) * k + c.va * dt * 0.35;
    let busy = Math.abs(c.target - this.cam.angle) > 0.0006 || Math.abs(c.va) > 0.01;
    if (f && this.cam.zoom < 0.3) {
      c.vy *= Math.exp(-4.5 * dt);
      let y = this.cam.y + c.vy * dt;
      const home = clamp(y, f.yMin, f.yMax);
      if (y !== home) { y += (home - y) * (1 - Math.exp(-12 * dt)); c.vy *= 0.6; }
      if (Math.abs(this.cam.dist - f.dist) > 0.001) this.cam.dist += (f.dist - this.cam.dist) * k;
      busy = busy || Math.abs(c.vy) > 0.004 || Math.abs(y - home) > 0.0008 || Math.abs(this.cam.dist - f.dist) > 0.001;
      this.cam.y = y;
    }
    this.wantSkinsSoon();
    if (!busy) { this.cam.angle = c.target; this.coast = null; this.settle(); }
    return busy;
  }

  private wheel(e: WheelEvent) {
    if (this.inPage) return; // the wheel scrolls the page this sits in
    e.preventDefault();
    this.wake();
    if (this.hero.state !== 'idle') return;
    const unit = e.deltaMode === 1 ? 32 : 1;
    if (e.ctrlKey) { // a pinch on a trackpad
      this.stopCamera();
      this.cam.zoom = clamp(this.cam.zoom + e.deltaY * unit * 0.006, 0, 1);
    } else {
      const dx = e.deltaX * unit + (e.shiftKey ? e.deltaY * unit : 0), dy = e.shiftKey ? 0 : e.deltaY * unit;
      const f = this.current ? this.frames.get(this.current.index) : undefined;
      const canPan = !!f && f.yMax - f.yMin > 0.02 && this.cam.zoom < 0.3;
      if (Math.abs(dx) < 0.5 && !canPan) return;
      this.stopCamera();
      const ppm = this.pxPerMetre();
      if (Math.abs(dx) >= Math.abs(dy)) { this.cam.angle += dx / (ppm * this.hall.R); const near = nearestCase(this.hall, this.cam.angle); if (near) this.setCurrent(near); }
      else if (canPan && f) this.cam.y = clamp(this.cam.y - dy / ppm, f.yMin, f.yMax);
    }
    this.setHover(null);
    this.stage.loop.invalidate(); this.wantSkinsSoon();
    clearTimeout(this.wheelTimer);
    // the wheel has stopped: rest at the nearest bookcase (or in the hall)
    this.wheelTimer = window.setTimeout(() => { if (this.disposed || this.gesture) return; if (this.cam.zoom > 0.45) this.lookAround(true); else if (this.cam.zoom > 0.001 && this.current) this.goTo(this.current.cas!.place.key); else this.snap(0, 0); }, 160);
  }

  // ---- what is under a point of the screen

  private pick(x: number, y: number): { book?: Placement; seg?: Segment } {
    const { w, h } = this.stage.size, cam = this.stage.camera;
    this.beforeDraw();
    this.ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    this.ray.setFromCamera(this.ndc, cam);
    const reach = this.cam.zoom > 0.3 ? 2.2 : 1.1;
    const near = this.shelves.list.filter((p) => !p.taken && Math.abs(turn(this.cam.angle, p.seg.angle)) < reach);
    const hit = this.ray.intersectObjects(near.map((p) => p.mesh), false)[0];
    if (hit) { const p = (hit.object as Mesh).userData.placement as Placement; return { book: p, seg: p.seg }; }
    // no book: which bookcase, if any? the ray is brought into each bookcase's own frame and tested against its box
    const inv = new Matrix4(), o = new Vector3(), d = new Vector3();
    let best: Segment | undefined, bestT = Infinity;
    for (const s of this.hall.cases) {
      if (Math.abs(turn(this.cam.angle, s.angle)) > reach) continue;
      inv.copy(this.scenery.frames[s.index]!).invert();
      o.copy(this.ray.ray.origin).applyMatrix4(inv); d.copy(this.ray.ray.direction).transformDirection(inv);
      const c = s.cas!, t = rayBox(o, d, [-c.outer / 2, 0, 0], [c.outer / 2, c.height + DIM.signGap + DIM.signH, DIM.depth]);
      if (t !== null && t < bestT) { bestT = t; best = s; }
    }
    return { seg: best };
  }
  private pointAt(x: number, y: number) {
    const { w, h } = this.stage.size;
    this.sway.tx = clamp((x / w) * 2 - 1, -1, 1); this.sway.ty = clamp(1 - (y / h) * 2, -1, 1);
    if (this.calm) this.sway.tx = this.sway.ty = 0; else this.wake();
    this.stage.loop.invalidate();
    if (this.camTween || this.coast) return;
    const { book } = this.pick(x, y);
    this.setHover(book && book.seg === this.current && this.view === 'case' ? book : null);
  }
  private setHover(p: Placement | null) {
    if (p === this.hover) return;
    if (this.hover && this.hover !== this.focused) this.shelves.setLift(this.hover, false);
    this.hover = p;
    if (p) this.shelves.setLift(p, true);
    this.host.style.cursor = p ? 'pointer' : '';
    this.ev.onHover?.(p);
  }
  private tap(x: number, y: number) {
    const { book, seg } = this.pick(x, y);
    if (!seg) return;
    // a bookcase that is not the one in front: walk to it. A book of the one in front: take it.
    if (this.view === 'hall' || seg !== this.current) { this.goTo(seg.cas!.place.key); return; }
    if (book) this.ev.onPress?.(book);
  }

  /** The keyboard's book: lifted like a book under the pointer, and brought into view. */
  focus(id: string | null) {
    const p = id ? this.shelves.byId.get(id) ?? null : null;
    if (this.focused && this.focused !== p && this.focused !== this.hover) this.shelves.setLift(this.focused, false);
    this.focused = p;
    if (!p) return;
    this.shelves.setLift(p, true);
    if (p.seg !== this.current || this.view === 'hall') { this.goTo(p.place.key); return; }
    // on a tall bookcase, move along it until the book's shelf is in view
    const f = this.frames.get(p.seg.index)!, c = p.seg.cas!;
    if (f.yMax - f.yMin > 0.02 && !this.camTween) {
      const cam = this.stage.camera, seen = (this.freeRect().h / this.stage.size.h) * 2 * f.dist * Math.tan((cam.fov * Math.PI) / 360);
      const lo = c.standY[p.row]! - 0.05, hi = c.standY[p.row]! + DIM.pitch;
      let y = this.cam.y;
      if (hi > y + seen / 2) y = hi - seen / 2; else if (lo < y - seen / 2) y = lo + seen / 2;
      y = clamp(y, f.yMin, f.yMax);
      if (Math.abs(y - this.cam.y) > 0.005) { const from = this.cam.y; this.stopCamera(); this.camTween = this.stage.motion.to(0.3, (k) => { this.cam.y = lerp(from, y, k); }, ease.inOut, () => { this.camTween = null; this.settle(); }); if (this.camTween.done) this.camTween = null; }
    }
  }

  /** Bring the camera up to date before reading positions with rectOf (it is otherwise set just before a frame). */
  sync() { this.beforeDraw(); }
  /** Where a book is on the screen, in CSS pixels of the host; null when it is behind the reader. */
  rectOf(id: string): Rect | null {
    const p = this.shelves.byId.get(id);
    if (!p) return null;
    const { w, h, t } = p.dims, cam = this.stage.camera, size = this.stage.size;
    p.mesh.updateWorldMatrix(true, false);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [cx, cy] of [[0, 0], [w, 0], [w, h], [0, h]] as const) {
      this.v.set(cx, cy, t / 2).applyMatrix4(p.mesh.matrixWorld).project(cam);
      if (this.v.z > 1) return null;
      const sx = (this.v.x * 0.5 + 0.5) * size.w, sy = (-this.v.y * 0.5 + 0.5) * size.h;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // ---- taking a book and putting it back

  /** Take a book: `onLand` when its own page may start to show, `onEnd` when the journey is over. */
  take(id: string, onLand: () => void, onEnd?: () => void) {
    const p = this.shelves.byId.get(id);
    if (!p) { onLand(); onEnd?.(); return; }
    this.setHover(null); this.sway.tx = this.sway.ty = this.sway.x = this.sway.y = 0;
    this.stopCamera();
    if (p.seg !== this.current || this.cam.zoom > 0.01) { const f = this.frames.get(p.seg.index)!; this.setCurrent(p.seg); this.cam = { angle: this.cam.angle + turn(this.cam.angle, p.seg.angle), dist: f.dist, y: this.cam.y, zoom: 0 }; }
    this.hero.take(p, onLand, onEnd);
  }
  /** The covers of a class's bookcase are asked for now, before the reader walks there. */
  prefetchClass(cls: number) { this.shelves.prefetch((p) => p.place.cls === cls); }
  /** The homepage's scroll takes a book off the shelf of a class: k from 0 (on its shelf) to 1 (open, the reader inside
   *  its first page). Nothing plays by itself: the same k always shows the same picture. */
  scrubTake(bookId: string | null, cls: number | null, k: number) {
    const p = bookId ? this.shelves.list.find((q) => q.book.id === bookId && (cls === null || q.place.cls === cls)) ?? null : null;
    if (!p || k <= 0) { if (this.hero.book) { this.hero.pose(null, 0); this.settle(); this.stage.loop.invalidate(); } return; }
    if (this.hero.book !== p) {
      this.intro?.finish(); this.setHover(null); this.sway.tx = this.sway.ty = this.sway.x = this.sway.y = 0;
      this.stopCamera();
      const f = this.frames.get(p.seg.index)!;
      this.setCurrent(p.seg); this.setView('case');
      this.cam = { angle: this.cam.angle + turn(this.cam.angle, p.seg.angle), dist: f.dist, y: this.yFor(p, f), zoom: 0 };
    }
    this.hero.pose(p, k);
  }
  /** The reader comes back from a book's page: the book is in their hands, open, and goes back to its shelf. */
  bringBack(id: string | null, onEnd?: () => void) {
    const p = id ? this.shelves.byId.get(id) : null;
    if (this.hero.state === 'idle' && p) {
      const f = this.frames.get(p.seg.index)!;
      this.stopCamera(); this.setCurrent(p.seg); this.setView('case');
      this.cam = { angle: p.seg.angle, dist: f.dist, y: this.yFor(p, f), zoom: 0 };
      this.hero.hold(p);
    }
    this.hero.putBack(() => { this.settle(); onEnd?.(); });
    this.stage.loop.invalidate();
  }
  private yFor(p: Placement, f: { yMin: number; yMax: number }) { return clamp(p.seg.cas!.standY[p.row]! + DIM.pitch / 2, f.yMin, f.yMax); }
  /** Skip whatever journey is playing. */
  skip() { this.intro?.finish(); this.hero.finish(); if (this.camTween) { this.camTween.finish(); } }
  get busy() { return this.hero.busy; }

  /** Numbers for measuring (frames, draw calls, what the graphics chip holds). */
  stats() {
    const info = this.stage.renderer.info;
    return { frames: this.stage.loop.frames, times: this.stage.loop.times.slice(), calls: info.render.calls, triangles: info.render.triangles, textures: info.memory.textures, geometries: info.memory.geometries, skins: this.shelves.skinsLive, books: this.shelves.list.length, R: this.hall.R, walls: this.hall.segments.length, tier: this.stage.tier, dpr: this.stage.size.dpr, asleep: this.stage.loop.asleep };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.wheelTimer);
    for (const off of this.offs.splice(0)) off();
    this.stage.onResize.delete(this.onResize); this.stage.onTheme.delete(this.onTheme);
    this.hero.dispose();
    this.dust?.dispose();
    this.unbuild();
    this.pictures.dispose();
    this.stage.dispose();
  }
}

/** An angle no further than `most` from `from`. */
function clampTurn(from: number, to: number, most: number) { return from + clamp(to - from, -most, most); }
/** Where a ray enters a box (the distance along it), or null. */
function rayBox(o: Vector3, d: Vector3, min: [number, number, number], max: [number, number, number]): number | null {
  let t0 = -Infinity, t1 = Infinity;
  const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dd[i]!) < 1e-9) { if (oo[i]! < min[i]! || oo[i]! > max[i]!) return null; continue; }
    let a = (min[i]! - oo[i]!) / dd[i]!, b = (max[i]! - oo[i]!) / dd[i]!;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t1 < 0 ? null : Math.max(0, t0);
}
