// Cuts every figure of the library again, sharp: from its page drawn about twice as large (hires.ts), straight from
// the source PDF, with the box already stored for it. Same file names; the crop's thumbnail is made again and the
// figure's w and h in the chapter JSON are set to the new size. No model is asked anything.
//
//   cd apps/server && LIBRARY_DIR=<library> pnpm exec tsx scripts/library/recrop.mts [--books id,id] [--par 3]
//   ... recrop.mts --sample 300 --out <folder>     cuts a sample, compares it with the crops on disk, writes nothing
//                                                   into the library (old/new pairs and numbers go to <folder>)
//
// Where a library page comes from (the same mapping the ingestion used to draw it):
//   NCERT book   chapter n is the archive's <id><NN>.pdf (unpack.ts); library page p is PDF page p
//   open book    the one PDF named in its manifest (src/library/open/<id>.json, downloaded once into _raw/open/<id>/);
//                chapter n is PDF pages from..to (the manifest's ranges, or _work/books/<id>/chapters.json that the
//                ingestion kept); library page p is PDF page from + p - 1
// A chapter whose page count or page shape does not match its PDF is left alone and reported.
//
// Safe to stop and start again: progress is kept per book in _work/books/<id>/recrop.json; a finished chapter is not
// done again. Every file is written whole (write, then rename). A chapter's JSON is written after its crops; a run
// stopped between the two does that chapter again on the next start. Before a crop replaces the old one, the new one
// is shrunk to the old one's size and compared with it: a crop that does not match (a wrong page would not) is not
// written and is reported. The unpacked PDFs of a book are removed when the book is done (or the run stops). The run
// stops under 4 GB free disk (RECROP_MIN_FREE_GB). At most --par pages (default 3) are drawn at a time.
//
// Only figure crops (books/<id>/ch<NN>/p<NNN>-f<K>.jpg), their thumbnails (...-f<K>.t.webp) and the w/h of figures in
// books/<id>/ch<NN>.json are changed. Page images, page thumbnails, texts and covers are never touched.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { LibBook, LibChapter, LibFigure } from '@living-book/scene';
import { libFiles } from '../../src/library/files.js';
import { hiCrops, HI_WIDTH, likeness, type HiCrop } from '../../src/library/ingest/hires.js';
import { figureUrl } from '../../src/library/figureurl.js';
import { checkManifest, type ChapterRange } from '../../src/library/ingest/manifest.js';
import { bookWorkDir, rel, relOfUrl, WORK, rawZip } from '../../src/library/ingest/paths.js';
import { pdfInfo, type PdfInfo } from '../../src/library/ingest/pdf.js';
import { freeGb, log, readJson, setLogFile, writeJsonAtomic } from '../../src/library/ingest/status.js';
import { archiveState, removeUnpacked, unpack } from '../../src/library/ingest/unpack.js';
import { openPaths, sourcePdf } from '../../src/library/ingest/open.js';

const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--books')?.split(',').map((s) => s.trim()).filter(Boolean);
const PAR = Math.max(1, Math.min(3, Number(opt('--par') ?? 3)));
const SAMPLE = opt('--sample') ? Number(opt('--sample')) : 0;
const OUT = opt('--out');
const MIN_FREE_GB = Number(process.env.RECROP_MIN_FREE_GB || 4);
/** a new crop shrunk to the old one's size must be this close to it, else it is not written */
const MAX_MAD = 12, MIN_CORR = 0.85;
const MANIFESTS = path.resolve(import.meta.dirname, '../../src/library/open');

if (SAMPLE && !OUT) { console.error('--sample needs --out <folder>'); process.exit(1); }
setLogFile(path.join(WORK, 'recrop.log'));

type ChapterDone = { at: string; figures: number; recut: number; kept: number; mismatched: string[] };
type Progress = { width: number; chapters: Record<string, ChapterDone>; skipped?: Record<string, string>; done?: string };
const progressFile = (id: string) => path.join(bookWorkDir(id), 'recrop.json');

class Stop extends Error {}
function diskCheck() {
  const gb = freeGb();
  if (gb < MIN_FREE_GB) throw new Stop(`only ${gb.toFixed(1)} GB free on the disk (the run stops under ${MIN_FREE_GB} GB). Free some space and start it again: it goes on where it stopped.`);
}

