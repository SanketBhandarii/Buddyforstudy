// Shows one desk model. Two ways of looking at it share this player:
//   view  the model on the screen; the reader turns it with a finger or the mouse
//   ar    the model on a real surface, through the camera (WebXR on Android Chrome): the phone finds the desk or the
//         floor, the reader taps to put the model down, then turns it with one finger and sizes it with two
// (Apple's devices have no WebXR. They get the model as a file for Apple's own AR viewer: see usdz.ts.)
import {
  Box3, CircleGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Quaternion,
  RingGeometry, Scene, ShadowMaterial, SRGBColorSpace, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Kit, clamp } from './kit';
import type { DeskMeta, DeskModel, DeskState } from './types';

export type DeskBuild = (kit: Kit) => DeskModel;

/** Where the reader is with AR: not in it; the camera is starting; the phone is looking for a surface; a surface is
 *  found (a ring shows where the model would stand); the model stands on it. */
export type ArPhase = 'off' | 'starting' | 'finding' | 'ready' | 'placed';

export type PlayerOptions = {
  meta: DeskMeta;
  build: DeskBuild;
  /** nothing lies over the model (the stored picture is taken this way): it gets the whole window */
  alone?: boolean;
  /** the model sits in a box of its own inside a page (the words are beside it, not over it) */
  inline?: boolean;
  /** fewer pixels and no soft shadows on a weak device */
  light?: boolean;
  onAr?: (phase: ArPhase) => void;
  /** the reader turned or sized the model by hand (the screen stops its slow turn) */
  onTouch?: () => void;
};

const SIZES = { min: 0.25, max: 6 };

export class DeskPlayer {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(36, 1, 0.01, 60);
  /** where the model stands (the spot on the real surface, in AR) */
  readonly holder = new Group();
  /** the reader's own turn and size */
  readonly pivot = new Group();
  readonly kit = new Kit();
  readonly model: DeskModel;
  readonly state: DeskState;
  playing = true;
  /** how fast the model's own time runs: 1 is normal, 0.25 is slow motion */
  speed = 1;
  phase: ArPhase = 'off';

  private controls: OrbitControls;
  private sun: DirectionalLight;
  private floor: Mesh;
  private reticle: Group;
  private labels: Object3D[] = [];
  private last = 0;
  private running = false;
  private visible = true;
  private gone = false;
  private ro: ResizeObserver;
  private io: IntersectionObserver;
  private yaw = 0;
  private yawTo = 0;   // the turn the model is easing to (the tutor asked for it)
  private homeDist = 1; // how far the first look stands from the model
  private size = 1;
  private sizeTo = 1; // the size the model is growing or shrinking to (a button asked for it)
  private grow = 1; // 0..1 while the model pops up after it is put down
  private session: XRSession | null = null;
  private hitSource: XRHitTestSource | null = null;
  private anchor: XRAnchor | null = null;
  private lastHit: XRHitTestResult | null = null;
  private cleanups: (() => void)[] = [];

