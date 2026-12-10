// Counts what the archives hold, without any AI: chapters and pages per book, and the files that are not chapters.
// The result (_work/inventory.json) is what the cost and disk projections are made from.
//   pnpm exec tsx scripts/library/inventory.mts [--keep id,id]     (--keep leaves those books unpacked)
// Each archive is unpacked into its own folder, measured and removed again, one at a time.
import fs from 'node:fs';
import path from 'node:path';
import { WORK } from '../../src/library/ingest/paths.js';
import { pdfInfo } from '../../src/library/ingest/pdf.js';
import { readScope } from '../../src/library/ingest/scope.js';
import { archiveState, removeUnpacked, unpack } from '../../src/library/ingest/unpack.js';
import { readJson, writeJsonAtomic } from '../../src/library/ingest/status.js';

export type Inventory = Record<string, { state: string; chapters: Record<string, number>; prelims: number; extras: string[]; pdfBytes: number; scopeChapters: number; note?: string }>;

const keepArg = process.argv.indexOf('--keep');
const keep = new Set(keepArg > 0 ? (process.argv[keepArg + 1] ?? '').split(',') : []);
const file = path.join(WORK, 'inventory.json');
const inv: Inventory = readJson<Inventory>(file) ?? {};

for (const b of readScope()) {
  if (inv[b.id]?.state === 'ok') continue;
  const state = archiveState(b.id);
  if (state !== 'ok') { inv[b.id] = { state, chapters: {}, prelims: 0, extras: [], pdfBytes: 0, scopeChapters: b.chapters }; console.log(`${b.id}: archive ${state}`); writeJsonAtomic(file, inv); continue; }
  try {
    const a = await unpack(b.id);
    const chapters: Record<string, number> = {};
    let pdfBytes = 0;
    for (const [n, f] of [...a.chapters.entries()].sort((x, y) => x[0] - y[0])) {
      pdfBytes += fs.statSync(f).size;
      try { chapters[String(n)] = (await pdfInfo(f)).pages; } catch (e: any) { chapters[String(n)] = -1; console.log(`  ${b.id} ch${n}: ${String(e?.message).slice(0, 100)}`); }
    }
    const prelims = a.prelims ? (await pdfInfo(a.prelims).catch(() => ({ pages: -1 }))).pages : 0;
    const count = Object.keys(chapters).length;
    inv[b.id] = { state: 'ok', chapters, prelims, extras: a.extras, pdfBytes, scopeChapters: b.chapters, ...(count !== b.chapters ? { note: `the list says ${b.chapters} chapters, the archive has ${count}` } : {}) };
    console.log(`${b.id}: ${count} chapters, ${Object.values(chapters).reduce((s, x) => s + Math.max(0, x), 0)} pages, prelims ${prelims}, extras ${a.extras.join(' ') || '-'}${inv[b.id]!.note ? ` (${inv[b.id]!.note})` : ''}`);
  } catch (e: any) {
    inv[b.id] = { state: 'error', chapters: {}, prelims: 0, extras: [], pdfBytes: 0, scopeChapters: b.chapters, note: String(e?.message).slice(0, 200) };
    console.log(`${b.id}: ERROR ${inv[b.id]!.note}`);
  }
  if (!keep.has(b.id)) await removeUnpacked(b.id);
  writeJsonAtomic(file, inv);
}
const ok = Object.values(inv).filter((x) => x.state === 'ok');
const pages = ok.reduce((s, x) => s + Object.values(x.chapters).reduce((t, y) => t + Math.max(0, y), 0), 0);
console.log(`\n${ok.length} books, ${ok.reduce((s, x) => s + Object.keys(x.chapters).length, 0)} chapters, ${pages} pages; not ok: ${Object.entries(inv).filter(([, x]) => x.state !== 'ok').map(([k]) => k).join(' ') || 'none'}`);
