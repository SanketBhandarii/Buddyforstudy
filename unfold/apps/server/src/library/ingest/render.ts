// Draws the pages of one chapter PDF: a page image 1400 px wide, a 320 px thumbnail, and the page text.
// Pictures are drawn a few pages at a time so the big uncompressed files never fill the disk.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { libFiles } from '../files.js';
import { pdfInfo, pageTexts, readPpm, renderPages, type PdfInfo } from './pdf.js';
import { cleanText } from './text.js';

export const PAGE_WIDTH = 1400;
export const THUMB_WIDTH = 320;
// mozjpeg at 76 keeps print-size text clean at about 200 KB a page (measured on Curiosity 6 and Joyful Mathematics 1)
const PAGE_JPEG = { quality: 76, mozjpeg: true } as const;
const THUMB_WEBP = { quality: 72 } as const;

export type RenderedPage = { n: number; w: number; h: number; text: string };

/** Renders every page that is not on disk yet. `relPage(n)` etc. give the library paths for page n.
 *  `range`: the chapter is pages first..last of a bigger PDF (an open book in one file). Its pages are drawn and read
 *  straight from that PDF with -f/-l and numbered 1.. in the chapter; no copy of the PDF or of a page is written.
 *  `info`: the PDF's pdfinfo, when the caller already has it. */
export async function renderChapter(opts: {
  pdf: string; tmpDir: string;
  relPage: (n: number) => string; relThumb: (n: number) => string;
  onPage?: (n: number) => void;
  range?: { first: number; last: number }; info?: PdfInfo;
}): Promise<{ info: PdfInfo; pages: RenderedPage[] }> {
  const info = opts.info ?? await pdfInfo(opts.pdf);
  const off = opts.range ? opts.range.first - 1 : 0;
  const count = opts.range ? opts.range.last - opts.range.first + 1 : info.pages;
  if (opts.range && (opts.range.first < 1 || opts.range.last > info.pages || count < 1)) throw new Error(`pages ${opts.range.first}-${opts.range.last} are not in a PDF of ${info.pages} pages`);
  const texts = (await pageTexts(opts.pdf, info, opts.range)).map(cleanText);
  const pages: RenderedPage[] = [];
  const todo: number[] = [];
  for (let n = 1; n <= count; n++) {
    const have = (await libFiles.exists(opts.relPage(n))) && (await libFiles.exists(opts.relThumb(n)));
    if (!have) { todo.push(n); continue; }
    const m = await sharp(path.join(libFiles.home, opts.relPage(n))).metadata();
    if (!m.width || !m.height) { todo.push(n); continue; }
    pages.push({ n, w: m.width, h: m.height, text: texts[n - 1] ?? '' });
  }
  const BATCH = 6;
  for (let i = 0; i < todo.length;) {
    // one run of pdftoppm covers consecutive pages
    let j = i;
    while (j + 1 < todo.length && todo[j + 1] === todo[j]! + 1 && j - i + 1 < BATCH) j++;
    const first = todo[i]!, last = todo[j]!;
    await fs.promises.rm(opts.tmpDir, { recursive: true, force: true });
    const drawn = await renderPages(opts.pdf, first + off, last + off, PAGE_WIDTH, opts.tmpDir);
    const files = new Map([...drawn.entries()].map(([src, f]) => [src - off, f] as const));
    await Promise.all([...files.entries()].map(async ([n, file]) => {
      const raw = readPpm(file);
      const input = { raw: { width: raw.width, height: raw.height, channels: 3 as const } };
      const [jpg, thumb] = await Promise.all([
        sharp(raw.data, input).jpeg(PAGE_JPEG).toBuffer(),
        sharp(raw.data, input).resize({ width: THUMB_WIDTH }).webp(THUMB_WEBP).toBuffer(),
      ]);
      await libFiles.write(opts.relPage(n), jpg);
      await libFiles.write(opts.relThumb(n), thumb);
      pages.push({ n, w: raw.width, h: raw.height, text: texts[n - 1] ?? '' });
      opts.onPage?.(n);
    }));
    await fs.promises.rm(opts.tmpDir, { recursive: true, force: true });
    i = j + 1;
  }
  pages.sort((a, b) => a.n - b.n);
  return { info, pages };
}

/** The book's cover: the ready-made picture if the archive has one, else page `page` (default 1) of the prelims. */
export async function renderCover(opts: { prelims?: string; page?: number; coverJpg?: string; tmpDir: string; relCover: string }): Promise<boolean> {
  if (await libFiles.exists(opts.relCover)) return true;
  if (opts.prelims) {
    const page = opts.page ?? 1;
    await fs.promises.rm(opts.tmpDir, { recursive: true, force: true });
    const files = await renderPages(opts.prelims, page, page, PAGE_WIDTH, opts.tmpDir);
    const raw = readPpm(files.get(page)!);
    const jpg = await sharp(raw.data, { raw: { width: raw.width, height: raw.height, channels: 3 } }).jpeg(PAGE_JPEG).toBuffer();
    await fs.promises.rm(opts.tmpDir, { recursive: true, force: true });
    await libFiles.write(opts.relCover, jpg);
    return true;
  }
  if (opts.coverJpg) {
    // re-encode: the file from the archive is never copied as it is
    const jpg = await sharp(opts.coverJpg).rotate().resize({ width: PAGE_WIDTH, withoutEnlargement: true }).jpeg(PAGE_JPEG).toBuffer();
    await libFiles.write(opts.relCover, jpg);
    return true;
  }
  return false;
}
