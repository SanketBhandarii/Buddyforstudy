// Where each figure is on its page, and its crop.
//
// A model looks at ONE page image and returns a box for each figure the chapter pass listed for that page. Model
// boxes are close but loose by a percent or two, and sometimes cut a figure. So each box is then fitted to the ink
// of the page itself: an edge that cuts through ink moves out to the next clear gap, and an edge in empty paper
// moves in to the ink. The fitted box is cropped from the page image.
import type { FracBox } from '@living-book/scene';
import sharp from 'sharp';
import { generateJson, imagePart, type Usage } from '../../gemini.js';
import type { ModelKey } from '../../config.js';
import { aiCall } from './ai.js';
import type { RawFigure } from './understand.js';

const SYSTEM = `You find figures on one page of a school textbook. You get the picture of the page and a numbered list of figures that should be on it. Return the bounding box of each one.

Rules for a box:
- It holds the WHOLE figure: every part of the drawing, its axes and their numbers and names, labels and callouts that point into it, its legend, and all sub-figures (a), (b), (c) that share one figure label.
- It does NOT hold the caption line ("Figure 9.2 ..."), body text, headings, or any other figure. A small figure often sits beside a column of text or right under a paragraph: the box stops at the figure's own edge and holds no word of that text.
- For a table: the whole grid with its header row, without the title line above it.
- box_2d is [ymin, xmin, ymax, xmax]. Each number goes from 0 to 1000: thousandths of the page height (y) and width (x), with 0, 0 at the top left corner of the page.
- When a listed figure is not on this page, answer "found": false and box_2d [0, 0, 0, 0] for it. Never invent a box.

Answer with JSON only: {"figures": [{"k": 1, "found": true, "box_2d": [ymin, xmin, ymax, xmax]}]} with one entry for every k in the list.`;

const schema = {
  type: 'object',
  properties: {
    figures: {
      type: 'array',
      items: {
        type: 'object',
        properties: { k: { type: 'integer' }, found: { type: 'boolean' }, box_2d: { type: 'array', items: { type: 'integer' } } },
        required: ['k', 'found', 'box_2d'],
      },
    },
  },
  required: ['figures'],
};

export type Located = { k: number; box: FracBox | null };

const describe = (f: RawFigure, k: number) =>
  `${k}. ${f.label ? `"${f.label}"` : '(no printed label)'}${f.caption ? `, caption "${f.caption.slice(0, 140)}"` : ''}: a ${f.kind}. ${f.shows.slice(0, 260)}${f.where ? ` Seen: ${f.where}.` : ''}`;

/** Asks a model for the boxes of the listed figures on one page image. */
export async function locateFigures(pageJpeg: Buffer, figures: RawFigure[], opts: { model?: ModelKey; mediaResolution?: 'low' | 'medium' | 'high'; label?: string } = {}): Promise<{ located: Located[]; usage: Usage }> {
  const img = await sharp(pageJpeg).resize({ width: 1024, withoutEnlargement: true }).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
  const r = await aiCall(() => generateJson<{ figures: { k: number; found: boolean; box_2d: number[] }[] }>({
    model: opts.model ?? 'extract', label: 'ingest-boxes', system: SYSTEM, schema, thinking: 'minimal', temperature: 0,
    // a model without a minimal level (Hydrogen) thinks first, and its thoughts count against the limit
    maxTokens: 3000 + 150 * figures.length,
    ...(opts.mediaResolution ? { mediaResolution: opts.mediaResolution } : {}),
    parts: [imagePart(img), { text: `Figures on this page:\n${figures.map((f, i) => describe(f, i + 1)).join('\n')}` }],
  }).then((res) => { if (!Array.isArray(res.json?.figures)) throw new Error('bad answer: no figures list'); return res; }), { label: opts.label ?? 'boxes' });
  const located: Located[] = figures.map((_, i) => {
    const a = r.json.figures.find((x) => Number(x.k) === i + 1);
    const b = a?.box_2d;
    if (!a || !a.found || !Array.isArray(b) || b.length !== 4 || b.some((v) => !Number.isFinite(Number(v)))) return { k: i + 1, box: null };
    let [y0, x0, y1, x1] = b.map((v) => Math.min(1000, Math.max(0, Number(v)))) as [number, number, number, number];
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (x1 - x0 < 8 || y1 - y0 < 8) return { k: i + 1, box: null };
    return { k: i + 1, box: { x: x0 / 1000, y: y0 / 1000, w: (x1 - x0) / 1000, h: (y1 - y0) / 1000 } };
  });
  return { located, usage: r.usage };
}

