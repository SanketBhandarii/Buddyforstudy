// The facts the tags and the cards are made from: books and chapters from the library files, lessons and stories
// from the store. Each is kept in memory for a while, so a warm page costs a few map lookups and no I/O.
//
// Development: with STORE=local the store only knows lessons made on this machine, so a lesson or a story it does not
// have is read from API_FALLBACK (the live site, read-only), like the rest of the dev server does. The live API never
// sends a lesson's owner, so such a lesson only counts as indexable when it is a homepage sample.
import type { LibBook, LibCatalog, LibChapter, LibFigureKind, LibPage } from '@living-book/scene';
import { COLLECTIONS, collectionCatalogFile, collectionOf, isListedBook, listedBooksOn } from '../library/catalog.js';
import { libFiles } from '../library/files.js';
import { store } from '../store.js';
import catalogueBooks from '../library/catalogue/books.json';
import { TtlCache, memo } from './cache.js';

export type BookFacts = Pick<LibBook, 'id' | 'source' | 'title' | 'series' | 'authors' | 'publisher' | 'classLevel' | 'subject' | 'subjectLabel' | 'language' | 'pageCount' | 'ready' | 'sourceUrl' | 'credit' | 'spineTitle'> & {
  /** a book without a class (classLevel 0) has a level ('College'); an open book has its licence */
  level?: string; licence?: string; licenceUrl?: string; collection?: string;
  chapters: { n: number; title: string; pageCount: number; summary?: string; topics?: string[] }[];
};
export type FigureFacts = { id: string; pageId: string; label?: string; caption?: string; kind: LibFigureKind; shows: string; concepts: string[]; imageUrl: string; w: number; h: number };
export type PageFacts = { id: string; n: number; printed?: string; kind: string; title?: string; summary?: string; concepts: string[]; imageUrl: string; thumbUrl: string; figures: FigureFacts[] };
export type ChapterFacts = { bookId: string; n: number; title: string; summary?: string; topics: string[]; pageCount: number; pages: PageFacts[] };
export type CatalogFacts = { updatedAt: string; books: Map<string, BookFacts> };
export type LessonFacts = { id: string; title: string; gist: string; subject: string; kind: string; language: string; ownerId?: string; imageUrl: string; bookTitle?: string };
export type StoryFacts = { id: string; title: string; book?: string; summary: string; poster?: string; status: string; credit?: string };

/** Everything the SEO code reads. Tests pass their own. */
export interface Facts {
  catalog(): Promise<CatalogFacts>;
  chapter(bookId: string, n: number): Promise<ChapterFacts | null>;
  lesson(id: string): Promise<LessonFacts | null>;
  story(id: string): Promise<StoryFacts | null>;
  /** bytes of an image the facts point at (a page photo, a cover, a figure), or null */
  image(url: string): Promise<Buffer | null>;
  cover(bookId: string): Promise<Buffer | null>;
  /** a chapter read for the sitemap, past the page cache (so a sitemap build does not push out what pages use) */
  chapterUncached?(bookId: string, n: number): Promise<ChapterFacts | null>;
}

export const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const liveOrigin = () => (process.env.STORE !== 'cloud' ? (process.env.API_FALLBACK || '').replace(/\/+$/, '') : '');

function bookFacts(b: Partial<LibBook> & { id: string }): BookFacts {
  return {
    id: b.id, source: b.source ?? 'ncert', title: String(b.title ?? b.id), series: b.series, authors: b.authors, publisher: String(b.publisher ?? ''),
    classLevel: Number(b.classLevel) || 0, subject: b.subject ?? 'science', subjectLabel: String(b.subjectLabel ?? ''), language: b.language ?? 'en',
    pageCount: Number(b.pageCount) || 0, ready: !!b.ready, sourceUrl: b.sourceUrl, spineTitle: b.spineTitle,
    // the credit is the book's own; a school book whose file predates the field gets its collection's
    credit: b.credit || COLLECTIONS.find((c) => c.id === collectionOf(b))?.credit,
    level: b.level, licence: b.licence, licenceUrl: b.licenceUrl, collection: collectionOf(b),
    chapters: (b.chapters ?? []).filter((c) => c && Number.isFinite(Number(c.n))).map((c) => ({ n: Number(c.n), title: String(c.title ?? ''), pageCount: Number(c.pageCount) || 0, summary: c.summary, topics: c.topics })),
  };
}

