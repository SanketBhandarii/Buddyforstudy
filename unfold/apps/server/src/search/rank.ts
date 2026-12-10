// Ordering what was found. First a cheap order from two signals (how close the vectors are, how well the names
// match) and from what the query asked for (a picture, a class, a book); then the best candidates are scored for real
// in ONE Decisions call, a "how well does this answer the search" question per candidate.
import type { Question, DecideResult } from '../decide.js';
import { subjectAndGrade, type IxType } from './ixfile.js';
import { kindFits, type LexHit, type Scored, type SearchIndex } from './memory.js';
import { bookTitle } from './hits.js';
import type { ParsedQuery } from './text.js';

export type Candidate = {
  doc: number;
  /** cosine with the query vector, when the vector search found it */
  dense?: number;
  lex?: LexHit;
  /** the cheap order, 0..1 and a little above with boosts */
  fused: number;
  /** relevance from the Decisions call, 0..1 (undefined: not scored) */
  rel?: number;
  /** what the hit is ordered by in the end */
  score: number;
};

export const WEIGHTS = { dense: 0.58, lex: 0.42, figureIntent: 0.14, kindFits: 0.05, kindMisfit: -0.06, classHint: 0.08, chapterHint: 0.2, bookIntent: 0.12, chapterOfBook: 0.05, sim: 0.008, lesson: 0.015, exact: 0.1 };

/** One list from the two searches. Vector scores are stretched over the list (best 1, worst 0), because their raw
 *  range differs from query to query; name scores already mean the same thing everywhere. */
export function fuse(ix: SearchIndex, pq: ParsedQuery, dense: Scored[], lex: LexHit[], w = WEIGHTS): Candidate[] {
  const by = new Map<number, Candidate>();
  if (dense.length) {
    const hi = dense[0]!.score, lo = dense[dense.length - 1]!.score, span = Math.max(1e-6, hi - lo);
    for (const d of dense) by.set(d.doc, { doc: d.doc, dense: d.score, fused: w.dense * (dense.length > 1 ? (d.score - lo) / span : 1), score: 0 });
  }
  for (const l of lex) {
    const c = by.get(l.doc) ?? { doc: l.doc, fused: 0, score: 0 };
    c.lex = l;
    // a name typed exactly counts extra, except that a concept's name does not outrank its pictures when a picture was asked for
    c.fused += w.lex * l.score + (l.exact && !(pq.intent === 'figure' && ix.docs[l.doc]!.t !== 'figure') ? w.exact : 0);
    by.set(l.doc, c);
  }
  for (const c of by.values()) {
    const d = ix.docs[c.doc]!;
    if (pq.intent === 'figure') {
      if (d.t === 'figure') c.fused += w.figureIntent + (pq.kind && pq.kind !== 'any' ? (kindFits(pq.kind, d.kind) ? w.kindFits : w.kindMisfit) : 0);
    } else if (pq.intent === 'book') {
      if (d.t === 'book') c.fused += w.bookIntent;
      else if (d.t === 'chapter') c.fused += w.chapterOfBook;
    }
    if (pq.classLevel && ix.hasClass(c.doc, pq.classLevel)) c.fused += w.classHint;
    if (pq.chapterNumber && d.t === 'chapter' && d.ch === pq.chapterNumber) c.fused += w.chapterHint;
    if (d.t === 'figure') c.fused += w.sim * d.sim;
    if ((d.t === 'figure' || d.t === 'page') && d.les) c.fused += w.lesson;
    c.score = c.fused;
  }
  return [...by.values()].sort((a, b) => b.fused - a.fused);
}

const CAPS: Record<IxType, number> = { figure: 11, page: 8, concept: 6, chapter: 5, book: 4 };
/** The candidates worth a real score: the best of the cheap order, with room kept for every kind of document so
 *  that each group on the results page has ranked entries. */
export function pick(ix: SearchIndex, pq: ParsedQuery, cands: Candidate[], n: number): Candidate[] {
  const caps = { ...CAPS };
  if (pq.intent === 'figure') { caps.figure = 14; caps.page = 6; }
  if (pq.intent === 'book') { caps.book = 6; caps.chapter = 8; caps.figure = 6; }
  const out: Candidate[] = [], left: Candidate[] = [];
  const used: Record<string, number> = {};
  for (const c of cands) {
    const t = ix.docs[c.doc]!.t;
    if (out.length < n && (used[t] ?? 0) < caps[t]) { out.push(c); used[t] = (used[t] ?? 0) + 1; } else left.push(c);
  }
  for (const c of left) { if (out.length >= n) break; out.push(c); }
  return out;
}

