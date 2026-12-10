// One open book: a single PDF from any source, under a licence that lets us host it (manifest.ts), into the same
// library files as an NCERT book, so the reader, the search and the lessons work unchanged.
//
//   the PDF       downloaded once into _raw/open/<id>/<id>.pdf (alone in its folder; never run, only read by poppler)
//   chapters      the manifest's page ranges, or the PDF's outline, or a quick model reading the first lines of pages
//                 (kept in _work/books/<id>/chapters.json, so a re-run finds the same chapters without paying again)
//   each chapter  the same steps as an NCERT chapter (chapter.ts: render, read, boxes, checks, write), with the same
//                 resume and budget rules. Its pages are drawn and read straight from the one PDF with page ranges
//                 (pdftoppm -f/-l, pdftotext -f/-l), a few at a time; the models get the page pictures. No copy of the
//                 PDF, of a chapter or of a page is ever written: a page cut out of a big book carries the whole
//                 book's fonts and images, and 200 of them filled the disk once.
//   disk          no chapter starts with less than 4 GB free; the temporary folders _work/tmp/<id>-* are removed
//                 after each chapter and when the run ends
//   the book      books/<id>/book.json, its cover, and its line in catalogs/<collection>.json
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { LibBook, LibCatalog, LibChapter, LibChapterRef } from '@living-book/scene';
import { collectionCatalogFile } from '../catalog.js';
import { writeCoverExtras, type CoverExtras } from '../covers.js';
import { libFiles } from '../files.js';
import { mapLimit, StopError } from './ai.js';
import { processChapter } from './chapter.js';
import { rangeProblems, type ChapterRange, type OpenManifest } from './manifest.js';
import { chaptersByModel, chaptersFromOutline, readOutline } from './outline.js';
import { RAW, WORK, bookWorkDir, rel, urlOf } from './paths.js';
import { pageTexts, pdfInfo, type PdfInfo } from './pdf.js';
import { renderCover } from './render.js';
import type { ScopeBook } from './scope.js';
import { freeGb, log, readBookStatus, readJson, writeBookStatus, writeJsonAtomic, type BookStatus, type ChapterStatus } from './status.js';
import { cleanText } from './text.js';

export const openPaths = {
  /** each download alone in its own folder */
  dir: (id: string) => path.join(process.env.OPEN_DOWNLOADS || path.join(RAW, 'open'), id),
  pdf: (id: string) => path.join(openPaths.dir(id), `${id}.pdf`),
  chapters: (id: string) => path.join(bookWorkDir(id), 'chapters.json'),
  tmp: (id: string, what: string) => path.join(WORK, 'tmp', `${id}-${what}`),
};

/** the open run stops (and can be started again) under this much free disk, as the NCERT run does */
export const MIN_FREE_GB = Number(process.env.INGEST_MIN_FREE_GB || 4);

export function diskCheck(): void {
  const gb = freeGb();
  if (gb < MIN_FREE_GB) throw new StopError(`only ${gb.toFixed(1)} GB free on the disk (the run stops under ${MIN_FREE_GB} GB). Free some space and start the run again.`);
}

/** Removes this book's temporary files: _work/tmp/<id>-*, and _work/unpack/<id> left by an older version that cut the
 *  PDF into chapter files. Synchronous, so it can run in an exit handler. */
export function removeOpenTemp(id: string, what?: string): void {
  const tmpRoot = path.join(WORK, 'tmp');
  let names: string[] = [];
  try { names = fs.readdirSync(tmpRoot); } catch { /* none */ }
  for (const name of names) {
    if (what ? name === `${id}-${what}` : name.startsWith(`${id}-`)) { try { fs.rmSync(path.join(tmpRoot, name), { recursive: true, force: true }); } catch { /* */ } }
  }
  if (!what) { try { fs.rmSync(path.join(WORK, 'unpack', id), { recursive: true, force: true }); } catch { /* */ } }
}

const MAX_PDF_BYTES = 400 * 1024 * 1024;

/** The book's PDF on disk: the manifest's own file, or the address downloaded once (politely: one request, a plain
 *  name for our client, nothing fetched again while the file is there). Checked to be a PDF, and against sha256. */
export async function sourcePdf(m: OpenManifest, manifestDir: string): Promise<string> {
  const file = m.pdf.path ? path.resolve(manifestDir, m.pdf.path) : openPaths.pdf(m.id);
  if (!fs.existsSync(file)) {
    if (!m.pdf.url) throw new Error(`no PDF at ${file}`);
    log(`${m.id}: downloading ${m.pdf.url}`);
    const r = await fetch(m.pdf.url, { headers: { 'User-Agent': 'LivingTextbook-library/1.0 (open textbook ingestion)' }, redirect: 'follow', signal: AbortSignal.timeout(15 * 60_000) });
    if (!r.ok) throw new Error(`download failed: ${r.status} ${r.statusText}`);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.length > MAX_PDF_BYTES) throw new Error(`the PDF is ${Math.round(bytes.length / 1e6)} MB, more than we take`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.part`, bytes);
    fs.renameSync(`${file}.part`, file);
    log(`${m.id}: downloaded ${Math.round(bytes.length / 1e6)} MB`);
  }
  const head = Buffer.alloc(5);
  const fd = fs.openSync(file, 'r'); fs.readSync(fd, head, 0, 5, 0); fs.closeSync(fd);
  if (head.toString('latin1') !== '%PDF-') throw new Error(`${file} is not a PDF`);
  if (m.pdf.sha256) {
    const sum = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (sum !== m.pdf.sha256) throw new Error(`the PDF's sha256 is ${sum}, the manifest says ${m.pdf.sha256}`);
  }
  return file;
}

