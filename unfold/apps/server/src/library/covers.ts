// A hosted book's cover as a texture: a small WebP (about 320 px wide) and three colours taken from the cover, so a 3D
// book can wear its real cover with a spine and edges that match it (plan 9.2).
//
// Both are made once from books/<id>/cover.jpg and kept beside it:
//   books/<id>/cover.t.webp         the thumbnail (served like every picture under books/)
//   books/<id>/cover.colors.json    { main, dark, light } as #rrggbb
// The ingestion writes them for the books it processes. For a book it processed before, the library API makes them on
// the first request and keeps them (in memory and as files), so the book files themselves are never rewritten.
import sharp from 'sharp';
import type { LibFiles } from './files.js';

export type CoverColors = { main: string; dark: string; light: string };
export type CoverExtras = { thumbRel?: string; colors: CoverColors };

export const COVER_THUMB_WIDTH = 320;
export const coverThumbRel = (bookId: string) => `books/${bookId}/cover.t.webp`;
export const coverColorsRel = (bookId: string) => `books/${bookId}/cover.colors.json`;
/** Raised when the way colours are picked changes: files with another number are made again. */
export const COLOURS_VERSION = 3;
const colorsFile = (c: CoverColors) => JSON.stringify({ ...c, v: COLOURS_VERSION });

// ---- colour maths (pure, so the tests can feed it pixels)

const hex2 = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
export const toHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
export const isHexColour = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/.test(s);

type Hsl = { h: number; s: number; l: number };
export function rgbToHsl(r: number, g: number, b: number): Hsl {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d + (G < B ? 6 : 0)) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s: Math.min(1, s), l };
}
export function hslToRgb({ h, s, l }: Hsl): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/** The colours of a cover from its pixels (RGB or RGBA bytes, row after row).
 *
 *  `main` is the colour a reader would name for the cover: its most common real colour, not the paper white or the
 *  black of the printed words (a white cover with a blue band is "blue"). A cover with no colour at all keeps its most
 *  common grey, with paper white and print black counting little. `dark` and `light` are the same hue, dark enough and light
 *  enough to sit beside it as the spine's shadow and the page edges, and far enough apart to write one on the other. */
export function pickCoverColors(data: Uint8Array | Buffer, channels: number): CoverColors {
  type Bucket = { w: number; r: number; g: number; b: number; n: number };
  const all = new Map<number, Bucket>(), colourful = new Map<number, Bucket>();
  let pixels = 0, colourfulPixels = 0;
  const add = (m: Map<number, Bucket>, key: number, w: number, r: number, g: number, b: number) => {
    const k = m.get(key);
    if (k) { k.w += w; k.r += r; k.g += g; k.b += b; k.n++; } else m.set(key, { w, r, g, b, n: 1 });
  };
  for (let i = 0; i + 2 < data.length; i += channels) {
    if (channels === 4 && data[i + 3]! < 128) continue; // see-through pixels are not part of the cover
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
    const { s, l } = rgbToHsl(r, g, b);
    const vivid = s * (1 - Math.abs(2 * l - 1)); // saturation that the eye sees (pale and dark colours look grey)
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    pixels++;
    add(all, key, l > 0.92 || l < 0.08 ? 0.12 : 1, r, g, b);
    if (vivid >= 0.18 && l > 0.12 && l < 0.88) { colourfulPixels++; add(colourful, key, 1 + 2 * vivid, r, g, b); }
  }
  // Many title pages are white paper with a coloured title or band: that colour is the book's colour (a spine in the
  // paper's white would say nothing). A thin coloured title is about 1 % of a small picture of the page; only when
  // colour is a mere speck (under 0.5 %) does the most common colour win.
  const buckets = colourfulPixels >= Math.max(1, pixels * 0.005) ? colourful : all;
  // neighbouring buckets are one colour that happens to sit on an edge: each bucket is scored with its neighbours
  const score = (key: number) => {
    const r = key >> 8, g = (key >> 4) & 15, b = key & 15;
    let w = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) {
      const n = buckets.get(((r + dr) << 8) | ((g + dg) << 4) | (b + db));
      if (n && r + dr >= 0 && g + dg >= 0 && b + db >= 0 && r + dr < 16 && g + dg < 16 && b + db < 16) w += n.w * (dr || dg || db ? 0.5 : 1);
    }
    return w;
  };
  let best: { r: number; g: number; b: number; n: number } | null = null, bestScore = -1;
  for (const [key, v] of buckets) { const s = score(key); if (s > bestScore) { bestScore = s; best = v; } }
  const [r, g, b] = best ? [best.r / best.n, best.g / best.n, best.b / best.n] : [200, 190, 170];
  const main = rgbToHsl(r, g, b);
  const dark = hslToRgb({ h: main.h, s: Math.min(main.s, 0.7), l: Math.min(main.l * 0.55, 0.24) });
  const light = hslToRgb({ h: main.h, s: Math.min(main.s * 0.6, 0.5), l: Math.max(0.9, main.l + (1 - main.l) * 0.7) });
  return { main: toHex(r, g, b), dark: toHex(...dark), light: toHex(...light) };
}