  constructor(private host: HTMLElement, private opts: PlayerOptions) {
    const { meta } = opts;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true'); // the model is a picture: its words are real elements beside it
    // inside a page that scrolls, a swipe up or down scrolls the page and a sideways one turns the model
    canvas.style.cssText = `position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:${opts.inline ? 'pan-y' : 'none'}`;
    host.appendChild(canvas);
    this.renderer = new WebGLRenderer({ canvas, antialias: !opts.light, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.xr.enabled = true;

    const s = meta.size;
    this.scene.add(new HemisphereLight(0xffffff, 0xcdbfae, 1.5));
    this.sun = new DirectionalLight(0xffffff, 2.4);
    this.sun.position.set(0.5 * s, 1.6 * s, 0.9 * s);
    this.sun.castShadow = true;
    const sh = this.sun.shadow;
    sh.mapSize.set(opts.light ? 512 : 1024, opts.light ? 512 : 1024);
    sh.camera.left = sh.camera.bottom = -s; sh.camera.right = sh.camera.top = s; sh.camera.near = 0.01; sh.camera.far = 4 * s;
    sh.bias = -0.0008; sh.normalBias = 0.002; sh.radius = 3;
    this.holder.add(this.sun, this.sun.target);

    // the shadow the model throws on the desk (the real desk, in AR)
    this.floor = new Mesh(new PlaneGeometry(4 * s, 4 * s), new ShadowMaterial({ opacity: 0.22 }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = 0.0005; this.floor.receiveShadow = true;
    this.holder.add(this.floor);

    this.measure();
    this.model = opts.build(this.kit);
    this.pivot.add(this.model.root);
    this.holder.add(this.pivot);
    this.scene.add(this.holder);
    this.model.root.traverse((o) => { if (o.userData.billboard) this.labels.push(o); });

    this.reticle = makeReticle(s);
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    this.state = { t: 0, dt: 0, step: 0, values: Object.fromEntries((meta.controls ?? []).map((c) => [c.id, c.init])), exporting: false };

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false; this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
    this.controls.minPolarAngle = 0.15; this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.autoRotate = !opts.alone && !matchMedia('(prefers-reduced-motion: reduce)').matches; this.controls.autoRotateSpeed = 0.9;
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false; opts.onTouch?.(); });
    this.home();

    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(host);
    this.fit();
    this.io = new IntersectionObserver((e) => { this.visible = e[e.length - 1]?.isIntersecting ?? true; this.wake(); });
    this.io.observe(host);
    const vis = () => this.wake();
    document.addEventListener('visibilitychange', vis);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', vis));
    this.wake();
  }

  private centre = new Vector3();
  private radius = 0.3;
  /** How much room the model takes over all its steps (a part may lift, a note may appear above it): measured once on a
   *  copy of the model, so the first look shows all of it and the copy's steps do not disturb the real one. */
  private measure() {
    const { meta, build } = this.opts;
    const box = new Box3(), part = new Box3(), kit = new Kit();
    try {
      const copy = build(kit);
      const values = Object.fromEntries((meta.controls ?? []).map((c) => [c.id, c.init]));
      for (let step = 0; step < meta.steps.length; step++) {
        for (let k = 0; k < 6; k++) copy.update({ t: 1 + step * 2 + k * 0.5, dt: 0.5, step, values, exporting: false });
        copy.root.updateMatrixWorld(true);
        box.union(visibleBox(copy.root, part));
      }
      copy.dispose?.();
    } catch { /* an odd model: the size it states is used */ }
    kit.dispose();
    const s = meta.size;
    if (box.isEmpty() || !Number.isFinite(box.max.y)) { this.centre.set(0, s * 0.16, 0); this.radius = s * 0.6; return; }
    box.min.y = Math.max(0, box.min.y);
    box.getCenter(this.centre);
    this.centre.x = 0; this.centre.z = 0; // the model turns about its own middle
    const wide = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)), tall = (box.max.y - box.min.y) / 2;
    this.radius = clamp(Math.hypot(wide, tall) * 1.04, s * 0.4, s * 1.4);
  }

  /** The part of the window the words leave free: its share of the width and of the height, and where its middle is. */
  private free(w: number, h: number) {
    if (this.session || this.opts.alone || this.opts.inline) return { fw: 1, fh: 0.92, dx: 0, dy: 0 };
    if (w >= 900 && w / h >= 0.9) return { fw: (w - 460) / w, fh: 1.12, dx: 230, dy: -h * 0.06 };   // a card of words on the left
    if (w / h >= 0.9) return { fw: 1, fh: 0.62, dx: 0, dy: -h * 0.12 };                           // a low wide window: the card is at the bottom
    return { fw: 1, fh: 0.62, dx: 0, dy: -h * 0.13 };                                             // a phone held upright: the words are a sheet at the bottom
  }

