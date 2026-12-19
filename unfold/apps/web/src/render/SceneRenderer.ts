// PixiJS renderer for LivingScene. Draws resolved elements each frame into a page-sized canvas (page units = pixels),
// which the presentation layer then warps onto the physical page (AR), the frozen capture (photo) or the screen (flat).
import { Application, Container, Sprite, Texture, Graphics, Text, TextStyle, Rectangle, Assets, BlurFilter, ColorMatrixFilter, FillPattern, EventsTicker, Ticker } from 'pixi.js';
import { SceneRuntime, renderTemplate, compile, createColourMapper, parseColour, colourNumber, formatColour, contrastRatio, readableOn, relativeLuminance, daltonizeValues, type Scene, type Element, type ResolvedElement, type BoxT, type ColourMapper } from '@living-book/scene';
import { getA11y, onA11yChange, type ReaderA11y } from '../lib/a11y';
import { easeInOut, tracePath } from './lessonMotion';

/** The tutor's scene tools, for a page that drives a lesson without the tutor (the homepage): they come with the renderer. */
export { executeTool } from '@living-book/scene';

export type RendererOptions = {
  scene: Scene;
  pageImage: HTMLImageElement | ImageBitmap | null; // for crop assets
  assetUrls: Record<string, string>;                // generated assets by id
  onTap?: (elementId: string) => void;
  resolution?: number;                              // backing store scale (default 0.75; previews use less)
  maxFps?: number;                                  // previews draw at 30 to leave room for the rest of a page
  taps?: boolean;                                   // false: nothing on it is tapped (the homepage's lessons)
  instructional?: boolean;                          // textbook diagrams do not bob or lift decoratively
  narrationClock?: () => { played: number; total: number } | null;
};

const SKETCH = '"Kalam", "Patrick Hand", "Noto Sans Devanagari", system-ui, sans-serif';
// the clear faces a reader can choose instead of the handwritten one (loaded by lib/a11y.ts)
const CLEAR: Record<string, string> = { dyslexia: '"Lexend", "Noto Sans Devanagari", system-ui, sans-serif', legible: '"Atkinson Hyperlegible Next", "Noto Sans Devanagari", system-ui, sans-serif' };
const FONT: Record<string, string> = { sans: SKETCH, serif: SKETCH, rounded: SKETCH, mono: 'ui-monospace, Menlo, monospace', sketch: SKETCH };
const PENCIL = 0x2d2d2d, MARKER = 0xff4d4d, PAPER = 0xffffff;
/** A hand-drawn rectangle: bowed sides and corners that overshoot a little, deterministic per seed. */
function roughRect(g: Graphics, x: number, y: number, w: number, h: number, seed = 1) {
  const j = (k: number) => Math.sin(seed * 12.9898 + k * 78.233) * 0.5;
  const bx = Math.min(10, w * 0.03), by = Math.min(10, h * 0.03);
  g.moveTo(x + bx * j(1), y + by * j(2));
  g.bezierCurveTo(x + w * 0.3, y - by * (1 + j(3)), x + w * 0.7, y + by * j(4), x + w + bx * j(5), y + by * j(6));
  g.bezierCurveTo(x + w + bx * (1 + j(7)), y + h * 0.35, x + w - bx * j(8), y + h * 0.7, x + w + bx * j(9), y + h + by * j(10));
  g.bezierCurveTo(x + w * 0.65, y + h + by * (1 + j(11)), x + w * 0.3, y + h - by * j(12), x + bx * j(13), y + h + by * j(14));
  g.bezierCurveTo(x - bx * (1 + j(15)), y + h * 0.7, x + bx * j(16), y + h * 0.3, x + bx * j(17), y + by * j(18));
  g.closePath();
}
/** A paper card with a pencil border and a hard offset shadow, the way every note in the app is drawn. */
function paperCard(g: Graphics, x: number, y: number, w: number, h: number, fill: number | string, seed = 1, border = 2.5) {
  roughRect(g, x + 4, y + 4, w, h, seed + 5); g.fill({ color: PENCIL });
  roughRect(g, x, y, w, h, seed); g.fill({ color: fill }).stroke({ color: PENCIL, width: border, join: 'round' });
}

const SYSTEM_CALM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// With "patterns" on, each colour of a scene also gets its own fill pattern, line style and marker shape, chosen by
// the colour's group number, so two parts never differ by colour alone.
const PATTERNS = ['diag', 'dots', 'cross', 'horiz', 'vert', 'back'] as const;
const LINES = ['solid', 'dash', 'dot', 'dashdot'] as const;
const MARKERS = ['circle', 'square', 'triangle', 'diamond', 'bar'] as const;
type LineStyle = (typeof LINES)[number];
type MarkerShape = (typeof MARKERS)[number];

/** Every colour a scene names, in the order it names them (the colour mapper groups them from this). */
function sceneColours(scene: Scene): string[] {
  const out: string[] = [];
  const add = (v: unknown) => { if (typeof v === 'string' && v) out.push(v); };
  for (const el of scene.elements) { const e = el as Record<string, unknown>; add(e.fill); add(e.stroke); add(e.color); add(e.bg); add(e.tint); }
  return out;
}
const hexOf = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; spin: number; g: Graphics; pathT?: number };

export class SceneRenderer {
  app!: Application;
  runtime: SceneRuntime;
  root = new Container();
  private layers = { under: new Container(), over: new Container(), fx: new Container() };
  // depth: objects float a little above the paper and cast soft shadows onto it; in AR the float follows the camera's
  // angle (parallax), so the drawing reads as standing on the page rather than printed on it
  private shadowLayer = new Container();
  private shadows = new Map<string, Sprite | Graphics>();
  private lift = { x: -0.05, y: -0.08 };          // page units of shift per unit of height (resting tilt when there is no pose)
  private liftTarget = { x: -0.05, y: -0.08 };
  private appearAt = new Map<string, number>();
  private wasVisible = new Set<string>();
  private cropInfo = new Map<string, { box: [number, number, number, number]; color: number }>(); // crop assets: where they came from, and the paper colour there
  private covers = new Map<string, Sprite>();          // paper-coloured patches that hide a cut-out's printed original once it has moved away
  private startedInside = new Map<string, boolean>();  // figure-anchored sprites that began inside their figure fade out when they leave it
  private nodes = new Map<string, Container>();
  private textures = new Map<string, Texture>();
  private particles = new Map<string, { list: Particle[]; acc: number }>();
  private highlights = new Map<string, Graphics>();
  private revealedAt = new Map<string, number>();
  private focusAt = new Map<string, number>();
  private previousClock = 0;
  private previousStep = -1;
  private cueSeconds = 0;
  private waitingForNarration = false;
  setNarrationPending(waiting: boolean) { this.waitingForNarration = waiting && !!this.opts.instructional; }
  private pageTexture: Texture | null = null;
  private destroyed = false;
  private lastTime = 0;
  private hitAreas = new Map<string, Rectangle>();
  opts: RendererOptions;
  fps = 0;
  private frames = 0; private fpsT = 0;
  // the reader's accessibility settings, applied when drawing (the scene itself never changes)
  private a11y: ReaderA11y = getA11y();
  private mapper!: ColourMapper;
  private calm = SYSTEM_CALM;
  private ink = { marker: MARKER, pencil: PENCIL };
  private dalton: ColorMatrixFilter | null = null;
  private fills = new Map<string, FillPattern>();
  private offA11y: (() => void) | null = null;
  private calmStep = -2; private calmSeen = -1;
  private lessonPaused = false;
  setPaused(paused: boolean) { this.lessonPaused = paused; this.lastTime = performance.now() / 1000; }

  constructor(opts: RendererOptions) {
    this.opts = opts;
    this.runtime = new SceneRuntime(opts.scene);
    this.useProfile(getA11y(), false);
  }

  /** Take the reader's settings: colours for their colour vision, patterns, contrast, text, calm. A change while the
   *  lesson runs redraws everything from the scene, which is untouched. */
  private useProfile(p: ReaderA11y, rebuild: boolean) {
    this.a11y = p;
    this.calm = SYSTEM_CALM || p.motion === 'reduced';
    this.mapper = createColourMapper(p.colourVision, sceneColours(this.scene));
    if (typeof document !== 'undefined') {
      const css = getComputedStyle(document.documentElement);
      const tok = (name: string, fallback: number) => { const c = parseColour(css.getPropertyValue(name).trim()); return c ? colourNumber(c) : fallback; };
      this.ink = { marker: tok('--marker', MARKER), pencil: tok('--pencil', PENCIL) };
    }
    const values = daltonizeValues(p.colourVision);
    if (values) { this.dalton = new ColorMatrixFilter(); this.dalton.matrix = values as any; } else this.dalton = null;
    for (const f of this.fills.values()) f.texture.destroy(true);
    this.fills.clear();
    if (!rebuild || !this.app) return;
    this.shadowLayer.filters = this.calm ? [] : [new BlurFilter({ strength: 7, quality: 2, resolution: 0.5 })];
    for (const n of this.nodes.values()) n.destroy({ children: true });
    for (const sh of this.shadows.values()) sh.destroy();
    this.nodes.clear(); this.shadows.clear(); this.particles.clear(); this.calmSeen = -1;
  }

