// Sharp figure crops. The page images are 1400 px wide, which is plenty to read a page but soft for a figure shown on
// its own (its page, the search's best match, a high-density phone). So a figure is cut again from its page drawn
// about twice as large, straight from the PDF, with the box found on the 1400 px page (fractions of the page, so it
// fits any size). Nothing is enlarged beyond what the PDF holds: a figure that is a raster picture, or a page that is a
// scan, is drawn no larger than that picture's own resolution, and when that gives nothing over the 1400 px page the
// figure is left as it was.
import type { FracBox } from '@living-book/scene';
import sharp from 'sharp';
import { pageImages, renderPageRaw, type PageBox, type PageImage, type RawImage } from './pdf.js';

/** the page is drawn this wide for cutting figures */
export const HI_WIDTH = 2800;
/** the page images' width, which the boxes were found on */
export const LO_WIDTH = 1400;
/** a crop's long edge at most */
export const FIG_MAX_EDGE = 2200;
/** below this gain over the 1400 px page a figure is not cut again */
export const MIN_GAIN = 1.15;
export const FIG_THUMB_WIDTH = 320;
const FIG_JPEG = { quality: 86, mozjpeg: true } as const;
const FIG_THUMB_WEBP = { quality: 74 } as const;

/** Width of the visible page in inches, as it is drawn (a page turned by 90 or 270 degrees is drawn on its side). */
function pageInches(b: PageBox): { w: number; h: number } {
  const w = (b.crop[2] - b.crop[0]) / 72, h = (b.crop[3] - b.crop[1]) / 72;
  return b.rot % 180 === 90 ? { w: h, h: w } : { w, h };
}

/** How wide each figure of a page is worth drawing: HI_WIDTH, or less when the figure is a raster picture (or the page
 *  a scan) of lower resolution. One number per box, in page pixels. */
export function usefulWidths(b: PageBox, images: PageImage[], boxes: FracBox[]): number[] {
  const page = pageInches(b);
  const nativeWidth = (im: PageImage) => Math.round(Math.min(im.xppi, im.yppi) * page.w);
  const size = (im: PageImage) => ({ w: im.width / im.xppi, h: im.height / im.yppi });
  // a scan: one picture covers (nearly) the whole page
  const scan = images.filter((im) => { const s = size(im); return s.w * s.h >= 0.8 * page.w * page.h; })
    .reduce<number | null>((m, im) => Math.max(m ?? 0, nativeWidth(im)), null);
  return boxes.map((box) => {
    const bw = box.w * page.w, bh = box.h * page.h;
    // the picture this figure is: about as large as the box (a crop may hold labels around it), not larger
    const own = images.filter((im) => { const s = size(im); return s.w <= bw * 1.08 && s.h <= bh * 1.08 && s.w * s.h >= 0.5 * bw * bh; })
      .sort((a, c) => size(c).w * size(c).h - size(a).w * size(a).h)[0];
    let width = HI_WIDTH;
    if (own) width = Math.min(width, nativeWidth(own));
    else if (scan !== null) width = Math.min(width, scan);
    return Math.max(LO_WIDTH, width);
  });
}

export type HiCrop = { jpeg: Buffer; thumb: Buffer; w: number; h: number };

/** Cuts a figure out of a page drawn at any size, the same way the 1400 px crop was cut (whole pixels from the box's
 *  fractions), then brings it to `width / page width` of that size when the figure is worth less than the drawing,
 *  and to FIG_MAX_EDGE on its long edge at most. Never enlarged. */
export async function cutFigure(page: RawImage, box: FracBox, width = page.width): Promise<HiCrop> {
  const W = page.width, H = page.height;
  const left = Math.max(0, Math.round(box.x * W)), top = Math.max(0, Math.round(box.y * H));
  const cw = Math.max(1, Math.min(W - left, Math.round(box.w * W))), ch = Math.max(1, Math.min(H - top, Math.round(box.h * H)));
  const scale = Math.min(1, width / W, FIG_MAX_EDGE / Math.max(cw, ch));
  const w = Math.max(1, Math.round(cw * scale)), h = Math.max(1, Math.round(ch * scale));
  let region = sharp(page.data, { raw: { width: W, height: H, channels: 3 } }).extract({ left, top, width: cw, height: ch });
  if (w !== cw || h !== ch) region = region.resize({ width: w, height: h, fit: 'fill', kernel: 'lanczos3' });
  const pixels = await region.raw().toBuffer();
  const input = { raw: { width: w, height: h, channels: 3 as const } };
  const [jpeg, thumb] = await Promise.all([
    sharp(pixels, input).jpeg(FIG_JPEG).toBuffer(),
    sharp(pixels, input).resize({ width: FIG_THUMB_WIDTH, withoutEnlargement: true }).webp(FIG_THUMB_WEBP).toBuffer(),
  ]);
  return { jpeg, thumb, w, h };
}

/** The sharp crops of the figures on one PDF page, or null for a figure not worth cutting again (it gains less than
 *  MIN_GAIN over the 1400 px page). The page is drawn once, at the largest width any of its figures is worth. */
export async function hiCrops(pdf: string, pdfPage: number, b: PageBox, boxes: FracBox[]): Promise<(HiCrop | null)[]> {
  if (!boxes.length) return [];
  const widths = usefulWidths(b, await pageImages(pdf, pdfPage), boxes);
  const worth = widths.map((w) => w >= LO_WIDTH * MIN_GAIN);
  if (!worth.some(Boolean)) return boxes.map(() => null);
  const drawWidth = Math.max(...widths.filter((_, i) => worth[i]));
  const page = await renderPageRaw(pdf, pdfPage, drawWidth);
  const out: (HiCrop | null)[] = [];
  for (const [i, box] of boxes.entries()) out.push(worth[i] ? await cutFigure(page, box, widths[i]!) : null);
  return out;
}

/** How alike two pictures are at size w x h, in grey: mean absolute difference (0..255) and correlation (-1..1).
 *  Both are blurred a little first: thin lines drawn at two sizes differ pixel by pixel (anti-aliasing) though the
 *  picture is the same, while another picture differs at every scale. */
export async function likeness(a: Buffer, b: Buffer, w: number, h: number): Promise<{ mad: number; corr: number }> {
  const grey = (x: Buffer) => sharp(x).resize({ width: w, height: h, fit: 'fill', kernel: 'lanczos3' }).greyscale().blur(1.5).raw().toBuffer();
  const [p, q] = await Promise.all([grey(a), grey(b)]);
  const n = Math.min(p.length, q.length);
  let sa = 0, sb = 0, sab = 0, saa = 0, sbb = 0, d = 0;
  for (let i = 0; i < n; i++) { const x = p[i]!, y = q[i]!; sa += x; sb += y; sab += x * y; saa += x * x; sbb += y * y; d += Math.abs(x - y); }
  const cov = sab / n - (sa / n) * (sb / n), va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
  const corr = va < 1 || vb < 1 ? (Math.abs(sa - sb) / n < 8 ? 1 : 0) : cov / Math.sqrt(va * vb);
  return { mad: d / n, corr };
}
