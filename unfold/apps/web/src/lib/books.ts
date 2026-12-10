// The book library in the browser: reading the library API, remembering the reader's class, how each subject looks
// on a shelf, and bringing a library page alive through the app's normal lesson flow.
import type { LibBook, LibChapter, LibCollection, LibFigure, LibPage, LibSubject, PipelineEvent } from '@living-book/scene';
import { ApiError, authHeaders } from './api';
import { navigate } from './nav';
import { useStore } from './store';

// ---- what the API sends (see apps/server/src/library/routes.ts)

export type ShelfBook = LibBook & { classLevels?: number[] };
export type Catalog = { version: string; updatedAt: string; books: ShelfBook[]; collections?: LibCollection[] };
export type BookView = ShelfBook & { bestFigures: LibFigure[]; lessonCount?: number };
export type PageRef = { id: string; chapter: number; n: number; printed?: string; thumbUrl: string };
export type PageView = LibPage & {
  prev?: PageRef; next?: PageRef; text?: string;
  book: Pick<LibBook, 'id' | 'title' | 'classLevel' | 'subject' | 'subjectLabel' | 'language' | 'credit' | 'sourceUrl' | 'collection' | 'licence' | 'licenceUrl' | 'level' | 'publisher'>;
  chapterTitle: string; chapterPages: number;
};

/** A book we only list (another publisher's, never hosted). The server sends none unless it runs with LISTED_BOOKS=1;
 *  such a book then opens its chapter list and always wears a cover we draw, never the publisher's. */
export const isListed = (b: Pick<LibBook, 'source'>) => b.source === 'catalogue';
/** The address of a book's cover picture for a shelf: the small one when the server has it. */
export const shelfCover = (b: ShelfBook) => (isListed(b) ? undefined : b.coverThumbUrl || b.coverUrl);

export class NotFound extends Error { constructor(message: string, public code = 'not-found') { super(message); } }

// Answers are kept for the visit. A reader goes back and forth between the shelves, a book and its pages, and none of
// these change while they read (a new lesson id is the only thing that does, and the lesson route tells us that).
const kept = new Map<string, Promise<unknown>>();
async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (res.status === 404) { const j = await res.json().catch(() => ({})); throw new NotFound(j.error || 'We do not have this.', j.code); }
  if (!res.ok) throw new Error(`The library did not answer (${res.status}).`);
  return res.json() as Promise<T>;
}
function keep<T>(url: string): Promise<T> {
  let p = kept.get(url) as Promise<T> | undefined;
  if (!p) {
    p = getJson<T>(url);
    kept.set(url, p);
    p.catch(() => kept.delete(url)); // a failure is asked again next time
  }
  return p;
}
/** Peek at an answer that is already here, so a view can draw at once without a loading state. */
const settled = new Map<string, unknown>();
function keepAndNote<T>(url: string): Promise<T> {
  const p = keep<T>(url);
  void p.then((v) => settled.set(url, v), () => {});
  return p;
}

export const getCatalog = () => keepAndNote<Catalog>('/api/books');
export const getBook = (id: string) => keepAndNote<BookView>(`/api/books/${encodeURIComponent(id)}`);
export const getChapter = (bookId: string, n: number) => keepAndNote<LibChapter>(`/api/books/${encodeURIComponent(bookId)}/chapters/${n}`);
export const getPage = (pageId: string) => keepAndNote<PageView>(`/api/books/pages/${encodeURIComponent(pageId)}`);
export const peekCatalog = () => settled.get('/api/books') as Catalog | undefined;
export const peekBook = (id: string) => settled.get(`/api/books/${encodeURIComponent(id)}`) as BookView | undefined;
export const peekChapter = (bookId: string, n: number) => settled.get(`/api/books/${encodeURIComponent(bookId)}/chapters/${n}`) as LibChapter | undefined;
export const peekPage = (pageId: string) => settled.get(`/api/books/pages/${encodeURIComponent(pageId)}`) as PageView | undefined;
/** After a lesson is made, the page and its chapter carry its id: ask for them again next time. */
export function forgetPage(pageId: string, bookId: string, chapter: number) {
  for (const url of [`/api/books/pages/${encodeURIComponent(pageId)}`, `/api/books/${encodeURIComponent(bookId)}/chapters/${chapter}`, `/api/books/${encodeURIComponent(bookId)}`]) { kept.delete(url); settled.delete(url); }
}

