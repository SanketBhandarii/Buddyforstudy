// Colour maths for accessibility. Three jobs:
//   1. show how colours look to a reader with a colour-vision difference (simulation matrices, also as the values of
//      an SVG <feColorMatrix>),
//   2. move the colours of a scene to ones that reader can tell apart (a colour-blind-safe palette), and
//   3. measure contrast the way WCAG does.
// Pure TypeScript with no DOM, so the renderer, the homepage and the tests share it. Nothing here changes a lesson:
// a scene keeps the colours it was made with, and the reader's device swaps them when it draws.
import type { ColourVision } from './library.js';

export type Rgb = { r: number; g: number; b: number; a: number };   // r, g, b: 0..255; a: 0..1
export type CvdType = Exclude<ColourVision, 'default'>;
type Vec3 = [number, number, number];

// ---- reading and writing colours

// the CSS names a scene is likely to use; anything else is left as it is
const NAMES: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500',
  purple: '#800080', pink: '#ffc0cb', brown: '#a52a2a', gray: '#808080', grey: '#808080', cyan: '#00ffff', aqua: '#00ffff',
  magenta: '#ff00ff', fuchsia: '#ff00ff', teal: '#008080', navy: '#000080', gold: '#ffd700', lime: '#00ff00', maroon: '#800000',
  olive: '#808000', silver: '#c0c0c0', crimson: '#dc143c', tomato: '#ff6347', coral: '#ff7f50', salmon: '#fa8072',
  orangered: '#ff4500', darkred: '#8b0000', darkgreen: '#006400', darkblue: '#00008b', royalblue: '#4169e1',
  steelblue: '#4682b4', skyblue: '#87ceeb', lightblue: '#add8e6', dodgerblue: '#1e90ff', forestgreen: '#228b22',
  seagreen: '#2e8b57', limegreen: '#32cd32', indigo: '#4b0082', violet: '#ee82ee', khaki: '#f0e68c', tan: '#d2b48c',
  chocolate: '#d2691e', sienna: '#a0522d', firebrick: '#b22222', hotpink: '#ff69b4', deeppink: '#ff1493',
  turquoise: '#40e0d0', lightgreen: '#90ee90', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', darkgray: '#a9a9a9',
  darkgrey: '#a9a9a9', dimgray: '#696969', dimgrey: '#696969', beige: '#f5f5dc', ivory: '#fffff0', lavender: '#e6e6fa',
  darkorange: '#ff8c00', lightyellow: '#ffffe0', slategray: '#708090', slategrey: '#708090',
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const byte = (v: number) => clamp(Math.round(v), 0, 255);

/** Read a CSS colour: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba(), hsl(), hsla(), a common name, or 0xRRGGBB as a
 *  number. Returns null for anything else ("none", "transparent", a gradient), so the caller can leave it alone. */
export function parseColour(input: string | number | undefined | null): Rgb | null {
  if (typeof input === 'number') return Number.isFinite(input) ? { r: (input >> 16) & 255, g: (input >> 8) & 255, b: input & 255, a: 1 } : null;
  if (typeof input !== 'string') return null;
  const s = input.trim().toLowerCase();
  if (NAMES[s]) return parseColour(NAMES[s]);
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    const h = m[1]!;
    if (h.length === 3 || h.length === 4) {
      const [r, g, b, a] = [...h].map((c) => parseInt(c + c, 16));
      return { r: r!, g: g!, b: b!, a: a === undefined ? 1 : a / 255 };
    }
    if (h.length === 6 || h.length === 8) return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    return null;
  }
  m = /^(rgb|hsl)a?\(([^)]*)\)$/.exec(s);
  if (m) {
    const parts = m[2]!.split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const num = (p: string, scale: number) => (p.endsWith('%') ? (Number(p.slice(0, -1)) / 100) * scale : Number(p));
    const a = parts[3] === undefined ? 1 : clamp(num(parts[3], 1), 0, 1);
    if (m[1] === 'rgb') {
      const [r, g, b] = [num(parts[0]!, 255), num(parts[1]!, 255), num(parts[2]!, 255)];
      return [r, g, b, a].every(Number.isFinite) ? { r: byte(r), g: byte(g), b: byte(b), a } : null;
    }
    const h = ((Number(parts[0]!.replace(/deg$/, '')) % 360) + 360) % 360, sat = clamp(num(parts[1]!, 1), 0, 1), l = clamp(num(parts[2]!, 1), 0, 1);
    if (![h, sat, l, a].every(Number.isFinite)) return null;
    const k = (n: number) => (n + h / 30) % 12, f = (n: number) => l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return { r: byte(f(0) * 255), g: byte(f(8) * 255), b: byte(f(4) * 255), a };
  }
  return null;
}