/** The colours of a cover picture (any format sharp reads). */
export async function coverColorsOf(image: Buffer): Promise<CoverColors> {
  const { data, info } = await sharp(image).rotate().resize({ width: 96, height: 96, fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return pickCoverColors(data, info.channels);
}

/** The cover as a texture: about 320 px wide, WebP. */
export const coverThumbOf = (image: Buffer) => sharp(image).rotate().resize({ width: COVER_THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();

/** Makes and writes both files for a book whose cover is at `coverRel`. Returns what it made, or null without a cover. */
export async function writeCoverExtras(files: LibFiles, bookId: string, coverRel: string): Promise<CoverExtras | null> {
  const cover = await files.read(coverRel);
  if (!cover) return null;
  const [thumb, colors] = await Promise.all([coverThumbOf(cover), coverColorsOf(cover)]);
  await files.write(coverThumbRel(bookId), thumb);
  await files.write(coverColorsRel(bookId), colorsFile(colors));
  return { thumbRel: coverThumbRel(bookId), colors };
}

/** The extras of every cover the server has seen, made on the first request. A cover rarely changes, so what is found
 *  is kept for the life of the server; "no cover" is looked at again after a minute (the ingestion may add one). */
export class CoverStore {
  private kept = new Map<string, { value: CoverExtras | null; at: number }>();
  private loading = new Map<string, Promise<CoverExtras | null>>();
  constructor(private files: LibFiles, private missMs = 60_000) {}

  /** What is known now, without waiting (undefined: not looked at yet). */
  peek(bookId: string): CoverExtras | null | undefined {
    const k = this.kept.get(bookId);
    return k && (k.value || Date.now() - k.at < this.missMs) ? k.value : undefined;
  }

  get(bookId: string, coverRel: string): Promise<CoverExtras | null> {
    const now = this.peek(bookId);
    if (now !== undefined) return Promise.resolve(now);
    let p = this.loading.get(bookId);
    if (!p) {
      p = this.load(bookId, coverRel).catch((e) => { console.warn(`[covers] ${bookId}: ${String(e?.message || e).slice(0, 160)}`); return null; })
        .then((value) => { this.kept.set(bookId, { value, at: Date.now() }); this.loading.delete(bookId); return value; });
      this.loading.set(bookId, p);
    }
    return p;
  }

  private async load(bookId: string, coverRel: string): Promise<CoverExtras | null> {
    const [colors, hasThumb] = await Promise.all([this.files.readJson<CoverColors & { v?: number }>(coverColorsRel(bookId)).catch(() => null), this.files.exists(coverThumbRel(bookId))]);
    if (hasThumb && colors?.v === COLOURS_VERSION && isHexColour(colors.main) && isHexColour(colors.dark) && isHexColour(colors.light)) {
      return { thumbRel: coverThumbRel(bookId), colors: { main: colors.main, dark: colors.dark, light: colors.light } };
    }
    const cover = await this.files.read(coverRel);
    if (!cover) return null;
    const [thumb, made] = await Promise.all([coverThumbOf(cover), coverColorsOf(cover)]);
    // a library we may not write to (a read-only copy) still gets the colours; the thumbnail is only offered once it
    // is a file the browser can fetch
    const wrote = await this.files.write(coverThumbRel(bookId), thumb).then(() => this.files.write(coverColorsRel(bookId), colorsFile(made))).then(() => true, (e) => {
      console.warn(`[covers] could not keep the files of ${bookId}: ${String(e?.message || e).slice(0, 120)}`);
      return false;
    });
    return { ...(wrote ? { thumbRel: coverThumbRel(bookId) } : {}), colors: made };
  }
}