/** Start loading an image now, so it is there when the reader turns to it. */
const warmed = new Set<string>();
export function warmImage(url: string | undefined) {
  if (!url || warmed.has(url)) return;
  warmed.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
}

// ---- URLs (plan 5.2)

export const shelfUrl = (where?: string | number) =>
  typeof where === 'string' && where ? `/books?dept=${encodeURIComponent(where)}`
  : typeof where === 'number' && where ? `/books?class=${where}` : '/books';
export const bookUrl = (id: string) => `/books/${encodeURIComponent(id)}`;
export const pageUrl = (bookId: string, chapter: number, n: number, extra = '') => `/books/${encodeURIComponent(bookId)}/${chapter}/${n}${extra}`;

// ---- the reader's department & class, remembered on this device

const CLASS_KEY = 'lb.books.class';
const DEPT_KEY = 'lb.books.dept';
export function rememberedClass(): number | null {
  try { const n = Number(localStorage.getItem(CLASS_KEY)); return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null; } catch { return null; }
}
export function rememberClass(n: number) { try { localStorage.setItem(CLASS_KEY, String(n)); } catch { /* private mode */ } }
export function rememberedDepartment(): string | null {
  try { return localStorage.getItem(DEPT_KEY) || null; } catch { return null; }
}
export function rememberDepartment(d: string) { try { localStorage.setItem(DEPT_KEY, d); } catch { /* private mode */ } }

// How a subject looks on a shelf, which books share a shelf, and a book's steady small numbers live in
// views/books/subjects.ts (a file with no browser code, so the floor plan can be tested); they are offered from here
// as before.
export { DEPARTMENTS, DEPT_MAP, SHELF_GROUPS, SUBJECT_LOOK, bookHash, inDepartment, onShelfOf, type ShelfGroup } from '../views/books/subjects';

/** The first page worth reading: chapter 1, page 1 (the chapter's first page is where its lesson starts). */
export function firstPageUrl(b: ShelfBook): string | null {
  const ch = b.chapters.find((c) => c.pageCount > 0);
  return ch ? pageUrl(b.id, ch.n, 1) : null;
}

/** The text of a page as a screen reader should hear it: lines the page reader could not read (a stray letter on
 *  its own) are left out. */