const hex2 = (v: number) => byte(v).toString(16).padStart(2, '0');
/** "#rrggbb", or "#rrggbbaa" when the colour is not opaque. */
export function formatColour(c: Rgb): string {
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${c.a < 0.999 ? hex2(c.a * 255) : ''}`;
}
/** 0xRRGGBB, for drawing libraries that take numbers. */
export const colourNumber = (c: Rgb) => (byte(c.r) << 16) | (byte(c.g) << 8) | byte(c.b);

// ---- light, contrast and distance

const toLinear = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
const toGamma = (x: number) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
const linear = (c: Rgb): Vec3 => [toLinear(c.r), toLinear(c.g), toLinear(c.b)];
const fromLinear = ([r, g, b]: Vec3, a = 1): Rgb => ({ r: byte(toGamma(clamp(r, 0, 1))), g: byte(toGamma(clamp(g, 0, 1))), b: byte(toGamma(clamp(b, 0, 1))), a });

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(c: Rgb): number {
  const [r, g, b] = linear(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** `fg` drawn over `bg`, taking the transparency of `fg` into account. */
export function over(fg: Rgb, bg: Rgb): Rgb {
  const a = fg.a;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}
/** WCAG contrast ratio, 1 to 21. A transparent foreground is first drawn over the background. */
export function contrastRatio(fg: Rgb, bg: Rgb): number {
  const a = relativeLuminance(fg.a < 1 ? over(fg, bg) : fg), b = relativeLuminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
/** The candidate that reads best on `bg` (pencil or white by default). */
export function readableOn(bg: Rgb, candidates: Rgb[] = [{ r: 26, g: 26, b: 26, a: 1 }, { r: 255, g: 255, b: 255, a: 1 }]): Rgb {
  return candidates.reduce((best, c) => (contrastRatio(c, bg) > contrastRatio(best, bg) ? c : best));
}

// OKLab (Björn Ottosson, 2020): equal steps look about equally different, which RGB and HSL do not give.
function toOklab(c: Rgb): Vec3 {
  const [r, g, b] = linear(c);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function oklabToLinear([L, a, b]: Vec3): Vec3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
type Lch = { L: number; C: number; h: number }; // h in degrees
const toLch = (c: Rgb): Lch => { const [L, a, b] = toOklab(c); return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }; };
const lchToLinear = ({ L, C, h }: Lch): Vec3 => oklabToLinear([L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)]);
const inGamut = (v: Vec3) => v.every((x) => x >= -0.0005 && x <= 1.0005);
/** The most vivid colour a screen can show at this lightness and hue. */
function maxChroma(L: number, h: number): number {
  let lo = 0, hi = 0.4;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (inGamut(lchToLinear({ L, C: mid, h }))) lo = mid; else hi = mid; }
  return lo;
}
const fromLch = (c: Lch, a = 1): Rgb => fromLinear(lchToLinear({ ...c, C: Math.min(c.C, maxChroma(c.L, c.h)) }), a);
const hueGap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** How different two colours look (OKLab distance): 0 the same, about 0.02 just noticeable, 1 black against white. */
export function colourDistance(a: Rgb, b: Rgb): number {
  const x = toOklab(a), y = toOklab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

// ---- how colours look with a colour-vision difference

// Machado, Oliveira and Fernandes (2009), full severity, for linear RGB. Each row adds up to 1, so greys stay grey.
// No colour (achromatopsia) is shown as luminance; real rod vision is a little more sensitive to blue-green.
export const CVD_MATRICES: Record<CvdType, readonly number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
};
export const CVD_TYPES = Object.keys(CVD_MATRICES) as CvdType[];

/** The colour as a reader with this colour vision sees it ('default': unchanged). */
export function simulate(c: Rgb, type: ColourVision): Rgb {
  if (type === 'default') return c;
  const m = CVD_MATRICES[type], [r, g, b] = linear(c);
  return fromLinear([m[0]! * r + m[1]! * g + m[2]! * b, m[3]! * r + m[4]! * g + m[5]! * b, m[6]! * r + m[7]! * g + m[8]! * b], c.a);
}
/** The `values` of an SVG <feColorMatrix type="matrix"> that shows a picture as this reader sees it. The filter must
 *  work in linear RGB, which is what SVG filters do unless told otherwise (color-interpolation-filters). */
export function feColorMatrixValues(type: CvdType): string {
  const m = CVD_MATRICES[type];
  return [m[0], m[1], m[2], 0, 0, m[3], m[4], m[5], 0, 0, m[6], m[7], m[8], 0, 0, 0, 0, 0, 1, 0].join(' ');
}
/** How different two colours look to a reader with this colour vision. */
export const seenDistance = (a: Rgb, b: Rgb, type: ColourVision) => colourDistance(simulate(a, type), simulate(b, type));

// ---- moving a scene's colours to ones the reader can tell apart

// Okabe and Ito's palette (2008), made for readers with every common colour-vision difference. A colour of the scene
// takes the entry nearest to its own hue, so warm stays warm and cool stays cool, at the lightness it had.
export const SAFE_PALETTE = [
  { name: 'vermillion', hex: '#d55e00' }, { name: 'orange', hex: '#e69f00' }, { name: 'yellow', hex: '#f0e442' }, { name: 'bluish green', hex: '#009e73' },
  { name: 'sky blue', hex: '#56b4e9' }, { name: 'blue', hex: '#0072b2' }, { name: 'reddish purple', hex: '#cc79a7' },
] as const;

const GREY = 0.035;    // below this chroma a colour is black, grey or white: it is never changed
const SAME = 0.045;    // colours of a scene this close together count as one colour
const APART = 0.12;    // remapped colours are at least this far apart for the reader, when the screen allows it

export type ColourMapper = {
  type: ColourVision;
  /** The colour to draw instead of `colour` (the same string back when it needs no change or cannot be read). */
  map(colour: string): string;
  /** Which of the scene's colours this is, counted from 0 in the order they were met; -1 for black, grey, white and
   *  anything unreadable. Patterns, line styles and markers are chosen by this number, so they repeat what colour says. */
  group(colour: string): number;
  groups(): number;
};

type Group = { seed: Lch; hue: number; vivid: number; shift: number; out: Rgb };

/** A mapper for one scene. `colours` are the scene's colours in drawing order: giving them all at the start makes the
 *  result the same whatever is drawn first. With 'default' nothing changes, but the groups are still counted. */
export function createColourMapper(type: ColourVision, colours: Iterable<string | undefined | null> = []): ColourMapper {
  const groups: Group[] = [];
  const fixed: Rgb[] = [];                       // the greys of the scene: remapped colours keep away from them too
  const cache = new Map<string, { out: string; group: number }>();
  const palette = SAFE_PALETTE.map((p) => { const lch = toLch(parseColour(p.hex)!); return { hue: lch.h, vivid: lch.C / Math.max(1e-6, maxChroma(lch.L, lch.h)) }; });

  /** A group's colour at lightness L: its palette hue, as vivid as the original was for its own hue. */
  const dress = (g: { hue: number; vivid: number }, src: Lch, shift: number): Rgb => {
    const L = clamp(src.L + shift, 0.22, 0.96);
    const rel = clamp(src.C / Math.max(1e-6, maxChroma(src.L, src.h)), 0, 1);
    return fromLch({ L, C: rel * g.vivid * maxChroma(L, g.hue), h: g.hue });
  };
  const nearest = (c: Rgb, skip: Group | null) => {
    let d = Infinity;
    for (const g of groups) if (g !== skip) d = Math.min(d, seenDistance(c, g.out, type));
    for (const f of fixed) d = Math.min(d, seenDistance(c, f, type));
    return d;
  };

  function addGroup(src: Lch): number {
    if (type === 'default') { groups.push({ seed: src, hue: src.h, vivid: 1, shift: 0, out: fromLch(src) }); return groups.length - 1; }
    // no colour at all: hue cannot help, so the colour keeps its hue and only its lightness is moved apart below
    const options = type === 'achromatopsia' ? [{ hue: src.h, vivid: 1 }] : palette;
    // For each palette entry: how far the colour must be made lighter or darker to stand clear of the colours already
    // placed. The entry wins that stays nearest to the original hue with the smallest change of lightness.
    let best = { cost: Infinity, hue: src.h, vivid: 1, shift: 0 };
    for (const p of options) {
      let shift = 0, far = nearest(dress(p, src, 0), null);
      for (let step = 1; step <= 6 && far < APART; step++) for (const dir of [1, -1]) {
        const d = nearest(dress(p, src, dir * step * 0.045), null);
        if (d > far + 0.004) { far = d; shift = dir * step * 0.045; }
      }
      const crowd = Math.max(0, APART - far) / APART;
      const taken = groups.some((g) => g.hue === p.hue) ? 0.1 : 0;
      const cost = hueGap(src.h, p.hue) / 180 + 3 * crowd + 1.2 * Math.abs(shift) + taken;
      if (cost < best.cost) best = { cost, hue: p.hue, vivid: p.vivid, shift };
    }
    groups.push({ seed: src, hue: best.hue, vivid: best.vivid, shift: best.shift, out: dress(best, src, best.shift) });
    return groups.length - 1;
  }

  function resolve(colour: string): { out: string; group: number } {
    const hit = cache.get(colour);
    if (hit) return hit;
    const rgb = parseColour(colour);
    let res = { out: colour, group: -1 };
    if (rgb) {
      const opaque = { ...rgb, a: 1 }, lch = toLch(opaque);
      if (lch.C < GREY) { if (!fixed.some((f) => colourDistance(f, opaque) < 0.02)) fixed.push(opaque); }
      else {
        let gi = groups.findIndex((g) => colourDistance(fromLch(g.seed), opaque) < SAME);
        if (gi < 0) gi = addGroup(lch);
        const g = groups[gi]!;
        res = { out: type === 'default' ? colour : formatColour({ ...dress(g, lch, g.shift), a: rgb.a }), group: gi };
      }
    }
    cache.set(colour, res);
    return res;
  }
  // greys first, so that the colours chosen afterwards also stay clear of them
  const all = [...colours].filter((c): c is string => typeof c === 'string' && c.length > 0);
  for (const c of all) { const rgb = parseColour(c); if (rgb && toLch({ ...rgb, a: 1 }).C < GREY) resolve(c); }
  for (const c of all) resolve(c);
  // each colour was placed knowing only the ones before it: now that all are known, any that are still too close
  // to a neighbour look again for a better lightness (a few rounds settle it)
  if (type !== 'default') {
    for (let round = 0; round < 5; round++) {
      let moved = false;
      for (const g of groups) {
        let far = nearest(g.out, g), shift = g.shift;
        if (far >= APART) continue;
        for (let s = -7; s <= 7; s++) { const d = nearest(dress(g, g.seed, s * 0.04), g); if (d > far + 0.004) { far = d; shift = s * 0.04; } }
        if (shift !== g.shift) { g.shift = shift; g.out = dress(g, g.seed, shift); moved = true; }
      }
      if (!moved) break;
    }
    cache.clear();
  }

  return { type, map: (c) => resolve(c).out, group: (c) => resolve(c).group, groups: () => groups.length };
}

/** The smallest difference, as this reader sees it, between any two of these colours (1 when there are fewer than two). */
export function leastSeenDistance(colours: string[], type: ColourVision): number {
  const rgb = colours.map((c) => parseColour(c)).filter((c): c is Rgb => !!c);
  let d = 1;
  for (let i = 0; i < rgb.length; i++) for (let j = i + 1; j < rgb.length; j++) d = Math.min(d, seenDistance(rgb[i]!, rgb[j]!, type));
  return d;
}

// ---- recolouring a picture (a photo of the page, a drawn character) for a reader

// Daltonisation (Fidaner, Lin and Ozguven, 2005): what the reader cannot see of a colour (the original minus how they
// see it) is moved into channels they can see. Pictures cannot be remapped colour by colour like a scene's drawing, so
// this is what pictures get. It works on the values as stored (sRGB), like the common tools; greys stay grey.
const SHIFT: Record<Exclude<CvdType, 'achromatopsia'>, readonly number[]> = {
  protanopia: [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1],
  deuteranopia: [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1],
  tritanopia: [1, 0, 0.7, 0, 1, 0.7, 0, 0, 0],
};
/** A 3×3 matrix (row by row) that recolours a picture for this reader; null when nothing can help (no colour at all). */
export function daltonizeMatrix(type: ColourVision): number[] | null {
  if (type === 'default' || type === 'achromatopsia') return null;
  const S = CVD_MATRICES[type], E = SHIFT[type];
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const err = I.map((v, i) => v - S[i]!);                        // I − S
  const out: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    let shift = 0;
    for (let k = 0; k < 3; k++) shift += E[r * 3 + k]! * err[k * 3 + c]!;
    out.push(I[r * 3 + c]! + shift);
  }
  return out;
}
/** The same as the 20 values of an SVG <feColorMatrix> or a PixiJS ColorMatrixFilter (4 rows of 5). */
export function daltonizeValues(type: ColourVision): number[] | null {
  const m = daltonizeMatrix(type);
  return m ? [m[0]!, m[1]!, m[2]!, 0, 0, m[3]!, m[4]!, m[5]!, 0, 0, m[6]!, m[7]!, m[8]!, 0, 0, 0, 0, 0, 1, 0] : null;
}
/** A colour put through the picture recolouring. */
export function daltonize(c: Rgb, type: ColourVision): Rgb {
  const m = daltonizeMatrix(type);
  if (!m) return c;
  const v = [c.r, c.g, c.b];
  const row = (i: number) => byte(m[i * 3]! * v[0]! + m[i * 3 + 1]! * v[1]! + m[i * 3 + 2]! * v[2]!);
  return { r: row(0), g: row(1), b: row(2), a: c.a };
}
