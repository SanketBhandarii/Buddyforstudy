// One book: unpack, cover (NCERT's real front cover, ncertcover.ts), every chapter, book.json. A chapter that fails is recorded and the book goes on; the
// next run tries only what is not done. The unpacked PDFs are deleted when every chapter is done.
import fs from 'node:fs';
import path from 'node:path';
import type { LibBook, LibChapter, LibChapterRef } from '@living-book/scene';
import { writeCoverExtras, type CoverExtras } from '../covers.js';
import { libFiles } from '../files.js';
import { mapLimit } from './ai.js';
import { processChapter } from './chapter.js';
import { placeNcertCover } from './ncertcover.js';
import { rel, WORK } from './paths.js';
import { renderCover } from './render.js';
import { baseBook, titleOf, type ScopeBook } from './scope.js';
import { log, readBookStatus, writeBookStatus, type BookStatus, type ChapterStatus } from './status.js';
import { archiveState, removeUnpacked, unpack } from './unpack.js';

export type BookOptions = { chapters?: number[]; chapterPar?: number; keepUnpacked?: boolean; /** do the chapters again (model answers that are cached are used again) */ redo?: boolean; onChange?: (s: BookStatus) => void };

export async function processBook(book: ScopeBook, opts: BookOptions = {}): Promise<BookStatus> {
  const prev = readBookStatus(book.id);
  const st: BookStatus = prev ?? { id: book.id, state: 'pending', title: titleOf(book), chapters: [], pages: 0, figures: 0, usd: 0, extras: [], notes: [] };
  st.title = titleOf(book);
  const save = () => { writeBookStatus(st); opts.onChange?.(st); };
  const state = archiveState(book.id);
  if (state !== 'ok') { st.state = 'no-archive'; st.error = `archive ${state}`; save(); return st; }
  st.state = 'running';
  st.startedAt ??= new Date().toISOString();
  save();

  const archive = await unpack(book.id);
  st.extras = archive.extras;
  const tmp = path.join(WORK, 'tmp', `${book.id}-cover`);
  // the real front cover NCERT serves (<id>cc.jpg); the archive's cover or first prelims page only when it has none
  const hasCover = (await placeNcertCover(book.id).catch((e) => { st.notes.push(`ncert cover: ${String(e?.message).slice(0, 120)}`); return false; }))
    || (await renderCover({ prelims: archive.prelims, coverJpg: archive.coverJpg, tmpDir: tmp, relCover: rel.cover(book.id) }).catch((e) => { st.notes.push(`cover: ${String(e?.message).slice(0, 120)}`); return false; }));
  const numbers = [...archive.chapters.keys()].sort((a, b) => a - b);
  if (numbers.length !== book.chapters && !st.notes.some((x) => x.startsWith('chapters:'))) st.notes.push(`chapters: the NCERT list says ${book.chapters}, the archive has ${numbers.length}`);

  const want = numbers.filter((n) => !opts.chapters || opts.chapters.includes(n));
  const todo: number[] = [];
  for (const n of want) {
    const done = !opts.redo && st.chapters.find((c) => c.n === n)?.state === 'done' && (await libFiles.exists(rel.chapter(book.id, n)));
    if (!done) todo.push(n);
  }
  log(`${book.id} ${titleOf(book)} (class ${book.classLevel}): ${numbers.length} chapters, ${todo.length} to do`);
  const record = (c: ChapterStatus) => {
    const old = st.chapters.find((x) => x.n === c.n);
    c.attempts = (old?.attempts ?? 0) + 1;
    c.usd = Math.round(((old?.usd ?? 0) + c.usd) * 1e5) / 1e5;
    st.chapters = [...st.chapters.filter((x) => x.n !== c.n), c].sort((a, b) => a.n - b.n);
    totals();
    save();
  };
  const totals = () => {
    st.pages = st.chapters.filter((c) => c.state === 'done').reduce((s, c) => s + c.pages, 0);
    st.figures = st.chapters.filter((c) => c.state === 'done').reduce((s, c) => s + c.figures, 0);
    st.usd = Math.round(st.chapters.reduce((s, c) => s + c.usd, 0) * 1e5) / 1e5;
  };
  const res = await mapLimit(todo, opts.chapterPar ?? 3, async (n) => {
    const c = await processChapter(book, n, archive.chapters.get(n)!);
    record(c);
    log(`  ${book.id} ch${n}: ${c.state}${c.state === 'done' ? `, ${c.pages} pages, ${c.figures} figures (${c.dropped} dropped), ${c.ocrPages} read by model` : ` at ${c.failedAt ?? '?'}: ${c.error}`}, $${c.usd.toFixed(3)}, ${(c.ms / 1000).toFixed(0)} s`);
  });
  // a stop (budget, sign-in that never comes back) is thrown by mapLimit; other errors were recorded per chapter
  for (const r of res) if (!r.ok) log(`  ${book.id}: ${String(r.error?.message || r.error).slice(0, 200)}`);

  const cover = hasCover ? await writeCoverExtras(libFiles, book.id, rel.cover(book.id)).catch((e) => { st.notes.push(`cover extras: ${String(e?.message).slice(0, 120)}`); return null; }) : null;
  await writeBookJson(book, numbers, hasCover, cover);
  const all = numbers.every((n) => st.chapters.find((c) => c.n === n)?.state === 'done');
  st.state = all ? 'done' : st.chapters.some((c) => c.state === 'done') ? 'partial' : 'failed';
  if (all) st.finishedAt = new Date().toISOString();
  totals();
  save();
  if (all && !opts.keepUnpacked) await removeUnpacked(book.id);
  // only this book's scratch folders: other books render into theirs at the same time
  const tmpRoot = path.join(WORK, 'tmp');
  for (const name of await fs.promises.readdir(tmpRoot).catch(() => [] as string[])) {
    if (name.startsWith(`${book.id}-`)) await fs.promises.rm(path.join(tmpRoot, name), { recursive: true, force: true }).catch(() => {});
  }
  return st;
}

/** book.json from the chapter files that exist. Ready only when every chapter of the archive has its file. */
export async function writeBookJson(book: ScopeBook, numbers: number[], hasCover: boolean, cover?: CoverExtras | null): Promise<LibBook> {
  const refs: LibChapterRef[] = [];
  let pages = 0, ready = numbers.length > 0;
  for (const n of numbers) {
    const ch = await libFiles.readJson<LibChapter>(rel.chapter(book.id, n));
    if (!ch) { ready = false; refs.push({ n, title: `Chapter ${n}`, pageCount: 0 }); continue; }
    refs.push({ n, title: ch.title, pageCount: ch.pageCount, ...(ch.summary ? { summary: ch.summary } : {}), ...(ch.topics?.length ? { topics: ch.topics } : {}) });
    pages += ch.pageCount;
  }
  const b = baseBook(book, refs, pages, ready, hasCover, cover);
  await libFiles.write(rel.book(book.id), JSON.stringify(b, null, 1));
  return b;
}