/** The chapters: the manifest's, else the outline's, else the model's. Found once and kept. */
export async function findChapters(m: OpenManifest, pdf: string, info: PdfInfo, onUsd: (usd: number) => void): Promise<{ chapters: ChapterRange[]; how: string }> {
  if (Array.isArray(m.chapters)) return { chapters: m.chapters.map((c, i) => ({ n: i + 1, ...c })), how: 'manifest' };
  const kept = readJson<{ chapters: ChapterRange[]; how: string; pages: number }>(openPaths.chapters(m.id));
  if (kept?.pages === info.pages && kept.chapters.length) return kept;
  let chapters = chaptersFromOutline(await readOutline(pdf).catch(() => []), info.pages), how = 'outline';
  if (!chapters.length) {
    const texts = (await pageTexts(pdf, info)).map(cleanText);
    const r = await chaptersByModel(texts, `chapters ${m.id}`);
    onUsd(r.usd);
    chapters = r.chapters; how = 'model';
  }
  if (!chapters.length) throw new Error('no chapters found: give them in the manifest as page ranges');
  writeJsonAtomic(openPaths.chapters(m.id), { chapters, how, pages: info.pages });
  return { chapters, how };
}

/** What chapter.ts needs to know about the book. */
export function scopeBookOf(m: OpenManifest, chapters: ChapterRange[]): ScopeBook {
  return {
    id: m.id, classLevel: m.classLevel, subject: m.subject, subjectLabel: m.subjectLabel, title: m.title, language: m.language, chapters: chapters.length,
    zipUrl: '', pageUrl: m.sourceUrl, publisher: m.publisher, level: m.level, pdfUrl: m.pdf.url ?? m.sourceUrl,
    chapterTitles: Object.fromEntries(chapters.filter((c) => c.title).map((c) => [c.n, c.title!])),
  };
}

/** book.json of an open book: the shared shape, its own credit, licence and source. */
export function openBook(m: OpenManifest, chapters: LibChapterRef[], pageCount: number, ready: boolean, hasCover: boolean, cover?: CoverExtras | null): LibBook {
  return {
    id: m.id, source: 'open', collection: m.collection, title: m.title, ...(m.spineTitle ? { spineTitle: m.spineTitle } : {}),
    ...(m.authors.length ? { authors: m.authors } : {}), publisher: m.publisher,
    classLevel: m.classLevel, ...(m.department ? { department: m.department } : {}), ...(m.departments?.length ? { departments: m.departments } : {}), ...(m.level ? { level: m.level } : {}), subject: m.subject, subjectLabel: m.subjectLabel, language: m.language,
    chapters, pageCount, ready,
    ...(hasCover ? { coverUrl: urlOf(rel.cover(m.id)) } : {}),
    ...(hasCover && cover?.thumbRel ? { coverThumbUrl: urlOf(cover.thumbRel), coverColors: cover.colors } : {}),
    sourceUrl: m.sourceUrl, credit: m.credit, licence: m.licence, licenceUrl: m.licenceUrl,
  };
}

/** catalogs/<collection>.json: this book's line replaced (or added), the others kept as they are. */
export async function writeCollectionCatalog(collection: string, book: LibBook): Promise<LibCatalog> {
  const file = collectionCatalogFile(collection);
  const old = await libFiles.readJson<LibCatalog>(file).catch(() => null);
  const books = [...(old?.books ?? []).filter((b) => b.id !== book.id), book].sort((a, b) => a.subject.localeCompare(b.subject) || a.title.localeCompare(b.title));
  const now = new Date().toISOString();
  const cat: LibCatalog = { version: `${collection}-${now.slice(0, 19).replace(/[-:T]/g, '')}-${books.filter((b) => b.ready).length}`, updatedAt: now, books };
  await libFiles.write(file, JSON.stringify(cat));
  return cat;
}

export type OpenOptions = { manifestDir: string; chapters?: number[]; chapterPar?: number; redo?: boolean; onChange?: (s: BookStatus) => void; onChapter?: (n: number) => void };

