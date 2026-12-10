// Is this photo a page of a library book? A reader who scans a printed NCERT page should get that page's one shared
// lesson (made once for everyone), not a private lesson made again from the photo. A wrong page is much worse than
// none, so a page is only named when two different checks agree:
//
//   1. the photo is embedded (gemini-embedding-2, 768 numbers, about a second) and compared with every page of the
//      library in memory (search/pagevec.ts; a few milliseconds for 18,000 pages). Only a clear nearest page goes on.
//   2. the Decisions API looks at the photo and that page side by side and says whether they are the same printed page
//      (about a second). The nearest pages of one book often look alike (the same layout, the same fonts), so the
//      vectors alone cannot tell a page from the next one.
//
// Measured with scripts/search/eval-match.mts on 2026-11-19 (4,377 pages in the library, 443 photos): the photo of a
// library page scored 0.85-0.97 against its page, and its page was always the nearest; photos of pages that are not in
// the library (three NCERT books left out, notes pages, other books, drawn pages) scored up to 0.94 against some page,
// so the score alone cannot decide. Shown the photo, the page and the page's text, the Decisions API said "same page"
// with 0.65-0.95 for the right page and at most 0.53 for a wrong one (a blank sheet against a cut-out template). Its
// "the page's words are in the photo" was at least 0.13 for the right page; it is a second guard for near-empty pages.
import { decide } from '../decide.js';
import { embedImage, withRetry } from '../embed.js';
import { pagePicture, readPageVectors, type PageNeighbour, type PageVectors, type PageVecPointer } from '../search/pagevec.js';
import type { IndexFiles } from '../search/ixfile.js';

/** Below this, the nearest page is not the page (no confirmation is asked for). */
export const MIN_SCORE = 0.78;
/** The Decisions API's probability that the two are the same page, above which the page is accepted. */
export const MIN_YES = 0.62;
/** ... and its probability that the page's own words are in the photo. */
export const MIN_WORDS = 0.12;

export type LibPageMatch = { pageId: string; score: number; yes: number };
/** `same`: the two pictures show one page; `words`: the page's own words can be read in the photo. */
export type Confirmation = { same: number; words?: number };
export type MatchTrace = { top: PageNeighbour[]; embedMs: number; confirmMs: number; yes?: number; answers?: Confirmation; why: string };
export type MatchResult = { match: LibPageMatch | null; ms: number; trace?: MatchTrace };

export type MatcherDeps = {
  /** the page vectors in memory (null while they are not loaded) */
  vectors: PageVectors | (() => PageVectors | null);
  /** the stored image of a library page */
  image(pageId: string): Promise<Buffer | null>;
  /** the stored text of a library page */
  text?(pageId: string): Promise<string | null>;
  /** pages that may not be named (a test leaves some books out) */
  skip?: (pageId: string) => boolean;
  embed?: (picture: Buffer) => Promise<Float32Array>;
  confirm?: (photo: Buffer, page: Buffer, text: string) => Promise<Confirmation>;
  minScore?: number;
  minYes?: number;
  /** how long the first confirmation may take before a second one is asked beside it */
  secondAskMs?: number;
};

/** The confirmation is asked a second time when the first is slow or fails, and the first answer that arrives
 *  counts. One call in a few dozen to the Decisions API takes several seconds (and the first after a pause more):
 *  with one ask and its 4 s limit, such a scan found "no page", and the reader got a newly made lesson in place of
 *  the page's own. (Seen 2026-11-30: 1 of 21 scans of pages that are in the library.) */
export const SECOND_ASK_MS = 1800;
export function askTwice<T>(ask: () => Promise<T>, afterMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let asked = 0, failed = 0, done = false;
    const timer = setTimeout(() => start(), afterMs);
    const end = (fn: () => void) => { if (!done) { done = true; clearTimeout(timer); fn(); } };
    function start() {
      if (done || asked >= 2) return;
      asked++;
      ask().then((v) => end(() => resolve(v)), (e) => { failed++; if (failed >= 2) end(() => reject(e)); else start(); });
    }
    start();
  });
}

const embedPicture = (picture: Buffer) => withRetry(() => embedImage(picture, { label: 'page-match' }), 2);

/** A few lines of the page's own text: the heading and the start, the words most likely to be in the photo. */
export function textToFind(text: string): string {
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length > 2 && !/^Reprint\s*\d{4}/i.test(l) && !/^\d+$/.test(l));
  return lines.join('\n').slice(0, 420);
}

/** The Decisions API, shown both pictures and the page's text, in one pass. When it does not answer in time there is
 *  no match: the quick model's "probability" is only its own estimate, not good enough to name a page. */