  /** the first look: from the front, a little from above, the whole model in the free part of the window */
  home() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), f = this.free(w, h);
    const half = Math.tan((this.camera.fov * Math.PI) / 360), r = this.radius * (this.opts.alone ? 0.93 : 1);
    const d = r / Math.sin(Math.atan(Math.min(half * f.fh, half * (w / h) * f.fw)));
    this.controls.target.copy(this.centre);
    this.camera.position.set(0.29, 0.4, 0.87).normalize().multiplyScalar(d).add(this.controls.target);
    this.homeDist = d;
    this.controls.minDistance = d * 0.25; this.controls.maxDistance = d * 2.5;
    this.controls.update();
  }

  private frameIn(w: number, h: number) {
    const f = this.free(w, h);
    if (f.dx || f.dy) this.camera.setViewOffset(w, h, -f.dx, -f.dy, w, h); else this.camera.clearViewOffset();
  }

  setStep(i: number) { this.state.step = clamp(Math.round(i), 0, this.opts.meta.steps.length - 1); }
  setValue(id: string, v: number) { this.state.values[id] = v; }
  setPlaying(p: boolean) { this.playing = p; }
  /** the reader's size of the model: 1 is its own size */
  get scale() { return this.size; }
  setScale(v: number) { this.size = this.sizeTo = clamp(v, SIZES.min, SIZES.max); }
  /** grow or shrink to a size over a moment (desk size is 1, floor size is 3). On the screen the model keeps its
   *  size and the view comes closer or goes further instead, so it never grows out of the picture's frame. */
  scaleTo(v: number) {
    const size = clamp(v, SIZES.min, SIZES.max);
    if (this.session) { this.sizeTo = size; return; }
    this.controls.autoRotate = false;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(dir, clamp(this.homeDist / size, this.controls.minDistance, this.controls.maxDistance));
    this.viewSize = size;
  }
  private viewSize = 1;
  /** the size the reader sees: the model's own in AR, the closeness of the view on the screen */
  get shownSize() { return this.session ? this.size : this.viewSize; }
  /** turn the model round its upright axis, over a moment; positive is anticlockwise seen from above */
  turnBy(degrees: number) { this.controls.autoRotate = false; this.yawTo += (degrees * Math.PI) / 180; }
  get onSurface() { return this.phase === 'placed'; }

  private fit() {
    if (this.session) return; // the camera picture decides the size in AR
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.opts.light ? 1.5 : 2));
    this.renderer.setSize(w, h, false);
    const before = this.camera.aspect;
    this.camera.aspect = w / h;
    this.frameIn(w, h);
    this.camera.updateProjectionMatrix();
    if (Math.abs(before - this.camera.aspect) > 0.01 && this.controls?.autoRotate) this.home();
  }

  private wake() {
    const want = !this.gone && (this.session ? true : this.visible && document.visibilityState === 'visible');
    if (want === this.running) return;
    this.running = want;
    this.last = 0;
    this.renderer.setAnimationLoop(want ? this.frame : null);
  }

  private frame = (ms: number, xr?: XRFrame) => {
    const now = ms / 1000, dt = this.last ? clamp(now - this.last, 0, 0.1) : 0;
    this.last = now;
    const st = this.state;
    st.dt = this.playing ? dt * this.speed : 0; st.t += st.dt;
    this.model.update(st);
    if (this.session && xr) this.arFrame(xr);
    else this.controls.update();
    if (this.size !== this.sizeTo) { this.size += (this.sizeTo - this.size) * Math.min(1, dt * 6); if (Math.abs(this.size - this.sizeTo) < 0.004) this.size = this.sizeTo; }
    if (this.grow < 1) this.grow = Math.min(1, this.grow + dt / 0.45);
    const pop = this.grow >= 1 ? 1 : backOut(this.grow);
    if (this.yaw !== this.yawTo) { this.yaw += (this.yawTo - this.yaw) * Math.min(1, dt * 4); if (Math.abs(this.yaw - this.yawTo) < 0.002) this.yaw = this.yawTo; }
    this.pivot.rotation.y = this.yaw;
    this.pivot.scale.setScalar(Math.max(1e-4, this.size * pop));
    this.faceLabels();
    this.renderer.render(this.scene, this.camera);
  };

  private camQ = new Quaternion();
  private parQ = new Quaternion();
  /** labels turn to the reader, wherever the model was turned */
  private faceLabels() {
    const cam = this.session ? this.renderer.xr.getCamera() : this.camera;
    cam.getWorldQuaternion(this.camQ);
    for (const o of this.labels) {
      if (!o.parent) continue;
      o.parent.getWorldQuaternion(this.parQ);
      o.quaternion.copy(this.parQ.invert()).multiply(this.camQ);
    }
  }

  /** a picture of the model as it is now (a poster for the gallery) */
  snapshot(type = 'image/jpeg', quality = 0.9): string {
    this.frame(performance.now());
    return this.renderer.domElement.toDataURL(type, quality);
  }

  // ------------------------------------------------------------------------------------------------ AR (WebXR)

  /** Start AR. `overlay` is the element shown over the camera picture (the words, the buttons); elements in it that
   *  carry `data-ar-ui` are controls: a tap on them does not put the model down. */
  async startAr(overlay: HTMLElement): Promise<void> {
    if (this.session || !navigator.xr) return;
    this.setPhase('starting');
    let session: XRSession;
    try {
      session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors', 'local-floor'], domOverlay: { root: overlay } });
    } catch (e) { this.setPhase('off'); throw e; }
    this.session = session;
    this.controls.enabled = false;
    this.camera.clearViewOffset();
    this.renderer.xr.setReferenceSpaceType('local');
    await this.renderer.xr.setSession(session);
    const viewer = await session.requestReferenceSpace('viewer');
    this.hitSource = (await session.requestHitTestSource?.({ space: viewer })) ?? null;
    this.pivot.visible = false; this.floor.visible = false;
    this.yaw = this.yawTo = 0; this.size = this.sizeTo = 1;
    this.setPhase('finding');

    const onSelect = () => { if (this.phase === 'ready') this.place(); };
    session.addEventListener('select', onSelect);
    const stop = (e: Event) => { if ((e.target as HTMLElement | null)?.closest?.('[data-ar-ui]')) e.preventDefault(); };
    overlay.addEventListener('beforexrselect', stop);
    const offGestures = this.gestures(overlay);
    session.addEventListener('end', () => {
      overlay.removeEventListener('beforexrselect', stop);
      offGestures();
      this.session = null; this.hitSource = null; this.anchor = null; this.lastHit = null;
      this.reticle.visible = false;
      this.holder.position.set(0, 0, 0); this.holder.quaternion.identity();
      this.pivot.visible = true; this.floor.visible = true;
      this.yaw = this.yawTo = 0; this.size = this.sizeTo = 1; this.viewSize = 1; this.grow = 1;
      this.controls.enabled = true;
      this.setPhase('off');
      this.fit(); this.home();
      this.running = false; this.wake();
    }, { once: true });
    this.wake();
  }

  endAr() { void this.session?.end().catch(() => {}); }

  /** pick the model up again: the ring comes back and the next tap puts it down */
  lift() { if (this.phase !== 'placed') return; this.anchor?.delete?.(); this.anchor = null; this.pivot.visible = false; this.floor.visible = false; this.setPhase('finding'); }

  private setPhase(p: ArPhase) { if (p !== this.phase) { this.phase = p; this.opts.onAr?.(p); } }

  private place() {
    const cam = this.renderer.xr.getCamera();
    const at = new Vector3().setFromMatrixPosition(this.reticle.matrix), eye = new Vector3();
    cam.getWorldPosition(eye);
    this.holder.position.copy(at);
    this.holder.rotation.set(0, Math.atan2(eye.x - at.x, eye.z - at.z), 0); // the model's front turns to the reader
    this.pivot.visible = true; this.floor.visible = true;
    this.reticle.visible = false;
    this.grow = 0;
    // an anchor keeps the model on its spot while the phone learns more about the room
    const hit = this.lastHit as (XRHitTestResult & { createAnchor?: () => Promise<XRAnchor> }) | null;
    hit?.createAnchor?.().then((a) => { if (this.phase === 'placed') this.anchor = a; else a.delete?.(); }).catch(() => {});
    try { navigator.vibrate?.(12); } catch { /* no buzz on this device */ }
    this.setPhase('placed');
  }

  private arFrame(frame: XRFrame) {
    const space = this.renderer.xr.getReferenceSpace();
    if (!space) return;
    if (this.phase === 'placed') {
      const pose = this.anchor ? frame.getPose(this.anchor.anchorSpace, space) : null;
      if (pose) this.holder.position.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z);
      return;
    }
    const hits = this.hitSource ? frame.getHitTestResults(this.hitSource) : [];
    const pose = hits[0]?.getPose(space);
    if (pose) {
      this.lastHit = hits[0]!;
      this.reticle.matrix.fromArray(pose.transform.matrix);
      this.reticle.visible = true;
      this.setPhase('ready');
    } else {
      this.reticle.visible = false;
      if (this.phase === 'ready') this.setPhase('finding');
    }
  }

  /** one finger turns the model, two fingers size and turn it */
  private gestures(el: HTMLElement): () => void {
    const pts = new Map<number, { x: number; y: number }>();
    let dist = 0, angle = 0;
    const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(b!.x - a!.x, b!.y - a!.y), a: Math.atan2(b!.y - a!.y, b!.x - a!.x) }; };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('[data-ar-ui]')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) ({ d: dist, a: angle } = two());
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p || this.phase !== 'placed') return;
      const dx = e.clientX - p.x;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 1) { this.yaw += dx * 0.012; this.yawTo = this.yaw; this.opts.onTouch?.(); }
      else if (pts.size === 2) {
        const now = two();
        if (dist > 0) this.setScale(this.size * (now.d / dist));
        let turn = now.a - angle; if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
        this.yaw -= turn; this.yawTo = this.yaw;
        dist = now.d; angle = now.a;
        this.opts.onTouch?.();
      }
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size === 2) ({ d: dist, a: angle } = two()); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.endAr();
    this.renderer.setAnimationLoop(null);
    this.ro.disconnect(); this.io.disconnect();
    for (const f of this.cleanups) f();
    this.controls.dispose();
    this.model.dispose?.();
    this.kit.dispose();
    this.floor.geometry.dispose(); (this.floor.material as ShadowMaterial).dispose();
    this.reticle.traverse((o) => { const m = o as Mesh; m.geometry?.dispose(); (m.material as MeshBasicMaterial | undefined)?.dispose?.(); });
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers allow only a few graphics contexts: give this one back now
    this.renderer.domElement.remove();
  }
}