  // ---- drawing for this reader
  private get patterns() { return this.a11y.patterns; }
  private get strong() { return this.a11y.contrast === 'high'; }
  /** A scene colour as this reader should see it. */
  private col<T extends string | undefined>(c: T): T { return (c ? this.mapper.map(c) : c) as T; }
  private colN(n: number): number { const m = this.mapper.map(hexOf(n)); const p = parseColour(m); return p ? colourNumber(p) : n; }
  private group(c: string | number | undefined): number { return c === undefined ? -1 : this.mapper.group(typeof c === 'number' ? hexOf(c) : c); }
  /** Lines get thicker with high contrast. */
  private sw(w: number) { return this.strong ? Math.max(5, w * 1.6) : w; }
  /** Text grows with the reader's text size (a little more with high contrast). */
  private ts(size: number) { return size * Math.min(1.3, this.a11y.textScale) * (this.strong ? 1.08 : 1); } // a page has fixed room: its notes grow less than the app's text
  private fontFor(face: string) { return CLEAR[this.a11y.font] ?? face; }
  private textExtras(size: number) { return this.a11y.spacing === 'wide' ? { letterSpacing: size * 0.05, lineHeight: size * 1.5 } : {}; }
  private lineStyle(colour: string | undefined, dashed = false): LineStyle {
    if (!this.patterns) return dashed ? 'dash' : 'solid';
    const g = this.group(colour);
    const st = g < 0 ? 'solid' : LINES[g % LINES.length]!;
    return dashed && st === 'solid' ? 'dash' : st;
  }
  private markerOf(colour: string | number | undefined): MarkerShape { const g = this.group(colour); return MARKERS[(g < 0 ? 0 : g) % MARKERS.length]!; }
  /** A repeating pattern drawn over a fill: dark lines on a light fill, light lines on a dark one. */
  private fillPattern(colour: string): FillPattern | null {
    const g = this.group(colour); if (g < 0) return null;
    const kind = PATTERNS[g % PATTERNS.length]!;
    const rgb = parseColour(colour); if (!rgb) return null;
    const light = relativeLuminance(rgb) > 0.35;
    const key = `${kind}-${light ? 'd' : 'l'}`;
    let f = this.fills.get(key);
    if (!f) {
      const N = 16, c = document.createElement('canvas'); c.width = c.height = N;
      const x = c.getContext('2d')!;
      x.strokeStyle = x.fillStyle = light ? 'rgba(20,20,20,0.6)' : 'rgba(255,255,255,0.75)'; x.lineWidth = 2.5; x.lineCap = 'square';
      const line = (a: number, b: number, cc: number, d: number) => { x.beginPath(); x.moveTo(a, b); x.lineTo(cc, d); x.stroke(); };
      if (kind === 'diag') { line(0, N, N, 0); line(-N / 2, N / 2, N / 2, -N / 2); line(N / 2, N * 1.5, N * 1.5, N / 2); }
      else if (kind === 'back') { line(0, 0, N, N); line(-N / 2, N / 2, N / 2, N * 1.5); line(N / 2, -N / 2, N * 1.5, N / 2); }
      else if (kind === 'cross') { line(0, N, N, 0); line(0, 0, N, N); }
      else if (kind === 'horiz') line(0, N / 2, N, N / 2);
      else if (kind === 'vert') line(N / 2, 0, N / 2, N);
      else { x.beginPath(); x.arc(N / 2, N / 2, 3, 0, Math.PI * 2); x.fill(); }
      f = new FillPattern(Texture.from(c), 'repeat');
      this.fills.set(key, f);
    }
    return f;
  }

  get scene() { return this.opts.scene; }

  async init(canvas: HTMLCanvasElement) {
    const { w, h } = this.scene.page;
    this.app = new Application();
    // backing store at 0.75× page units keeps fill-rate reasonable on mid-range phones; CSS scales the canvas
    await this.app.init({ canvas, width: w, height: h, backgroundAlpha: 0, antialias: true, resolution: this.opts.resolution ?? 0.75, autoDensity: false, preference: ['webgl', 'canvas'] });
    if (this.destroyed) { try { this.app.destroy(false, { children: true }); } catch {} return; }
    this.app.stage.addChild(this.root);
    this.root.addChild(this.shadowLayer, this.layers.under, this.layers.over, this.layers.fx);
    this.offA11y = onA11yChange((p) => this.useProfile(p, true));
    if (!this.calm) this.shadowLayer.filters = [new BlurFilter({ strength: 7, quality: 2, resolution: 0.5 })];
    if (this.opts.pageImage) this.pageTexture = Texture.from(this.opts.pageImage as any);
    // notes are measured in the hand-drawn face: wait (briefly) for it, and measure again whenever a face arrives late,
    // so a note whose text never changes is not left cut to the width of a fallback font
    const fonts = Promise.all(['Kalam', 'Patrick Hand', ...(this.a11y.font === 'dyslexia' ? ['Lexend'] : this.a11y.font === 'legible' ? ['Atkinson Hyperlegible Next'] : [])].map((f) => document.fonts?.load(`32px "${f}"`).catch(() => null)));
    await this.loadAssets();
    await Promise.race([fonts, new Promise((r) => setTimeout(r, 1500))]);
    document.fonts?.addEventListener?.('loadingdone', this.remeasure);
    if (this.opts.maxFps) this.app.ticker.maxFPS = this.opts.maxFps;
    this.app.ticker.add(() => this.frame());
    if (this.opts.taps === false) {
      // Pixi's pointer checks run on a clock of their own (Ticker.system) every frame for as long as the page is open,
      // even while this lesson is paused: a lesson nobody taps lets that clock go
      EventsTicker.removeTickerListener();
    } else {
      this.app.stage.eventMode = 'static';
      this.app.stage.hitArea = new Rectangle(0, 0, w, h);
      this.app.stage.on('pointertap', (ev) => this.handleTap(ev.global.x, ev.global.y));
    }
  }

  private lineBubble: { node: Container; until: number } | null = null;
  /** Show a transient speech bubble next to an element while its line is spoken. */
  sayBubble(elementId: string | undefined, text: string, durationMs: number) {
    if (this.lineBubble) { this.lineBubble.node.destroy({ children: true }); this.lineBubble = null; }
    if (!text) return;
    const el = elementId ? this.scene.elements.find((e) => e.id === elementId) : undefined;
    const node = new Container();
    const t = new Text({ text, style: new TextStyle({ fontFamily: this.fontFor(SKETCH), fontSize: this.ts(30), fill: '#2d2d2d', wordWrap: true, wordWrapWidth: Math.min(this.scene.page.w * 0.55, 460), align: 'center', lineHeight: this.ts(36), ...this.textExtras(this.ts(30)) }) });
    t.resolution = 2; t.anchor.set(0.5);
    const pad = 18, w = t.width + pad * 2, h = t.height + pad * 1.4;
    const g = new Graphics().roundRect(-w / 2, -h / 2, w, h, 18).fill({ color: 0xffffff }).stroke({ color: 0x333333, width: this.sw(3) });
    node.addChild(g, t);
    let x = this.scene.page.w / 2, y = 120;
    const target = el ? this.nodes.get(el.id) : undefined;
    if (target) {
      const b = target.getBounds();
      x = Math.min(Math.max(b.x + b.width / 2, w / 2 + 10), this.scene.page.w - w / 2 - 10);
      y = b.y - h / 2 - 16; if (y < h / 2 + 10) y = b.y + b.height + h / 2 + 16;
      g.poly([-14, h / 2 - 2, 14, h / 2 - 2, 0, h / 2 + 22]).fill({ color: 0xffffff }).stroke({ color: 0x333333, width: 2 });
    }
    node.position.set(x, y); node.zIndex = 10000;
    this.layers.fx.addChild(node);
    this.lineBubble = { node, until: performance.now() + Math.max(2500, durationMs + 400) };
  }

  /** Map a tap in page coordinates to the topmost tappable element. */
  handleTap(x: number, y: number) {
    let hit: string | null = null;
    for (const [id, r] of this.hitAreas) if (r.contains(x, y)) hit = id;
    if (hit) { this.runtime.tap(hit); this.opts.onTap?.(hit); }
  }

