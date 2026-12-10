// The one shared lesson of each library page.
//
// A page's lesson is made the first time a reader asks for it, and every later reader opens that same lesson. Two
// readers who ask at the same moment must not make two lessons, on one server or on two:
//   - on this server, the readers of a page that is being made share one run of the pipeline (a "flight"): the second
//     reader gets the events sent so far and then the same live events as the first;
//   - between servers, the page's entry in the database (lib_lessons) is taken in a transaction before the pipeline
//     starts. A server that finds the entry taken waits for that lesson and does not make another.
// The pipeline does not belong to the request that started it: when that reader leaves, the lesson is still finished
// and kept for the next one.
import { randomUUID } from 'node:crypto';
import type { ExperienceRecord, PipelineEvent } from '@living-book/scene';
import type { LibLessonDoc } from '../store.js';
import { Memory } from './catalog.js';

/** Who owns the lessons of library pages. The name has letters that no HTTP header can carry (a header is read byte
 *  by byte as Latin-1), so no request can pass it off as its own owner id and take or delete the shared lessons. */
export const LIBRARY_OWNER = 'library:पुस्तकालय';

/** The part of the store this needs (see store.ts). */
export type LessonStore = {
  getLibLesson(pageId: string): Promise<LibLessonDoc | null>;
  listLibLessons(bookId: string): Promise<LibLessonDoc[]>;
  claimLibLesson(doc: LibLessonDoc, staleMs: number): Promise<LibLessonDoc>;
  patchLibLesson(pageId: string, lessonId: string, patch: Partial<LibLessonDoc>): Promise<void>;
  dropLibLesson(pageId: string, lessonId: string): Promise<void>;
};
export type PageToTeach = { id: string; bookId: string; chapter: number; n: number };
export type Refusal = { error: string; code: string; limit?: number };
type Listener = (e: PipelineEvent | null) => void; // null: the flight has ended

/** One run of the pipeline for a page, and everything it has said so far. */
export type Flight = { pageId: string; lessonId: string; events: PipelineEvent[]; ended: boolean; ok: boolean; done: Promise<void>; listen(fn: Listener): () => void };

export type Opened =
  | { kind: 'ready'; lessonId: string }                   // the lesson exists: open it
  | { kind: 'refused'; refusal: Refusal }                 // the reader has used today's allowance
  | { kind: 'flight'; flight: Flight; started: boolean }  // it is being made on this server: follow it
  | { kind: 'elsewhere'; lessonId: string };              // another server is making it: wait for it

export type LessonDeps = {
  store: LessonStore;
  /** the pipeline: makes lesson `id` from the page image and reports what happens */
  run(input: { id: string; image: Buffer; mime: string; ownerId: string; bookId?: string }, emit: (e: PipelineEvent) => void): Promise<ExperienceRecord>;
  /** the stored image of the page */
  image(page: PageToTeach): Promise<Buffer | null>;
  /** is this lesson still there, and still the library's? */
  exists(lessonId: string): Promise<boolean>;
  now?: () => number;
  /** a maker that has not written for this long is taken to be gone, and another reader's request makes the lesson */
  staleMs?: number;
  /** how often a maker writes that it is alive */
  beatMs?: number;
  /** how long the list of a book's lessons is kept */
  knownMs?: number;
};

export class PageLessons {
  private flights = new Map<string, Flight>();
  private turns = new Map<string, Promise<unknown>>();
  private known: Memory<Map<string, string>>;
  private now: () => number;
  private staleMs: number;
  private beatMs: number;

  constructor(private deps: LessonDeps) {
    this.now = deps.now ?? Date.now;
    this.staleMs = deps.staleMs ?? 60_000;
    this.beatMs = deps.beatMs ?? 15_000;
    this.known = new Memory(deps.knownMs ?? 30_000, 400);
  }

  /** The lessons that exist for the pages of a book: page id → lesson id. */
  ofBook(bookId: string): Promise<Map<string, string>> {
    return this.known.get(bookId, async () => {
      const docs = await this.deps.store.listLibLessons(bookId).catch(() => [] as LibLessonDoc[]);
      return new Map(docs.filter((d) => d.status === 'ready').map((d) => [d.pageId, d.lessonId]));
    });
  }
  /** Correct the list in memory at once when this server makes or drops a lesson, so its readers see it without
   *  waiting for the list to be read again. */
  private async note(page: PageToTeach, lessonId: string | null) {
    const map = await this.ofBook(page.bookId).catch(() => null);
    if (!map) return;
    if (lessonId) map.set(page.id, lessonId); else map.delete(page.id);
  }

  /** One decision at a time per page on this server, so the second caller sees what the first one started. */
  private turn<T>(pageId: string, fn: () => Promise<T>): Promise<T> {
    const before = this.turns.get(pageId) ?? Promise.resolve();
    const mine = before.then(fn, fn);
    const tail = mine.then(() => {}, () => {});
    this.turns.set(pageId, tail);
    void tail.then(() => { if (this.turns.get(pageId) === tail) this.turns.delete(pageId); });
    return mine;
  }