function chapterFacts(bookId: string, ch: LibChapter): ChapterFacts {
  return {
    bookId, n: Number(ch.n), title: String(ch.title ?? ''), summary: ch.summary, topics: ch.topics ?? [], pageCount: Number(ch.pageCount) || ch.pages?.length || 0,
    // only what titles, descriptions and cards use: the page text and boxes stay on disk
    pages: (ch.pages ?? []).map((p: LibPage) => ({
      id: p.id, n: p.n, printed: p.printed, kind: p.kind, title: p.title, summary: p.summary, concepts: p.concepts ?? [], imageUrl: p.imageUrl, thumbUrl: p.thumbUrl,
      figures: (p.figures ?? []).map((f) => ({ id: f.id, pageId: f.pageId, label: f.label, caption: f.caption, kind: f.kind, shows: f.shows, concepts: f.concepts ?? [], imageUrl: f.imageUrl, w: f.w, h: f.h })),
    })),
  };
}

/** A library file's relative path from the URL the library gives it (`.../api/lib/files/books/...`). */
export function libRelOf(url: string): string | null {
  const i = url.indexOf('/api/lib/files/');
  if (i < 0) return null;
  const rel = decodeURIComponent(url.slice(i + '/api/lib/files/'.length).split(/[?#]/)[0]!);
  return rel.startsWith('books/') && !rel.includes('..') ? rel : null;
}

const catalogCache = new TtlCache<CatalogFacts>(1, 5 * 60_000), catalogFlight = new Map<string, Promise<CatalogFacts>>();
const chapterCache = new TtlCache<ChapterFacts | null>(400, 10 * 60_000), chapterFlight = new Map<string, Promise<ChapterFacts | null>>();
const lessonCache = new TtlCache<LessonFacts | null>(2000, 30 * 60_000), lessonFlight = new Map<string, Promise<LessonFacts | null>>();
const storyCache = new TtlCache<StoryFacts | null>(500, 10 * 60_000), storyFlight = new Map<string, Promise<StoryFacts | null>>();

async function fromLive<T>(apiPath: string): Promise<T | null> {
  const origin = liveOrigin();
  if (!origin) return null;
  try {
    const r = await fetch(`${origin}${apiPath}`, { signal: AbortSignal.timeout(3000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}

export const realFacts: Facts = {
  catalog: () => memo(catalogCache, catalogFlight, 'c', async () => {
    const books = new Map<string, BookFacts>();
    // the famous commercial books (listed only, and only with LISTED_BOOKS=1) first, so a hosted book with the same id
    // wins; only books whose chapter list was confirmed are on the shelves (the library API applies the same rule)
    if (listedBooksOn()) for (const b of (catalogueBooks as unknown as (LibBook & { verified?: boolean })[]) ?? []) if (b?.id && ID_RE.test(b.id) && b.verified !== false) books.set(b.id, bookFacts({ ...b, source: 'catalogue', ready: false }));
    // hosted books: the school books' catalog, then every other collection's (open textbooks and later ones)
    const cats = await Promise.all(['catalog.json', ...COLLECTIONS.filter((c) => c.kind === 'open').map((c) => collectionCatalogFile(c.id))].map((f) => libFiles.readJson<LibCatalog>(f).catch(() => null)));
    for (const cat of cats) for (const b of cat?.books ?? []) if (b?.id && ID_RE.test(b.id)) books.set(b.id, bookFacts(b));
    const updatedAt = cats.map((c) => c?.updatedAt ?? '').filter(Boolean).sort().pop();
    return { updatedAt: updatedAt ?? new Date(0).toISOString(), books };
  }, (v) => (v.books.size ? 5 * 60_000 : 30_000)),

  chapter: (bookId, n) => {
    if (!ID_RE.test(bookId) || !Number.isInteger(n) || n < 1 || n > 99) return Promise.resolve(null);
    return memo(chapterCache, chapterFlight, `${bookId}/${n}`, async () => {
      const ch = await libFiles.readJson<LibChapter>(`books/${bookId}/ch${String(n).padStart(2, '0')}.json`).catch(() => null);
      if (ch) return chapterFacts(bookId, ch);
      // a book without chapter files (a listed book, or one not processed yet): what the catalogue says
      const book = (await realFacts.catalog()).books.get(bookId);
      const ref = book?.chapters.find((c) => c.n === n);
      return ref ? { bookId, n, title: ref.title, summary: ref.summary, topics: ref.topics ?? [], pageCount: ref.pageCount, pages: [] } : null;
    }, (v) => (v ? 10 * 60_000 : 60_000));
  },

  lesson: (id) => {
    if (!ID_RE.test(id)) return Promise.resolve(null);
    return memo(lessonCache, lessonFlight, id, async () => {
      const rec: any = (await store.getRecord(id).catch(() => null)) ?? (await fromLive<any>(`/api/experiences/${encodeURIComponent(id)}`));
      if (!rec?.quick) return null;
      return { id, title: String(rec.quick.title ?? ''), gist: String(rec.quick.gist ?? ''), subject: String(rec.quick.subject ?? ''), kind: String(rec.quick.kind ?? ''), language: String(rec.quick.language ?? ''), ownerId: typeof rec.ownerId === 'string' ? rec.ownerId : undefined, imageUrl: String(rec.page?.imageUrl ?? ''), bookTitle: rec.quick.bookTitle };
    }, (v) => (v ? 30 * 60_000 : 2 * 60_000));
  },

  story: (id) => {
    if (!ID_RE.test(id)) return Promise.resolve(null);
    return memo(storyCache, storyFlight, id, async () => {
      const s: any = (await store.getStory(id).catch(() => null)) ?? (await fromLive<any>(`/api/stories/${encodeURIComponent(id)}`));
      if (!s?.title) return null;
      return { id, title: String(s.title), book: s.book, summary: String(s.summary ?? ''), poster: s.film?.poster ?? s.shots?.[0]?.keyframeUrl ?? s.pages?.[0]?.url, status: String(s.status ?? ''), credit: s.credit };
    }, (v) => (v?.status === 'ready' ? 10 * 60_000 : 60_000));
  },

  // Only addresses this app itself hands out are read, never an arbitrary URL from a record.
  image: async (url) => {
    try {
      const lib = libRelOf(url);
      if (lib) return await libFiles.read(lib);
      const m = /\/api\/files\/([A-Za-z0-9_-]{1,80})\/([A-Za-z0-9._-]{1,80})$/.exec(url.split(/[?#]/)[0]!);
      if (!m) return null;
      const f = await store.getFile(m[1]!, m[2]!).catch(() => null);
      if (f) return f.bytes;
      const origin = liveOrigin();
      if (!origin) return null;
      const r = await fetch(`${origin}/api/files/${m[1]}/${m[2]}`, { signal: AbortSignal.timeout(5000) });
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    } catch { return null; }
  },

  cover: async (bookId) => (ID_RE.test(bookId) ? libFiles.read(`books/${bookId}/cover.jpg`).catch(() => null) : null),

  chapterUncached: (bookId, n) => readChapterUncached(bookId, n),
};

const visible = new WeakMap<CatalogFacts, CatalogFacts>();
/** The catalogue as readers and search engines may see it: the listed-only books are left out unless LISTED_BOOKS=1,
 *  so their addresses are "not found", get no card and are not in the sitemap. Tags, cards and the sitemap read the
 *  catalogue through this. */
export async function visibleCatalog(facts: Facts, listed = listedBooksOn()): Promise<CatalogFacts> {
  const cat = await facts.catalog();
  if (listed) return cat;
  let v = visible.get(cat);
  if (!v) { v = { ...cat, books: new Map([...cat.books].filter(([, b]) => !isListedBook(b))) }; visible.set(cat, v); }
  return v;
}

/** For the sitemap: every chapter file of every book, read one book at a time, and only the ids kept. */
export async function listFigureIds(books: BookFacts[], read: (bookId: string, n: number) => Promise<ChapterFacts | null>, concurrency = 6): Promise<{ bookId: string; ids: string[] }[]> {
  const out: { bookId: string; ids: string[] }[] = [];
  const jobs = books.filter((b) => b.ready).flatMap((b) => b.chapters.map((c) => ({ bookId: b.id, n: c.n })));
  let i = 0;
  const byBook = new Map<string, string[]>();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (i < jobs.length) {
      const j = jobs[i++]!;
      const ch = await read(j.bookId, j.n).catch(() => null);
      if (!ch) continue;
      const ids = byBook.get(j.bookId) ?? [];
      for (const p of ch.pages) for (const f of p.figures) ids.push(f.id);
      byBook.set(j.bookId, ids);
    }
  }));
  for (const b of books) { const ids = byBook.get(b.id); if (ids?.length) out.push({ bookId: b.id, ids: ids.sort() }); }
  return out;
}

/** A chapter file read for the sitemap without going through (and flushing) the page cache. */
export async function readChapterUncached(bookId: string, n: number): Promise<ChapterFacts | null> {
  if (!ID_RE.test(bookId)) return null;
  const ch = await libFiles.readJson<LibChapter>(`books/${bookId}/ch${String(n).padStart(2, '0')}.json`).catch(() => null);
  return ch ? chapterFacts(bookId, ch) : null;
}
