// Reading the library for the API: every book on the shelves, one book, one chapter, one page.
//
// The ingestion writes the files (the layout is in files.ts) and keeps adding books while the server runs. So nothing
// here is read once and kept for ever: each file stays in memory for a short time and is read again after that. A
// reader does not wait for the second read: the copy we have is sent while the new one loads.
//
// Commercial books come from catalogue/books.json. They are only listed: no pages, no pictures, no cover. They are
// off unless the server runs with LISTED_BOOKS=1: then they are on the shelves, in the search and in what Google
// sees; without it none of them is anywhere (see listedBooksOn).
//
// The library is not an NCERT viewer (plan 9.1): every book belongs to a collection (school books, famous books we only
// list, open textbooks, and more later) and carries its own credit, licence and source. Hosted books come from
// catalog.json (the NCERT run writes it) and from catalogs/<collection>.json (other ingestion runs write those).
import { createHash } from 'node:crypto';
import { parsePageId, pageIdOf, type LibBook, type LibCatalog, type LibChapter, type LibChapterRef, type LibCollection, type LibDepartment, type LibFigure, type LibPage, type LibSubject } from '@living-book/scene';
import { CoverStore } from './covers.js';
import type { LibFiles } from './files.js';

/** A book as the shelves need it. A few books are used in more than one class and stand on each of those shelves:
 *  `classLevels` lists them (the shared type has one `classLevel`; this is sent beside it). */
export type ShelfBook = LibBook & { classLevels?: number[] };
export type ShelfCatalog = Omit<LibCatalog, 'books'> & { books: ShelfBook[] };
/** Enough of a page to link to it and show its thumbnail. */
export type PageRef = { id: string; chapter: number; n: number; printed?: string; thumbUrl: string };
/** One book, opened: the book and the figures that work best as a simulation. */
export type BookView = ShelfBook & { bestFigures: LibFigure[] };
/** One page with its text, its neighbours (also across chapters) and what the reader shows around it. */
export type PageView = LibPage & {
  prev?: PageRef; next?: PageRef;
  book: Pick<LibBook, 'id' | 'title' | 'classLevel' | 'department' | 'departments' | 'subject' | 'subjectLabel' | 'language' | 'credit' | 'sourceUrl' | 'collection' | 'licence' | 'licenceUrl' | 'level' | 'publisher'>;
  chapterTitle: string; chapterPages: number;
};

// ---- ids and file names