export async function processOpenBook(m: OpenManifest, opts: OpenOptions): Promise<BookStatus> {
  const st: BookStatus = readBookStatus(m.id) ?? { id: m.id, state: 'pending', title: m.title, chapters: [], pages: 0, figures: 0, usd: 0, extras: [], notes: [] };
  st.title = m.title;
  const save = () => { writeBookStatus(st); opts.onChange?.(st); };
  diskCheck();
  st.state = 'running'; st.startedAt ??= new Date().toISOString(); save();

  const pdf = await sourcePdf(m, opts.manifestDir);
  const info = await pdfInfo(pdf);
  let findUsd = 0;
  const { chapters, how } = await findChapters(m, pdf, info, (usd) => { findUsd += usd; });
  const problems = rangeProblems(chapters, info.pages);
  if (problems.length) throw new Error(`chapters: ${problems.join('; ')}`);
  log(`${m.id} ${m.title}: ${info.pages} PDF pages, ${chapters.length} chapters (${how}), ${chapters.reduce((s, c) => s + c.to - c.from + 1, 0)} pages in chapters`);
  const sb = scopeBookOf(m, chapters);

  let hasCover = false;
  if (m.cover) {
    hasCover = await renderCover({ prelims: pdf, page: m.cover.page, tmpDir: openPaths.tmp(m.id, 'cover'), relCover: rel.cover(m.id) })
      .catch((e) => { st.notes.push(`cover: ${String(e?.message).slice(0, 120)}`); return false; })
      .finally(() => removeOpenTemp(m.id, 'cover'));
  }

  const want = chapters.filter((c) => !opts.chapters || opts.chapters.includes(c.n));
  const todo: ChapterRange[] = [];
  for (const c of want) {
    const done = !opts.redo && st.chapters.find((x) => x.n === c.n)?.state === 'done' && (await libFiles.exists(rel.chapter(m.id, c.n)));
    if (!done) todo.push(c);
  }
  const totals = () => {
    st.pages = st.chapters.filter((c) => c.state === 'done').reduce((s, c) => s + c.pages, 0);
    st.figures = st.chapters.filter((c) => c.state === 'done').reduce((s, c) => s + c.figures, 0);
    st.usd = Math.round((st.chapters.reduce((s, c) => s + c.usd, 0) + findUsd) * 1e5) / 1e5;
  };
  const record = (c: ChapterStatus) => {
    const old = st.chapters.find((x) => x.n === c.n);
    c.attempts = (old?.attempts ?? 0) + 1;
    c.usd = Math.round(((old?.usd ?? 0) + c.usd) * 1e5) / 1e5;
    st.chapters = [...st.chapters.filter((x) => x.n !== c.n), c].sort((a, b) => a.n - b.n);
    totals(); save();
  };
  log(`${m.id}: ${todo.length} of ${want.length} chapters to do`);
  let res: Awaited<ReturnType<typeof mapLimit>> = [];
  try {
    res = await mapLimit(todo, opts.chapterPar ?? 3, async (c) => {
      diskCheck();
      let s: ChapterStatus;
      try { s = await processChapter(sb, c.n, pdf, { range: { first: c.from, last: c.to }, info }); }
      finally { removeOpenTemp(m.id, String(c.n)); }
      record(s);
      log(`  ${m.id} ch${c.n}: ${s.state}${s.state === 'done' ? `, ${s.pages} pages, ${s.figures} figures (${s.dropped} dropped), ${s.ocrPages} read by model` : ` at ${s.failedAt ?? '?'}: ${s.error}`}, $${s.usd.toFixed(3)}, ${(s.ms / 1000).toFixed(0)} s; ${freeGb().toFixed(1)} GB free`);
      opts.onChapter?.(c.n);
    });
  } finally {
    removeOpenTemp(m.id);
  }
  for (const r of res) if (!r.ok) log(`  ${m.id}: ${String((r.error as any)?.message || r.error).slice(0, 200)}`);

  const cover = hasCover ? await writeCoverExtras(libFiles, m.id, rel.cover(m.id)).catch(() => null) : null;
  const book = await writeOpenBookJson(m, chapters, hasCover, cover);
  await writeCollectionCatalog(m.collection, book);
  const all = chapters.every((c) => st.chapters.find((x) => x.n === c.n)?.state === 'done');
  st.state = all ? 'done' : st.chapters.some((c) => c.state === 'done') ? 'partial' : 'failed';
  if (all) st.finishedAt = new Date().toISOString();
  totals(); save();
  removeOpenTemp(m.id);
  return st;
}

/** book.json from the chapter files that exist. Ready only when every chapter has its file. */
export async function writeOpenBookJson(m: OpenManifest, chapters: ChapterRange[], hasCover: boolean, cover?: CoverExtras | null): Promise<LibBook> {
  const refs: LibChapterRef[] = [];
  let pages = 0, ready = chapters.length > 0;
  for (const c of chapters) {
    const ch = await libFiles.readJson<LibChapter>(rel.chapter(m.id, c.n));
    if (!ch) { ready = false; refs.push({ n: c.n, title: c.title || `Chapter ${c.n}`, pageCount: 0 }); continue; }
    refs.push({ n: c.n, title: ch.title, pageCount: ch.pageCount, ...(ch.summary ? { summary: ch.summary } : {}), ...(ch.topics?.length ? { topics: ch.topics } : {}) });
    pages += ch.pageCount;
  }
  const b = openBook(m, refs, pages, ready, hasCover, cover);
  await libFiles.write(rel.book(m.id), JSON.stringify(b, null, 1));
  return b;
}
