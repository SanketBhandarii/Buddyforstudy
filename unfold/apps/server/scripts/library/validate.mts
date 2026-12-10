// Checks the library files the ingestion wrote. No model calls, nothing is changed.
//   pnpm exec tsx scripts/library/validate.mts [--books id,id] [--quick]
// Every JSON must match the types (schema.ts mirrors library.ts), every file it names must exist, the sizes stored
// must be the sizes on disk, boxes must lie inside the page, and what we wrote ourselves must be English and short.
// --quick skips reading the size of every picture. Prints counts per book; exits 1 when anything is wrong.
// School books come from catalog.json and the NCERT list; open books from catalogs/<collection>.json. An open book
// must carry its own credit, an open licence we host under, its licence's address and its source; a book without a
// class must have a level.
import fs from 'node:fs';
import sharp from 'sharp';
import type { LibBook, LibCatalog, LibChapter } from '@living-book/scene';
import { pageIdOf } from '@living-book/scene';
import { COLLECTIONS, collectionCatalogFile } from '../../src/library/catalog.js';
import { libFiles } from '../../src/library/files.js';
import { OPEN_LICENCES } from '../../src/library/ingest/manifest.js';
import { rel, relOfUrl, scopeFile } from '../../src/library/ingest/paths.js';
import * as S from '../../src/library/ingest/schema.js';
import { chapterPdfUrl, editionOf, readScope, type ScopeBook } from '../../src/library/ingest/scope.js';

const args = process.argv.slice(2);
const only = (() => { const i = args.indexOf('--books'); return i >= 0 ? new Set(args[i + 1]!.split(',')) : null; })();
const quick = args.includes('--quick');

const errors: string[] = [];
const warnings: string[] = [];
const err = (where: string, msg: string) => { errors.push(`${where}: ${msg}`); };
const warn = (where: string, msg: string) => { warnings.push(`${where}: ${msg}`); };
const zodErr = (where: string, e: any) => { for (const i of e.issues.slice(0, 5)) err(where, `${i.path.join('.')}: ${i.message}`); };

const DEVA_ALL = /\p{Script=Devanagari}/gu;
/** what we write ourselves: English, our own words, short */
/** `hindi`: the book is a Hindi reader. `tag`: a concept or topic name, not a sentence. */
function ours(where: string, s: string | undefined, max: number, hindi = false, tag = false) {
  if (!s) return;
  // a Hindi word quoted in an English sentence is fine; a sentence in Hindi is not. In a Hindi reader a concept is
  // often a Hindi word or letter ("कारक", "झ"), and a description lists the letters and words on the page, so more
  // Hindi is right there; a description must still be an English sentence.
  const deva = (s.match(DEVA_ALL) ?? []).length, latin = (s.match(/[A-Za-z]/g) ?? []).length;
  const most = hindi ? (tag ? 1 : 0.6) : 0.3;
  if (deva > most * (deva + latin)) err(where, `not English: "${s.slice(0, 60)}"`);
  if (s.length > max) warn(where, `long (${s.length} characters): "${s.slice(0, 60)}..."`);
}

async function fileOk(where: string, url: string | undefined, size?: { w: number; h: number }) {
  if (!url) return;
  const r = relOfUrl(url);
  if (!r) { err(where, `not a library address: ${url}`); return; }
  if (!(await libFiles.exists(r))) { err(where, `missing file ${r}`); return; }
  if (size && !quick) {
    const m = await sharp(`${libFiles.home}/${r}`).metadata();
    if (Math.abs((m.width ?? 0) - size.w) > 1 || Math.abs((m.height ?? 0) - size.h) > 1) err(where, `${r} is ${m.width}x${m.height}, the JSON says ${size.w}x${size.h}`);
  }
}

// a library of open books alone (a trial folder) has no NCERT list and no catalog.json
const scope: ScopeBook[] = fs.existsSync(scopeFile) ? readScope() : [];
const ids = new Set(scope.map((b) => b.id));
const counts: Record<string, { ready: boolean; chapters: number; pages: number; figures: number; kinds: Record<string, number>; pageKinds: Record<string, number>; sim3: number }> = {};