/** The box around everything of a model that shows now (a hidden part, wherever it waits, does not count). */
function visibleBox(root: Object3D, out: Box3): Box3 {
  out.makeEmpty();
  const part = new Box3();
  const walk = (o: Object3D) => {
    if (!o.visible) return;
    const m = o as Mesh & { isInstancedMesh?: boolean; computeBoundingBox?: () => void; boundingBox?: Box3 | null };
    if (m.isMesh && m.geometry) {
      if (m.isInstancedMesh) { m.computeBoundingBox?.(); if (m.boundingBox) out.union(part.copy(m.boundingBox).applyMatrix4(m.matrixWorld)); }
      else { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); out.union(part.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld)); }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

const backOut = (k: number) => { const c = 1.70158; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };

/** The ring that shows where the model would stand: as wide as the model, with a dot in the middle. */
function makeReticle(size: number): Group {
  const g = new Group();
  g.matrixAutoUpdate = false;
  const r = Math.max(0.06, size * 0.5);
  const white = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false });
  const ink = new MeshBasicMaterial({ color: 0x2d2d2d, transparent: true, opacity: 0.55, depthTest: false });
  const ring = new Mesh(new RingGeometry(r * 0.93, r, 64), white), edge = new Mesh(new RingGeometry(r, r * 1.03, 64), ink), dot = new Mesh(new CircleGeometry(r * 0.06, 24), white);
  for (const m of [ring, edge, dot]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 20; g.add(m); }
  return g;
}

/** What kind of AR this device has: WebXR (Android Chrome), Apple's AR viewer (iPhone, iPad), or none. */
export async function arKind(): Promise<'webxr' | 'quicklook' | 'none'> {
  try { if (navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar'))) return 'webxr'; } catch { /* no WebXR */ }
  try { if (document.createElement('a').relList.supports('ar')) return 'quicklook'; } catch { /* not Safari */ }
  return 'none';
}