  /** What a reader who asks for the lesson of `page` gets. `charge` counts one new lesson against the reader's
   *  allowance and answers with a refusal when it is used up; it is only called when this request makes the lesson.
   *  `remake` throws the page's lesson away first (for the people who look after the lessons, not for readers). */
  open(page: PageToTeach, opts: { charge: () => Promise<Refusal | null>; remake?: boolean }): Promise<Opened> {
    const { store } = this.deps;
    return this.turn(page.id, async (): Promise<Opened> => {
      const flying = this.flights.get(page.id);
      if (flying && !flying.ended) return { kind: 'flight', flight: flying, started: false };
      let cur = await store.getLibLesson(page.id);
      if (cur?.status === 'ready' && !opts.remake && await this.deps.exists(cur.lessonId)) return { kind: 'ready', lessonId: cur.lessonId };
      if (cur && (cur.status === 'ready' || opts.remake)) {
        // asked to make it again, or the lesson it names is gone: the page is free
        await store.dropLibLesson(page.id, cur.lessonId);
        await this.note(page, null);
        cur = null;
      }
      const taken = (d: LibLessonDoc): Opened => (d.status === 'ready' || d.usable ? { kind: 'ready', lessonId: d.lessonId } : { kind: 'elsewhere', lessonId: d.lessonId });
      if (cur && this.now() - cur.updatedAt < this.staleMs) return taken(cur);
      // nobody has it (or its maker is gone): this request makes it, if it gets the entry and the reader may
      const lessonId = randomUUID(), at = this.now();
      const got = await store.claimLibLesson({ pageId: page.id, bookId: page.bookId, chapter: page.chapter, lessonId, status: 'making', startedAt: at, updatedAt: at }, this.staleMs);
      if (got.lessonId !== lessonId) return taken(got);
      // the entry is taken before the allowance is counted, so a reader who loses the race for it is not charged;
      // a reader who may not make a lesson gives the entry back
      let refusal: Refusal | null;
      try { refusal = await opts.charge(); }
      catch (e) { await store.dropLibLesson(page.id, lessonId).catch(() => {}); throw e; }
      if (refusal) { await store.dropLibLesson(page.id, lessonId).catch(() => {}); return { kind: 'refused', refusal }; }
      return { kind: 'flight', flight: this.start(page, lessonId), started: true };
    });
  }

  private start(page: PageToTeach, lessonId: string): Flight {
    const { store } = this.deps;
    const listeners = new Set<Listener>();
    const tell = (e: PipelineEvent | null) => { for (const fn of [...listeners]) { try { fn(e); } catch { /* one reader's broken stream must not stop the others */ } } };
    const flight: Flight = { pageId: page.id, lessonId, events: [], ended: false, ok: false, done: Promise.resolve(), listen: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; } };
    let usable = false;
    const emit = (e: PipelineEvent) => {
      flight.events.push(e);
      tell(e);
      // from this event the first version of the lesson is saved: a reader on another server may open it
      if (e.type === 'ready' && !usable) { usable = true; void store.patchLibLesson(page.id, lessonId, { usable: true, updatedAt: this.now() }).catch(() => {}); }
    };
    const beat = setInterval(() => { void store.patchLibLesson(page.id, lessonId, { updatedAt: this.now() }).catch(() => {}); }, this.beatMs);
    beat.unref?.();
    this.flights.set(page.id, flight);
    flight.done = (async () => {
      try {
        const image = await this.deps.image(page);
        if (!image) throw new Error('the image of this page is missing');
        const rec = await this.deps.run({ id: lessonId, image, mime: 'image/jpeg', ownerId: LIBRARY_OWNER, bookId: page.bookId }, emit);
        await store.patchLibLesson(page.id, lessonId, { status: 'ready', usable: true, readyAt: new Date(this.now()).toISOString(), updatedAt: this.now(), title: rec.quick?.title || undefined, verification: rec.verification?.status });
        await this.note(page, lessonId);
        flight.ok = true;
        console.log(`[library] ${page.id} has its lesson ${lessonId}`);
      } catch (e: any) {
        console.error(`[library] the lesson of ${page.id} failed:`, String(e?.message || e).slice(0, 200));
        // a reader who is already inside the first version keeps it; one who has nothing yet is told
        emit({ type: 'error', message: String(e?.message || e), recoverable: usable, t: 0 });
        await store.dropLibLesson(page.id, lessonId).catch(() => {});
      } finally {
        clearInterval(beat);
        flight.ended = true;
        if (this.flights.get(page.id) === flight) this.flights.delete(page.id);
        tell(null);
        listeners.clear();
      }
    })();
    return flight;
  }

  /** Wait for the lesson of a page that another server is making. Its id when it can be opened; null when the maker
   *  gave up or went silent, or the wait ran out (the caller then asks again with `open`). */
  async waitFor(pageId: string, opts: { timeoutMs?: number; everyMs?: number; stopped?: () => boolean } = {}): Promise<string | null> {
    const until = this.now() + (opts.timeoutMs ?? 120_000);
    for (;;) {
      const doc = await this.deps.store.getLibLesson(pageId).catch(() => null);
      if (!doc) return null;
      if (doc.status === 'ready' || doc.usable) return doc.lessonId;
      if (this.now() - doc.updatedAt >= this.staleMs || this.now() >= until || opts.stopped?.()) return null;
      await new Promise((r) => setTimeout(r, opts.everyMs ?? 1500));
    }
  }
}

/** Send a flight to one reader: what it has said so far, then what it says from now on. `done` resolves when the
 *  flight ends or `stop` is called. Nothing is lost or sent twice, because the catching-up and the listening start in
 *  the same turn of the event loop. */
export function follow(flight: Flight, send: (e: PipelineEvent) => void): { done: Promise<void>; stop: () => void } {
  let finish!: () => void;
  const done = new Promise<void>((r) => { finish = r; });
  let off = () => {};
  for (const e of flight.events.slice()) send(e);
  if (flight.ended) finish();
  else off = flight.listen((e) => { if (e === null) finish(); else send(e); });
  return { done, stop: () => { off(); finish(); } };
}