const BOOK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** NCERT codes ('jesc1') and catalogue slugs ('rd-sharma-10'): lowercase words joined by single hyphens. */
export const isBookId = (s: unknown): s is string => typeof s === 'string' && s.length <= 64 && BOOK_ID.test(s);
/** A chapter number from a URL: 1 to 99, digits only. */
export function chapterNo(s: string | undefined): number | null {
  if (!s || !/^\d{1,2}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 ? n : null;
}
/** A page id we accept: the shared shape, a book id of ours, chapter and page from 1. */
export function readPageId(id: string | undefined): { bookId: string; chapter: number; n: number } | null {
  const p = id ? parsePageId(id) : null;
  return p && isBookId(p.bookId) && p.chapter >= 1 && p.n >= 1 ? p : null;
}
/** A figure id is its page id and the figure's number on the page ('jesc1-11-004-f2'). */
export function readFigureId(id: string | undefined): { pageId: string; k: number } | null {
  const m = /^(.+)-f(\d{1,2})$/.exec(id ?? '');
  return m && readPageId(m[1]) && Number(m[2]) >= 1 ? { pageId: m[1]!, k: Number(m[2]) } : null;
}
const pad = (n: number, w: number) => String(n).padStart(w, '0');
export const bookFile = (bookId: string) => `books/${bookId}/book.json`;
export const chapterFile = (bookId: string, chapter: number) => `books/${bookId}/ch${pad(chapter, 2)}.json`;
/** The files of one page: '.jpg' the image, '.t.webp' the thumbnail, '.txt' the text. */
export const pageFile = (bookId: string, chapter: number, n: number, ext: '.jpg' | '.t.webp' | '.txt') => `books/${bookId}/ch${pad(chapter, 2)}/p${pad(n, 3)}${ext}`;

// ---- listed-only books

/** Are the listed-only books (other publishers' books we list with their chapters, never their pages) shown? Off
 *  unless LISTED_BOOKS=1. The owner took them off the shelves; the file and the code that reads it stay, so one
 *  switch brings them back. */
export const listedBooksOn = (env: Record<string, string | undefined> = process.env) => env.LISTED_BOOKS === '1';
/** A book we only list: from the catalogue file, or in the collection of such books. */
export const isListedBook = (b: { source?: unknown; collection?: unknown }) => b.source === 'catalogue' || b.collection === 'famous';

// ---- collections (Engineering Departments)

/** The wings of the library, in the order the shelves show them. */
export const COLLECTIONS: LibCollection[] = [
  { id: 'cse', title: 'Computer Science & Engineering', short: 'CSE', blurb: 'Networks, operating systems, DBMS, data structures, architecture, and AI.', kind: 'open', byClass: false },
  { id: 'it', title: 'Information Technology', short: 'IT', blurb: 'Software engineering, web systems, security, databases, and networking.', kind: 'open', byClass: false },
  { id: 'me', title: 'Mechanical Engineering', short: 'ME', blurb: 'Statics, dynamics, thermodynamics, fluid mechanics, and heat transfer.', kind: 'open', byClass: false },
  { id: 'ee', title: 'Electrical Engineering', short: 'EE', blurb: 'Circuits, electromagnetics, machines, power systems, and control.', kind: 'open', byClass: false },
  { id: 'ece', title: 'Electronics & Communication', short: 'ECE', blurb: 'Analog & digital electronics, signals and systems, and electromagnetics.', kind: 'open', byClass: false },
  { id: 'ce', title: 'Civil Engineering', short: 'CE', blurb: 'Structural analysis, mechanics, hydraulics, geotechnical, and infrastructure.', kind: 'open', byClass: false },
  { id: 'che', title: 'Chemical Engineering', short: 'ChE', blurb: 'Process control, transport phenomena, thermodynamics, and chemical systems.', kind: 'open', byClass: false },
  { id: 'open-textbooks', title: 'Engineering Foundations', short: 'Core', blurb: 'Openly licensed engineering mathematics, physics, and core foundations.', kind: 'open', byClass: false },
];
const COLLECTION_IDS = new Set(COLLECTIONS.map((c) => c.id));
/** The collection a book belongs to: its department, its explicit collection, or the open textbooks wing. */
export function collectionOf(b: { source?: unknown; collection?: unknown; department?: unknown }): string {
  if (typeof b.collection === 'string' && COLLECTION_IDS.has(b.collection)) return b.collection;
  if (typeof b.department === 'string' && COLLECTION_IDS.has(b.department)) return b.department;
  return b.source === 'catalogue' ? 'famous' : 'open-textbooks';
}
/** The file another ingestion run writes for its collection, beside catalog.json (same shape: a LibCatalog). */
export const collectionCatalogFile = (collection: string) => `catalogs/${collection}.json`;

// ---- the catalogue of commercial books

const SUBJECT_NAMES: Record<LibSubject, string> = {
  'computer-networks': 'Computer Networks',
  'operating-systems': 'Operating Systems',
  dbms: 'Database Management Systems',
  'data-structures': 'Data Structures & Algorithms',
  'computer-architecture': 'Computer Architecture',
  'artificial-intelligence': 'Artificial Intelligence',
  'software-engineering': 'Software Engineering',
  'information-security': 'Information Security',
  'computer-science': 'Computer Science',
  mechanics: 'Engineering Mechanics',
  thermodynamics: 'Thermodynamics',
  'fluid-mechanics': 'Fluid Mechanics',
  'strength-of-materials': 'Strength of Materials',
  'heat-transfer': 'Heat Transfer',
  circuits: 'Circuit Analysis',
  electromagnetics: 'Electromagnetics',
  'signals-systems': 'Signals & Systems',
  electronics: 'Electronics & Devices',
  'control-systems': 'Control Systems',
  'power-systems': 'Power Systems',
  'structural-analysis': 'Structural Analysis',
  geotechnical: 'Geotechnical Engineering',
  infrastructure: 'Infrastructure Systems',
  'process-control': 'Process Control',
  'transport-phenomena': 'Transport Phenomena',
  'reaction-engineering': 'Reaction Engineering',
  maths: 'Engineering Mathematics', science: 'Engineering Science', physics: 'Engineering Physics', chemistry: 'Engineering Chemistry', biology: 'Bioengineering', evs: 'Environmental Engineering', 'social-science': 'Social Science',
  history: 'History', geography: 'Geography', civics: 'Ethics & Law', economics: 'Engineering Economics', english: 'Technical Communication', hindi: 'Hindi',
};
const SUBJECTS = Object.keys(SUBJECT_NAMES) as LibSubject[];
/** Series whose books are used across several classes, whatever one class the file names. */
const ALSO_ON: Record<string, number[]> = { 'HC Verma': [11, 12] };

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const classOk = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 12;

function catalogueChapter(c: any, i: number): LibChapterRef | null {
  const title = text(c?.title);
  if (!title) return null;
  const topics = (Array.isArray(c.topics) ? c.topics : []).map((t: unknown) => text(t, 80)).filter(Boolean).slice(0, 8);
  return { n: Number.isInteger(c.n) && c.n >= 1 ? c.n : i + 1, title, pageCount: 0, ...(text(c.summary, 400) ? { summary: text(c.summary, 400) } : {}), ...(topics.length ? { topics } : {}) };
}

/** One entry of catalogue/books.json as a book on the shelves, or null when it must stay off them: an entry we cannot
 *  read, or a chapter list that two sources have not confirmed (`verified` is not true). Nothing that could point at
 *  the publisher's own pages or pictures is carried over. */
export function catalogueBook(b: any): ShelfBook | null {
  if (!b || typeof b !== 'object' || b.verified !== true) return null;
  const title = text(b.title), series = text(b.series, 60);
  if (!isBookId(b.id) || !title || !classOk(b.classLevel) || !SUBJECTS.includes(b.subject)) return null;
  const chapters = (Array.isArray(b.chapters) ? b.chapters : []).map(catalogueChapter).filter((c: LibChapterRef | null): c is LibChapterRef => !!c);
  if (!chapters.length) return null;
  const listed = Array.isArray(b.classLevels) ? b.classLevels.filter(classOk) : [];
  const levels = [...new Set<number>([b.classLevel, ...listed, ...(ALSO_ON[series] ?? [])])].sort((x, y) => x - y);
  const authors = (Array.isArray(b.authors) ? b.authors : []).map((a: unknown) => text(a, 80)).filter(Boolean);
  return {
    id: b.id, source: 'catalogue', title, classLevel: b.classLevel, subject: b.subject, subjectLabel: text(b.subjectLabel, 60) || SUBJECT_NAMES[b.subject as LibSubject],
    language: b.language === 'hi' ? 'hi' : 'en', publisher: text(b.publisher, 80), chapters, pageCount: 0, ready: false,
    ...(text(b.spineTitle, 40) ? { spineTitle: text(b.spineTitle, 40) } : {}), ...(series ? { series } : {}), ...(authors.length ? { authors } : {}),
    ...(text(b.board, 20) ? { board: text(b.board, 20) } : {}), ...(levels.length > 1 ? { classLevels: levels } : {}),
    collection: 'famous',
  };
}

/** Every usable entry of the catalogue file (an array of books, or an object with `books`); anything else gives none. */
export function catalogueBooks(raw: unknown): ShelfBook[] {
  const list: unknown[] = Array.isArray(raw) ? raw : Array.isArray((raw as any)?.books) ? (raw as any).books : [];
  const out = new Map<string, ShelfBook>();
  for (const entry of list) { const book = catalogueBook(entry); if (book && !out.has(book.id)) out.set(book.id, book); }
  return [...out.values()];
}

// ---- what the ingestion wrote, made safe to send

/** A file address as the browser needs it. The ingestion may have written a path inside the library
 *  ('books/jesc1/cover.jpg'), the address on this server, or a full address on another host: only the part from
 *  /api/lib/files on is kept, so the files always come from the server that answers. */
export function fileUrl(v: unknown, base = ''): string {
  if (typeof v !== 'string' || !v) return '';
  const at = v.indexOf('/api/lib/files/');
  if (at >= 0) return `${base}${v.slice(at)}`;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('//')) return v;
  return `${base}/api/lib/files/${v.replace(/^\/+/, '')}`;
}