/** Every book to check: the school books in scope, then the books of each other collection's catalog. */
type Job = { id: string; entry?: LibBook; sb?: ScopeBook; file: string };
const jobs: Job[] = [];
const allIds = new Set<string>();
const cat = await libFiles.readJson<LibCatalog>(rel.catalog);
if (scope.length) {
  if (!cat) err('catalog.json', 'missing');
  else {
    const r = S.catalog.safeParse(cat);
    if (!r.success) zodErr('catalog.json', r.error);
    const seen = new Set<string>();
    for (const b of cat.books) { if (seen.has(b.id)) err('catalog.json', `${b.id} twice`); seen.add(b.id); if (!ids.has(b.id)) err('catalog.json', `${b.id} is not in scope`); }
    for (const id of ids) if (!seen.has(id)) err('catalog.json', `${id} is missing`);
  }
  for (const sb of scope) { jobs.push({ id: sb.id, sb, entry: cat?.books.find((b) => b.id === sb.id), file: 'catalog.json' }); allIds.add(sb.id); }
}
for (const col of COLLECTIONS.filter((c) => c.kind === 'open')) {
  const file = collectionCatalogFile(col.id);
  const oc = await libFiles.readJson<LibCatalog>(file);
  if (!oc) continue;
  const r = S.catalog.safeParse(oc);
  if (!r.success) zodErr(file, r.error);
  for (const b of oc.books) {
    if (allIds.has(b.id)) { err(file, `${b.id} is listed twice in the library`); continue; }
    if (b.collection !== col.id) err(file, `${b.id} says collection ${b.collection}`);
    allIds.add(b.id); jobs.push({ id: b.id, entry: b, file });
  }
}

for (const { id, sb, entry, file } of jobs) {
  if (only && !only.has(id)) continue;
  const where = `books/${id}`;
  const book = await libFiles.readJson<LibBook>(rel.book(id));
  if (!book) { if (entry?.ready) err(where, 'ready in the catalogue but has no book.json'); continue; }
  const pb = S.book.safeParse(book);
  if (!pb.success) zodErr(`${where}/book.json`, pb.error);
  if (entry && JSON.stringify(entry) !== JSON.stringify(book)) err(where, `the line in ${file} differs from book.json (run the ingestion again)`);
  if (sb) {
    if (book.publisher !== 'NCERT' || book.credit !== '© NCERT' || !book.sourceUrl) err(where, 'NCERT publisher, credit or sourceUrl missing');
    if (book.edition !== editionOf(sb)) err(where, `edition ${book.edition}, expected ${editionOf(sb)}`);
  } else {
    // an open book: its own credit, a licence we host under, the licence's text, its source
    if (book.source !== 'open') err(where, `source ${book.source}, expected open`);
    if (!book.credit || !book.sourceUrl) err(where, 'credit or sourceUrl missing');
    if (!book.licence || !(book.licence in OPEN_LICENCES)) err(where, `licence "${book.licence}" is not one we host under`);
    else if (!book.licenceUrl || !OPEN_LICENCES[book.licence]!.test(book.licenceUrl)) err(where, `licenceUrl ${book.licenceUrl} is not the text of ${book.licence}`);
  }
  if (!book.classLevel && !book.level) err(where, 'a book without a class needs a level');
  if (book.coverThumbUrl && !book.coverUrl) err(where, 'a cover thumbnail without a cover');
  await fileOk(`${where} cover`, book.coverUrl);
  await fileOk(`${where} cover thumbnail`, book.coverThumbUrl);
  const hindi = book.language === 'hi';
  const c = counts[id] = { ready: book.ready, chapters: 0, pages: 0, figures: 0, kinds: {} as Record<string, number>, pageKinds: {} as Record<string, number>, sim3: 0 };
  let pageSum = 0;
  for (const ref of book.chapters) {
    const cw = `${where}/ch${String(ref.n).padStart(2, '0')}`;
    ours(`${cw} summary`, ref.summary, 400, hindi);
    const ch = await libFiles.readJson<LibChapter>(rel.chapter(id, ref.n));
    if (!ch) { if (book.ready) err(cw, 'missing chapter file of a ready book'); continue; }
    c.chapters++;
    const pc = S.chapter.safeParse(ch);
    if (!pc.success) zodErr(cw, pc.error);
    if (ch.bookId !== id || ch.n !== ref.n) err(cw, 'bookId or n does not match');
    if (ch.title !== ref.title || ch.pageCount !== ref.pageCount) err(cw, 'title or pageCount differs from book.json');
    if (sb ? ch.pdfUrl !== chapterPdfUrl(id, ref.n) : !ch.pdfUrl?.startsWith('https://')) err(cw, `pdfUrl ${ch.pdfUrl}`);
    if (ch.pageCount !== ch.pages.length) err(cw, `pageCount ${ch.pageCount} but ${ch.pages.length} pages`);
    pageSum += ch.pageCount;
    ours(`${cw} summary`, ch.summary, 400, hindi);
    for (const t of ch.topics ?? []) ours(`${cw} topic`, t, 80, hindi, true);
    for (const [i, p] of ch.pages.entries()) {
      const pw = `${cw} p${p.n}`;
      if (p.n !== i + 1 || p.id !== pageIdOf(id, ref.n, p.n) || p.chapter !== ref.n || p.bookId !== id) err(pw, `bad id or number (${p.id})`);
      await fileOk(pw, p.imageUrl, { w: p.w, h: p.h });
      await fileOk(pw, p.thumbUrl);
      if (!(await libFiles.exists(rel.pageText(id, ref.n, p.n)))) err(pw, 'missing text file');
      ours(`${pw} summary`, p.summary, 400, hindi);
      for (const t of p.concepts) ours(`${pw} concept`, t, 80, hindi, true);
      c.pages++;
      c.pageKinds[p.kind] = (c.pageKinds[p.kind] ?? 0) + 1;
      for (const [k, f] of p.figures.entries()) {
        const fw = `${pw} f${k + 1}`;
        if (f.id !== `${p.id}-f${k + 1}` || f.pageId !== p.id || f.bookId !== id || f.chapter !== ref.n) err(fw, `bad id (${f.id})`);
        if (f.box.x + f.box.w > 1.0001 || f.box.y + f.box.h > 1.0001 || f.box.x < 0 || f.box.y < 0) err(fw, 'box outside the page');
        // a crop is cut from the page drawn at 1400 px or larger (hires.ts): at least the box's size on the page image,
        // and of the box's shape
        // (the scale is read off the longer side: on a very tall or very wide crop the shorter side is a few dozen
        // pixels, and its rounding would look like another shape)
        const bw = f.box.w * p.w, bh = f.box.h * p.h, wide = f.w >= f.h, s = wide ? f.w / bw : f.h / bh;
        const off = wide ? Math.abs(f.h - s * bh) : Math.abs(f.w - s * bw);
        if (f.w < bw - 2 || f.h < bh - 2 || off > 1.5 + 1.5 * s) err(fw, `box ${bw.toFixed(0)}x${bh.toFixed(0)} px but crop ${f.w}x${f.h}`);
        await fileOk(fw, f.imageUrl, { w: f.w, h: f.h });
        await fileOk(fw, f.thumbUrl);
        ours(`${fw} shows`, f.shows, 400, hindi);
        ours(`${fw} simIdea`, f.simIdea, 300, hindi);
        for (const t of f.concepts) ours(`${fw} concept`, t, 80, hindi, true);
        if ((f.caption?.length ?? 0) > 300) warn(fw, 'caption over 300 characters');
        c.figures++;
        c.kinds[f.kind] = (c.kinds[f.kind] ?? 0) + 1;
        if (f.simScore >= 3) c.sim3++;
      }
    }
  }
  if (pageSum !== book.pageCount && book.ready) err(where, `pageCount ${book.pageCount} but chapters add up to ${pageSum}`);
}

