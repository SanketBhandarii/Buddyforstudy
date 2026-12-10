// The desk models on the homepage, in one small three.js scene: the circuit of the first page stands up off the paper,
// then other models take its place one after another. The models are the real ones (desk/models, built with the same
// Kit as on their own pages); this file only places them, lights them and turns the view as the story asks.
//
// Pulls in three.js: loaded with import() when the story comes near this part, and only on a device that can draw it.
import { Box3, DirectionalLight, HemisphereLight, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShadowMaterial, SRGBColorSpace, Vector3, WebGLRenderer, type Object3D, type Texture } from 'three';
import { Kit } from '../../desk/kit';
import { loadDeskBuild } from '../../desk/catalog';
import type { DeskMeta, DeskModel, DeskState } from '../../desk/types';
import { fontsReady } from '../../three/pencil';
import { pixelRatioCap, type Tier } from '../../three/support';

export type DeskView = {
  /** which model (index in the list), how far it has come up (0 flat on the page, 1 standing), and the turn round it */
  set(v: { index: number; grow: number; lift: number; yaw: number; awake: boolean }): void;
  dispose(): void;
};
type Loaded = { meta: DeskMeta; kit: Kit; model: DeskModel; state: DeskState; labels: Object3D[]; centre: Vector3; radius: number; foot: number; tall: number };

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** The models' code is fetched and run ahead of time (in a quiet moment on the first screen), so the moment the circuit
 *  stands up does not wait for it. */
export function prefetchDesk(ids: string[]) { for (const id of ids) void loadDeskBuild(id).catch(() => {}); }