const REFINE_SYSTEM = `You correct the bounding box of one figure on a page of a school textbook. The page shows the current box as a thick red rectangle. A check found a problem with it. Look at the page and give the corrected box.
- The box holds the WHOLE figure: every part of the drawing, its labels, axes, legend and sub-figures (a), (b).
- It holds NO body text: no word of a paragraph beside, above or below the figure, no heading, no caption line. Where a figure sits beside a text column, the box ends in the white gap between the figure and the text.
- box_2d is [ymin, xmin, ymax, xmax] in thousandths of the page height (y) and width (x), 0, 0 at the top left.
Answer with JSON only: {"box_2d": [ymin, xmin, ymax, xmax]}`;

/** A third look at a figure whose crop failed the checks: the model sees its last box drawn on the page and what
 *  was wrong with it. */
export async function refineBox(pageJpeg: Buffer, f: RawFigure, box: FracBox, problems: string[], opts: { model?: ModelKey; label?: string } = {}): Promise<{ box: FracBox | null; usage: Usage }> {
  const meta = await sharp(pageJpeg).metadata();
  const W = meta.width ?? 1400, H = meta.height ?? 1800;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect x="${box.x * W}" y="${box.y * H}" width="${box.w * W}" height="${box.h * H}" fill="none" stroke="red" stroke-width="${Math.round(W / 250)}"/></svg>`;
  const drawn = await sharp(pageJpeg).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();
  const img = await sharp(drawn).resize({ width: 1024 }).jpeg({ quality: 80 }).toBuffer();
  const r = await aiCall(() => generateJson<{ box_2d: number[] }>({
    model: opts.model ?? 'understand', label: 'ingest-boxes-refine', system: REFINE_SYSTEM, thinking: 'low', temperature: 0, maxTokens: 4000, mediaResolution: 'high',
    schema: { type: 'object', properties: { box_2d: { type: 'array', items: { type: 'integer' } } }, required: ['box_2d'] },
    parts: [imagePart(img), { text: `The figure: ${describe(f, 1).slice(3)}\nProblem with the red box: ${problems.join('; ')}.` }],
  }).then((res) => { if (!Array.isArray(res.json?.box_2d)) throw new Error('bad answer: no box'); return res; }), { label: opts.label ?? 'refine' });
  const b = r.json.box_2d.map((v) => Math.min(1000, Math.max(0, Number(v))));
  if (b.length !== 4 || b.some((v) => !Number.isFinite(v))) return { box: null, usage: r.usage };
  let [y0, x0, y1, x1] = b as [number, number, number, number];
  if (y1 < y0) [y0, y1] = [y1, y0];
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (x1 - x0 < 8 || y1 - y0 < 8) return { box: null, usage: r.usage };
  return { box: { x: x0 / 1000, y: y0 / 1000, w: (x1 - x0) / 1000, h: (y1 - y0) / 1000 }, usage: r.usage };
}

// ---- fitting a box to the ink of the page

/** A map of where the page has ink, with running sums so the ink in any rectangle is four look-ups. "Ink" is a
 *  sharp change of brightness: text, lines and photos have it; white paper and flat tinted panels do not, and
 *  neither does NCERT's pale watermark that runs across every page. */
export type InkMap = { w: number; h: number; sum: Uint32Array };

const INK_WIDTH = 700;
const INK_STEP = 44; // brightness change between neighbours, of 255

export async function inkMap(pageJpeg: Buffer): Promise<InkMap> {
  const { data, info } = await sharp(pageJpeg).greyscale().resize({ width: INK_WIDTH }).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const sum = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      const v = data[y * w + x]!;
      const right = x + 1 < w ? data[y * w + x + 1]! : v;
      const down = y + 1 < h ? data[(y + 1) * w + x]! : v;
      if (Math.abs(v - right) + Math.abs(v - down) > INK_STEP) row++;
      sum[(y + 1) * (w + 1) + (x + 1)] = sum[y * (w + 1) + (x + 1)]! + row;
    }
  }
  return { w, h, sum };
}

/** Ink pixels in the rectangle [x0, x1) x [y0, y1). */
export function inkIn(m: InkMap, x0: number, y0: number, x1: number, y1: number): number {
  x0 = Math.max(0, Math.min(m.w, x0)); x1 = Math.max(0, Math.min(m.w, x1));
  y0 = Math.max(0, Math.min(m.h, y0)); y1 = Math.max(0, Math.min(m.h, y1));
  if (x1 <= x0 || y1 <= y0) return 0;
  const W = m.w + 1;
  return m.sum[y1 * W + x1]! - m.sum[y0 * W + x1]! - m.sum[y1 * W + x0]! + m.sum[y0 * W + x0]!;
}

export type Fit = { box: FracBox; inkShare: number; grew: number; shrank: number };

/** Fits a model's box to the ink. Edges move out while they cut ink (at most `maxGrow` of the page) and move in
 *  while they lie in empty paper; then a small margin is added. */
export function fitBox(m: InkMap, box: FracBox, opts: { maxGrow?: number; pad?: number } = {}): Fit {
  const maxGrowX = Math.round((opts.maxGrow ?? 0.015) * m.w), maxGrowY = Math.round((opts.maxGrow ?? 0.015) * m.h);
  let x0 = Math.round(box.x * m.w), y0 = Math.round(box.y * m.h), x1 = Math.round((box.x + box.w) * m.w), y1 = Math.round((box.y + box.h) * m.h);
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(m.w, x1); y1 = Math.min(m.h, y1);
  const start = { x0, y0, x1, y1 };
  const rowInk = (y: number) => inkIn(m, x0, y, x1, y + 1);
  const colInk = (x: number) => inkIn(m, x, y0, x + 1, y1);
  // an edge "cuts ink" when the line just inside it has more than a speck of ink
  const busyRow = (y: number) => rowInk(y) > Math.max(1, (x1 - x0) * 0.004);
  const busyCol = (x: number) => colInk(x) > Math.max(1, (y1 - y0) * 0.004);
  // out: until two clear lines in a row (one clear line can be the gap inside a letter)
  const clearRows = (y: number) => !busyRow(y) && !busyRow(y - 1) && !busyRow(y + 1);
  const clearCols = (x: number) => !busyCol(x) && !busyCol(x - 1) && !busyCol(x + 1);
  // An edge that finds no clear gap within the limit is not cutting a figure but running into a block of body text
  // beside it (measured on Science 10, chapter 9: growing on regardless pulled half a paragraph into the crop).
  // Such an edge goes back to where the model put it.
  let grew = 0;
  { const s = y0; let i = 0; for (; i < maxGrowY && y0 > 0 && !clearRows(y0); i++) y0--; if (i >= maxGrowY) y0 = s; else grew += s - y0; }
  { const s = y1; let i = 0; for (; i < maxGrowY && y1 < m.h && !clearRows(y1 - 1); i++) y1++; if (i >= maxGrowY) y1 = s; else grew += y1 - s; }
  { const s = x0; let i = 0; for (; i < maxGrowX && x0 > 0 && !clearCols(x0); i++) x0--; if (i >= maxGrowX) x0 = s; else grew += s - x0; }
  { const s = x1; let i = 0; for (; i < maxGrowX && x1 < m.w && !clearCols(x1 - 1); i++) x1++; if (i >= maxGrowX) x1 = s; else grew += x1 - s; }
  // in: drop empty paper, but never below a third of the box the model gave
  let shrank = 0;
  const minW = Math.max(12, (start.x1 - start.x0) / 3), minH = Math.max(12, (start.y1 - start.y0) / 3);
  while (y1 - y0 > minH && !busyRow(y0)) { y0++; shrank++; }
  while (y1 - y0 > minH && !busyRow(y1 - 1)) { y1--; shrank++; }
  while (x1 - x0 > minW && !busyCol(x0)) { x0++; shrank++; }
  while (x1 - x0 > minW && !busyCol(x1 - 1)) { x1--; shrank++; }
  const padX = Math.round((opts.pad ?? 0.008) * m.w), padY = Math.round((opts.pad ?? 0.008) * m.w);
  x0 = Math.max(0, x0 - padX); y0 = Math.max(0, y0 - padY); x1 = Math.min(m.w, x1 + padX); y1 = Math.min(m.h, y1 + padY);
  const area = Math.max(1, (x1 - x0) * (y1 - y0));
  return { box: { x: x0 / m.w, y: y0 / m.h, w: (x1 - x0) / m.w, h: (y1 - y0) / m.h }, inkShare: inkIn(m, x0, y0, x1, y1) / area, grew, shrank };
}

/** Cuts thin strips of ink off the edges of a box when a clear gap separates them from the rest: the piece of a
 *  heading above a figure, the caption line or the last line of a paragraph that a box caught. Used only on crops
 *  that the checks say hold stray text; the checks then judge the trimmed crop again. */
export function trimFragments(m: InkMap, box: FracBox, maxShare = 0.14): FracBox {
  let x0 = Math.round(box.x * m.w), y0 = Math.round(box.y * m.h), x1 = Math.round((box.x + box.w) * m.w), y1 = Math.round((box.y + box.h) * m.h);
  const busyRow = (y: number) => inkIn(m, x0, y, x1, y + 1) > Math.max(1, (x1 - x0) * 0.004);
  const busyCol = (x: number) => inkIn(m, x, y0, x + 1, y1) > Math.max(1, (y1 - y0) * 0.004);
  // from one edge inward: skip paper, cross the strip of ink, and cut at the gap after it if the strip is thin
  const cut = (from: number, step: 1 | -1, limit: number, busy: (v: number) => boolean): number => {
    let v = from;
    const end = from + step * limit;
    while (v !== end && !busy(v)) v += step;            // paper at the edge
    let sawInk = false;
    while (v !== end && busy(v)) { v += step; sawInk = true; } // the strip
    if (!sawInk || v === end) return from;
    let gap = 0;
    while (v !== end && !busy(v)) { v += step; gap++; }
    return gap >= 3 && v !== end ? v - step * Math.floor(gap / 2) : from;
  };
  const h = y1 - y0, w = x1 - x0;
  const ny0 = cut(y0, 1, Math.round(h * maxShare), busyRow);
  const ny1 = cut(y1 - 1, -1, Math.round(h * maxShare), busyRow) + 1;
  const nx0 = cut(x0, 1, Math.round(w * maxShare), busyCol);
  const nx1 = cut(x1 - 1, -1, Math.round(w * maxShare), busyCol) + 1;
  y0 = ny0; y1 = Math.max(ny0 + 4, ny1); x0 = nx0; x1 = Math.max(nx0 + 4, nx1);
  return { x: x0 / m.w, y: y0 / m.h, w: (x1 - x0) / m.w, h: (y1 - y0) / m.h };
}

/** Plain checks that need no model: is this box a believable figure? Returns why not, or null when it is fine. */
export function boxProblem(fit: Fit): string | null {
  const b = fit.box;
  if (b.x < 0 || b.y < 0 || b.x + b.w > 1.0001 || b.y + b.h > 1.0001) return 'outside the page';
  if (b.w < 0.05 || b.h < 0.025) return 'too small';
  if (b.w * b.h < 0.004) return 'too small';
  if (b.w * b.h > 0.93) return 'the whole page';
  const ratio = (b.w / b.h);
  if (ratio > 14 || ratio < 1 / 14) return 'a sliver';
  if (fit.inkShare < 0.004) return 'empty';
  return null;
}

export const FIG_THUMB_WIDTH = 320;

/** Cuts the figure out of the page image. */
export async function cropFigure(pageJpeg: Buffer, pageW: number, pageH: number, box: FracBox): Promise<{ jpeg: Buffer; thumb: Buffer; w: number; h: number; box: FracBox }> {
  const left = Math.max(0, Math.round(box.x * pageW)), top = Math.max(0, Math.round(box.y * pageH));
  const width = Math.max(1, Math.min(pageW - left, Math.round(box.w * pageW))), height = Math.max(1, Math.min(pageH - top, Math.round(box.h * pageH)));
  const region = sharp(pageJpeg).extract({ left, top, width, height });
  const jpeg = await region.clone().jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  const thumb = await region.clone().resize({ width: FIG_THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();
  // the box that is stored is the one that was really cut, in whole pixels
  return { jpeg, thumb, w: width, h: height, box: { x: left / pageW, y: top / pageH, w: width / pageW, h: height / pageH } };
}

export const iou = (a: FracBox, b: FracBox) => {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return inter / (a.w * a.h + b.w * b.h - inter || 1);
};