/** runs fn over items, `limit` at a time */
async function pool<T>(items: T[], limit: number, fn: (x: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) await fn(items[next++]!); }));
}

/** Where each chapter of a book comes from: its PDF and the PDF page of its library page 1. */
type Source = { chapter(n: number): Promise<{ pdf: string; off: number; count: number; info: PdfInfo }>; cleanup(): Promise<void> };

const infos = new Map<string, PdfInfo>();
const infoOf = async (pdf: string) => { let i = infos.get(pdf); if (!i) { i = await pdfInfo(pdf); infos.set(pdf, i); } return i; };

async function sourceOf(book: LibBook): Promise<Source | string> {
  if (book.source === 'ncert') {
    const state = archiveState(book.id);
    if (state !== 'ok') return `its archive is ${state}`;
    const archive = await unpack(book.id);
    return {
      async chapter(n) {
        const pdf = archive.chapters.get(n);
        if (!pdf) throw new Error(`the archive has no PDF for chapter ${n}`);
        const info = await infoOf(pdf);
        return { pdf, off: 0, count: info.pages, info };
      },
      cleanup: () => removeUnpacked(book.id),
    };
  }
  if (book.source === 'open') {
    const file = path.join(MANIFESTS, `${book.id}.json`);
    if (!fs.existsSync(file)) return 'no manifest for it';
    const checked = checkManifest(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (!checked.ok) return `its manifest is not usable: ${checked.errors.join('; ')}`;
    const m = checked.manifest;
    const pdf = await sourcePdf(m, MANIFESTS);
    const info = await infoOf(pdf);
    let ranges: ChapterRange[];
    if (Array.isArray(m.chapters)) ranges = m.chapters.map((c, i) => ({ n: i + 1, ...c }));
    else {
      // the chapters the ingestion found and kept; found again only by a model, which this run never asks
      const kept = readJson<{ chapters: ChapterRange[]; pages: number }>(openPaths.chapters(m.id));
      if (!kept?.chapters.length) return 'the chapters the ingestion found are not on disk';
      if (kept.pages !== info.pages) return `the kept chapters are for a PDF of ${kept.pages} pages, this one has ${info.pages}`;
      ranges = kept.chapters;
    }
    return {
      async chapter(n) {
        const r = ranges.find((c) => c.n === n);
        if (!r) throw new Error(`no page range for chapter ${n}`);
        return { pdf, off: r.from - 1, count: r.to - r.from + 1, info };
      },
      cleanup: async () => {},
    };
  }
  return `source "${book.source}" has no PDF here`;
}

// ---- sample mode: numbers and pairs, nothing written into the library
type SampleRow = { id: string; old: string; oldW: number; oldH: number; newW: number; newH: number; mad: number; corr: number; oldBytes: number; newBytes: number; left?: boolean };
const sampleRows: SampleRow[] = [];

async function doChapter(book: LibBook, src: Source, n: number, prog: Progress, sampleIds?: Set<string>): Promise<void> {
  const chRel = rel.chapter(book.id, n);
  const ch = await libFiles.readJson<LibChapter>(chRel);
  if (!ch) throw new Error('no chapter JSON');
  const figPages = ch.pages.filter((p) => p.figures.length && (!sampleIds || p.figures.some((f) => sampleIds.has(f.id))));
  if (!figPages.length) { if (!sampleIds) prog.chapters[n] = { at: new Date().toISOString(), figures: 0, recut: 0, kept: 0, mismatched: [] }; return; }
  const { pdf, off, count, info } = await src.chapter(n);
  // the mapping must hold before anything is cut: as many pages as the PDF part, each of the same shape
  if (ch.pages.length !== count) throw new Error(`the chapter has ${ch.pages.length} pages, its PDF part ${count}`);
  for (const p of figPages) {
    const b = info.boxes[p.n + off - 1];
    if (!b) throw new Error(`page ${p.n} is not in the PDF`);
    const w = b.crop[2] - b.crop[0], h = b.crop[3] - b.crop[1];
    const aspect = b.rot % 180 === 90 ? w / h : h / w;
    if (Math.abs(aspect - p.h / p.w) > 0.015 * aspect + 1.5 / p.w) throw new Error(`page ${p.n} has another shape in the PDF (${(p.h / p.w).toFixed(4)} vs ${aspect.toFixed(4)})`);
  }
  let recut = 0, kept = 0;
  const mismatched: string[] = [];
  await pool(figPages, PAR, async (p) => {
    const figs = sampleIds ? p.figures.filter((f) => sampleIds.has(f.id)) : p.figures;
    const crops = await hiCrops(pdf, p.n + off, info.boxes[p.n + off - 1]!, figs.map((f) => f.box));
    for (const [i, f] of figs.entries()) {
      const c = crops[i];
      const oldRel = relOfUrl(f.imageUrl)!;
      if (!c) { kept++; if (sampleIds) sampleRows.push(await sampleRow(f, oldRel, null)); continue; }
      if (sampleIds) { sampleRows.push(await sampleRow(f, oldRel, c)); continue; }
      const old = await libFiles.read(oldRel);
      if (old) {
        const m = await sharp(old).metadata();
        const like = await likeness(c.jpeg, old, m.width!, m.height!);
        if (like.mad > MAX_MAD || like.corr < MIN_CORR) {
          mismatched.push(`${f.id} (mad ${like.mad.toFixed(1)}, corr ${like.corr.toFixed(3)})`);
          continue;
        }
      }
      await libFiles.write(oldRel, c.jpeg);
      await libFiles.write(f.thumbUrl ? relOfUrl(f.thumbUrl)! : oldRel.replace(/\.jpg$/, '.t.webp'), c.thumb);
      f.w = c.w; f.h = c.h;
      // the same name holds another picture now: its address gets the current version, so a browser that kept the old
      // one asks again (raise FIGURES_VERSION in figureurl.ts before a run that cuts figures a second time)
      f.imageUrl = figureUrl(f.imageUrl);
      if (f.thumbUrl) f.thumbUrl = figureUrl(f.thumbUrl);
      recut++;
    }
  });
  if (sampleIds) return;
  if (recut) await libFiles.write(chRel, JSON.stringify(ch));
  for (const x of mismatched) log(`  ${book.id} ch${n}: NOT replaced, the new crop does not match the old one: ${x}`);
  prog.chapters[n] = { at: new Date().toISOString(), figures: figPages.reduce((s, p) => s + p.figures.length, 0), recut, kept, mismatched };
}

async function sampleRow(f: LibFigure, oldRel: string, c: HiCrop | null): Promise<SampleRow> {
  const old = (await libFiles.read(oldRel))!;
  const m = await sharp(old).metadata();
  const base: SampleRow = { id: f.id, old: oldRel, oldW: m.width!, oldH: m.height!, newW: m.width!, newH: m.height!, mad: 0, corr: 1, oldBytes: old.length, newBytes: old.length };
  if (!c) return { ...base, left: true };
  const like = await likeness(c.jpeg, old, m.width!, m.height!);
  fs.mkdirSync(OUT!, { recursive: true });
  fs.writeFileSync(path.join(OUT!, `${f.id}.old.jpg`), old);
  fs.writeFileSync(path.join(OUT!, `${f.id}.new.jpg`), c.jpeg);
  return { ...base, newW: c.w, newH: c.h, mad: like.mad, corr: like.corr, newBytes: c.jpeg.length };
}

async function bookIds(): Promise<string[]> {
  const ids = fs.readdirSync(path.join(libFiles.home, 'books')).filter((id) => fs.existsSync(path.join(libFiles.home, 'books', id, 'book.json'))).sort();
  return only ? ids.filter((id) => only.includes(id)) : ids;
}

const chaptersOf = (b: LibBook) => b.chapters.map((c) => c.n).filter((n) => fs.existsSync(path.join(libFiles.home, rel.chapter(b.id, n))));

async function runSample() {
  // figures spread over the books: the same number from each, chosen evenly through each book
  const ids = await bookIds();
  const books = (await Promise.all(ids.map((id) => libFiles.readJson<LibBook>(rel.book(id))))).filter((b): b is LibBook => !!b);
  const per = Math.max(1, Math.ceil(SAMPLE / books.length));
  let total = 0;
  for (const book of books) {
    const all: { n: number; id: string }[] = [];
    for (const n of chaptersOf(book)) {
      const ch = await libFiles.readJson<LibChapter>(rel.chapter(book.id, n));
      for (const p of ch?.pages ?? []) for (const f of p.figures) all.push({ n, id: f.id });
    }
    if (!all.length) continue;
    const pick = Array.from({ length: Math.min(per, all.length) }, (_, i) => all[Math.floor((i + 0.5) * all.length / Math.min(per, all.length))]!);
    const src = await sourceOf(book);
    if (typeof src === 'string') { log(`${book.id}: left as it is: ${src}`); continue; }
    try {
      for (const n of [...new Set(pick.map((x) => x.n))]) {
        await doChapter(book, src, n, { width: HI_WIDTH, chapters: {} }, new Set(pick.filter((x) => x.n === n).map((x) => x.id)))
          .catch((e) => log(`${book.id} ch${n}: ${e?.message || e}`));
      }
    } finally { await src.cleanup(); }
    total += pick.length;
    log(`sample: ${book.id} ${pick.length} figures (${total} so far)`);
  }
  const cut = sampleRows.filter((r) => !r.left);
  // the control: each new crop against ANOTHER figure's old crop (the next one cut), as a wrong page would give
  const wrong: { mad: number; corr: number }[] = [];
  for (const [i, r] of cut.entries()) {
    const o = cut[(i + 1) % cut.length]!;
    if (o === r) continue;
    wrong.push(await likeness(fs.readFileSync(path.join(OUT!, `${r.id}.new.jpg`)), fs.readFileSync(path.join(OUT!, `${o.id}.old.jpg`)), o.oldW, o.oldH));
  }
  fs.writeFileSync(path.join(OUT!, 'sample.json'), JSON.stringify({ rows: sampleRows, wrong }, null, 1));
  const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };
  const mads = cut.map((r) => r.mad), corrs = cut.map((r) => r.corr);
  console.log(`sample: ${sampleRows.length} figures from ${new Set(sampleRows.map((r) => r.old.split('/')[1])).size} books; ${cut.length} cut again, ${sampleRows.length - cut.length} left as they were`);
  console.log(`  difference (mean abs, 0-255): median ${q(mads, 0.5).toFixed(2)}, 95% ${q(mads, 0.95).toFixed(2)}, max ${Math.max(0, ...mads).toFixed(2)}`);
  console.log(`  correlation: median ${q(corrs, 0.5).toFixed(4)}, 5% ${q(corrs, 0.05).toFixed(4)}, min ${Math.min(1, ...corrs).toFixed(4)}`);
  console.log(`  width: median ${q(sampleRows.map((r) => r.oldW), 0.5)} -> ${q(sampleRows.map((r) => r.newW), 0.5)}; bytes ${sampleRows.reduce((s, r) => s + r.oldBytes, 0)} -> ${sampleRows.reduce((s, r) => s + r.newBytes, 0)}`);
  console.log(`  control (new crop vs another figure's old crop): mad median ${q(wrong.map((x) => x.mad), 0.5).toFixed(2)}, 5% ${q(wrong.map((x) => x.mad), 0.05).toFixed(2)}; corr median ${q(wrong.map((x) => x.corr), 0.5).toFixed(4)}, 95% ${q(wrong.map((x) => x.corr), 0.95).toFixed(4)}, max ${Math.max(...wrong.map((x) => x.corr)).toFixed(4)}; passing the check: ${wrong.filter((x) => x.mad <= MAX_MAD && x.corr >= MIN_CORR).length} of ${wrong.length}`);
  console.log(`  left as they were, per book: ${Object.entries(sampleRows.filter((r) => r.left).reduce<Record<string, number>>((m, r) => { const b = r.old.split('/')[1]!; m[b] = (m[b] ?? 0) + 1; return m; }, {})).map(([b, k]) => `${b} ${k}`).join(', ')}`);
  console.log(`  failing the run's check (mad > ${MAX_MAD} or corr < ${MIN_CORR}): ${cut.filter((r) => r.mad > MAX_MAD || r.corr < MIN_CORR).map((r) => `${r.id} ${r.mad.toFixed(1)}/${r.corr.toFixed(3)}`).join(', ') || 'none'}`);
}