export async function confirmPage(photo: Buffer, page: Buffer, text: string): Promise<Confirmation> {
  const words = textToFind(text);
  const r = await decide([
    { text: 'PHOTO: a photo of a printed book page, taken with a phone.' },
    { image: photo, resolution: 'medium' },
    { text: 'LIBRARY PAGE: a clean scan of one page of a textbook.' },
    { image: page, resolution: 'medium' },
    ...(words ? [{ text: `LIBRARY TEXT: words printed on the library page.\n${words}` }] : []),
  ], {
    same: {
      type: 'yesno',
      ask: 'Does the PHOTO show the very same printed page as the LIBRARY PAGE? Compare the heading, the first and last lines of text, the numbers and the pictures and where they are. Part of the page may be cut off or turned in the photo.',
      yes: 'The same page: the same heading, the same lines of text and the same pictures in the same places.',
      no: 'A different page, even one of the same book or chapter that looks alike, or the photo is too unclear to be sure.',
    },
    ...(words ? {
      words: {
        type: 'yesno' as const,
        ask: 'Are the words of the LIBRARY TEXT printed in the PHOTO? Look for its heading and its first lines.',
        yes: 'Those words can be read in the photo, in the same order.',
        no: 'They are not in the photo: other words, no words, or a page that is nearly empty.',
      },
    } : {}),
  }, { label: 'page-match-confirm', timeoutMs: 4000, noFallback: true });
  return { same: r.answers.same.yes, ...(words ? { words: (r.answers as Record<string, { yes: number }>).words!.yes } : {}) };
}

/** The first call to the Decisions API after a pause can take many seconds; while people scan, keep it warm. */
let lastMatchAt = 0;
export function keepConfirmWarm() {
  if (!lastMatchAt || Date.now() - lastMatchAt > 15 * 60_000) return;
  void decide('warm', { a: { type: 'yesno', ask: 'Is this a word?' } }, { label: 'page-match-warm', timeoutMs: 5000, noFallback: true }).catch(() => {});
}

export class PageMatcher {
  constructor(private deps: MatcherDeps) {}

  private get vectors() { const v = this.deps.vectors; return typeof v === 'function' ? v() : v; }
  get ready() { return !!this.vectors; }

  async match(photo: Buffer, opts: { trace?: boolean } = {}): Promise<MatchResult> {
    const t0 = Date.now();
    const vectors = this.vectors;
    const done = (match: LibPageMatch | null, trace: MatchTrace): MatchResult => ({ match, ms: Date.now() - t0, ...(opts.trace ? { trace } : {}) });
    if (!vectors) return done(null, { top: [], embedMs: 0, confirmMs: 0, why: 'no page vectors' });
    lastMatchAt = Date.now();
    const picture = await pagePicture(photo);
    const v = await (this.deps.embed ?? embedPicture)(picture);
    const embedMs = Date.now() - t0;
    const skip = this.deps.skip;
    const top = vectors.nearest(v, skip ? 40 : 5).filter((n) => !skip?.(n.id)).slice(0, 5);
    const best = top[0];
    const trace: MatchTrace = { top, embedMs, confirmMs: 0, why: '' };
    if (!best || best.score < (this.deps.minScore ?? MIN_SCORE)) return done(null, { ...trace, why: 'no page is near' });
    const [page, text] = await Promise.all([this.deps.image(best.id), this.deps.text?.(best.id).catch(() => null) ?? null]);
    if (!page) return done(null, { ...trace, why: 'the page image is missing' });
    const t1 = Date.now();
    const stored = await pagePicture(page), confirm = this.deps.confirm ?? confirmPage;
    const answers = await askTwice(() => confirm(picture, stored, text ?? ''), this.deps.secondAskMs ?? SECOND_ASK_MS).catch(() => ({ same: 0 }) as Confirmation);
    const yes = answers.same;
    trace.confirmMs = Date.now() - t1; trace.yes = yes; trace.answers = answers;
    if (yes < (this.deps.minYes ?? MIN_YES) || (answers.words ?? 1) < MIN_WORDS) return done(null, { ...trace, why: 'not the same page' });
    return done({ pageId: best.id, score: Math.round(best.score * 1000) / 1000, yes: Math.round(yes * 1000) / 1000 }, { ...trace, why: 'the same page' });
  }
}

/** The page vectors of the library's index, loaded now and looked for again now and then (a rebuild adds books). */
export class LivePageVectors {
  vectors: PageVectors | null = null;
  pointer: PageVecPointer | null = null;
  private loading: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(private files: IndexFiles, private pollMs = 60_000) {}

  start() {
    this.loading ??= this.refresh();
    if (!this.timer && this.pollMs > 0) { this.timer = setInterval(() => { void this.refresh(); keepConfirmWarm(); }, this.pollMs); this.timer.unref?.(); }
    return this.loading;
  }
  private async refresh() {
    try {
      const b = await this.files.read('pages/current.json');
      if (!b) return;
      const p = JSON.parse(b.toString('utf8')) as PageVecPointer;
      if (this.pointer && p.version === this.pointer.version && p.sha256 === this.pointer.sha256) return;
      const t0 = Date.now();
      const got = await readPageVectors(this.files);
      if (!got) return;
      this.vectors = got.vectors; this.pointer = got.pointer;
      console.log(`[match] page vectors ${got.pointer.version}: ${got.pointer.rows} pages, loaded in ${Date.now() - t0} ms`);
    } catch (e: any) { console.warn(`[match] could not load the page vectors: ${String(e?.message || e).slice(0, 200)}`); }
  }
}