  pendingAssets = 0;
  private async loadAssets() {
    this.pendingAssets = this.scene.assets.filter((a) => a.type === 'gen' && this.opts.assetUrls[a.id]).length;
    for (const a of this.scene.assets) {
      try {
        if (a.type === 'crop' && this.opts.pageImage) {
          // a cut-out of the printed page: the region is copied and its border colour (paper, sky, water) keyed out,
          // so the printed object lifts off the page without carrying a rectangle of background with it
          const [x0, y0, x1, y1] = a.box;
          const fx = Math.max(0, x0), fy = Math.max(0, y0), fw = Math.max(1, Math.min(this.scene.page.w, x1) - fx), fh = Math.max(1, Math.min(this.scene.page.h, y1) - fy);
          const img = this.opts.pageImage as HTMLImageElement | ImageBitmap;
          const iw = 'naturalWidth' in img ? img.naturalWidth : img.width, ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
          const sx = iw / this.scene.page.w, sy = ih / this.scene.page.h;
          const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(fw * sx)); c.height = Math.max(1, Math.round(fh * sy));
          c.getContext('2d')!.drawImage(img as CanvasImageSource, fx * sx, fy * sy, fw * sx, fh * sy, 0, 0, c.width, c.height);
          const keyed = keyCanvas(c, a.feather === 0 ? 0 : 1, !!a.tight);
          this.textures.set(a.id, keyed.texture);
          this.cropInfo.set(a.id, { box: [fx, fy, fx + fw, fy + fh], color: keyed.color });
        } else if (a.type === 'gen') {
          const url = this.opts.assetUrls[a.id];
          if (url) { try { this.textures.set(a.id, await loadKeyedTexture(url, a.transparent)); } finally { this.pendingAssets--; } }
        } else if (a.type === 'builtin') {
          this.textures.set(a.id, builtinTexture(this.app, a.name));
        }
      } catch (e) { console.warn('asset failed', a.id, e); }
    }
  }

  /** Swap in a generated asset that arrived after init. */
  async addAsset(id: string, url: string) {
    try {
      const a = this.scene.assets.find((x) => x.id === id);
      const tex = await loadKeyedTexture(url, a?.type === 'gen' ? a.transparent : false);
      this.textures.set(id, tex);
      for (const el of this.scene.elements) if (el.type === 'sprite' && el.asset === id) { const n = this.nodes.get(el.id); if (n) { n.destroy({ children: true }); this.nodes.delete(el.id); } }
    } catch (e) { console.warn('asset load failed', id, e); }
  }

  private frame() {
    if (this.destroyed) return;
    if (this.lessonPaused) { this.lastTime = performance.now() / 1000; return; }
    const now = performance.now() / 1000;
    const dt = this.lastTime ? Math.min(now - this.lastTime, 0.1) : 0;
    this.lastTime = now;
    const { stepIndex, clock } = this.runtime;
    if (stepIndex !== this.previousStep || clock < this.previousClock) {
      // SceneRuntime resets its clock on a seek, including a replay of the current step.
      // Keep earlier annotations intact when the next step simply builds on top.
      const added = this.scene.steps[stepIndex]?.show;
      for (const id of this.revealedAt.keys()) {
        if (stepIndex === this.previousStep + 1 && !added?.includes(id)) this.revealedAt.set(id, -Infinity);
        else this.revealedAt.delete(id);
      }
      if (stepIndex <= this.previousStep) this.focusAt.clear();
      this.previousStep = stepIndex;
    }
    // calm: nothing moves on its own. The clock only jumps: a new step (or something newly shown) goes straight to how
    // its animations end, and a step that plays its simulation shows where it ends
    // Let focus corners settle while we fetch the voice. The actual simulation, paths
    // and flow particles keep their opening positions until the explanation is ready.
    this.cueSeconds += dt;
    const visualDt = this.waitingForNarration ? 0 : dt;
    let tick = visualDt;
    if (this.calm) {
      tick = 0;
      if (this.runtime.stepIndex !== this.calmStep || this.calmSeen !== this.nodes.size) { this.calmStep = this.runtime.stepIndex; this.calmSeen = this.nodes.size; tick = 600; }
      if (this.runtime.playing) tick = 600;
    }
    this.runtime.tick(tick);
    this.previousClock = this.runtime.clock;
    const resolved = this.runtime.frame();
    const seen = new Set<string>();
    this.hitAreas.clear();
    for (let i = 0; i < resolved.length; i++) {
      const r = resolved[i]!;
      seen.add(r.el.id);
      let node = this.nodes.get(r.el.id);
      if (!node) { node = this.build(r.el); this.nodes.set(r.el.id, node); (r.el.layer === 'under' ? this.layers.under : this.layers.over).addChild(node); }
      node.zIndex = i;
      if (!this.revealedAt.has(r.el.id)) this.revealedAt.set(r.el.id, this.runtime.clock);
      const age = this.calm ? Infinity : this.runtime.clock - this.revealedAt.get(r.el.id)!;
      this.update(node, r, visualDt, age);
      if (this.opts.instructional && !this.calm && (r.el.type === 'label' || r.el.type === 'bubble')) {
        const enter = easeInOut(age - 0.07, 0.32);
        node.alpha *= enter;
        node.position.y += (1 - enter) * 8;
      }
      this.applyDepth(node, r, now);
      if (r.el.tap || this.scene.audio.lines.some((l) => l.el === r.el.id) || this.scene.interactions.some((it) => it.type === 'tap' && it.el === r.el.id)) {
        const b = node.getBounds();
        this.hitAreas.set(r.el.id, new Rectangle(b.x - 10, b.y - 10, b.width + 20, b.height + 20));
      }
    }
    for (const [id, node] of this.nodes) {
      node.visible = seen.has(id);
      const sh = this.shadows.get(id); if (sh) sh.visible = node.visible && sh.visible;
      if (!node.visible) { this.wasVisible.delete(id); this.appearAt.delete(id); this.revealedAt.delete(id); }
    }
    this.lift.x += (this.liftTarget.x - this.lift.x) * 0.2; this.lift.y += (this.liftTarget.y - this.lift.y) * 0.2;
    this.layers.under.sortableChildren = this.layers.over.sortableChildren = true;
    this.updateHighlights(now, dt);
    if (this.lineBubble && performance.now() > this.lineBubble.until) { this.lineBubble.node.destroy({ children: true }); this.lineBubble = null; }
    this.frames++; if (now - this.fpsT >= 1) { this.fps = Math.round(this.frames / (now - this.fpsT)); this.frames = 0; this.fpsT = now; }
  }

  private build(el: Element): Container {
    const c = new Container();
    c.label = el.id;
    switch (el.type) {
      case 'sprite': {
        const tex = this.textures.get(el.asset);
        const s = new Sprite(tex ?? Texture.WHITE);
        const asset = this.scene.assets.find((a) => a.id === el.asset);
        if (!tex) { if (asset?.type === 'gen') { s.tint = 0xdddddd; s.alpha = 0.35; } else s.visible = false; } // gen: soft placeholder until it arrives; anything else: nothing to show
        s.anchor.set(0.5);
        s.label = 'sprite';
        c.addChild(s);
        break;
      }
      case 'label': case 'bubble': { c.addChild(new Graphics(), this.makeText(el)); break; }
      case 'shape': case 'path': case 'plot': case 'timeline': { c.addChild(new Graphics()); if (el.type === 'plot' || el.type === 'timeline') c.addChild(new Container()); break; }
      case 'particles': { this.particles.set(el.id, { list: [], acc: 0 }); break; }
    }
    return c;
  }

  private makeText(el: Extract<Element, { type: 'label' | 'bubble' }>) {
    const size = this.ts(Math.max(30, el.size * 1.12)); // readable at phone size: nothing smaller than 30 page units
    const grow = size / Math.max(30, el.size * 1.12);   // larger text gets a wider line, so it wraps as it did
    const style = new TextStyle({
      fontFamily: this.fontFor(FONT[this.scene.style.font] ?? SKETCH), fontSize: size, fill: el.type === 'label' ? this.labelInk(el) : '#2d2d2d', fontWeight: el.type === 'label' && el.weight === 'bold' ? 'bold' : 'normal',
      wordWrap: true, wordWrapWidth: (el.type === 'label' ? (el.maxW ?? this.scene.page.w * 0.6) : Math.min(this.scene.page.w * 0.5, 420)) * Math.min(grow, 1.3), align: el.type === 'label' ? el.align : 'center', lineHeight: size * 1.25,
      ...this.textExtras(size),
    });
    const t = new Text({ text: '', style });
    t.label = 'text';
    t.resolution = 2;
    return t;
  }

  /** A label's text colour for this reader: remapped, and swapped for pencil or white when it would not read on its card. */
  private labelBg(el: Extract<Element, { type: 'label' }>): string { return el.bg && !/^(none|transparent)$/i.test(el.bg) ? this.col(el.bg) : '#ffffff'; }
  private labelInk(el: Extract<Element, { type: 'label' }>): string {
    const ink = this.col(el.color);
    if (this.a11y.colourVision === 'default' && !this.strong) return ink;
    const fg = parseColour(ink), bg = parseColour(this.labelBg(el));
    if (!fg || !bg) return ink;
    return contrastRatio(fg, bg) >= (this.strong ? 7 : 4.5) ? ink : formatColour(readableOn(bg));
  }

  private update(node: Container, r: ResolvedElement, dt: number, age: number) {
    const el = r.el;
    node.alpha = Math.max(0, Math.min(1, r.opacity));
    node.rotation = (r.rot * Math.PI) / 180;
    switch (el.type) {
      case 'sprite': {
        const s = node.getChildByLabel('sprite') as Sprite;
        const tex = this.textures.get(el.asset);
        if (tex && s.texture !== tex) { s.texture = tex; s.tint = 0xffffff; s.alpha = 1; s.visible = true; }
        // the box the model asked for; the picture is fitted inside it without distortion
        const w = r.w ?? s.texture.width, h = r.h ?? (r.w ? (r.w * s.texture.height) / Math.max(1, s.texture.width) : s.texture.height);
        const tw = Math.max(1, s.texture.width), th = Math.max(1, s.texture.height), fit = Math.min(w / tw, h / th);
        s.width = tw * fit * r.scale * (el.flip ? -1 : 1); s.height = th * fit * r.scale;
        if (el.tint) s.tint = this.col(el.tint);
        // a picture cannot be recoloured colour by colour: it is recoloured as a whole for the reader's colour vision
        const want = this.dalton ? [this.dalton] : [];
        if ((s.filters?.length ?? 0) !== want.length) s.filters = want;
        // liveliness: a sprite with no animation of its own still breathes a little
        let bobY = 0, bobR = 0;
        if (!el.anim.length && !this.calm && !this.opts.instructional) { const ph = hashId(el.id); const t = performance.now() / 1000; bobY = Math.sin(t * 1.4 + ph) * Math.min(10, h * 0.05); bobR = Math.sin(t * 0.9 + ph) * 0.02; }
        node.position.set(r.x + w / 2, r.y + h / 2 + bobY);
        node.rotation += bobR;
        // a cut-out that has moved away from where it was printed leaves a paper-coloured patch behind, so the
        // reader sees one object moving rather than a copy beside the original
        const info = this.cropInfo.get(el.asset);
        if (info) {
          const [bx0, by0, bx1, by1] = info.box, bw = bx1 - bx0, bh = by1 - by0;
          const away = Math.hypot(r.x + w / 2 - (bx0 + bw / 2), r.y + h / 2 + bobY - (by0 + bh / 2)) / Math.max(1, Math.max(bw, bh));
          const grown = (w * r.scale) / Math.max(1, bw);
          let cover = this.covers.get(el.asset);
          if (!cover) { cover = new Sprite(coverTexture(bw, bh, info.color)); cover.position.set(bx0, by0); cover.width = bw; cover.height = bh; cover.zIndex = -1; this.layers.under.addChild(cover); this.covers.set(el.asset, cover); }
          // only paper-like backgrounds get a patch: on an illustration a flat patch would look like a hole
          const paper = ((info.color >> 16) * 0.299 + ((info.color >> 8) & 255) * 0.587 + (info.color & 255) * 0.114) / 255 > 0.82;
          cover.visible = paper && (away > 0.12 || grown < 0.7);
          cover.alpha = Math.min(1, Math.max(0, (away - 0.12) / 0.15) + (grown < 0.7 ? 1 : 0));
        }
        // a character that began inside its figure and now flies out of it fades away instead of landing on the text
        const anchorBox = el.anchor ? this.scene.anchors[el.anchor] : undefined;
        if (anchorBox) {
          const [ax0, ay0, ax1, ay1] = anchorBox, cx = r.x + w / 2, cy = r.y + h / 2 + bobY;
          const outside = Math.max(ax0 - cx, cx - ax1, ay0 - cy, cy - ay1, 0);
          if (!this.startedInside.has(el.id)) this.startedInside.set(el.id, outside === 0);
          if (this.startedInside.get(el.id)) node.alpha *= 1 - Math.min(1, outside / (Math.max(w, h) * 0.6));
        }
        break;
      }
      case 'label': {
        const t = node.getChildByLabel('text') as Text;
        const text = renderTemplate(el.text, this.runtime.values());
        if (t.text !== text) t.text = text;
        const g = node.getChildAt(0) as Graphics;
        g.clear();
        { const pad = el.size * 0.45; const bg = el.bg && !/^(none|transparent)$/i.test(el.bg) ? this.col(el.bg) : PAPER; paperCard(g, -t.width / 2 - pad, -t.height / 2 - pad * 0.6, t.width + pad * 2, t.height + pad * 1.2, bg, hashId(el.id) * 10, this.sw(2.5)); }
        t.anchor.set(0.5, 0.5);
        t.scale.set(r.scale);
        // keep the whole label on the page
        const halfW = (t.width * r.scale) / 2 + el.size * 0.5, halfH = (t.height * r.scale) / 2 + el.size * 0.3;
        const cx = el.align === 'left' ? r.x + halfW - el.size * 0.5 : el.align === 'right' ? r.x - halfW + el.size * 0.5 : r.x;
        const px = Math.min(Math.max(cx, halfW), this.scene.page.w - halfW), py = Math.min(Math.max(r.y, halfH), this.scene.page.h - halfH);
        node.position.set(px, py);
        break;
      }
      case 'bubble': {
        const t = node.getChildByLabel('text') as Text;
        if (t.text !== el.text) t.text = el.text;
        const g = node.getChildAt(0) as Graphics;
        const pad = el.size * 0.6, w = t.width + pad * 2, h = t.height + pad * 1.4;
        g.clear();
        // a thought bubble is a cloud of puffs around the text (the layout reserves the same size for it)
        const puff = cloudPuff(t.height), cw = t.width + 8, ch = t.height + 4;
        const halfW = el.style === 'thought' ? cw / 2 + puff * 0.75 + 2.5 : w / 2, halfH = el.style === 'thought' ? ch / 2 + puff * 0.75 + 2.5 : h / 2;
        (node as any).__body = [halfW, halfH]; // its soft shadow follows the body, not the tail
        // the tail first, so the bubble's body covers its root: it leaves from the edge that faces the speaker and
        // points out at them, never across the text
        if (r.points === undefined && el.tail) {
          const scope = this.runtime.values();
          const an = el.anchor ? this.scene.anchors[el.anchor] : undefined; // the tail target is in the bubble's own frame
          let tx = (typeof el.tail[0] === 'number' ? el.tail[0] : compile(String(el.tail[0]))(scope)) + (an ? an[0] : 0) - r.x;
          let ty = (typeof el.tail[1] === 'number' ? el.tail[1] : compile(String(el.tail[1]))(scope)) + (an ? an[1] : 0) - r.y;
          const inside = Math.abs(tx) < halfW && Math.abs(ty) < halfH;
          if (Number.isFinite(tx) && Number.isFinite(ty) && !inside) {
            const len = Math.hypot(tx, ty), ux = tx / len, uy = ty / len;
            // where the line to the speaker leaves the bubble (box or ellipse), and a tail of modest length beyond it
            const tEdge = Math.min(Math.abs(ux) > 1e-6 ? halfW / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-6 ? halfH / Math.abs(uy) : Infinity);
            const reach = Math.min(len - tEdge, Math.max(28, h * 0.9));
            if (reach > 8) {
              const bx = ux * (tEdge - 10), by = uy * (tEdge - 10), px = -uy * 13, py = ux * 13;
              const ax = ux * (tEdge + reach), ay = uy * (tEdge + reach);
              if (el.style === 'thought') { for (const [k, rad] of [[0.3, 10], [0.62, 7], [0.92, 4.5]] as const) g.circle(ux * (tEdge + reach * k), uy * (tEdge + reach * k), rad).fill({ color: PAPER }).stroke({ color: PENCIL, width: 2.5 }); }
              else g.poly([bx + px, by + py, bx - px, by - py, ax, ay]).fill({ color: PAPER }).stroke({ color: PENCIL, width: 2.5 });
            }
          }
        }
        if (el.style === 'thought') cloud(g, cw, ch, puff, hashId(el.id));
        else if (el.style === 'caption') { paperCard(g, -w / 2, -h / 2, w, h, 0xfff9c4, hashId(el.id) * 10); }
        else { paperCard(g, -w / 2, -h / 2, w, h, PAPER, hashId(el.id) * 10, this.sw(el.style === 'shout' ? 3.5 : 2.5)); }
        t.anchor.set(0.5); t.style.fill = '#2d2d2d';
        node.position.set(Math.min(Math.max(r.x, halfW * r.scale + 8), this.scene.page.w - halfW * r.scale - 8), Math.min(Math.max(r.y, halfH * r.scale + 8), this.scene.page.h - halfH * r.scale - 8)); node.scale.set(r.scale);
        break;
      }
      case 'shape': this.drawShape(node.getChildAt(0) as Graphics, el, r, age); node.position.set(0, 0); break;
      case 'path': this.drawPath(node.getChildAt(0) as Graphics, el, r, age); break;
      case 'plot': this.drawPlot(node, el, r); break;
      case 'timeline': this.drawTimeline(node, el, r); break;
      case 'particles': this.updateParticles(node, el, r, dt); break;
    }
  }

  private drawShape(g: Graphics, el: Extract<Element, { type: 'shape' }>, r: ResolvedElement, age: number) {
    g.clear();
    const fillCol = this.col(el.fill);
    const fill = fillCol ? { color: fillCol } : undefined;
    const stroke = el.stroke ? { color: this.col(el.stroke), width: this.sw(Math.max(3.5, el.strokeW)) } : undefined;
    const w = (r.w ?? 100) * r.scale, h = (r.h ?? w) * r.scale;
    const drawArrow = this.opts.instructional && el.shape === 'arrow' && !el.anim.length
      && el.points?.every(([x, y]) => typeof x === 'number' && typeof y === 'number');
    const pts0 = drawArrow ? tracePath(r.points ?? [], easeInOut(age, 0.65)) : r.points ?? [];
    const open = el.shape === 'line' || el.shape === 'arrow';
    const lineColour = el.stroke ?? el.fill ?? '#e63946';
    const style = open ? this.lineStyle(lineColour) : 'solid';
    const pattern = this.patterns && fillCol && !open && fillAlpha(el.fill) >= 0.3 ? this.fillPattern(el.fill!) : null;
    // a quick sketch: the outline is traced twice, the second pass a touch off and lighter
    for (const pass of [0, 1]) {
    const dx = pass ? 1.6 : 0, dy = pass ? -1.2 : 0;
    const pts = pts0.map((p) => [p[0] + dx, p[1] + dy] as [number, number]);
    const rx = r.x + dx, ry = r.y + dy;
    const trace = () => {
      switch (el.shape) {
        case 'rect': roughRect(g, rx, ry, w, h, hashId(el.id) * 10 + pass); break;
        case 'circle': g.circle(rx + w / 2, ry + w / 2, w / 2); break;
        case 'ellipse': g.ellipse(rx + w / 2, ry + h / 2, w / 2, h / 2); break;
        case 'star': g.star(rx + w / 2, ry + w / 2, 5, w / 2, w / 4); break;
        case 'polygon': if (pts.length >= 3) g.poly(pts.flat()); break;
        case 'square': {
          // the square built on the segment P→Q, on the side away from `away` (default: to the left of the direction of travel)
          if (pts.length >= 2) {
            const p = pts[0]!, q = pts[1]!;
            let nx = q[1] - p[1], ny = -(q[0] - p[0]);
            if (r.away) { const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; if ((r.away[0] - mx) * nx + (r.away[1] - my) * ny > 0) { nx = -nx; ny = -ny; } }
            g.poly([p[0], p[1], q[0], q[1], q[0] + nx, q[1] + ny, p[0] + nx, p[1] + ny]);
          }
          break;
        }
        case 'line': case 'arrow': {
          if (pts.length >= 2) {
            polyline(g, pts, pass ? 'solid' : style, this.sw(Math.max(3.5, el.strokeW)));
            if (el.shape === 'arrow') {
              const [ax, ay] = pts[pts.length - 2]!, [bx, by] = pts[pts.length - 1]!;
              const ang = Math.atan2(by - ay, bx - ax), len = Math.max(10, el.strokeW * 4) * (drawArrow ? easeInOut(age, 0.3) : 1);
              g.moveTo(bx, by).lineTo(bx - len * Math.cos(ang - 0.5), by - len * Math.sin(ang - 0.5)).moveTo(bx, by).lineTo(bx - len * Math.cos(ang + 0.5), by - len * Math.sin(ang + 0.5));
            }
          }
          break;
        }
      }
    };
    if (pass === 1 && open && style !== 'solid') continue; // a patterned line is drawn once, so its gaps stay gaps
    trace();
    if (pass === 0 && fill && !open) g.fill(fill);
    if (pass === 0 && pattern) { trace(); g.fill(pattern); }
    if (pass === 0 && fill && fillAlpha(el.fill) >= 0.6 && !this.calm) {
      // light from the top left: a soft highlight makes a solid object read as round, a lit edge makes a block read as solid
      if (el.shape === 'circle' || el.shape === 'ellipse') { const cx = rx + w / 2, cy = ry + (el.shape === 'circle' ? w : h) / 2, rw = w / 2, rh = (el.shape === 'circle' ? w : h) / 2; g.ellipse(cx - rw * 0.32, cy - rh * 0.36, rw * 0.36, rh * 0.24).fill({ color: 0xffffff, alpha: 0.42 }); g.ellipse(cx + rw * 0.12, cy + rh * 0.18, rw * 0.78, rh * 0.7).fill({ color: 0x000000, alpha: 0.08 }); }
      else if ((el.shape === 'rect' || el.shape === 'square') && h > 18) { g.rect(rx + 4, ry + 3, Math.max(0, w - 8), Math.min(10, h * 0.18)).fill({ color: 0xffffff, alpha: 0.28 }); g.rect(rx + 4, ry + h - Math.min(10, h * 0.16) - 3, Math.max(0, w - 8), Math.min(10, h * 0.16)).fill({ color: 0x000000, alpha: 0.1 }); }
    }
    const sw = stroke ?? (open ? { color: this.col(el.fill ?? '#e63946'), width: this.sw(Math.max(3.5, el.strokeW)) } : (this.strong && fill ? { color: hexOf(this.ink.pencil), width: 3 } : undefined));
    if (sw) g.stroke({ ...sw, width: pass ? sw.width * 0.7 : sw.width, alpha: pass ? 0.4 : 1, cap: 'round', join: 'round' });
    }
    if (this.patterns && open && pts0.length >= 2) { const e = pts0[pts0.length - 1]!; const b = pts0[0]!; marker(g, this.markerOf(lineColour), (b[0] + e[0]) / 2, (b[1] + e[1]) / 2, this.sw(Math.max(3.5, el.strokeW)), this.col(lineColour)); }
    if (el.glow) { if (!(g as any).__glow) { (g as any).__glow = new BlurFilter({ strength: 6 }); g.filters = [(g as any).__glow]; } } else if (g.filters && (g.filters as any).length) g.filters = [];
  }

  private drawPath(g: Graphics, el: Extract<Element, { type: 'path' }>, r: ResolvedElement, age: number) {
    const pts = r.points ?? [];
    g.clear();
    if (pts.length < 2) return;
    const p = el.draw ? easeInOut(age, 1.5) : 1;
    const all = el.closed ? [...pts, pts[0]!] : pts;
    const shown = tracePath(all, p);
    if (shown.length < 2) return;
    const colour = this.col(el.stroke), width = this.sw(Math.max(3.5, el.strokeW));
    const style = this.lineStyle(el.stroke, el.dashed && this.patterns);
    polyline(g, shown, style, width);
    g.stroke({ color: colour, width, cap: 'round', join: 'round', alpha: 1 });
    if (style === 'solid') {
      polyline(g, shown.map(([x, y]) => [x + 1.5, y - 1.2] as [number, number]), 'solid', width);
      g.stroke({ color: colour, width: this.sw(Math.max(2.5, el.strokeW * 0.7)), cap: 'round', join: 'round', alpha: 0.4 });
    }
    if (this.patterns && shown.length >= 2 && p >= 1) { const mid = pointAlong(shown, 0.5); marker(g, this.markerOf(el.stroke), mid[0], mid[1], width, colour); }
    if (this.opts.instructional && p < 1) {
      const [x, y] = shown[shown.length - 1]!;
      const tip = this.sw(6) * Math.min(1, (1 - p) * 10);
      g.circle(x, y, tip * 1.9).fill({ color: colour, alpha: 0.16 });
      g.circle(x, y, tip).fill({ color: colour }).stroke({ color: PAPER, width: 2 });
    }
    if (el.dashed) g.alpha = 0.7;
  }

  private drawPlot(node: Container, el: Extract<Element, { type: 'plot' }>, r: ResolvedElement) {
    const g = node.getChildAt(0) as Graphics;
    const labels = node.getChildAt(1) as Container;
    const w = r.w ?? 400, h = r.h ?? 300;
    const [x0, x1] = el.xdomain;
    const scope = this.runtime.values();
    let fn: ((s: any) => number) | null = null;
    try { fn = compile(el.fn); } catch { return; }
    const N = 80; const ys: number[] = [];
    for (let i = 0; i <= N; i++) ys.push(fn({ ...scope, x: x0 + ((x1 - x0) * i) / N }));
    const finite = ys.filter((v) => Number.isFinite(v));
    const [y0, y1] = el.ydomain ?? [Math.min(0, ...finite), Math.max(...finite, 1e-6)];
    const sx = (x: number) => r.x + ((x - x0) / (x1 - x0)) * w;
    const sy = (y: number) => r.y + h - ((y - y0) / (y1 - y0 || 1)) * h;
    g.clear();
    g.roundRect(r.x - 8, r.y - 8, w + 16, h + 16, 10).fill({ color: 0xffffff, alpha: 0.85 }).stroke({ color: 0xcccccc, width: 1 });
    if (el.grid) { for (let i = 0; i <= 4; i++) { g.moveTo(r.x, r.y + (h * i) / 4).lineTo(r.x + w, r.y + (h * i) / 4); g.moveTo(r.x + (w * i) / 4, r.y).lineTo(r.x + (w * i) / 4, r.y + h); } g.stroke({ color: 0xdddddd, width: 1 }); }
    g.moveTo(r.x, sy(0)).lineTo(r.x + w, sy(0)).moveTo(sx(0), r.y).lineTo(sx(0), r.y + h).stroke({ color: 0x888888, width: 1.5 });
    let started = false;
    for (let i = 0; i <= N; i++) { const y = ys[i]!; if (!Number.isFinite(y)) { started = false; continue; } const X = sx(x0 + ((x1 - x0) * i) / N), Y = Math.max(r.y, Math.min(r.y + h, sy(y))); if (!started) { g.moveTo(X, Y); started = true; } else g.lineTo(X, Y); }
    g.stroke({ color: this.col(el.stroke), width: this.sw(4), cap: 'round', join: 'round' });
    if (r.marker !== undefined && Number.isFinite(r.marker)) { const my = fn({ ...scope, x: r.marker }); if (Number.isFinite(my)) { const mx = sx(r.marker), myy = Math.max(r.y, Math.min(r.y + h, sy(my))); if (this.patterns) marker(g, 'diamond', mx, myy, 6, hexOf(this.colN(0xe63946))); else g.circle(mx, myy, 9).fill({ color: this.colN(0xe63946) }).stroke({ color: 0xffffff, width: 3 }); } }
    if (labels.children.length === 0 && (el.xlabel || el.ylabel)) {
      const st = new TextStyle({ fontFamily: this.fontFor(FONT.sans!), fontSize: this.ts(18), fill: this.strong ? '#1a1a1a' : '#555', ...this.textExtras(this.ts(18)) });
      if (el.xlabel) { const t = new Text({ text: el.xlabel, style: st }); t.anchor.set(1, 0); t.position.set(r.x + w, r.y + h + 4); labels.addChild(t); }
      if (el.ylabel) { const t = new Text({ text: el.ylabel, style: st }); t.position.set(r.x + 4, r.y - 26); labels.addChild(t); }
    }
  }

  private drawTimeline(node: Container, el: Extract<Element, { type: 'timeline' }>, r: ResolvedElement) {
    const g = node.getChildAt(0) as Graphics;
    const labels = node.getChildAt(1) as Container;
    const w = r.w ?? 800, n = el.events.length;
    g.clear();
    const horiz = el.orient === 'h';
    const len = horiz ? w : (r.h ?? 600);
    if (horiz) g.moveTo(r.x, r.y).lineTo(r.x + len, r.y); else g.moveTo(r.x, r.y).lineTo(r.x, r.y + len);
    g.stroke({ color: this.col(el.color), width: this.sw(6), cap: 'round' });
    el.events.forEach((ev, i) => {
      const p = n === 1 ? 0.5 : i / (n - 1);
      const cx = horiz ? r.x + p * len : r.x, cy = horiz ? r.y : r.y + p * len;
      g.circle(cx, cy, 12).fill({ color: 0xffffff }).stroke({ color: this.col(el.color), width: this.sw(4) });
      if (labels.children.length < n * 2) {
        const at = new Text({ text: ev.at, style: new TextStyle({ fontFamily: this.fontFor(FONT.sans!), fontSize: this.ts(20), fontWeight: 'bold', fill: this.strong ? '#000000' : this.col(el.color) }) });
        const lb = new Text({ text: ev.label, style: new TextStyle({ fontFamily: this.fontFor(FONT.sans!), fontSize: this.ts(18), fill: '#222', ...this.textExtras(this.ts(18)), wordWrap: true, wordWrapWidth: horiz ? Math.max(90, len / n - 10) : 360, align: horiz ? 'center' : 'left' }) });
        if (horiz) { at.anchor.set(0.5, 1); at.position.set(cx, cy - 18); lb.anchor.set(0.5, 0); lb.position.set(cx, cy + 20); }
        else { at.anchor.set(0, 0.5); at.position.set(cx + 22, cy - 14); lb.anchor.set(0, 0); lb.position.set(cx + 22, cy + 2); }
        labels.addChild(at, lb);
      }
    });
  }

  private updateParticles(node: Container, el: Extract<Element, { type: 'particles' }>, r: ResolvedElement, dt: number) {
    const st = this.particles.get(el.id)!;
    const region: BoxT = el.region ?? [0, 0, this.scene.page.w, this.scene.page.h];
    const [x0, y0, x1, y1] = region;
    const speed = (r.speed ?? 1) * r.scale;
    const preset = el.preset;
    const color0 = el.color ? Number(`0x${el.color.replace('#', '')}`) || 0xffffff : undefined;
    const color = color0 === undefined ? undefined : this.colN(color0);
    const calm = this.calm;
    if (calm) dt = 0; // calm: a flow stands still along its line, weather hangs in the air
    // a particle element with a path is a flow along that printed line (current, heat, light, blood, water), whatever
    // its preset; weather presets keep falling through their region
    const flow = preset === 'electrons' || (!!el.path && el.path.length >= 2 && !['rain', 'snow', 'confetti', 'leaves'].includes(preset));
    // electrons with no path of their own run round the border of their region (a circuit's loop, roughly)
    let path = el.path ?? (preset === 'electrons' ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] as [number, number][] : undefined);
    // a path drawn in figure units (saved before the normaliser moved flows to page units): it fits the region's size
    // but lies outside the region, so it is moved onto the figure
    if (el.path && el.region) {
      const rw = x1 - x0, rh = y1 - y0;
      const inside = el.path.every(([x, y]) => x >= x0 - 4 && x <= x1 + 4 && y >= y0 - 4 && y <= y1 + 4);
      const figureUnits = el.path.every(([x, y]) => x >= -4 && x <= rw + 4 && y >= -4 && y <= rh + 4);
      if (!inside && figureUnits) path = el.path.map(([x, y]) => [x + x0, y + y0] as [number, number]);
    }
    // flows move at an even pace along the whole line (by length, not by segment), about 140 page units a second, with
    // one bead every 90 units or so: separate beads read as movement, a solid chain reads as a thick line
    let cum: number[] | null = null, total = 0;
    if (flow && path && path.length >= 2) { cum = [0]; for (let k = 1; k < path.length; k++) { total += Math.hypot(path[k]![0] - path[k - 1]![0], path[k]![1] - path[k - 1]![1]); cum.push(total); } }
    const beads = flow ? Math.max(6, Math.min(26, Math.round(total / 90) || 12)) : 0;
    st.acc += calm ? (st.list.length < (flow ? beads : 14) ? 1 : 0) : (r.rate ?? 40) * dt;
    while (st.acc >= 1 && st.list.length < (flow ? beads : calm ? 14 : 400)) {
      st.acc -= 1;
      const g = new Graphics();
      const size = (3 + Math.random() * 6) * 2.2;
      const p: Particle = { x: x0 + Math.random() * (x1 - x0), y: y0 + Math.random() * (y1 - y0), vx: 0, vy: 0, life: 0, max: 1.5 + Math.random() * 1.5, size, spin: (Math.random() - 0.5) * 4, g };
      if (flow) { p.pathT = st.list.length ? (st.list[st.list.length - 1]!.pathT ?? 0) + 1 / beads : Math.random(); p.max = 1e9; flowDot(g, preset, color ?? this.flowColour(preset), this.patterns ? this.markerOf(color0 ?? preset.length) : null); node.addChild(g); st.list.push(p); continue; }
      if (calm) p.max = 1e9;
      switch (preset) {
        case 'rain': p.y = y0 - 10; p.vy = 500 + Math.random() * 200; p.vx = -40; p.max = (y1 - y0) / p.vy + 0.2; g.rect(-2, -14, 4, 28).fill({ color: color ?? this.colN(0x5aa9ff), alpha: 0.85 }); break;
        case 'snow': p.y = y0 - 10; p.vy = 40 + Math.random() * 40; p.vx = 0; p.max = (y1 - y0) / p.vy; g.circle(0, 0, size * 0.6).fill({ color: color ?? 0xffffff, alpha: 0.9 }); break;
        case 'bubbles': p.y = y1; p.vy = -(40 + Math.random() * 60); p.max = (y1 - y0) / -p.vy; g.circle(0, 0, size).fill({ color: color ?? this.colN(0xbfe6ff), alpha: 0.35 }).stroke({ color: color ?? 0xffffff, width: 3, alpha: 0.95 }); break;
        case 'smoke': p.vy = -(30 + Math.random() * 30); p.vx = (Math.random() - 0.5) * 20; p.max = 3; g.circle(0, 0, size * 2).fill({ color: color ?? 0x999999, alpha: 0.25 }); break;
        case 'fire': p.vy = -(80 + Math.random() * 80); p.vx = (Math.random() - 0.5) * 30; p.max = 0.8; g.circle(0, 0, size).fill({ color: color ?? this.colN(Math.random() < 0.5 ? 0xff7b00 : 0xffd166), alpha: 0.9 }); break;
        case 'confetti': p.y = y0; p.vy = 120 + Math.random() * 120; p.vx = (Math.random() - 0.5) * 120; p.max = 3; g.rect(-size / 2, -size / 4, size, size / 2).fill({ color: color ?? this.colN([0xe63946, 0xffd166, 0x2a9d8f, 0x457b9d][Math.floor(Math.random() * 4)]!) }); break;
        case 'leaves': p.y = y0; p.vy = 50 + Math.random() * 40; p.vx = (Math.random() - 0.5) * 60; p.max = (y1 - y0) / p.vy; g.ellipse(0, 0, size, size * 0.5).fill({ color: color ?? this.colN(0x6a994e), alpha: 0.9 }); break;
        case 'stars': p.vx = 0; p.vy = 0; p.max = 1 + Math.random() * 2; g.star(0, 0, 5, size, size / 2).fill({ color: color ?? 0xfff3b0 }); break;
        case 'dust': p.vx = (Math.random() - 0.5) * 20; p.vy = (Math.random() - 0.5) * 20; p.max = 3; g.circle(0, 0, 3.5).fill({ color: color ?? 0xffffff, alpha: 0.75 }); break;
        case 'sparkle': default: p.vx = (Math.random() - 0.5) * 30; p.vy = -20 - Math.random() * 30; p.max = 1 + Math.random(); g.star(0, 0, 4, size, size / 3).fill({ color: color ?? 0xfff3b0, alpha: 0.95 }); break;
      }
      node.addChild(g); st.list.push(p);
    }
    for (let i = st.list.length - 1; i >= 0; i--) {
      const p = st.list[i]!;
      p.life += dt;
      if (flow && path && cum && total > 0) {
        p.pathT = ((p.pathT ?? 0) + (dt * 140 * Math.max(0.2, speed)) / total) % 1;
        const d = p.pathT * total; let k = 1; while (k < cum.length - 1 && cum[k]! < d) k++;
        const a = path[k - 1]!, b = path[k]!, segLen = Math.max(1e-6, cum[k]! - cum[k - 1]!), f = (d - cum[k - 1]!) / segLen;
        p.x = a[0] + (b[0] - a[0]) * f; p.y = a[1] + (b[1] - a[1]) * f;
      } else {
        p.x += p.vx * dt * speed; p.y += p.vy * dt * speed;
        if (preset === 'snow' || preset === 'leaves') p.x += Math.sin(p.life * 3 + p.size) * 30 * dt;
        if (preset === 'confetti') p.vy += 100 * dt;
      }
      const t = p.life / p.max;
      p.g.position.set(p.x, p.y); p.g.rotation += p.spin * dt;
      p.g.alpha = preset === 'rain' ? 0.7 : flow || calm ? 1 : t < 0.2 ? t / 0.2 : 1 - Math.max(0, (t - 0.6) / 0.4);
      if (preset === 'stars' && !calm) p.g.scale.set(0.6 + 0.4 * Math.sin(p.life * 6));
      if (p.life >= p.max || p.y > y1 + 20 || p.y < y0 - 40 || p.x < x0 - 30 || p.x > x1 + 30) { node.removeChild(p.g); p.g.destroy(); st.list.splice(i, 1); }
    }
  }

  private updateHighlights(now: number, dt: number) {
    const want = new Set<string>();
    const voice = this.opts.instructional && !this.calm ? this.opts.narrationClock?.() : null;
    const played = voice && voice.total > 0 ? Math.min(1, Math.max(0, voice.played / voice.total)) : null;
    for (const id of this.runtime.highlightedIds()) {
      const anchor = this.scene.anchors[id];
      const node = this.nodes.get(id);
      if (!anchor && !node?.visible) continue;
      // Measure the rendered shape even if the simulation has moved or rotated it.
      const bounds = anchor ? null : node!.getBounds();
      const [x0, y0, x1, y1] = anchor ?? [bounds!.x, bounds!.y, bounds!.maxX, bounds!.maxY];
      if (!(x1 > x0 && y1 > y0)) continue;
      want.add(id);
      let g = this.highlights.get(id);
      if (!g) { g = new Graphics(); this.layers.under.addChild(g); this.highlights.set(id, g); }
      g.visible = true;
      g.clear();
      if (!this.opts.instructional) {
        const pulse = this.calm ? 0.8 : 0.55 + 0.25 * Math.sin(now * 4);
        roughRect(g, x0 - 12, y0 - 12, x1 - x0 + 24, y1 - y0 + 24, anchor ? 3 : 5);
        g.stroke({ color: this.ink.marker, width: this.sw(6), alpha: this.strong ? 1 : pulse }).fill({ color: 0xfff9c4, alpha: 0.12 });
        continue;
      }
      if (!this.focusAt.has(id)) this.focusAt.set(id, this.cueSeconds);
      const enter = this.calm ? 1 : easeInOut(this.cueSeconds - this.focusAt.get(id)!, 0.38);
      const pad = 10 + 9 * (1 - enter);
      const left = Math.max(5, x0 - pad), top = Math.max(5, y0 - pad);
      const right = Math.min(this.scene.page.w - 5, x1 + pad), bottom = Math.min(this.scene.page.h - 5, y1 + pad);
      const w = right - left, h = bottom - top;
      if (w < 1 || h < 1) continue;
      // A quiet highlighter wash leaves the printed text readable. The four corners
      // settle on the exact region and stay still instead of flashing as the tutor talks.
      const stroke = this.strong ? this.ink.pencil : this.ink.marker;
      const arm = Math.min(30, w * 0.25, h * 0.3), radius = Math.min(10, arm * 0.7);
      g.alpha = 0.28 + 0.72 * enter;
      g.roundRect(left, top, w, h, radius).fill({ color: 0xffda55, alpha: this.strong ? 0 : 0.1 })
        .stroke({ color: stroke, alpha: this.strong ? 0.9 : 0.38, width: this.sw(2) });
      for (const x of [left, right]) for (const y of [top, bottom]) {
        const dx = x === left ? 1 : -1, dy = y === top ? 1 : -1;
        g.moveTo(x + dx * arm, y).lineTo(x + dx * radius, y)
          .quadraticCurveTo(x, y, x, y + dy * radius).lineTo(x, y + dy * arm);
      }
      g.stroke({ color: stroke, width: this.sw(5), cap: 'round', join: 'round' });
      // The underline follows the decoded narration, including pause and speed changes.
      // No estimated timing for live speech, silent playback or browser-only voices.
      if (played !== null && w >= 140 && want.size === 1) {
        const start = left + arm, end = start + (w - 2 * arm) * played;
        g.moveTo(start, bottom).lineTo(end, bottom).stroke({ color: stroke, width: this.sw(4), cap: 'round' });
        g.circle(end, bottom, this.sw(6)).fill({ color: stroke }).stroke({ color: PAPER, width: 2 });
      }
    }
    for (const [id, g] of this.highlights) if (!want.has(id) && g.visible) {
      this.focusAt.delete(id);
      g.alpha = !this.opts.instructional || this.calm ? 0 : Math.max(0, g.alpha - dt / 0.18);
      g.visible = g.alpha > 0;
      if (!g.visible) g.alpha = 1;
    }
  }

  /** Stop drawing (and the simulation clock) while the scene is off screen; resume() picks up where it left off. */
  pause() { if (!this.destroyed && this.app?.ticker.started) { this.app.ticker.stop(); this.schedule(false); } }
  resume() { if (!this.destroyed && this.app && !this.app.ticker.started) { this.app.ticker.start(); this.schedule(true); } }
  /** The renderer's own housekeeping (its texture clean-up) runs on Pixi's page-wide clock every frame for as long as
   *  the renderer lives, even while the lesson is paused: while paused it is taken off that clock, so a paused lesson
   *  asks the browser for no frames at all. */
  private scheduled = true;
  private schedule(on: boolean) {
    const s = (this.app?.renderer as unknown as { scheduler?: { _update: () => void } } | undefined)?.scheduler;
    if (!s || on === this.scheduled) return;
    this.scheduled = on;
    if (on) Ticker.system.add(s._update, s); else Ticker.system.remove(s._update, s);
  }
  get paused() { return !!this.app && !this.app.ticker.started; }

  /** The camera's view of the page (AR): page-unit shift per unit of height; null returns to the resting tilt. */
  setLift(v: [number, number] | null) {
    const lim = (x: number) => Math.max(-0.9, Math.min(0.9, x));
    if (v && Number.isFinite(v[0]) && Number.isFinite(v[1])) this.liftTarget = { x: lim(v[0]), y: lim(v[1]) };
    else this.liftTarget = { x: -0.05, y: -0.08 };
  }

  /** How high above the paper an element floats: notes and pictures most, solid objects a little; anything traced on the
   *  printed figure (lines, paths, flows, outlines, translucent overlays) stays on the paper so it keeps its registration. */
  private heightOf(el: Element): number {
    if (el.type === 'label' || el.type === 'bubble') return 44;
    if (el.type === 'sprite') return 30;
    if (el.type === 'shape' && el.fill && fillAlpha(el.fill) >= 0.6 && typeof el.opacity !== 'string' && (el.opacity ?? 1) >= 0.8) {
      // a solid object rests just above the paper: enough for a shadow, little enough to stay on its printed figure
      if (el.shape === 'circle' || el.shape === 'ellipse' || el.shape === 'star') return 10;
      if (el.shape === 'rect' || el.shape === 'square') { const w = typeof el.w === 'number' ? el.w : 0, h = typeof el.h === 'number' ? el.h : w; return w * h < this.scene.page.w * this.scene.page.h * 0.05 ? 8 : 0; }
    }
    return 0;
  }

  private applyDepth(node: Container, r: ResolvedElement, now: number) {
    if (this.opts.instructional) return;
    const hgt = this.heightOf(r.el);
    if (hgt <= 0 || this.calm) return;
    if (!this.wasVisible.has(r.el.id)) { this.wasVisible.add(r.el.id); this.appearAt.set(r.el.id, now); }
    const a = Math.min(1, (now - (this.appearAt.get(r.el.id) ?? now)) / 0.6);
    const e = 1 - Math.pow(1 - a, 3); // rises off the page as it appears
    if (r.el.type === 'sprite' || r.el.type === 'label' || r.el.type === 'bubble') {
      const base = r.el.type === 'bubble' ? r.scale : 1;
      if (a < 1) {
        // a pop-up book: the note or character stands up from the paper on its bottom edge, a touch past upright, then settles
        const c1 = 1.70158, sy = Math.max(0.06, 1 + (c1 + 1) * Math.pow(a - 1, 3) + c1 * Math.pow(a - 1, 2)), sx = 0.9 + 0.1 * e;
        node.scale.set(base * sx, base * sy);
        const b = node.getLocalBounds();
        node.position.y += (b.y + b.height) * base * (1 - sy);
      } else node.scale.set(base);
    }
    this.updateShadow(node, r, hgt * e); // on the paper, under where it stands
    node.position.x += this.lift.x * hgt * e; node.position.y += this.lift.y * hgt * e;
  }

  /** A soft shadow on the paper under a floating element: offset away from a light at the top left, softer when higher. */
  private updateShadow(node: Container, r: ResolvedElement, hgt: number) {
    const id = r.el.id;
    let sh = this.shadows.get(id);
    const ox = 3 + hgt * 0.12, oy = 4 + hgt * 0.2, alpha = Math.max(0.12, 0.34 - hgt * 0.003) * node.alpha;
    if (r.el.type === 'sprite') {
      const src = node.getChildByLabel('sprite') as Sprite | null;
      if (!src) return;
      if (!sh) { sh = new Sprite(src.texture); this.shadowLayer.addChild(sh); this.shadows.set(id, sh); }
      const s = sh as Sprite;
      if (s.texture !== src.texture) s.texture = src.texture;
      s.anchor.copyFrom(src.anchor); s.width = src.width * node.scale.x; s.height = src.height * node.scale.y; s.tint = 0x000000;
      s.position.set(node.position.x + ox, node.position.y + oy); s.rotation = node.rotation + src.rotation; s.alpha = alpha * (src.visible ? src.alpha : 0); s.visible = src.visible;
      return;
    }
    if (!sh) { sh = new Graphics(); this.shadowLayer.addChild(sh); this.shadows.set(id, sh); }
    const g = sh as Graphics;
    const body = (node as any).__body as [number, number] | undefined;
    const b = body ? { x: -body[0], y: -body[1], width: body[0] * 2, height: body[1] * 2 } : node.getLocalBounds();
    if (b.width <= 0 || b.height <= 0) { g.visible = false; return; }
    g.clear();
    const round = r.el.type === 'shape' && (r.el.shape === 'circle' || r.el.shape === 'ellipse' || r.el.shape === 'star');
    if (round) g.ellipse(b.x + b.width / 2, b.y + b.height / 2, b.width / 2, b.height / 2); else g.roundRect(b.x + 2, b.y + 2, b.width - 4, b.height - 4, 14);
    g.fill({ color: 0x000000 });
    g.position.set(node.position.x + ox, node.position.y + oy); g.scale.copyFrom(node.scale); g.rotation = node.rotation; g.alpha = alpha; g.visible = true;
  }

  private flowColour(preset: string): number | undefined { const c = FLOW_COLOURS[preset]; return c === undefined ? undefined : this.colN(c); }

  private remeasure = () => { for (const node of this.nodes.values()) (node.getChildByLabel('text') as Text | null)?.style.update(); };

  destroy() {
    this.destroyed = true;
    this.offA11y?.(); this.offA11y = null;
    document.fonts?.removeEventListener?.('loadingdone', this.remeasure);
    try { this.app?.destroy(false, { children: true }); } catch { /* already gone */ }
  }
}