const httpUrl = (v: unknown) => (typeof v === 'string' && v.length <= 500 && /^https?:\/\/\S+$/i.test(v) ? v : undefined);
const isColors = (c: any): c is { main: string; dark: string; light: string } => !!c && [c.main, c.dark, c.light].every((v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v));

/** A book the ingestion wrote (its book.json, or its line in a catalog file), made safe to send. A book has a class
 *  from 1 to 12, or class 0 and a `level` ('College', 'General'). Its credit, licence and source are its own; an NCERT
 *  book whose files predate these fields gets the school books' credit. */
export function hostedBook(b: any, base: string): ShelfBook | null {
  if (!b || typeof b !== 'object' || !isBookId(b.id) || !text(b.title) || !SUBJECTS.includes(b.subject)) return null;
  const dept = typeof b.department === 'string' && COLLECTION_IDS.has(b.department) ? (b.department as LibDepartment) : undefined;
  const depts = Array.isArray(b.departments) ? (b.departments.filter((d: unknown): d is LibDepartment => typeof d === 'string' && COLLECTION_IDS.has(d))) : undefined;
  const level = text(b.level, 40) || (dept ? 'Undergraduate' : '');
  if (!classOk(b.classLevel) && !(Number(b.classLevel || 0) === 0 && level)) return null;
  const chapters: LibChapterRef[] = (Array.isArray(b.chapters) ? b.chapters : []).filter((c: any) => c && Number.isInteger(c.n) && c.n >= 1).map((c: any) => ({ ...c, title: text(c.title) || `Chapter ${c.n}`, pageCount: Number(c.pageCount) || 0 }));
  const { coverUrl, coverThumbUrl, coverColors, credit, licence, licenceUrl, sourceUrl, collection: _c, level: _l, ...rest } = b;
  const source = b.source === 'catalogue' ? 'catalogue' : b.source === 'open' ? 'open' : 'ncert';
  const collection = collectionOf({ source, collection: b.collection, department: dept });
  const home = COLLECTIONS.find((c) => c.id === collection);
  const own = { credit: text(credit, 200) || home?.credit, licence: text(licence, 60) || home?.licence, licenceUrl: httpUrl(licenceUrl), sourceUrl: httpUrl(sourceUrl) };
  return {
    ...rest, source, collection, classLevel: Number(b.classLevel) || 0, subjectLabel: text(b.subjectLabel, 60) || SUBJECT_NAMES[b.subject as LibSubject], language: b.language === 'hi' ? 'hi' : 'en',
    ...(dept ? { department: dept } : {}), ...(depts?.length ? { departments: depts } : {}),
    publisher: text(b.publisher, 80) || '', chapters, pageCount: Number(b.pageCount) || 0, ready: b.ready === true && chapters.some((c) => c.pageCount > 0),
    ...(level ? { level } : {}),
    ...Object.fromEntries(Object.entries(own).filter(([, v]) => v)),
    ...(coverUrl ? { coverUrl: fileUrl(coverUrl, base) } : {}),
    ...(coverUrl && coverThumbUrl ? { coverThumbUrl: fileUrl(coverThumbUrl, base) } : {}),
    ...(coverUrl && isColors(coverColors) ? { coverColors: { main: coverColors.main.toLowerCase(), dark: coverColors.dark.toLowerCase(), light: coverColors.light.toLowerCase() } } : {}),
  };
}

