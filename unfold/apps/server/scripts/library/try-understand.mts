// Pilot tool: run the chapter pass on a few pages in different ways and print what each costs.
//   pnpm exec tsx scripts/library/try-understand.mts <bookId> <chapter> <firstPage> <lastPage> <variant,variant,...>
// Variants: med-text, med, high-text, high, pdf (the whole chapter PDF as one part; first/last are ignored).
import fs from 'node:fs';
import path from 'node:path';
import { generateJson, pdfPart } from '../../src/gemini.js';
import { libFiles } from '../../src/library/files.js';
import { rel, unpackDir, WORK } from '../../src/library/ingest/paths.js';
import { renderChapter } from '../../src/library/ingest/render.js';
import { readScope, titleOf } from '../../src/library/ingest/scope.js';
import { understandPages, type RawChapter } from '../../src/library/ingest/understand.js';

const [bookId = 'jesc1', chS = '9', firstS = '1', lastS = '12', variantsS = 'med-text'] = process.argv.slice(2);
const ch = Number(chS), first = Number(firstS), last = Number(lastS);
const book = readScope().find((b) => b.id === bookId)!;
const pdf = path.join(unpackDir(bookId), `${bookId}${String(ch).padStart(2, '0')}.pdf`);
const t0 = Date.now();
const { pages } = await renderChapter({ pdf, tmpDir: path.join(WORK, 'tmp', `${bookId}-${ch}`), relPage: (n) => rel.page(bookId, ch, n), relThumb: (n) => rel.pageThumb(bookId, ch, n) });
console.log(`rendered ${pages.length} pages in ${Date.now() - t0} ms`);
const outDir = path.join(WORK, 'try');
fs.mkdirSync(outDir, { recursive: true });

for (const vv of variantsS.split(',')) {
  // "extract@med" runs the variant on another model key; "@medium" after that sets the thinking level
  const [modelKey, v = modelKey!, think] = vv.includes('@') ? vv.split('@') : ['understand', vv];
  const t1 = Date.now();
  let raw: RawChapter, usage: any;
  if (v === 'pdf') {
    const r = await generateJson<RawChapter>({
      model: 'understand', label: 'ingest-try', thinking: 'low', temperature: 0.2, maxTokens: 2500 + 900 * pages.length,
      system: 'Describe every page of this textbook chapter PDF. Return JSON {"title": "...", "pages": [{"n": 1, "printed": "", "heading": "", "summary": "one sentence", "figures": [{"label": "", "shows": "one sentence"}]}]}',
      parts: [pdfPart(fs.readFileSync(pdf)), { text: `The PDF has ${pages.length} pages. One entry per page.` }],
    });
    raw = r.json; usage = r.usage;
  } else {
    const sel = pages.filter((p) => p.n >= first && p.n <= last);
    const input = { bookTitle: titleOf(book), classLevel: book.classLevel, subjectLabel: book.subjectLabel, language: book.language, chapter: ch, totalPages: pages.length,
      pages: await Promise.all(sel.map(async (p) => ({ n: p.n, jpeg: (await libFiles.read(rel.page(bookId, ch, p.n)))!, text: p.text }))) };
    const r = await understandPages(input, { mediaResolution: v.startsWith('med') ? 'medium' : v.startsWith('high') ? 'high' : v.startsWith('low') ? 'low' : undefined, withText: v.endsWith('-text'), model: modelKey as any, ...(think ? { thinking: think as any } : {}) });
    raw = r.raw; usage = r.usage;
  }
  const n = raw.pages?.length ?? 0;
  const figs = (raw.pages ?? []).reduce((s, p) => s + (p.figures?.length ?? 0), 0);
  console.log(`${vv}: ${usage.model} ${usage.inTokens} in, ${usage.outTokens} out + ${usage.thoughtTokens} thought, $${usage.costUsd.toFixed(4)} (${(usage.costUsd / Math.max(1, n)).toFixed(5)}/page), ${Date.now() - t1} ms, ${n} pages, ${figs} figures`);
  fs.writeFileSync(path.join(outDir, `${bookId}-${ch}-${vv.replace(/@/g, '_')}-${first}-${last}.json`), JSON.stringify(raw, null, 1));
}