/** One bead of a flow: bold enough to read across a room, with a soft halo; its look follows the preset. */
const FLOW_COLOURS: Record<string, number> = { electrons: 0x00c2ff, fire: 0xff7b00, bubbles: 0x4aa8ff, smoke: 0x8a8a8a, stars: 0xffc23d, sparkle: 0xffc23d, dust: 0x8a6d3b };
function flowDot(g: Graphics, preset: string, color: number | undefined, shape: MarkerShape | null = null) {
  const c = color ?? FLOW_COLOURS[preset] ?? 0xff4d4d;
  g.circle(0, 0, 17).fill({ color: c, alpha: 0.16 });
  if (shape && shape !== 'circle') { marker(g, shape, 0, 0, 5, hexOf(c)); return; } // with patterns on, each flow has its own bead shape
  if (preset === 'stars' || preset === 'sparkle') g.star(0, 0, 5, 12, 5).fill({ color: c }).stroke({ color: 0xffffff, width: 2.5 });
  else if (preset === 'bubbles') g.circle(0, 0, 9).fill({ color: c, alpha: 0.35 }).stroke({ color: c, width: 3 });
  else { g.circle(0, 0, 9).fill({ color: c }).stroke({ color: 0xffffff, width: 2.5 }); g.circle(-3, -3, 3).fill({ color: 0xffffff, alpha: 0.75 }); }
}