async function runAll() {
  const lock = path.join(WORK, 'recrop.pid');
  try {
    const other = Number(fs.readFileSync(lock, 'utf8'));
    if (other && other !== process.pid) { try { process.kill(other, 0); console.error(`another recrop run is going (pid ${other})`); process.exit(1); } catch { /* stale */ } }
  } catch { /* no lock */ }
  fs.writeFileSync(lock, String(process.pid));
  const ids = await bookIds();
  log(`RECROP START ${ids.length} books (pid ${process.pid}), pages drawn ${HI_WIDTH} px wide, ${freeGb().toFixed(1)} GB free`);
  const totals = { recut: 0, kept: 0, mismatched: 0, failed: 0 };
  const leftAlone: string[] = [];
  let stopped: string | null = null;
  try {
    for (const id of ids) {
      const book = await libFiles.readJson<LibBook>(rel.book(id));
      if (!book) continue;
      const prog: Progress = readJson<Progress>(progressFile(id)) ?? { width: HI_WIDTH, chapters: {} };
      if (prog.done) continue;
      diskCheck();
      const todo = chaptersOf(book).filter((n) => !prog.chapters[n]);
      if (!todo.length) { prog.done = new Date().toISOString(); writeJsonAtomic(progressFile(id), prog); continue; }
      const src = await sourceOf(book).catch((e) => `its PDF could not be had: ${String(e?.message || e).slice(0, 200)}`);
      if (typeof src === 'string') { leftAlone.push(`${id}: ${src}`); log(`${id}: left as it is: ${src}`); continue; }
      try {
        for (const n of todo) {
          diskCheck();
          try {
            await doChapter(book, src, n, prog);
            writeJsonAtomic(progressFile(id), prog);
          } catch (e: any) {
            if (e instanceof Stop) throw e;
            totals.failed++;
            prog.skipped = { ...prog.skipped, [n]: String(e?.message || e).slice(0, 300) };
            writeJsonAtomic(progressFile(id), prog);
            log(`  ${id} ch${n}: left as it is: ${String(e?.message || e).slice(0, 300)}`);
          }
        }
        if (chaptersOf(book).every((n) => prog.chapters[n])) prog.done = new Date().toISOString();
        writeJsonAtomic(progressFile(id), prog);
      } finally { await src.cleanup(); }
      const c = Object.values(prog.chapters);
      const r = c.reduce((s, x) => s + x.recut, 0), k = c.reduce((s, x) => s + x.kept, 0), mm = c.reduce((s, x) => s + x.mismatched.length, 0);
      totals.recut += r; totals.kept += k; totals.mismatched += mm;
      log(`${id}: ${r} cut again, ${k} left (no sharper source), ${mm} not matching${prog.skipped ? `, chapters left alone: ${Object.keys(prog.skipped).join(',')}` : ''}; ${freeGb().toFixed(1)} GB free`);
      // on a nearly full disk the archives are the largest thing left: a finished book's archive can go when asked
      // (RECROP_DROP_ARCHIVES=1); NCERT serves it again whenever the book has to be read anew
      if (prog.done && process.env.RECROP_DROP_ARCHIVES === '1') { try { fs.rmSync(rawZip(id)); } catch { /* an open book has no archive here */ } }
    }
  } catch (e: any) {
    stopped = e instanceof Stop ? e.message : `${e?.name ?? 'Error'}: ${String(e?.message || e).slice(0, 300)}`;
  } finally { try { fs.rmSync(lock); } catch { /* */ } }
  log(`RECROP END: ${totals.recut} cut again, ${totals.kept} left (no sharper source), ${totals.mismatched} not matching, ${totals.failed} chapters failed${leftAlone.length ? `; books left alone: ${leftAlone.join(' | ')}` : ''}${stopped ? `; STOPPED: ${stopped}` : ''}; ${freeGb().toFixed(1)} GB free`);
  process.exit(stopped ? 2 : 0);
}

if (SAMPLE) await runSample(); else await runAll();
