// Capture triage: closed questions about the small photo, answered by the Decisions API beside the quick read. Is it
// a readable book page, what kind of page, does it have a figure, is it too dark, blurred or cut off? A photo that is
// not a usable page can then fail with a helpful message instead of a lesson made from nothing.
// Switch: CAPTURE_TRIAGE=0 turns it off (see config.triage). Measured numbers: docs/research/models-2026-11.md.
import { decide } from './decide.js';
import type { QuickRead } from '@living-book/scene';

export type TriageProblem = 'dark' | 'blurred' | 'cropped' | 'not-a-page';
export type Triage = {
  page: number;                  // probability that the photo is a readable book page
  problem: TriageProblem | null; // the most likely reason it is not usable, when it is not
  quality: Record<string, number>;
  kind: QuickRead['kind'];
  kindP: number;
  figure: number;
  ms: number;
  via: 'decisions' | 'fallback';
};

const QUESTIONS = {
  page: { type: 'yesno', ask: 'Is this a photo or scan of a printed page (or two facing pages) of a book, with text or pictures a reader could read?', yes: 'A book page that can be read.', no: 'Not a book page, or one that cannot be read.' },
  quality: {
    type: 'choice', ask: 'How usable is this photo of a book page for reading it?',
    options: {
      ok: 'A book page, clear enough to read most of its text.',
      dark: 'A book page, but too dark to read.',
      blurred: 'A book page, but too blurred or shaky to read.',
      cropped: 'Only a small part of a page: most of the page is cut off.',
      'not-a-page': 'Not a book page at all: a person, a room, a screen, a blank sheet, an object.',
    },
  },
  kind: {
    type: 'choice', ask: 'What kind of engineering or textbook page is it?',
    options: {
      science: 'An engineering science or physics/chemistry page (circuits, mechanics, thermodynamics, fluids, signals, electromagnetics, control, chemical processes) with concepts, equations, or worked examples.',
      maths: 'An engineering mathematics page (calculus, linear algebra, differential equations, probability, numerical methods).',
      'other-subject': 'A computer science, IT, or systems engineering page (networks, OS, DBMS, algorithms, architecture, AI, software, civil structures, schematics).',
      story: 'A case study or narrative passage.',
      'picture-book': 'An illustrated page.',
      'non-fiction': 'General technical reading.',
    },
  },
  figure: { type: 'yesno', ask: 'Does the page have a diagram, graph, table, illustration or photo?' },
} as const;

/** How sure the triage must be before a capture is refused: the probability of its most likely problem. A false
 *  refusal costs a reader a retake, a missed one only the old behaviour (a simple lesson), so the bar is high.
 *  Measured 2026-11-19 (scripts/triage-bench.mts): on 19 good pages the most likely problem never passed 0.07; on
 *  dark, blurred, cut-off, blank and noise photos it was 0.82-0.98. */
export const REFUSE_AT = 0.6;
/** The kind is shown to the reader as the first feedback only when the triage is this sure of it (every kind given
 *  at 0.85 or more agreed with the quick read on the evaluation pages; the ones that did not were at 0.42-0.54). */
export const SHOW_KIND_AT = 0.85;

export async function triagePage(smallJpeg: Buffer, opts: { timeoutMs?: number } = {}): Promise<Triage> {
  const t0 = Date.now();
  const d = await decide([{ image: smallJpeg, resolution: 'low' }], QUESTIONS as any, { label: 'triage', timeoutMs: opts.timeoutMs ?? 4000, noFallback: true });
  const a = d.answers as any;
  const quality = a.quality.probabilities as Record<string, number>;
  const bad = (['not-a-page', 'dark', 'blurred', 'cropped'] as TriageProblem[]).sort((x, y) => (quality[y] ?? 0) - (quality[x] ?? 0))[0]!;
  return { page: a.page.yes, problem: a.page.yes < 0.5 || a.quality.choice !== 'ok' ? bad : null, quality, kind: a.kind.choice, kindP: a.kind.confidence, figure: a.figure.yes, ms: Date.now() - t0, via: d.via };
}

/** The message a reader sees when the capture is refused. */
export function triageMessage(t: Triage): string {
  switch (t.problem) {
    case 'dark': return 'The photo is too dark to read. Turn on a light or move to a brighter place, then try again.';
    case 'blurred': return 'The photo is blurred. Hold the phone still for a moment and try again.';
    case 'cropped': return 'Only part of the page is in the photo. Move the phone back so the whole page fits, then try again.';
    default: return 'This does not look like a book page. Point the camera at a printed page of a book and try again.';
  }
}

/** Refuse only when the triage is sure the photo cannot be used. */
export function shouldRefuse(t: Triage): boolean {
  return t.problem !== null && (t.quality[t.problem] ?? 0) >= REFUSE_AT;
}