/** Lay out a line as solid, dashed, dotted or dash-dot (PixiJS draws only solid lines). Leaves the path to be stroked. */
function polyline(g: Graphics, pts: [number, number][], style: LineStyle, width: number) {
  if (pts.length < 2) return;
  if (style === 'solid') { g.moveTo(pts[0]![0], pts[0]![1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); return; }
  const w = Math.max(3, width);
  const pattern = style === 'dash' ? [w * 4, w * 2.2] : style === 'dot' ? [0.1, w * 2.2] : [w * 4, w * 1.8, 0.1, w * 1.8];
  let k = 0, left = pattern[0]!, on = true;
  for (let i = 1; i < pts.length; i++) {
    let [x0, y0] = pts[i - 1]!; const [x1, y1] = pts[i]!;
    if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) continue;
    let seg = Math.hypot(x1 - x0, y1 - y0);
    if (!Number.isFinite(seg) || seg <= 0) continue;
    const ux = (x1 - x0) / seg, uy = (y1 - y0) / seg;
    let guard = 0;
    while (seg > 0 && guard++ < 4000) {
      const step = Math.min(seg, left);
      if (!(step > 0)) break;
      if (on) g.moveTo(x0, y0).lineTo(x0 + ux * step, y0 + uy * step);
      x0 += ux * step; y0 += uy * step; seg -= step; left -= step;
      if (left <= 1e-6) { k = (k + 1) % pattern.length; left = pattern[k]!; on = k % 2 === 0; }
    }
  }
}
/** The point a fraction of the way along a line. */
function pointAlong(pts: [number, number][], f: number): [number, number] {
  let total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  let d = total * f;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1]!, b = pts[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d <= l) { const t = l ? d / l : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } d -= l; }
  return pts[pts.length - 1]!;
}
/** A marker of a given shape (patterns on): it says which line is which without colour. */
function marker(g: Graphics, shape: MarkerShape, x: number, y: number, width: number, colour: string) {
  const r = Math.max(9, width * 2.2);
  if (shape === 'circle') g.circle(x, y, r);
  else if (shape === 'square') g.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  else if (shape === 'triangle') g.poly([x, y - r * 1.1, x + r, y + r * 0.75, x - r, y + r * 0.75]);
  else if (shape === 'diamond') g.poly([x, y - r * 1.2, x + r, y, x, y + r * 1.2, x - r, y]);
  else g.rect(x - r * 1.2, y - r * 0.45, r * 2.4, r * 0.9);
  g.fill({ color: colour }).stroke({ color: 0xffffff, width: 3 });
  g.stroke({ color: PENCIL, width: 1.5, alpha: 0.9 });
}

