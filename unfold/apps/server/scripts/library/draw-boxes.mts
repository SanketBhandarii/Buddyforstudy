// Pilot tool, no model calls: draws the cached boxes of a chapter on its pages, to check them by eye.
//   pnpm exec tsx scripts/library/draw-boxes.mts <bookId> <chapter> [pages: 5,15] [outDir]
// Red dashed: first model's box. Blue dashed: the retry model's box. Green: the stored figure box.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { LibChapter } from '@living-book/scene';
import { libFiles } from '../../src/library/files.js';
import { bookWorkDir, chKey, rel, WORK } from '../../src/library/ingest/paths.js';
import { readJson } from '../../src/library/ingest/status.js';

const [bookId = 'jesc1', chS = '9', pagesS = '', outArg] = process.argv.slice(2);
const ch = Number(chS);
const want = pagesS ? new Set(pagesS.split(',').map(Number)) : null;
const outDir = outArg ?? path.join(WORK, 'try', 'drawn');
fs.mkdirSync(outDir, { recursive: true });
const cache = readJson<{ boxes: Record<string, { first: { k: number; box: any }[]; retry?: { k: number; box: any }[] }> }>(path.join(bookWorkDir(bookId), chKey(ch), 'figures.json'));
const chapter = await libFiles.readJson<LibChapter>(rel.chapter(bookId, ch));
if (!cache || !chapter) { console.error('no cache or chapter'); process.exit(1); }
for (const [nS, e] of Object.entries(cache.boxes)) {
  const n = Number(nS);
  if (want && !want.has(n)) continue;
  const jpeg = (await libFiles.read(rel.page(bookId, ch, n)))!;
  const { width: W = 0, height: H = 0 } = await sharp(jpeg).metadata();
  const r = (b: any, color: string, dash = '') => b ? `<rect x="${b.x * W}" y="${b.y * H}" width="${b.w * W}" height="${b.h * H}" fill="none" stroke="${color}" stroke-width="5" ${dash}/>` : '';
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`;
  for (const l of e.first) svg += r(l.box, 'red', 'stroke-dasharray="14 8"');
  for (const l of e.retry ?? []) svg += r(l.box, 'blue', 'stroke-dasharray="6 6"');
  const page = chapter.pages.find((p) => p.n === n);
  for (const f of page?.figures ?? []) svg += r(f.box, 'lime') + `<text x="${f.box.x * W + 6}" y="${f.box.y * H + 28}" font-size="26" fill="black" font-family="Helvetica" stroke="white" stroke-width="1">${f.id.split('-').pop()} ${f.kind} ${f.simScore}</text>`;
  svg += '</svg>';
  const drawn = await sharp(jpeg).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();
  fs.writeFileSync(path.join(outDir, `${bookId}-${ch}-p${String(n).padStart(3, '0')}.jpg`), await sharp(drawn).resize({ width: 800 }).jpeg({ quality: 70 }).toBuffer());
}
console.log(`drawn to ${outDir}`);
