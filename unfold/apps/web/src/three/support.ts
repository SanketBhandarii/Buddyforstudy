// Can this device show 3D, and how much of it? No three.js in this file: a screen asks these questions before it
// decides to load the 3D code at all.
//
// Three steps: 'full' (everything), 'light' (fewer pixels, smaller pictures, no extras) and 'plain' (no 3D: the screen
// shows its plain version). A device starts on the step its hardware suggests. When frames really take too long
// (FrameGovernor) it goes from 'full' to 'light' by itself, and that is remembered for the next visit. It never goes to
// 'plain' by itself because frames are slow: 'plain' is for a device that cannot draw 3D at all. A reader who was
// looking at the 3D library must not find it replaced by the plain one; they are told it is slow and they decide.

export type Tier = 'full' | 'light' | 'plain';
export type GlSupport = { ok: boolean; software: boolean; renderer: string; maxTexture: number };

let probed: GlSupport | null = null;
/** Is WebGL 2 here, and is it a real graphics chip? Asked once; the test canvas is thrown away. */
export function glSupport(): GlSupport {
  if (probed) return probed;
  probed = { ok: false, software: false, renderer: '', maxTexture: 0 };
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
      probed = { ok: true, renderer, software: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer), maxTexture: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0 };
      gl.getExtension('WEBGL_lose_context')?.loseContext(); // give the context back at once
    }
  } catch { /* no WebGL: plain */ }
  return probed;
}

// The key was 'lb.3d.tier'. What was kept under it is not read any more: it was written by a watch that took 30 frames
// a second for a weak device, and it put devices on the plain version for good.
const TIER_KEY = 'lb.3d.step';
/** a step down is trusted for this long, then the device gets another try on its own step (it may have been busy) */
const REMEMBER_MS = 7 * 24 * 3600 * 1000;
const ORDER: Tier[] = ['plain', 'light', 'full'];
const lower = (a: Tier, b: Tier): Tier => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);

/** `?3d=full|light|plain` in the address picks a step by hand (for testing and for proof screenshots). */
export function forcedTier(): Tier | null {
  try { const t = new URLSearchParams(location.search).get('3d'); return t === 'full' || t === 'light' || t === 'plain' ? t : null; } catch { return null; }
}
/** The step this device stepped down to on a recent visit. Only ever 'light': slow frames never put a device on the
 *  plain version (that is for a device that cannot draw 3D at all, and it is found out anew on every visit). */
export function rememberedTier(now = Date.now()): Tier | null {
  try {
    const kept = JSON.parse(localStorage.getItem(TIER_KEY) ?? 'null') as { t?: string; at?: number } | null;
    return kept?.t === 'light' && typeof kept.at === 'number' && now - kept.at < REMEMBER_MS ? 'light' : null;
  } catch { return null; }
}
export function rememberTier(t: 'light' | null, now = Date.now()) {
  try { if (t) localStorage.setItem(TIER_KEY, JSON.stringify({ t, at: now })); else localStorage.removeItem(TIER_KEY); } catch { /* private mode: it lasts for this visit */ }
}

/** The step this device starts on. */
export function detectTier(): Tier {
  const forced = forcedTier();
  if (forced) return forced;
  const gl = glSupport();
  if (!gl.ok || gl.software || gl.maxTexture < 2048) return 'plain';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const touch = matchMedia('(pointer: coarse)').matches;
  let tier: Tier = 'full';
  // small memory, few cores on a phone, or a reader who asked to save data: start light
  if ((nav.deviceMemory ?? 8) <= 3 || (touch && (nav.hardwareConcurrency ?? 8) <= 4) || nav.connection?.saveData) tier = 'light';
  const before = rememberedTier();
  return before ? lower(tier, before) : tier;
}

/** Most device pixels per CSS pixel worth drawing on each step: more costs frames and shows nothing new. */
export const pixelRatioCap = (tier: Tier) => (tier === 'full' ? 2 : 1.5);

/** Does this reader want things to stay still? (the app's calm setting, or the system's) */
export function prefersStill(): boolean {
  return document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Watches how long frames take while something moves, and says when the device really cannot keep up.
 *  Feed it every animated frame.
 *
 *  Slow means: the middle frame time of a window of frames is over `budgetMs`, `runs` windows in a row. With the
 *  defaults that is fewer than 22 frames a second for about eight seconds of movement.
 *   - 30 frames a second is not slow. A phone that saves battery, and some screens, never draw more (33 ms a frame),
 *     and the 3D runs well on them.
 *   - The middle frame time is used, not the average: a few long frames while pictures arrive or memory is tidied do
 *     not make a device slow.
 *   - The first seconds are not counted (start-up work), nor the first frames after a pause, nor a frame after the
 *     tab was away. */
export class FrameGovernor {
  private times: number[] = []; private skip = 8; private slowRuns = 0; private born: number | null = null;
  constructor(private onSlow: () => void, private budgetMs = 45, private window = 60, private runs = 3, private warmupMs = 4000, private clock: () => number = () => performance.now()) {}
  /** Something starts moving after a pause: the next few frames are not counted. */
  rest() { this.skip = 6; } // what was measured so far is kept: a library is moved in short bursts
  frame(dtMs: number) {
    const now = this.clock();
    this.born ??= now;
    if (now - this.born < this.warmupMs) return;
    if (this.skip > 0) { this.skip--; return; }
    if (dtMs > 250) return; // the tab was away
    this.times.push(dtMs);
    if (this.times.length < this.window) return;
    const middle = this.times.sort((a, b) => a - b)[this.times.length >> 1]!;
    this.times = [];
    if (middle > this.budgetMs) { if (++this.slowRuns >= this.runs) { this.slowRuns = 0; this.onSlow(); } } else this.slowRuns = 0;
  }
}