export function mountDesk(host: HTMLElement, metas: DeskMeta[], opts: { tier: Tier; fps?: number; onReady(): void; onLost(): void; values?: Record<string, Record<string, number>>; steps?: Record<string, number> }): DeskView {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
  host.appendChild(canvas);
  const light = opts.tier !== 'full';
  const renderer = new WebGLRenderer({ canvas, antialias: !light, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  // a phone draws no shadow map: fewer shaders to make when the model first shows, and less to draw each frame
  renderer.shadowMap.enabled = !light;
  // (a context given back on purpose, when the window is let go, is not a failure)
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!gone) opts.onLost(); });

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.01, 30);
  scene.add(new HemisphereLight(0xffffff, 0xcdbfae, 1.5));
  const sun = new DirectionalLight(0xffffff, 2.4);
  sun.position.set(0.25, 0.8, 0.45);
  sun.castShadow = !light;
  const sh = sun.shadow;
  sh.mapSize.set(light ? 512 : 1024, light ? 512 : 1024);
  sh.camera.left = sh.camera.bottom = -0.5; sh.camera.right = sh.camera.top = 0.5; sh.camera.near = 0.01; sh.camera.far = 3;
  sh.bias = -0.0008; sh.normalBias = 0.002; sh.radius = 3;
  scene.add(sun, sun.target);
  const floor = new Mesh(new PlaneGeometry(2, 2), new ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.0005; floor.receiveShadow = true;
  if (!light) scene.add(floor);

  const loaded = new Map<string, Loaded>();
  const loading = new Map<string, Promise<Loaded | null>>();
  let gone = false;
  let fonts: Promise<unknown> | null = null;
  const load = (meta: DeskMeta): Promise<Loaded | null> => {
    let p = loading.get(meta.id);
    if (!p) {
      fonts ??= fontsReady(['700 32px "Kalam"', '400 32px "Patrick Hand"'], 1500);
      p = Promise.all([loadDeskBuild(meta.id), fonts]).then(([build]) => {
        if (!build || gone) return null;
        const kit = new Kit();
        const model = build(kit);
        const values = { ...Object.fromEntries((meta.controls ?? []).map((c) => [c.id, c.init])), ...(opts.values?.[meta.id] ?? {}) };
        const state: DeskState = { t: 1, dt: 0, step: opts.steps?.[meta.id] ?? meta.posterStep ?? 0, values, exporting: false };
        model.update(state);
        model.root.updateMatrixWorld(true);
        if (!light) model.root.traverse((o) => { if ((o as Mesh).isMesh) { o.castShadow = true; } });
        const labels: Object3D[] = [];
        model.root.traverse((o) => { if (o.userData.billboard) labels.push(o); });
        // how much room it takes, at the step it is shown at (a label above it counts)
        const box = new Box3().setFromObject(model.root);
        // the model's own body, without its labels: what the phone's screen is filled with
        const body = new Box3(), part = new Box3();
        model.root.traverse((o) => {
          if (!(o as Mesh).isMesh) return;
          for (let q: Object3D | null = o; q; q = q.parent) if (q.userData.billboard || !q.visible) return;
          part.setFromObject(o, true); if (!part.isEmpty()) body.union(part);
        });
        const solid = body.isEmpty() ? box : body;
        // (a round base turns without growing: the larger half-width is enough, with a little for corners)
        const foot = Number.isFinite(solid.max.x) ? Math.max(meta.size * 0.15, 1.06 * Math.max(Math.abs(solid.min.x), Math.abs(solid.max.x), Math.abs(solid.min.z), Math.abs(solid.max.z))) : meta.size * 0.5;
        const tall = Number.isFinite(solid.max.y) ? Math.max(meta.size * 0.1, solid.max.y - Math.max(0, solid.min.y)) : meta.size * 0.5;
        const centre = new Vector3(0, meta.size * 0.18, 0);
        let radius = meta.size * 0.62;
        if (!box.isEmpty() && Number.isFinite(box.max.y)) {
          box.min.y = Math.max(0, box.min.y);
          centre.set(0, (box.min.y + box.max.y) / 2, 0);
          const wide = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
          radius = clamp(Math.hypot(wide, (box.max.y - box.min.y) / 2) * 1.02, meta.size * 0.4, meta.size * 1.3);
        }
        const l: Loaded = { meta, kit, model, state, labels, centre, radius, foot, tall };
        // its shaders are made in the background (where the browser can) before it is first drawn, so the frame that
        // shows it does not stop to make them
        const compile = (renderer as WebGLRenderer & { compileAsync?: (o: Object3D, c: PerspectiveCamera, s: Scene) => Promise<unknown> }).compileAsync;
        return (compile ? compile.call(renderer, model.root, camera, scene).catch(() => {}) : Promise.resolve())
          .then(() => uploadTextures(model.root))
          .then(() => (gone ? null : store(meta, l)));
      }).catch((e) => { console.warn('[home] a desk model did not load', meta.id, e); return null; });
      loading.set(meta.id, p);
    }
    return p;
  };
  // its pictures (labels, skins) go to the graphics chip a few at a time, not all in the frame that first shows it
  const uploadTextures = (root: Object3D) => new Promise<void>((done) => {
    const list: Texture[] = [];
    root.traverse((o) => {
      const mats = (o as Mesh).material; if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) for (const v of Object.values(m)) if ((v as Texture)?.isTexture && !list.includes(v as Texture)) list.push(v as Texture);
    });
    let i = 0;
    const step = () => {
      if (gone) { done(); return; }
      for (const end = Math.min(list.length, i + 3); i < end; i++) { try { renderer.initTexture(list[i]!); } catch { /* drawn later */ } }
      if (i < list.length) window.setTimeout(step, 16); else done();
    };
    step();
  });
  const store = (meta: DeskMeta, l: Loaded) => { loaded.set(meta.id, l); l.model.root.visible = false; scene.add(l.model.root); wake(); return l; };

  let want = { index: 0, grow: 0, lift: 0, yaw: 0, awake: false };
  let shown: Loaded | null = null;
  let readySent = false;
  const camQ = new Quaternion(), parQ = new Quaternion();
  const look = new Vector3();
  let running = false, last = 0, drawn = 0;
  /** the least time between two drawn frames (a phone draws 30 a second) */
  const gap = opts.fps && opts.fps < 60 ? 1000 / opts.fps - 4 : 0;

  const fit = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap(opts.tier)));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(() => { fit(); wake(); });
  ro.observe(host);
  fit();

  const frame = (ms: number) => {
    if (gap && ms - drawn < gap) return;
    drawn = ms;
    const now = ms / 1000, dt = last ? clamp(now - last, 0, 0.1) : 0;
    last = now;
    const meta = metas[want.index];
    const l = meta ? loaded.get(meta.id) ?? null : null;
    if (meta && !l) void load(meta);
    // the next model is fetched while this one is shown, so it is there when its turn comes
    const next = metas[want.index + 1];
    if (next && !loading.has(next.id)) void load(next);
    if (shown !== l) { if (shown) shown.model.root.visible = false; shown = l; }
    if (l) {
      const root = l.model.root;
      root.visible = want.grow > 0.01;
      l.state.dt = dt; l.state.t += dt;
      l.model.update(l.state);
      // grows out of the page: flat at first (only its print), then up to its full height
      const g = want.grow, up = want.lift;
      root.scale.set(Math.max(1e-3, g), Math.max(1e-3, g * lerp(0.03, 1, up)), Math.max(1e-3, g));
      root.rotation.y = want.yaw;
      // the view: from straight above (as the page was seen) to a little above the desk
      const polar = lerp(0.06, 1.08, up), d = fitDistance(l, polar, camera);
      const c = l.centre.y * lerp(0.2, 1, up);
      look.set(0, c, 0);
      camera.position.set(Math.sin(polar) * d * 0.32, c + Math.cos(polar) * d, Math.sin(polar) * d * 0.95);
      camera.lookAt(look);
      camera.getWorldQuaternion(camQ);
      for (const o of l.labels) { if (!o.parent) continue; o.parent.getWorldQuaternion(parQ); o.quaternion.copy(parQ.invert()).multiply(camQ); }
      floor.visible = up > 0.2;
      renderer.render(scene, camera);
      if (!readySent) { readySent = true; opts.onReady(); }
    } else renderer.render(scene, camera);
  };
  const wake = () => {
    const on = !gone && want.awake && document.visibilityState === 'visible';
    if (on === running) return;
    running = on; last = 0;
    renderer.setAnimationLoop(on ? frame : null);
  };
  document.addEventListener('visibilitychange', wake);
  // the first model is fetched at once
  if (metas[0]) void load(metas[0]);

  return {
    set(v) { want = v; wake(); },
    dispose() {
      gone = true; running = false;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      document.removeEventListener('visibilitychange', wake);
      for (const l of loaded.values()) { l.model.dispose?.(); l.kit.dispose(); }
      floor.geometry.dispose(); (floor.material as ShadowMaterial).dispose();
      renderer.dispose(); renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** How far the eye stands so that the model's body fills about three quarters of the window's width (its base included), and all of its height
 *  (seen from this angle above the desk) stays inside the window: a tall model is framed by its height. */
function fitDistance(l: Loaded, polar: number, camera: PerspectiveCamera) {
  const tanV = Math.tan((camera.fov * Math.PI) / 360), tanH = tanV * camera.aspect;
  const byWidth = l.foot / (tanH * 0.76);
  // the height it shows from above at this angle: its own height leaning back, and its footprint's depth
  const seen = l.tall * Math.sin(polar) + 2 * l.foot * Math.cos(polar) * 0.9 + l.foot * Math.sin(polar) * 0.5;
  const byHeight = seen / 2 / (tanV * 0.8);
  return Math.max(byWidth, byHeight, l.radius * 0.6);
}