export function cleanPageText(text: string | undefined): string {
  if (!text) return '';
  return text.split('\n').filter((l) => { const t = l.trim(); return t === '' || t.length > 2 || /\d/.test(t); }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ---- bringing a page alive (plan 5.3): one shared lesson per page

/** Opens the page's lesson. If it already exists the reader goes straight to it; otherwise the lesson is made with the
 *  same stream and the same loading screen as a scanned page, and plays at /x/<lessonId>. Throws ApiError when the
 *  reader has used today's allowance (the caller offers sign in). `ar`: the camera is already looking for the page
 *  (CameraSession.onPage), so the lesson sits on the paper; `from`: where the lesson's back button returns. */
export async function bringPageAlive(page: Pick<LibPage, 'id' | 'bookId' | 'chapter' | 'imageUrl' | 'w' | 'h'>, opts: { ar?: boolean; from?: string } = {}): Promise<void> {
  const ctrl = new AbortController();
  const res = await fetch(`/api/books/pages/${encodeURIComponent(page.id)}/lesson`, { method: 'POST', headers: await authHeaders(), signal: ctrl.signal });
  if (res.status === 429 || res.status === 401 || res.status === 403) { const j = await res.json().catch(() => ({})); throw new ApiError(j.error || 'Please sign in to continue.', j.code || 'signin-required'); }
  if (res.status === 422 || res.status === 404) { const j = await res.json().catch(() => ({})); throw new NotFound(j.error || 'There is nothing to bring alive on this page.', j.code); }
  if (!res.ok || !res.body) throw new Error(`The lesson could not start (${res.status}).`);
  noteOrigin(opts.from);
  useStore.getState().setMode(opts.ar ? 'ar' : 'photo');
  if ((res.headers.get('content-type') ?? '').includes('application/json')) {
    const { lessonId } = await res.json();
    noteOrigin(opts.from, lessonId);
    navigate(`/x/${encodeURIComponent(lessonId)}`);
    return;
  }
  // made now: hand the stream to the lesson screen, exactly like a photo from the scanner
  const st = useStore.getState();
  const signal = st.beginGeneration(page.imageUrl, { w: page.w, h: page.h });
  signal.addEventListener('abort', () => ctrl.abort());
  navigate('/x/new');
  const { applyEvent, fail } = useStore.getState();
  try {
    await readEvents(res.body, (e) => {
      if (signal.aborted) return;
      applyEvent(e);
      if (e.type === 'ready' || e.type === 'done') { noteOrigin(opts.from, e.experienceId); history.replaceState(null, '', `/x/${encodeURIComponent(e.experienceId)}`); }
    });
    const after = useStore.getState();
    if (!signal.aborted && !after.scene && after.phase !== 'failed') fail('no scene');
  } catch (e: any) {
    if (!signal.aborted) fail(String(e?.message || e));
  } finally {
    forgetPage(page.id, page.bookId, page.chapter);
  }
}

// ---- where a lesson was opened from: its back button returns to the book page, not to the home screen

const ORIGIN_KEY = 'lb.lessonFrom';
/** `lessonId` is unknown while a lesson is being made; it is filled in when the id arrives. */
function noteOrigin(from: string | undefined, lessonId?: string) {
  try { if (from) sessionStorage.setItem(ORIGIN_KEY, JSON.stringify({ from, lessonId })); else sessionStorage.removeItem(ORIGIN_KEY); } catch { /* private mode: back goes home */ }
}
/** The book page a lesson was opened from, if it was opened from the library in this tab. */
export function lessonOrigin(lessonId: string | undefined): string | null {
  try {
    const o = JSON.parse(sessionStorage.getItem(ORIGIN_KEY) ?? 'null') as { from: string; lessonId?: string } | null;
    return o && (!o.lessonId || o.lessonId === lessonId) && o.from.startsWith('/books/') ? o.from : null;
  } catch { return null; }
}

// ---- a scanned page that is in the library

/** What POST /api/books/match answers (apps/server/src/library/routes.ts, PageMatchView). */
export type LibraryMatch = { pageId: string; bookId: string; chapter: number; n: number; title: string; bookTitle: string; printed?: string; lessonId?: string; imageUrl: string; w: number; h: number; score: number; yes: number };
/** Is this photo a page of a library book? Null when it is not, or when the server is not sure, or slow: then the
 *  scan goes on as before. About two seconds (an embedding, then the Decisions API). The server asks for the
 *  confirmation a second time when the first is slow, so the wait covers that: a page that is in the library must
 *  open its own lesson, not a newly made one. */
export async function matchLibraryPage(photo: Blob, timeoutMs = 8000): Promise<LibraryMatch | null> {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const body = await smaller(photo, 1280);
    const r = await fetch('/api/books/match', { method: 'POST', body, headers: { 'content-type': 'image/jpeg' }, signal: ctl.signal });
    return r.ok ? ((await r.json()).match ?? null) : null;
  } catch { return null; } finally { clearTimeout(t); }
}
async function smaller(photo: Blob, max: number): Promise<Blob> {
  const bmp = await createImageBitmap(photo).catch(() => null);
  if (!bmp || Math.max(bmp.width, bmp.height) <= max) return photo;
  const s = max / Math.max(bmp.width, bmp.height), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob((b) => r(b ?? photo), 'image/jpeg', 0.85));
}

async function readEvents(body: ReadableStream<Uint8Array>, onEvent: (e: PipelineEvent) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
      const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
      if (!data) continue;
      try { const e = JSON.parse(data); if (e && typeof e === 'object' && e.type) onEvent(e as PipelineEvent); } catch { /* keep-alive */ }
    }
  }
}

/** Does this reader want things to stay still? (the app's setting, or the system's) */
export function reducedMotion(): boolean {
  return document.documentElement.dataset.motion === 'reduced' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
