// The product's colours and fonts, read from the CSS variables of index.css at run time. A 3D scene that takes its
// colours from here follows the reader's settings (colour vision, high contrast, the clear fonts) like every other
// screen. No three.js in this file: colours are CSS strings and plain [r, g, b] numbers from 0 to 1.

export type Rgb = [number, number, number];
export type Theme = {
  paper: string; paperDeep: string; pencil: string; pencilSoft: string; pencilFaint: string;
  marker: string; markerSoft: string; markerDeep: string; markerWash: string;
  pen: string; penSoft: string; penWash: string; postit: string; white: string; warn: string;
  fontHead: string; fontBody: string;
  highContrast: boolean;
  /** changes whenever any value above changes: use it as a cache key for anything drawn with the theme */
  key: string;
};

const VARS: Record<Exclude<keyof Theme, 'highContrast' | 'key'>, string> = {
  paper: '--paper', paperDeep: '--paper-deep', pencil: '--pencil', pencilSoft: '--pencil-soft', pencilFaint: '--pencil-faint',
  marker: '--marker', markerSoft: '--marker-soft', markerDeep: '--marker-deep', markerWash: '--marker-wash',
  pen: '--pen', penSoft: '--pen-soft', penWash: '--pen-wash', postit: '--postit', white: '--white', warn: '--warn',
  fontHead: '--font-head', fontBody: '--font-body',
};
const FALLBACK: Record<string, string> = {
  paper: '#fdfbf7', paperDeep: '#e5e0d8', pencil: '#2d2d2d', pencilSoft: 'rgba(45,45,45,0.72)', pencilFaint: 'rgba(45,45,45,0.4)',
  marker: '#ff4d4d', markerSoft: '#ff7373', markerDeep: '#c62828', markerWash: '#ffe1e1', pen: '#2d5da1', penSoft: '#4b78bd', penWash: '#dbe7f7',
  postit: '#fff9c4', white: '#ffffff', warn: '#b97924', fontHead: '"Kalam", system-ui, sans-serif', fontBody: '"Patrick Hand", system-ui, sans-serif',
};

export function readTheme(): Theme {
  const root = document.documentElement, cs = getComputedStyle(root);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(VARS)) out[k] = cs.getPropertyValue(v).trim() || FALLBACK[k];
  out.highContrast = root.dataset.contrast === 'high';
  out.key = Object.values(out).join('|');
  return out as Theme;
}

/** Calls back when the reader's settings change the colours or the fonts (the attributes lib/a11y.ts writes on <html>). */
export function onThemeChange(fn: (t: Theme) => void): () => void {
  let last = readTheme().key, pending = 0;
  const check = () => { pending = 0; const t = readTheme(); if (t.key !== last) { last = t.key; fn(t); } };
  const mo = new MutationObserver(() => { if (!pending) pending = requestAnimationFrame(check); });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-cvd', 'data-contrast', 'data-font', 'data-patterns', 'class', 'style'] });
  return () => { mo.disconnect(); if (pending) cancelAnimationFrame(pending); };
}

// ---- colour arithmetic. Any CSS colour is understood (hex, rgb(), rgba(), color-mix(), names): a canvas reads it.

let probe: CanvasRenderingContext2D | null = null;
const seen = new Map<string, [number, number, number, number]>();
/** A CSS colour as [r, g, b, a], each from 0 to 1. */
export function rgba(css: string): [number, number, number, number] {
  let v = seen.get(css);
  if (v) return v;
  if (!probe) { const c = document.createElement('canvas'); c.width = c.height = 1; probe = c.getContext('2d', { willReadFrequently: true }); }
  if (!probe) return [0, 0, 0, 1];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = '#000'; probe.fillStyle = css; // an unknown colour leaves black
  probe.fillRect(0, 0, 1, 1);
  const d = probe.getImageData(0, 0, 1, 1).data; // read back as plain (not alpha-multiplied) values
  v = [d[0]! / 255, d[1]! / 255, d[2]! / 255, d[3]! / 255];
  if (seen.size > 400) seen.clear();
  seen.set(css, v);
  return v;
}
/** A CSS colour as opaque [r, g, b]: a see-through colour is laid over `over` first (the paper, by default). */
export function rgb(css: string, over = '#fdfbf7'): Rgb {
  const [r, g, b, a] = rgba(css);
  if (a >= 0.999) return [r, g, b];
  const [R, G, B] = rgba(over);
  return [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
}
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const cssOf = (c: Rgb, alpha = 1) => `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${alpha})`;
/** `t` of colour `b` mixed into colour `a`, as a CSS colour. */
export const mixCss = (a: string, b: string, t: number, alpha = 1) => cssOf(mixRgb(rgb(a), rgb(b), t), alpha);
/** How light a colour looks, from 0 (black) to 1 (white). */
export function luminance(c: Rgb): number {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}
/** The contrast ratio of two colours (1 to 21), as WCAG counts it. */
export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
/** How colourful a colour is, from 0 (grey) to 1. */
export function chroma(c: Rgb): number { return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]); }

/** The hue of a colour in degrees (0 red, 60 yellow, 120 green). */
export function hue(c: Rgb): number {
  const max = Math.max(c[0], c[1], c[2]), min = Math.min(c[0], c[1], c[2]), d = max - min || 1;
  const h = max === c[0] ? ((c[1] - c[2]) / d) % 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
  return (h * 60 + 360) % 360;
}
/** The warm earth colour of the theme, for wood: its amber (--warn) when that is warm, else its marker when that is
 *  warm (one colour-vision theme turns the marker orange), else pencil on paper (the theme has no warm colour to
 *  give, as with no colour vision at all). */
export function earthOf(t: Theme): Rgb {
  for (const css of [t.warn, t.marker]) {
    const c = rgb(css), h = hue(c);
    if (chroma(c) > 0.3 && h >= 18 && h <= 48) return c;
  }
  return mixRgb(rgb(t.paperDeep), rgb(t.pencil), 0.45);
}
