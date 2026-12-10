// Pilot tool: find figure boxes on pages with different models and draw them on the page, to compare by eye.
//   pnpm exec tsx scripts/library/try-boxes.mts <understand.json> <bookId> <chapter> <pages: 2,3,5> <models: quick,extract,understand>
// Red = the model's box, green = the box after fitting to the ink. Pictures go to _work/try/boxes/.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { libFiles } from '../../src/library/files.js';
import { fitBox, inkMap, locateFigures, boxProblem } from '../../src/library/ingest/boxes.js';
import { rel, WORK } from '../../src/library/ingest/paths.js';
import type { RawChapter } from '../../src/library/ingest/understand.js';

const [jsonFile, bookId = 'jesc1', chS = '9', pagesS = '', modelsS = 'quick,extract'] = process.argv.slice(2);
const raw = JSON.parse(fs.readFileSync(jsonFile!, 'utf8')) as RawChapter;
const ch = Number(chS);
const want = pagesS ? new Set(pagesS.split(',').map(Number)) : null;
const outDir = path.join(WORK, 'try', 'boxes');
fs.mkdirSync(outDir, { recursive: true });
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

for (const modelSpec of modelsS.split(',')) {
  const [model, res] = modelSpec.split('@');
  let usd = 0, ms = 0, calls = 0, found = 0, asked = 0;
  for (const p of raw.pages) {
    if (!p.figures.length || (want && !want.has(p.n))) continue;
    const jpeg = (await libFiles.read(rel.page(bookId, ch, p.n)))!;
    const meta = await sharp(jpeg).metadata();
    const W = meta.width!, H = meta.height!;
    const t0 = Date.now();
    const { located, usage } = await locateFigures(jpeg, p.figures, { model: model as any, ...(res ? { mediaResolution: res as any } : {}) });
    usd += usage.costUsd; ms += Date.now() - t0; calls++; asked += p.figures.length;
    const ink = await inkMap(jpeg);
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`;
    for (const l of located) {
      if (!l.box) { console.log(`  ${modelSpec} p${p.n} f${l.k}: not found (${p.figures[l.k - 1]!.label})`); continue; }
      found++;
      const fit = fitBox(ink, l.box);
      const bad = boxProblem(fit);
      const r = (b: { x: number; y: number; w: number; h: number }, color: string, dash = '') => `<rect x="${b.x * W}" y="${b.y * H}" width="${b.w * W}" height="${b.h * H}" fill="none" stroke="${color}" stroke-width="5" ${dash}/>`;
      svg += r(l.box, 'red', 'stroke-dasharray="14 8"') + r(fit.box, bad ? 'orange' : 'lime');
      svg += `<rect x="${fit.box.x * W}" y="${Math.max(0, fit.box.y * H - 34)}" width="${Math.min(W, 380)}" height="32" fill="black"/><text x="${fit.box.x * W + 6}" y="${Math.max(24, fit.box.y * H - 10)}" font-size="24" fill="white" font-family="Helvetica">f${l.k} ${esc(p.figures[l.k - 1]!.label || p.figures[l.k - 1]!.kind)}${bad ? ' BAD: ' + bad : ''}</text>`;
    }
    svg += '</svg>';
    // sharp resizes before it composites, whatever the order of the calls: so two steps
    const drawn = await sharp(jpeg).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();
    const out = await sharp(drawn).resize({ width: 900 }).jpeg({ quality: 70 }).toBuffer();
    fs.writeFileSync(path.join(outDir, `${bookId}-${ch}-p${String(p.n).padStart(3, '0')}-${modelSpec.replace('@', '_')}.jpg`), out);
  }
  console.log(`${modelSpec}: ${calls} pages, ${found}/${asked} boxes, $${usd.toFixed(4)} ($${(usd / Math.max(1, calls)).toFixed(5)}/page), ${(ms / Math.max(1, calls)).toFixed(0)} ms/page`);
}
