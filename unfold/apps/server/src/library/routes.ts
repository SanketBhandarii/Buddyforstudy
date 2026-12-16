// The book library's API. Everything here is public and read-only except making a lesson for a page.
//
//   GET  /api/lib/files/<path>              a file of the library (page image, thumbnail, figure crop, cover)
//   GET  /api/books                         every book on the shelves, with chapter titles (LibCatalog; no chapter
//                                           summaries or topics: GET /api/books/:bookId has them)
//   GET  /api/books/:bookId                 one book (LibBook) with `bestFigures`, its best figures for a simulation
//   GET  /api/books/:bookId/chapters/:n     one chapter with its pages and figures (LibChapter)
//   GET  /api/books/pages/:pageId           one page (LibPage) with `text`, its neighbours `prev` and `next`, and
//                                           what stands around it (`book`, `chapterTitle`, `chapterPages`)
//   POST /api/books/pages/:pageId/lesson    the shared lesson of the page: JSON { lessonId } when it exists; otherwise
//                                           it is made now and the answer is the event stream of POST /api/experiences
//   POST /api/books/match                   a photo of a printed page (JPEG body): { match: PageMatchView | null, ms },
//                                           the library page it shows, only when sure (see match.ts)
//
// Pages and figures carry `lessonId` when their page already has its lesson. A book that is on the shelves of more
// than one class carries `classLevels`. Types are in packages/scene/src/library.ts; the file layout is in files.ts;
// reading and keeping the files is in catalog.ts; the one-lesson-per-page rule is in lessons.ts.
//
// Listed-only books (catalogue/books.json: other publishers' books we list, never host) are off unless the server
// runs with LISTED_BOOKS=1: then they are in GET /api/books; without it they are in no answer and their address is 404.
import type { Context, Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type { LibPage, PipelineEvent } from '@living-book/scene';
import { config } from '../config.js';
import { store } from '../store.js';
import { runPipeline } from '../pipeline.js';
import { userFromRequest } from '../auth.js';
import { exempt, takeLessonQuota } from '../quota.js';
import { libFiles, mimeOf, safeRel } from './files.js';
import { FIGURES_VERSION } from './figureurl.js';
import { Library, chapterNo, forShelves, isBookId, readPageId } from './catalog.js';
import { LIBRARY_OWNER, PageLessons, follow, type Opened } from './lessons.js';
import { LivePageVectors, PageMatcher } from './match.js';
import { indexFiles } from '../search/ixhome.js';
import catalogue from './catalogue/books.json';

/** In a remote bucket (GCS/B2/S3) the files change rarely; on disk, ingestion may write live. */
const inBucket = libFiles.home.startsWith('gs://') || libFiles.home.startsWith('s3://');
const AGE = inBucket ? 60 : 0; // seconds a browser may keep a JSON answer without asking
/** Pages of these kinds have nothing to teach: no lesson is made for them. */
const NOTHING_TO_TEACH = new Set(['blank', 'cover']);

export const library = new Library(libFiles, { ttlMs: Number(process.env.LIBRARY_TTL_MS) || (libFiles.home.startsWith('s3://') ? 300_000 : inBucket ? 60_000 : 2_000), base: config.publicBase, catalogue });
export const pageLessons = new PageLessons({
  store,
  run: (input, emit) => runPipeline(input, emit),
  image: (page) => library.pageImage(page.bookId, page.chapter, page.n),
  exists: async (lessonId) => (await store.getRecord(lessonId).catch(() => null))?.ownerId === LIBRARY_OWNER,
});
/** Recognising a photo of a printed page: the page vectors are built with the search index. */
export const pageVectors = new LivePageVectors(indexFiles());
export const pageMatcher = new PageMatcher({
  vectors: () => pageVectors.vectors,
  image: async (id) => { const at = readPageId(id); return at ? library.pageImage(at.bookId, at.chapter, at.n) : null; },
  text: async (id) => { const at = readPageId(id); return at ? library.pageText(at.bookId, at.chapter, at.n) : null; },
});
/** How many library pages have their lesson ready, over every book on the shelves (the homepage shows it). Counted at
 *  most every six hours, in the background: until the first count is done the answer is undefined. */
let lessonTally: { at: number; n?: number; busy: boolean } = { at: 0, busy: false };
export function lessonsReady(): number | undefined {
  if (!lessonTally.busy && Date.now() - lessonTally.at > 6 * 3600_000) {
    lessonTally.busy = true;
    void (async () => {
      const books = (await library.catalog()).books.filter((b) => b.ready);
      let n = 0;
      for (const b of books) n += (await pageLessons.ofBook(b.id).catch(() => new Map())).size;
      lessonTally = { at: Date.now(), n, busy: false };
    })().catch(() => { lessonTally = { ...lessonTally, at: Date.now() - 5 * 3600_000, busy: false }; }); // try again in an hour
  }
  return lessonTally.n;
}

/** What the scanner gets for a page it recognised. */
export type PageMatchView = { pageId: string; bookId: string; chapter: number; n: number; title: string; bookTitle: string; printed?: string; lessonId?: string; imageUrl: string; w: number; h: number; score: number; yes: number };
const matchHits = new Map<string, number[]>();

// ---- answers a browser may keep: an ETag so an unchanged answer costs a few bytes, and gzip for the large ones

const zipped = new Map<string, Buffer>(); // the catalogue is large and asked for often: its gzip is kept, by ETag
function sendJson(c: Context, body: unknown, maxAge: number) {
  const json = JSON.stringify(body);
  const etag = `W/"${createHash('sha1').update(json).digest('base64url').slice(0, 22)}"`;
  const headers: Record<string, string> = { ETag: etag, 'Cache-Control': maxAge > 0 ? `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 10}` : 'no-cache', Vary: 'Accept-Encoding' };
  if ((c.req.header('if-none-match') ?? '').includes(etag)) return c.body(null, 304, headers);
  headers['Content-Type'] = 'application/json; charset=UTF-8';
  if (json.length < 1400 || !/\bgzip\b/.test(c.req.header('accept-encoding') ?? '')) return c.body(json, 200, headers);
  let z = zipped.get(etag);
  if (!z) {
    z = gzipSync(json);
    if (json.length > 50_000) { zipped.set(etag, z); if (zipped.size > 24) zipped.delete(zipped.keys().next().value!); }
  }
  return c.body(new Uint8Array(z), 200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': String(z.length) });
}
const notFound = (c: Context, what: string) => c.json({ error: `We do not have this ${what}.`, code: 'not-found' }, 404);

/** Small files (thumbnails, figure crops) are asked for by the dozen; a few megabytes of them stay in memory. */
const SMALL = 96 * 1024, SMALL_TOTAL = 48 * 1024 * 1024;
const small = new Map<string, Buffer>();
let smallBytes = 0;
function keepSmall(rel: string, bytes: Buffer) {
  if (bytes.length > SMALL || small.has(rel)) return;
  small.set(rel, bytes); smallBytes += bytes.length;
  while (smallBytes > SMALL_TOTAL) { const [k, v] = small.entries().next().value!; small.delete(k); smallBytes -= v.length; }
}

const withLesson = <T extends LibPage>(page: T, known: Map<string, string>): T => {
  const lessonId = known.get(page.id);
  return lessonId ? { ...page, lessonId, figures: page.figures.map((f) => ({ ...f, lessonId })) } : page;
};

export function mountLibrary(app: Hono) {
  // Only what a reader may see: pictures under books/ and nothing else (no raw downloads, no work files, no index).
  app.get('/api/lib/files/*', async (c) => {
    const rel = safeRel(decodeURIComponent(c.req.path.slice('/api/lib/files/'.length)));
    if (!rel || !rel.startsWith('books/') || !/\.(jpg|jpeg|png|webp)$/i.test(rel)) return c.text('not found', 404);
    // a picture asked for with the current version (a figure cut again under the same name) is not answered from what
    // this server kept under the bare name before the new picture was put in the bucket
    const key = c.req.query('v') === String(FIGURES_VERSION) ? `${rel}?v=${FIGURES_VERSION}` : rel;
    const bytes = (inBucket ? small.get(key) : undefined) ?? await libFiles.read(rel);
    if (!bytes) return c.text('not found', 404);
    if (inBucket) { keepSmall(key, bytes); return c.body(new Uint8Array(bytes), 200, { 'Content-Type': mimeOf(rel), 'Content-Length': String(bytes.length), 'Cache-Control': 'public, max-age=31536000, immutable' }); }
    // on a developer's disk a file may be written again under the same name: the browser asks every time
    const etag = `"${createHash('sha1').update(bytes).digest('base64url').slice(0, 22)}"`;
    if ((c.req.header('if-none-match') ?? '').includes(etag)) return c.body(null, 304, { ETag: etag, 'Cache-Control': 'no-cache' });
    return c.body(new Uint8Array(bytes), 200, { 'Content-Type': mimeOf(rel), 'Content-Length': String(bytes.length), 'Cache-Control': 'no-cache', ETag: etag });
  });

  app.get('/api/books', async (c) => sendJson(c, forShelves(await library.catalog()), AGE));

  /** Is this photo a page of a library book? Asked by the scanner beside the story match; a few dozen a minute. */
  void pageVectors.start();
  app.post('/api/books/match', async (c) => {
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const now = Date.now(), hits = (matchHits.get(ip) ?? []).filter((t) => now - t < 60_000);
    if (hits.length >= 40) return c.json({ error: 'too many pages for a minute' }, 429);
    hits.push(now); matchHits.set(ip, hits); if (matchHits.size > 5000) matchHits.clear();
    const body = Buffer.from(await c.req.arrayBuffer());
    if (body.length < 1000 || body.length > 15 * 1024 * 1024) return c.json({ error: 'send a photo of a page' }, 400);
    const r = await pageMatcher.match(body, { trace: true }).catch((e) => { console.warn('[match] failed', String(e?.message || e).slice(0, 160)); return null; });
    const page = r?.match ? await library.page(r.match.pageId) : null;
    let match: PageMatchView | null = null;
    if (r?.match && page && !NOTHING_TO_TEACH.has(page.kind)) {
      const known = await pageLessons.ofBook(page.bookId);
      match = { pageId: page.id, bookId: page.bookId, chapter: page.chapter, n: page.n, title: page.title || page.chapterTitle, bookTitle: page.book.title, imageUrl: page.imageUrl, w: page.w, h: page.h, ...(page.printed ? { printed: page.printed } : {}), ...(known.get(page.id) ? { lessonId: known.get(page.id) } : {}), score: r.match.score, yes: r.match.yes };
    }
    const t = r?.trace;
    console.log(`[match] ${match ? `${match.pageId} (${match.score}, ${match.yes})` : `no page (${t?.why ?? 'failed'}${t?.top[0] ? `, nearest ${t.top[0].id} ${t.top[0].score.toFixed(3)}` : ''}${t?.yes !== undefined ? `, ${t.yes.toFixed(2)}` : ''})`} in ${r?.ms ?? 0} ms`);
    return c.json({ match, ms: r?.ms ?? 0 }, 200, { 'Cache-Control': 'no-store' });
  });

  app.get('/api/books/pages/:pageId', async (c) => {
    const id = c.req.param('pageId'), at = readPageId(id);
    const page = at ? await library.page(id) : null;
    if (!at || !page) return notFound(c, 'page');
    const [text, known] = await Promise.all([library.pageText(at.bookId, at.chapter, at.n), pageLessons.ofBook(at.bookId)]);
    return sendJson(c, { ...withLesson(page, known), text }, AGE / 2);
  });

  app.get('/api/books/:bookId', async (c) => {
    const book = await library.bookView(c.req.param('bookId'));
    if (!book) return notFound(c, 'book');
    const known = book.ready ? await pageLessons.ofBook(book.id) : new Map<string, string>();
    return sendJson(c, { ...book, bestFigures: book.bestFigures.map((f) => (known.has(f.pageId) ? { ...f, lessonId: known.get(f.pageId) } : f)), lessonCount: known.size }, AGE);
  });

  app.get('/api/books/:bookId/chapters/:n', async (c) => {
    const bookId = c.req.param('bookId'), n = chapterNo(c.req.param('n'));
    const book = n && isBookId(bookId) ? await library.book(bookId) : null;
    if (!book || !n) return notFound(c, 'chapter');
    if (!book.ready) return c.json({ error: book.source === 'catalogue' ? 'We list this book. We do not have its pages.' : 'The pages of this book are not here yet.', code: 'not-ready' }, 404);
    const chapter = await library.chapter(bookId, n);
    if (!chapter) return notFound(c, 'chapter');
    const known = await pageLessons.ofBook(bookId);
    return sendJson(c, { ...chapter, pages: chapter.pages.map((p) => withLesson(p, known)) }, AGE / 2);
  });

  /** The shared lesson of a page. Opening one that exists is free; making one counts against the reader's day. */
  app.post('/api/books/pages/:pageId/lesson', async (c) => {
    const id = c.req.param('pageId');
    const page = readPageId(id) ? await library.page(id) : null;
    if (!page) return notFound(c, 'page');
    if (NOTHING_TO_TEACH.has(page.kind)) return c.json({ error: 'There is nothing to bring alive on this page. Turn to a page of the lesson.', code: 'nothing-here' }, 422);
    const user = await userFromRequest(c);
    const ask = (remake = false) => pageLessons.open(page, { charge: () => takeLessonQuota(c, user), remake });
    // making a lesson again is for the people who look after the lessons (the same test as the allowance exemption)
    const first = await ask(c.req.query('remake') === '1' && exempt(c));
    if (first.kind === 'ready') return c.json({ lessonId: first.lessonId }, 200, { 'Cache-Control': 'no-store' });
    if (first.kind === 'refused') return c.json(first.refusal, 429);
    return streamSSE(c, async (stream) => {
      // writes are chained so the stream only closes after the last event has been flushed (as in POST /api/experiences)
      let chain: Promise<void> = Promise.resolve();
      const write = (e: PipelineEvent) => { chain = chain.then(() => stream.writeSSE({ event: e.type, data: JSON.stringify(e) })).catch(() => {}); };
      const keepAlive = setInterval(() => { chain = chain.then(() => stream.writeSSE({ event: 'ping', data: String(Date.now()) })).catch(() => {}); }, 15000);
      let gone = false, stop = () => {};
      stream.onAbort(() => { gone = true; stop(); });
      try {
        let got: Opened = first;
        for (let round = 0; !gone; round++) {
          if (got.kind === 'flight') { const f = follow(got.flight, write); stop = f.stop; await f.done; break; }
          if (got.kind === 'ready') { write({ type: 'ready', t: 0, experienceId: got.lessonId }); break; }
          if (got.kind === 'refused') { write({ type: 'error', message: `msg:${got.refusal.error}`, recoverable: false, t: 0 }); break; }
          if (round >= 2) { write({ type: 'error', message: 'msg:This page is taking too long. Please try again.', recoverable: false, t: 0 }); break; }
          // another server is making it: say so, wait until it can be opened, and ask again if its maker gave up
          write({ type: 'stage', stage: 'build', status: 'start', t: 0, detail: 'another reader is bringing this page alive; it opens here in a moment' });
          const lessonId = await pageLessons.waitFor(page.id, { stopped: () => gone });
          if (lessonId) { write({ type: 'ready', t: 0, experienceId: lessonId }); break; }
          if (!gone) got = await ask();
        }
      } catch (e: any) {
        console.error('[library] lesson stream failed', e);
        write({ type: 'error', message: String(e?.message || e), recoverable: false, t: 0 });
      } finally { clearInterval(keepAlive); await chain; }
    });
  });
}