/** How opaque a fill colour is: "#rrggbbaa", "#rgba", rgba()/hsla() and "transparent" carry their own alpha. */
function fillAlpha(fill: string | undefined): number {
  if (!fill) return 0;
  const f = fill.trim().toLowerCase();
  if (f === 'transparent' || f === 'none') return 0;
  let m = /^#([0-9a-f]{8})$/.exec(f); if (m) return parseInt(m[1]!.slice(6), 16) / 255;
  m = /^#([0-9a-f]{4})$/.exec(f); if (m) return parseInt(m[1]![3]! + m[1]![3]!, 16) / 255;
  m = /^(?:rgba|hsla)\(([^)]*)\)$/.exec(f); if (m) { const parts = m[1]!.split(/[\s,/]+/).filter(Boolean); const a = parts[3]; if (a !== undefined) return a.endsWith('%') ? Number(a.slice(0, -1)) / 100 : Number(a); }
  return 1;
}

/** The size of a thought cloud's puffs for a text block of this height (the layout uses the same rule). */
function cloudPuff(textH: number) { return Math.max(12, Math.min(22, textH * 0.2)); }

/** A thought bubble drawn as a cloud: puffs round a text box of w × h, one outline on the outside (a dark underlay a
 *  little larger than the paper puffs) and the hand-drawn offset shadow under it. */
