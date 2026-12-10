// One 3D picture on a page: a canvas that fills its host element, a renderer set up for the hand-drawn look, a camera,
// the sleeping render loop, and the house rules (cap the pixel ratio, stop when hidden or off screen, tell the screen
// when the graphics context is lost so it can show its plain version).
import { Color, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { RenderLoop } from './loop';
import { Motion } from './motion';
import { paperShared, themePaperShared, type PaperShared } from './paper';
import { FrameGovernor, pixelRatioCap, type Tier } from './support';
import { onThemeChange, readTheme, rgb, type Theme } from './theme';

export type StageOptions = {
  tier: Tier;
  /** vertical field of view in degrees */
  fov?: number;
  /** the graphics context was lost (the device took it away): show the plain version */
  onLost?: () => void;
  /** frames take too long on this device: step down (the stage does not do it by itself) */
  onSlow?: () => void;
  /** called before every drawn frame */
  beforeDraw?: () => void;
  /** 'pan-y' inside a scrolling page: a vertical swipe scrolls the page, a sideways one reaches the scene */
  touch?: 'none' | 'pan-y';
};

export type Stage = {
  canvas: HTMLCanvasElement;
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  loop: RenderLoop;
  motion: Motion;
  shared: PaperShared;
  theme: Theme;
  tier: Tier;
  /** CSS pixels of the canvas, and device pixels per CSS pixel in use */
  size: { w: number; h: number; dpr: number };
  /** called when the size changes */
  onResize: Set<() => void>;
  /** called when the reader's settings change the colours or fonts (after `theme` and the shared values are updated) */
  onTheme: Set<(t: Theme) => void>;
  setTier(t: Tier): void;
  dispose(): void;
};

export function createStage(host: HTMLElement, opts: StageOptions): Stage {
  const canvas = document.createElement('canvas');
  canvas.className = 'lb3d-canvas';
  canvas.setAttribute('aria-hidden', 'true'); // the scene is a picture; its content is offered as real elements beside it
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none';
  canvas.style.touchAction = opts.touch ?? 'none';
  host.appendChild(canvas);

  const renderer = new WebGLRenderer({ canvas, antialias: opts.tier === 'full', alpha: false, stencil: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.sortObjects = true;
  let theme = readTheme();
  const clear = new Color();
  const applyClear = () => { const c = rgb(theme.paper); clear.setRGB(c[0], c[1], c[2], SRGBColorSpace); renderer.setClearColor(clear, 1); };
  applyClear();

  const scene = new Scene();
  const camera = new PerspectiveCamera(opts.fov ?? 38, 1, 0.05, 80);
  const shared = paperShared(theme);

  const stage: Stage = {
    canvas, renderer, scene, camera, shared, theme, tier: opts.tier,
    loop: null as unknown as RenderLoop, motion: null as unknown as Motion,
    size: { w: 1, h: 1, dpr: 1 }, onResize: new Set(), onTheme: new Set(),
    setTier, dispose,
  };
  const loop = new RenderLoop(() => { opts.beforeDraw?.(); renderer.render(scene, camera); });
  stage.loop = loop;
  stage.motion = new Motion(loop);

  // slow frames while something moves: tell the screen, which decides what to give up
  const governor = new FrameGovernor(() => opts.onSlow?.());
  loop.onFrame = (ms, running) => { if (running) governor.frame(ms); else governor.rest(); };

  function fit() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, pixelRatioCap(stage.tier));
    if (w === stage.size.w && h === stage.size.h && dpr === stage.size.dpr) return;
    stage.size = { w, h, dpr };
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    for (const f of stage.onResize) f();
    loop.invalidate();
  }
  const ro = new ResizeObserver(fit);
  ro.observe(host);
  fit();

  // off screen (scrolled away, or its layer hidden): nothing is drawn
  const io = new IntersectionObserver((entries) => { const e = entries[entries.length - 1]; if (e) loop.setPaused(!e.isIntersecting); }, { threshold: 0 });
  io.observe(host);

  const offTheme = onThemeChange((t) => {
    theme = t; stage.theme = t;
    themePaperShared(shared, t); applyClear();
    for (const f of stage.onTheme) f(t);
    loop.invalidate();
  });

  const lost = (e: Event) => { e.preventDefault(); loop.setPaused(true); opts.onLost?.(); };
  canvas.addEventListener('webglcontextlost', lost);

  function setTier(t: Tier) { stage.tier = t; fit(); }
  let gone = false;
  function dispose() {
    if (gone) return;
    gone = true;
    ro.disconnect(); io.disconnect(); offTheme();
    canvas.removeEventListener('webglcontextlost', lost);
    stage.motion.dispose(); loop.dispose();
    renderer.dispose();
    renderer.forceContextLoss(); // browsers allow only a few contexts: give this one back now, not at the next clean-up
    canvas.remove();
  }
  return stage;
}