const KIND_SAID: Record<string, string> = { diagram: 'Diagram', graph: 'Graph', chart: 'Chart', table: 'Table', map: 'Map', photo: 'Photo', illustration: 'Illustration', circuit: 'Circuit diagram', geometry: 'Geometry figure', apparatus: 'Drawing of apparatus', flowchart: 'Flowchart', timeline: 'Timeline', other: 'Figure' };
const short = (s: string | undefined, max: number) => { const t = (s ?? '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

/** One line that tells the scoring model what a candidate is. */
export function describe(ix: SearchIndex, doc: number): string {
  const d = ix.docs[doc]!;
  const b = ix.bookOf(doc);
  const from = (ch?: number) => (b ? `${bookTitle(b)} (${subjectAndGrade(b)})${ch ? `, chapter "${short(b.chapters.find((c) => c.n === ch)?.title, 60)}"` : ''}` : '');
  switch (d.t) {
    case 'figure': return `${KIND_SAID[d.kind] ?? 'Figure'}: "${short([d.label, d.caption].filter(Boolean).join(' ') || d.title, 130)}".${d.shows ? ` It shows: ${short(d.shows, 170)}` : ''} From ${from(d.ch)}.`;
    case 'page': return `Textbook page "${short(d.title, 80)}".${d.snip ? ` ${short(d.snip, 200)}` : ''} From ${from(d.ch)}.`;
    case 'chapter': return `Chapter ${d.ch} "${short(d.title, 90)}" of ${from()}.${d.snip ? ` ${short(d.snip, 160)}` : ''}`;
    case 'book': return `Book "${short(d.title, 90)}": ${b ? `${b.subjectLabel} textbook ${b.classLevel ? `for class ${b.classLevel}` : b.level ? `(${b.level})` : ''}`.trim() : 'a textbook'}.`;
    case 'concept': return `Concept "${short(d.title, 70)}"${d.alt?.length ? ` (also called ${short(d.alt.slice(0, 3).join(', '), 60)})` : ''}, taught in ${from(d.occ[0]?.[1])}.`;
  }
}

export const LEVELS = [
  'Not related to the search.',
  'The same school subject, but a different topic.',
  'A related topic, but not the thing searched for.',
  'About the searched topic.',
  'Exactly what was searched for: the right topic, and the kind of item that was asked for.',
];

export type Decide = (input: string, questions: Record<string, Question>, opts?: { label?: string; timeoutMs?: number; noFallback?: boolean }) => Promise<DecideResult<Record<string, Question>>>;

export function rankingInput(pq: ParsedQuery, understood?: string, wantClass?: number): string {
  const lines = ['A student searches a library of textbooks: Indian school books for classes 1 to 12 and open textbooks. The search may be in English, Hindi or Hinglish.', `Search: "${pq.raw.trim().slice(0, 200)}"`];
  if (understood && understood.toLowerCase() !== pq.raw.trim().toLowerCase()) lines.push(`It probably means: "${understood}"`);
  if (pq.kind) lines.push(`The student asks for a ${pq.kind === 'any' ? 'picture or diagram' : pq.kind}.`);
  if (wantClass) lines.push(`The student is in class ${wantClass}.`);
  return lines.join('\n');
}

/** Score the candidates in one Decisions call. Returns false when the call failed or was too slow: the cheap order
 *  then stands. A candidate's final score mixes the real score with the cheap one, which breaks ties sensibly. */
export async function rankByDecision(ix: SearchIndex, pq: ParsedQuery, cands: Candidate[], decide: Decide, opts: { understood?: string; wantClass?: number; timeoutMs: number }): Promise<{ ok: boolean; via?: string; ms: number }> {
  const t0 = Date.now();
  if (!cands.length) return { ok: false, ms: 0 };
  const questions: Record<string, Question> = {};
  cands.forEach((c, i) => { questions[`c${i}`] = { type: 'score', ask: `How well does this library item answer the search? Item: ${describe(ix, c.doc)}`, levels: LEVELS }; });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([
      decide(rankingInput(pq, opts.understood, opts.wantClass), questions, { label: 'search-rank', timeoutMs: opts.timeoutMs, noFallback: true }),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), opts.timeoutMs + 50); }),
    ]);
    if (!r) return { ok: false, ms: Date.now() - t0 };
    const top = Math.max(1e-6, ...cands.map((c) => c.fused));
    cands.forEach((c, i) => {
      const a = r.answers[`c${i}`];
      if (!a || a.type !== 'score' || !Number.isFinite(a.score)) return;
      c.rel = Math.max(0, Math.min(1, a.score / (LEVELS.length - 1)));
      c.score = 0.8 * c.rel + 0.2 * Math.min(1, c.fused / top);
    });
    cands.sort((a, b) => b.score - a.score);
    return { ok: true, via: r.via, ms: Date.now() - t0 };
  } catch {
    return { ok: false, ms: Date.now() - t0 };
  } finally { if (timer) clearTimeout(timer); }
}