function cloud(g: Graphics, w: number, h: number, puff: number, seed: number) {
  const iw = Math.max(10, w - puff * 0.8), ih = Math.max(10, h - puff * 0.8);
  const per = 2 * (iw + ih), n = Math.max(8, Math.round(per / (puff * 1.35)));
  const puffs: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    let d = (i / n) * per, x: number, y: number;
    if (d < iw) { x = -iw / 2 + d; y = -ih / 2; } else if ((d -= iw) < ih) { x = iw / 2; y = -ih / 2 + d; } else if ((d -= ih) < iw) { x = iw / 2 - d; y = ih / 2; } else { d -= iw; x = -iw / 2; y = ih / 2 - d; }
    puffs.push([x, y, puff * (0.88 + 0.27 * ((Math.sin(seed * 7.3 + i * 2.17) + 1) / 2))]);
  }
  const layer = (dx: number, dy: number, grow: number, color: number) => { for (const [x, y, r] of puffs) g.circle(x + dx, y + dy, r + grow); g.rect(-iw / 2 + dx - grow, -ih / 2 + dy - grow, iw + grow * 2, ih + grow * 2); g.fill({ color }); };
  layer(4, 4, 1.5, PENCIL); // shadow
  layer(0, 0, 2.5, PENCIL); // outline
  layer(0, 0, 0, PAPER);    // paper
}