console.log('book     ready chapters pages figures sim>=3  figure kinds');
for (const [id, c] of Object.entries(counts)) {
  console.log(`${id.padEnd(8)} ${String(c.ready).padEnd(5)} ${String(c.chapters).padStart(8)} ${String(c.pages).padStart(5)} ${String(c.figures).padStart(7)} ${String(c.sim3).padStart(6)}  ${Object.entries(c.kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
}
const tot = Object.values(counts);
console.log(`total: ${tot.filter((c) => c.ready).length} ready books of ${jobs.length} in the catalogues, ${tot.reduce((s, c) => s + c.chapters, 0)} chapters, ${tot.reduce((s, c) => s + c.pages, 0)} pages, ${tot.reduce((s, c) => s + c.figures, 0)} figures`);
console.log(`page kinds: ${JSON.stringify(tot.reduce((acc, c) => { for (const [k, v] of Object.entries(c.pageKinds)) acc[k] = (acc[k] ?? 0) + v; return acc; }, {} as Record<string, number>))}`);
if (warnings.length) { console.log(`\n${warnings.length} warnings:`); for (const w of warnings.slice(0, 30)) console.log(`  ${w}`); }
if (errors.length) { console.log(`\n${errors.length} ERRORS:`); for (const e of errors.slice(0, 80)) console.log(`  ${e}`); process.exit(1); }
console.log('\nvalid');
