// Drawing by hand on a 2D canvas: wobbly lines and boxes, hatching, dots, lettering that fits its box. Textures made
// with these look like the rest of the product (no straight lines, pencil strokes). No three.js in this file.

export type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

/** The same "random" numbers every time for the same seed: a book looks the same on every visit. */
export function seeded(seed: number | string): () => number {
  let s = typeof seed === 'number' ? seed >>> 0 : hashOf(seed);
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** A line that wanders a little, as if drawn without a ruler. `wobble` is the largest drift in pixels. */
export function wobblyLine(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, rnd: () => number, wobble = 1.2) {
  const len = Math.hypot(x2 - x1, y2 - y1), steps = Math.max(2, Math.round(len / 28));
  const nx = -(y2 - y1) / (len || 1), ny = (x2 - x1) / (len || 1);
  ctx.beginPath();
  ctx.moveTo(x1 + (rnd() - 0.5) * wobble, y1 + (rnd() - 0.5) * wobble);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, d = (rnd() - 0.5) * 2 * wobble * (i === steps ? 0.5 : 1);
    ctx.lineTo(x1 + (x2 - x1) * t + nx * d, y1 + (y2 - y1) * t + ny * d);
  }
  ctx.stroke();
}

/** The outline of a box drawn by hand: four wandering sides that overshoot their corners a touch. */
export function wobblyRect(ctx: Ctx, x: number, y: number, w: number, h: number, rnd: () => number, wobble = 1.2) {
  const o = wobble * 0.8;
  wobblyLine(ctx, x - o, y, x + w + o, y, rnd, wobble);
  wobblyLine(ctx, x + w, y - o, x + w, y + h + o, rnd, wobble);
  wobblyLine(ctx, x + w + o, y + h, x - o, y + h, rnd, wobble);
  wobblyLine(ctx, x, y + h + o, x, y - o, rnd, wobble);
}

/** A closed shape with slightly uneven rounded corners (the product's wobbly border), as a path to fill or stroke. */
export function wobblyPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, rnd: () => number, wobble = 1) {
  const j = () => (rnd() - 0.5) * 2 * wobble;
  const rr = (k: number) => Math.min(Math.min(w, h) / 2, r * k);
  const r1 = rr(0.7 + rnd() * 0.6), r2 = rr(0.7 + rnd() * 0.6), r3 = rr(0.7 + rnd() * 0.6), r4 = rr(0.7 + rnd() * 0.6);
  ctx.beginPath();
  ctx.moveTo(x + r1, y + j());
  ctx.lineTo(x + w - r2, y + j());
  ctx.quadraticCurveTo(x + w + j(), y + j(), x + w + j(), y + r2);
  ctx.lineTo(x + w + j(), y + h - r3);
  ctx.quadraticCurveTo(x + w + j(), y + h + j(), x + w - r3, y + h + j());
  ctx.lineTo(x + r4, y + h + j());
  ctx.quadraticCurveTo(x + j(), y + h + j(), x + j(), y + h - r4);
  ctx.lineTo(x + j(), y + r1);
  ctx.quadraticCurveTo(x + j(), y + j(), x + r1, y + j());
  ctx.closePath();
}

/** Parallel pencil strokes across a box (clipped to it). `angle` in degrees, `gap` in pixels. */
export function hatch(ctx: Ctx, x: number, y: number, w: number, h: number, angle: number, gap: number, rnd: () => number, wobble = 0.8) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), reach = Math.hypot(w, h);
  const cx = x + w / 2, cy = y + h / 2;
  for (let d = -reach; d <= reach; d += gap) {
    const px = cx - dy * d, py = cy + dx * d;
    wobblyLine(ctx, px - dx * reach, py - dy * reach, px + dx * reach, py + dy * reach, rnd, wobble);
  }
  ctx.restore();
}

/** Dots on a grid: paper grain, or the dots pattern of a subject. */
export function dots(ctx: Ctx, x: number, y: number, w: number, h: number, gap: number, radius: number) {
  ctx.beginPath();
  for (let py = y + gap / 2; py < y + h; py += gap) for (let px = x + gap / 2; px < x + w; px += gap) { ctx.moveTo(px + radius, py); ctx.arc(px, py, radius, 0, Math.PI * 2); }
  ctx.fill();
}

/** Break text into at most `maxLines` lines no wider than `maxW`, at the largest of `sizes` (px) that fits.
 *  `font(size)` gives the CSS font for a size. The last line ends in "…" if even the smallest size cannot hold it. */
export function fitText(ctx: Ctx, text: string, maxW: number, maxLines: number, sizes: number[], font: (px: number) => string): { lines: string[]; size: number } {
  const words = text.trim().split(/\s+/);
  let last: { lines: string[]; size: number } = { lines: [text], size: sizes[sizes.length - 1] ?? 12 };
  for (const size of sizes) {
    ctx.font = font(size);
    const lines: string[] = [];
    let line = '';
    let fits = true;
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width <= maxW) { line = next; continue; }
      if (line) lines.push(line);
      line = w;
      if (ctx.measureText(w).width > maxW) fits = false; // one word wider than the box
    }
    if (line) lines.push(line);
    last = { lines, size };
    if (fits && lines.length <= maxLines) return last;
  }
  // nothing fits: keep the smallest size, cut to the lines we have room for
  ctx.font = font(last.size);
  const lines = last.lines.slice(0, maxLines);
  let tail = lines[lines.length - 1] ?? '';
  const cut = last.lines.length > maxLines;
  while (tail.length > 1 && ctx.measureText(cut ? `${tail}…` : tail).width > maxW) tail = tail.slice(0, -1);
  if (lines.length) lines[lines.length - 1] = cut || tail !== lines[lines.length - 1] ? `${tail.trimEnd()}…` : tail;
  return { lines, size: last.size };
}

/** Draw lines of text centred on (cx, cy). */
export function drawLines(ctx: Ctx, lines: string[], cx: number, cy: number, size: number, lineHeight = 1.12) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const total = (lines.length - 1) * size * lineHeight;
  lines.forEach((l, i) => ctx.fillText(l, cx, cy - total / 2 + i * size * lineHeight));
}

/** One of the app's line icons (a path on a 24-unit grid, see components/Icon.tsx), stroked at (x, y) in a box `size` wide. */
export function strokeIcon(ctx: Ctx, d: string, x: number, y: number, size: number, width = 2.5) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(size / 24, size / 24);
  ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(d));
  ctx.restore();
}

/** Wait (not for ever) until the handwritten fonts can be drawn on a canvas. Resolves false if they did not come. */
export async function fontsReady(fonts: string[], timeoutMs = 2500): Promise<boolean> {
  if (!('fonts' in document)) return false;
  const all = Promise.all(fonts.map((f) => document.fonts.load(f).catch(() => []))).then((r) => r.every((x) => x.length > 0));
  const late = new Promise<boolean>((res) => setTimeout(() => res(false), timeoutMs));
  return Promise.race([all, late]);
}