function hashId(id: string) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1000; return h / 1000 * Math.PI * 2; }

/** Generated images arrive on a plain white background (no alpha from the image models); key the white out with a
 *  soft threshold so sprites sit on the page without a box. */
async function loadKeyedTexture(url: string, key: boolean): Promise<Texture> {
  if (!key) return Assets.load(url);
  const img = new Image(); img.crossOrigin = 'anonymous';
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('image load failed')); img.src = url; });
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0);
  return keyCanvas(c, 1).texture;
}

/** Key out the background of a canvas: flood from the edges over pixels close to the border's median colour. `strength` 0 = off. */
function keyCanvas(c: HTMLCanvasElement, strength: number, tight = false): { texture: Texture; color: number } {
  if (!strength || c.width < 4 || c.height < 4) return { texture: Texture.from(c), color: 0xffffff };
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const d = ctx.getImageData(0, 0, c.width, c.height); const p = d.data;
  // the background is whatever colour the border is (white, off-white, a flat tint); key it by distance from the
  // border's median colour, flooding from the edges so similar colours inside the subject stay opaque
  const w = c.width, h = c.height, seen = new Uint8Array(w * h), stack: number[] = [];
  const samples: number[][] = [];
  for (let x = 0; x < w; x += 3) { samples.push([p[x * 4]!, p[x * 4 + 1]!, p[x * 4 + 2]!], [p[((h - 1) * w + x) * 4]!, p[((h - 1) * w + x) * 4 + 1]!, p[((h - 1) * w + x) * 4 + 2]!]); }
  for (let y = 0; y < h; y += 3) { samples.push([p[(y * w) * 4]!, p[(y * w) * 4 + 1]!, p[(y * w) * 4 + 2]!], [p[(y * w + w - 1) * 4]!, p[(y * w + w - 1) * 4 + 1]!, p[(y * w + w - 1) * 4 + 2]!]); }
  const med = (k: number) => samples.map((s) => s[k]!).sort((a, b) => a - b)[Math.floor(samples.length / 2)]!;
  const bg = [med(0), med(1), med(2)];
  const TOL = 34;
  const near = (i: number, c: number[]) => Math.abs(p[i * 4]! - c[0]!) < TOL && Math.abs(p[i * 4 + 1]! - c[1]!) < TOL && Math.abs(p[i * 4 + 2]! - c[2]!) < TOL;
  // flood from every border pixel with that pixel's own colour as the reference, so a cut-out that spans sky and
  // sea loses both; the subject survives because its colours differ from whatever surrounds it
  const seeds: number[] = [];
  for (let x = 0; x < w; x++) { seeds.push(x, (h - 1) * w + x); } for (let y = 0; y < h; y++) { seeds.push(y * w, y * w + w - 1); }
  for (const s0 of seeds) {
    if (seen[s0]) continue;
    const ref = [p[s0 * 4]!, p[s0 * 4 + 1]!, p[s0 * 4 + 2]!];
    if (!near(s0, bg) && Math.max(Math.abs(ref[0]! - bg[0]!), Math.abs(ref[1]! - bg[1]!), Math.abs(ref[2]! - bg[2]!)) < 12) continue; // same as the median: handled by the main flood below
    stack.push(s0);
    while (stack.length) { const i = stack.pop()!; if (seen[i] || !near(i, ref)) continue; seen[i] = 1; const x = i % w, y = (i / w) | 0; if (x > 0) stack.push(i - 1); if (x < w - 1) stack.push(i + 1); if (y > 0) stack.push(i - w); if (y < h - 1) stack.push(i + w); }
  }
  for (let i = 0; i < w * h; i++) {
    if (seen[i]) { p[i * 4 + 3] = 0; continue; }
    // soften the edge: pixels next to background get partial alpha based on brightness
    const x = i % w, y = (i / w) | 0;
    const nb = (x > 0 && seen[i - 1]) || (x < w - 1 && seen[i + 1]) || (y > 0 && seen[i - w]) || (y < h - 1 && seen[i + w]);
    if (nb) { const dist = Math.max(Math.abs(p[i * 4]! - bg[0]!), Math.abs(p[i * 4 + 1]! - bg[1]!), Math.abs(p[i * 4 + 2]! - bg[2]!)); p[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0.35, dist / 80))); }
  }
  if (tight) {
    // keep the main drawing only: the largest opaque component, plus whatever overlaps its neighbourhood (an eye, a beak,
    // a dropped piece of cheese); stray print such as a caption beside the character is cleared
    const comp = new Int32Array(w * h).fill(-1);
    const boxes: { n: number; x0: number; y0: number; x1: number; y1: number }[] = [];
    const q: number[] = [];
    for (let s0 = 0; s0 < w * h; s0++) {
      if (comp[s0] !== -1 || p[s0 * 4 + 3]! <= 8) continue;
      const k = boxes.length; boxes.push({ n: 0, x0: w, y0: h, x1: -1, y1: -1 }); q.push(s0); comp[s0] = k;
      while (q.length) { const i = q.pop()!; const b = boxes[k]!; const x = i % w, y = (i / w) | 0; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && comp[j] === -1 && p[j * 4 + 3]! > 8) { comp[j] = k; q.push(j); } }
    }
    if (boxes.length > 1) {
      const main = boxes.reduce((a, b) => (b.n > a.n ? b : a));
      const mx = (main.x1 - main.x0) * 0.1 + 4, my = (main.y1 - main.y0) * 0.1 + 4;
      // small pieces entirely below the drawing are a caption, not part of the character
      const keep = boxes.map((b) => b === main || (b.x0 < main.x1 + mx && b.x1 > main.x0 - mx && b.y0 < main.y1 + my && b.y1 > main.y0 - my && !(b.n < main.n * 0.05 && b.y0 >= main.y1 - 2)));
      for (let i = 0; i < w * h; i++) if (comp[i]! >= 0 && keep[comp[i]!] !== true) p[i * 4 + 3] = 0;
    }
  }
  ctx.putImageData(d, 0, 0);
  // trim the transparent margins so the drawing fills the box the scene gives it
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < w * h; i++) if (p[i * 4 + 3]! > 8) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const color = (bg[0]! << 16) | (bg[1]! << 8) | bg[2]!;
  if (x1 < 0) return { texture: Texture.from(c), color };
  const pad = 2, tx = Math.max(0, x0 - pad), ty = Math.max(0, y0 - pad), tw = Math.min(w, x1 + pad + 1) - tx, th = Math.min(h, y1 + pad + 1) - ty;
  if (tw < w * 0.92 || th < h * 0.92) {
    const t = document.createElement('canvas'); t.width = tw; t.height = th;
    t.getContext('2d')!.drawImage(c, tx, ty, tw, th, 0, 0, tw, th);
    return { texture: Texture.from(t), color };
  }
  return { texture: Texture.from(c), color };
}

/** A paper-coloured patch with soft edges, sized like the cut-out it hides. */
function coverTexture(w: number, h: number, color: number): Texture {
  const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h));
  const ctx = c.getContext('2d')!;
  const hex = `#${color.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = hex; ctx.fillRect(0, 0, c.width, c.height);
  // feather the edge: erase a soft frame so the patch blends into the surrounding print
  const f = Math.max(2, Math.round(Math.min(c.width, c.height) * 0.08));
  ctx.globalCompositeOperation = 'destination-in';
  const g = ctx.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(f / c.height, 'rgba(0,0,0,1)'); g.addColorStop(1 - f / c.height, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
  const g2 = ctx.createLinearGradient(0, 0, c.width, 0); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(f / c.width, 'rgba(0,0,0,1)'); g2.addColorStop(1 - f / c.width, 'rgba(0,0,0,1)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2; ctx.fillRect(0, 0, c.width, c.height);
  return Texture.from(c);
}

/** Simple procedural textures for builtin assets so a missing library never breaks a scene. */
function builtinTexture(app: Application, name: string): Texture {
  const g = new Graphics();
  switch (name) {
    case 'tree': g.rect(-8, 0, 16, 40).fill(0x8d5a2b).circle(0, -10, 34).fill(0x3a7d44); break;
    case 'sun': g.circle(0, 0, 30).fill(0xffd166); for (let i = 0; i < 8; i++) g.moveTo(Math.cos(i * Math.PI / 4) * 38, Math.sin(i * Math.PI / 4) * 38).lineTo(Math.cos(i * Math.PI / 4) * 52, Math.sin(i * Math.PI / 4) * 52).stroke({ color: 0xffd166, width: 5 }); break;
    case 'cloud': g.circle(-20, 0, 18).circle(0, -10, 24).circle(22, 2, 18).rect(-24, 0, 48, 18).fill(0xffffff); break;
    case 'drop': g.moveTo(0, -24).quadraticCurveTo(22, 10, 0, 22).quadraticCurveTo(-22, 10, 0, -24).fill(0x4cc9f0); break;
    case 'ball': g.circle(0, 0, 28).fill(0xe63946); break;
    case 'arrow-up': g.poly([0, -30, 20, 0, 8, 0, 8, 30, -8, 30, -8, 0, -20, 0]).fill(0x2a9d8f); break;
    case 'heart': g.moveTo(0, 20).bezierCurveTo(-40, -10, -10, -40, 0, -18).bezierCurveTo(10, -40, 40, -10, 0, 20).fill(0xe63946); break;
    default: g.roundRect(-30, -30, 60, 60, 12).fill(0x457b9d); break;
  }
  return app.renderer.generateTexture({ target: g, resolution: 2 });
}