const lean = new WeakMap<ShelfCatalog, ShelfCatalog>();
/** The catalogue as the shelves need it: each chapter's number, title and page count, without its summary and
 *  topics (three quarters of the bytes; one book's own answer still has them). The shelves wait for this answer on a
 *  slow phone line before they can draw a single book. */
export function forShelves(cat: ShelfCatalog): ShelfCatalog {
  let v = lean.get(cat);
  if (!v) {
    v = { ...cat, books: cat.books.map((b) => ({ ...b, chapters: b.chapters.map(({ summary: _s, topics: _t, ...c }) => c) })) };
    lean.set(cat, v);
  }
  return v;
}

/** The library path behind a file address we serve ('/api/lib/files/books/x/cover.jpg' -> 'books/x/cover.jpg'). */
export function relOfFileUrl(url: string | undefined): string | null {
  if (!url) return null;
  const at = url.indexOf('/api/lib/files/');
  const rel = at >= 0 ? url.slice(at + '/api/lib/files/'.length).split(/[?#]/)[0]! : null; // a figure's address may carry a version
  return rel && rel.startsWith('books/') && !rel.split('/').includes('..') ? rel : null;
}

const words = (v: unknown) => (Array.isArray(v) ? v.map((s) => text(s, 80)).filter(Boolean) : []);

function cleanFigure(f: any, page: LibPage, k: number, base: string): LibFigure | null {
  const box = f?.box;
  if (!box || ![box.x, box.y, box.w, box.h].every((v) => Number.isFinite(v)) || box.w <= 0 || box.h <= 0) return null;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const x = clamp(box.x), y = clamp(box.y);
  const { lessonId: _lesson, ...rest } = f; // lessons come from the database, never from the files
  // the figure keeps the id the ingestion gave it (the search index and the crop's file name use it); a figure with
  // no usable id is numbered by its place on the page
  const id = readFigureId(f.id)?.pageId === page.id ? (f.id as string) : `${page.id}-f${k}`;
  return {
    ...rest, id, pageId: page.id, bookId: page.bookId, chapter: page.chapter,
    kind: text(f.kind, 20) || 'other', shows: text(f.shows, 400), concepts: words(f.concepts),
    box: { x, y, w: Math.min(box.w, 1 - x), h: Math.min(box.h, 1 - y) }, imageUrl: fileUrl(f.imageUrl, base), thumbUrl: f.thumbUrl ? fileUrl(f.thumbUrl, base) : undefined,
    w: Number(f.w) || 0, h: Number(f.h) || 0, simScore: Math.min(4, Math.max(0, Number(f.simScore) || 0)),
  };
}

function cleanPage(p: any, bookId: string, chapter: number, i: number, base: string): LibPage | null {
  if (!p || typeof p !== 'object') return null;
  const n = Number.isInteger(p.n) && p.n >= 1 ? p.n : i + 1;
  const { text: _text, lessonId: _lesson, ...rest } = p; // the text is sent only when one page is asked for
  const printed = p.printed !== undefined && p.printed !== null ? String(p.printed).trim().slice(0, 12) : '';
  const page: LibPage = {
    ...rest, id: pageIdOf(bookId, chapter, n), bookId, chapter, n, printed: printed || undefined, kind: text(p.kind, 20) || 'content', concepts: words(p.concepts),
    imageUrl: fileUrl(p.imageUrl || pageFile(bookId, chapter, n, '.jpg'), base), thumbUrl: fileUrl(p.thumbUrl || pageFile(bookId, chapter, n, '.t.webp'), base),
    w: Number(p.w) || 1400, h: Number(p.h) || 1880, figures: [],
  };
  page.figures = (Array.isArray(p.figures) ? p.figures : []).map((f: any, k: number) => cleanFigure(f, page, k + 1, base)).filter((f: LibFigure | null): f is LibFigure => !!f);
  return page;
}

function cleanChapter(c: any, bookId: string, n: number, base: string): LibChapter | null {
  if (!c || typeof c !== 'object' || !Array.isArray(c.pages)) return null;
  const pages = c.pages.map((p: any, i: number) => cleanPage(p, bookId, n, i, base)).filter((p: LibPage | null): p is LibPage => !!p).sort((a: LibPage, b: LibPage) => a.n - b.n);
  return { ...c, bookId, n, title: text(c.title) || `Chapter ${n}`, pageCount: pages.length, pages };
}

// ---- a small memory: keep what was read for a while, read again in the background after that

type Kept<T> = { value?: T; at: number; loading?: Promise<T> };
export class Memory<T> {
  private kept = new Map<string, Kept<T>>();
  /** A value is kept for `ttlMs`; "there is no such file" (null) only for `missMs`, because the ingestion may write
   *  the file at any moment. At most `max` values are kept; the one loaded longest ago goes first. */
  constructor(private ttlMs: number, private max: number, private missMs = 3000) {}
  /** `load` runs when nothing is kept (the caller waits), or when what is kept is old (the caller gets the old value
   *  at once and the next caller gets the new one). Callers that arrive together share one `load`. */
  async get(key: string, load: () => Promise<T>): Promise<T> {
    let hit = this.kept.get(key);
    const has = !!hit && hit.at > 0, miss = has && (hit!.value === null || hit!.value === undefined);
    if (has && !hit!.loading && Date.now() - hit!.at < (miss ? this.missMs : this.ttlMs)) return hit!.value as T;
    if (!hit) { hit = { at: 0 }; this.kept.set(key, hit); }
    const entry = hit;
    if (!entry.loading) {
      entry.loading = load().then(
        (value) => { entry.value = value; entry.at = Date.now(); entry.loading = undefined; this.touch(key, entry); return value; },
        (e) => { entry.loading = undefined; if (entry.at === 0 && this.kept.get(key) === entry) this.kept.delete(key); throw e; },
      );
      entry.loading.catch(() => { /* the caller that waits gets the error; nobody may be waiting */ });
    }
    return has && !miss ? (entry.value as T) : entry.loading;
  }
  private touch(key: string, entry: Kept<T>) {
    this.kept.delete(key); // so the newest sits at the end
    this.kept.set(key, entry);
    if (this.kept.size > this.max) this.kept.delete(this.kept.keys().next().value!);
  }
  /** Forget one value (or all), so the next reader loads it again. */
  forget(key?: string) { if (key === undefined) this.kept.clear(); else this.kept.delete(key); }
}

/** How good a figure is for the strip of a book's best figures: a quantity to vary first, then drawn figures before
 *  photographs. */
const KIND_RANK: Record<string, number> = { graph: 5, circuit: 5, geometry: 5, diagram: 4, apparatus: 4, chart: 3, flowchart: 3, map: 2, timeline: 2, table: 1, illustration: 1, photo: 0, other: 0 };
export function bestFigures(chapters: LibChapter[], limit = 12): LibFigure[] {
  const better = (a: LibFigure, b: LibFigure) => b.simScore - a.simScore || (KIND_RANK[b.kind] ?? 0) - (KIND_RANK[a.kind] ?? 0) || a.chapter - b.chapter || a.id.localeCompare(b.id);
  const perChapter = chapters.map((c) => c.pages.flatMap((p) => p.figures).filter((f) => f.simScore >= 2 && f.imageUrl).sort(better)).filter((list) => list.length);
  // the strip shows the whole book, not its first chapters: the best figure of every chapter comes before the
  // second best of any chapter
  const out: LibFigure[] = [];
  for (let round = 0; out.length < limit && perChapter.some((list) => list.length > round); round++) {
    out.push(...perChapter.flatMap((list) => (list[round] ? [list[round]!] : [])).sort(better));
  }
  return out.slice(0, limit);
}

export type LibraryOptions = { ttlMs?: number; base?: string; catalogue?: unknown; /** show the listed-only books (default: listedBooksOn()) */ listed?: boolean };

export class Library {
  private catalogMem: Memory<ShelfCatalog>;
  private bookMem: Memory<ShelfBook | null>;
  private chapterMem: Memory<LibChapter | null>;
  private textMem: Memory<string | null>;
  private bestMem: Memory<LibFigure[]>;
  private base: string;
  private listed: ShelfBook[];
  /** the listed-only books are shown */
  readonly showListed: boolean;
  readonly covers: CoverStore;

  constructor(private files: LibFiles, opts: LibraryOptions = {}) {
    const ttl = opts.ttlMs ?? 60_000;
    this.base = opts.base ?? '';
    this.showListed = opts.listed ?? listedBooksOn();
    this.listed = this.showListed ? catalogueBooks(opts.catalogue) : [];
    this.covers = new CoverStore(files);
    this.catalogMem = new Memory(ttl, 2);
    this.bookMem = new Memory(ttl, 400);
    this.chapterMem = new Memory(ttl * 5, 300);
    this.textMem = new Memory(ttl * 10, 600);
    this.bestMem = new Memory(ttl * 5, 200);
  }

  /** Every book on the shelves: the hosted books the ingestion runs wrote (school books first, then the other
   *  collections), then the famous books we list (only with LISTED_BOOKS=1). `collections` lists the wings that have books, in shelf order. */
  catalog(): Promise<ShelfCatalog> {
    return this.catalogMem.get('catalog', async () => {
      const raw = await this.files.readJson<LibCatalog>('catalog.json').catch(() => null);
      const more = await Promise.all(COLLECTIONS.filter((c) => c.kind === 'open').map((c) => this.files.readJson<LibCatalog>(collectionCatalogFile(c.id)).catch(() => null)));
      const byId = new Map<string, ShelfBook>();
      for (const cat of [raw, ...more]) for (const b of Array.isArray(cat?.books) ? cat!.books : []) { const book = hostedBook(b, this.base); if (book && !byId.has(book.id) && (this.showListed || !isListedBook(book))) byId.set(book.id, book); }
      for (const b of this.listed) if (!byId.has(b.id)) byId.set(b.id, b);
      const books = await this.withCovers([...byId.values()]);
      const version = createHash('sha1').update(JSON.stringify(books.map((b) => [b.id, b.ready, b.pageCount, b.chapters.length, b.coverColors?.main ?? '']))).digest('hex').slice(0, 12);
      const used = new Set<string>();
      for (const b of books) {
        if (b.collection) used.add(b.collection);
        if (b.department) used.add(b.department);
        for (const d of b.departments ?? []) used.add(d);
      }
      const updated = [raw, ...more].map((c) => text(c?.updatedAt, 40)).filter(Boolean).sort().pop();
      return { version: `${text(raw?.version, 40) || '0'}.${version}`, updatedAt: updated || new Date(0).toISOString(), books, collections: COLLECTIONS.filter((c) => used.has(c.id)) };
    });
  }

  /** Hosted books with a cover get its thumbnail and colours (made on the first request, then kept). */
  private async withCovers<T extends ShelfBook>(books: T[]): Promise<T[]> {
    const out = [...books];
    let next = 0;
    const work = async () => {
      for (;;) {
        const i = next++;
        if (i >= out.length) return;
        const b = out[i]!;
        const coverRel = b.source !== 'catalogue' ? relOfFileUrl(b.coverUrl) : null;
        if (!coverRel || (b.coverThumbUrl && b.coverColors)) continue;
        const extras = await this.covers.get(b.id, coverRel);
        if (extras) out[i] = { ...b, ...(extras.thumbRel ? { coverThumbUrl: fileUrl(extras.thumbRel, this.base) } : {}), coverColors: extras.colors };
      }
    };
    await Promise.all(Array.from({ length: 6 }, work));
    return out;
  }

  /** One book. A hosted book comes from its own file when it has one (it is the freshest), else from the catalogue. */
  async book(bookId: string): Promise<ShelfBook | null> {
    if (!isBookId(bookId)) return null;
    return this.bookMem.get(bookId, async () => {
      const listed = (await this.catalog()).books.find((b) => b.id === bookId) ?? null;
      if (listed?.source === 'catalogue') return listed;
      const own = hostedBook(await this.files.readJson<LibBook>(bookFile(bookId)).catch(() => null), this.base);
      if (own && !this.showListed && isListedBook(own)) return null;
      return own && own.id === bookId ? (await this.withCovers([own]))[0]! : listed;
    });
  }

  /** One chapter of a book whose pages can be read here; null for anything else. */
  async chapter(bookId: string, n: number): Promise<LibChapter | null> {
    const book = await this.book(bookId);
    if (!book || !book.ready || !book.chapters.some((c) => c.n === n)) return null;
    return this.chapterMem.get(`${bookId}/${n}`, async () => cleanChapter(await this.files.readJson<LibChapter>(chapterFile(bookId, n)).catch(() => null), bookId, n, this.base));
  }

  /** The book with its best figures (the chapters are read once and kept). */
  async bookView(bookId: string): Promise<BookView | null> {
    const book = await this.book(bookId);
    if (!book) return null;
    if (!book.ready) return { ...book, bestFigures: [] };
    const best = await this.bestMem.get(bookId, async () => bestFigures((await Promise.all(book.chapters.map((c) => this.chapter(bookId, c.n)))).filter((c): c is LibChapter => !!c)));
    return { ...book, bestFigures: best };
  }

  /** A page with its neighbours, in this chapter or the next and the one before. */
  async page(pageId: string): Promise<PageView | null> {
    const at = readPageId(pageId);
    if (!at) return null;
    const [book, chapter] = await Promise.all([this.book(at.bookId), this.chapter(at.bookId, at.chapter)]);
    const i = chapter ? chapter.pages.findIndex((p) => p.n === at.n) : -1;
    if (!book || !chapter || i < 0) return null;
    const ref = (p: LibPage | undefined): PageRef | undefined => (p ? { id: p.id, chapter: p.chapter, n: p.n, ...(p.printed ? { printed: p.printed } : {}), thumbUrl: p.thumbUrl } : undefined);
    const order = book.chapters.map((c) => c.n).sort((a, b) => a - b), ci = order.indexOf(at.chapter);
    // the neighbour chapter is only read at the edge of this one; a chapter with no pages is stepped over
    const edge = async (dir: 1 | -1): Promise<PageRef | undefined> => {
      for (let k = ci + dir; k >= 0 && k < order.length; k += dir) {
        const c = await this.chapter(at.bookId, order[k]!);
        if (c?.pages.length) return ref(dir === 1 ? c.pages[0] : c.pages[c.pages.length - 1]);
      }
      return undefined;
    };
    const [prev, next] = await Promise.all([i > 0 ? ref(chapter.pages[i - 1]) : edge(-1), i < chapter.pages.length - 1 ? ref(chapter.pages[i + 1]) : edge(1)]);
    return {
      ...chapter.pages[i]!, ...(prev ? { prev } : {}), ...(next ? { next } : {}),
      book: {
        id: book.id, title: book.title, classLevel: book.classLevel, subject: book.subject, subjectLabel: book.subjectLabel, language: book.language, publisher: book.publisher,
        ...(book.department ? { department: book.department } : {}), ...(book.departments?.length ? { departments: book.departments } : {}),
        credit: book.credit, sourceUrl: book.sourceUrl, collection: book.collection,
        ...(book.licence ? { licence: book.licence } : {}), ...(book.licenceUrl ? { licenceUrl: book.licenceUrl } : {}), ...(book.level ? { level: book.level } : {}),
      },
      chapterTitle: chapter.title, chapterPages: chapter.pages.length,
    };
  }

  /** The text of a page in reading order ('' when the ingestion found none). */
  async pageText(bookId: string, chapter: number, n: number): Promise<string> {
    const t = await this.textMem.get(`${bookId}/${chapter}/${n}`, async () => (await this.files.read(pageFile(bookId, chapter, n, '.txt')).catch(() => null))?.toString('utf8') ?? null);
    return t ?? '';
  }

  /** The image of a page, as the lesson pipeline takes it. */
  pageImage(bookId: string, chapter: number, n: number): Promise<Buffer | null> {
    return this.files.read(pageFile(bookId, chapter, n, '.jpg')).catch(() => null);
  }
}
