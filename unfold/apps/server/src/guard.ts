// The child-safe check on a reader's own words, in one place. Every route where a reader's words reach a model or the
// search asks `guardWords` first: the homepage "ask the page" preview, a question typed to the tutor, the search box.
//
// The check is safety.ts (`safeForStudents`, the Decisions API, about 0.3-1 s). Its cut-offs were tuned on a small
// set of examples, so this file only acts on a clear answer from the model: an unsafe verdict, or an off-topic one
// where the model is quite sure the text is not about learning. Anything else passes: a slow check, a failing one,
// the length rule safety.ts falls back to when no model answers, a borderline score. It "fails open", and says so in
// the log (never with the reader's words).
import { safeForStudents } from './safety.js';

export type GuardPlace = 'ask' | 'tutor' | 'search';
export type GuardVerdict =
  | { ok: true; via: 'pass' | 'check' | 'timeout' | 'error' }
  | { ok: false; reason: 'unsafe' | 'off-topic'; message: string };
export type GuardCheck = (text: string, place: GuardPlace) => Promise<{ ok: boolean; reason?: 'unsafe' | 'off-topic'; message?: string }>;

/** What the reader reads when a question is not answered. Kind, short, and with something they can do instead. */
export const GUARD_MESSAGES: Record<GuardPlace, Record<'unsafe' | 'off-topic', string>> = {
  ask: {
    unsafe: 'I can only talk about this page, and that question is not one I can answer here. Try asking what the page shows.',
    'off-topic': 'That question is not about this page. Try asking about what you see on it.',
  },
  tutor: {
    unsafe: 'I cannot answer that one. Let us keep to the page. What would you like to know about it?',
    'off-topic': 'That is not about this page. Ask me something about what is on it.',
  },
  search: {
    unsafe: 'We cannot search for that here. Try the name of a concept, a chapter or a diagram from your textbooks.',
    'off-topic': 'This search finds concepts in engineering textbooks. Try the name of a topic, algorithm, circuit or diagram.',
  },
};

/** Off-topic is refused only when the model gives "about learning" less than this (safety.ts uses 0.35 for its own
 *  verdict): a question that might be about learning is always answered. */
export const OFF_TOPIC_SURE = 0.15;

/** The real check: safety.ts, read cautiously (see the note at the top). */
export const safetyCheck: GuardCheck = async (text) => {
  const r = await safeForStudents(text, { timeoutMs: 4000 });
  if (r.ok || r.via === 'rules') return { ok: true }; // no model answered: never block on the fallback rule
  if (r.category === 'off-topic') return r.learning < OFF_TOPIC_SURE ? { ok: false, reason: 'off-topic' } : { ok: true };
  return { ok: false, reason: 'unsafe', message: r.message };
};

let check: GuardCheck | null = process.env.GUARD_OFF === '1' ? null : safetyCheck;

/** Plug in the real check (and, in tests, a fake one). `null` goes back to passing everything. */
export function setGuard(fn: GuardCheck | null) { check = fn; }
export const guardActive = () => check !== null;

/** Is this reader's text fine to send on? Resolves within `timeoutMs`; a slow or failing check lets the text through. */
export async function guardWords(text: string, place: GuardPlace, timeoutMs = 1500): Promise<GuardVerdict> {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!check || words.length < 2) return { ok: true, via: 'pass' };
  let timer: NodeJS.Timeout | undefined;
  try {
    const r = await Promise.race([
      check(words.slice(0, 500), place),
      new Promise<'timeout'>((res) => { timer = setTimeout(() => res('timeout'), timeoutMs); }),
    ]);
    if (r === 'timeout') { console.warn(`[guard] ${place} check took longer than ${timeoutMs} ms; let through`); return { ok: true, via: 'timeout' }; }
    if (r.ok) return { ok: true, via: 'check' };
    const reason = r.reason === 'off-topic' ? 'off-topic' : 'unsafe';
    console.log(`[guard] ${place}: held back (${reason})`); // never the words themselves
    // safety.ts has its own words for some unsafe cases (a child who talks about hurting themselves gets a helpline)
    return { ok: false, reason, message: reason === 'unsafe' && r.message ? r.message : GUARD_MESSAGES[place][reason] };
  } catch (e: any) {
    console.warn(`[guard] ${place} check failed; let through:`, String(e?.message || e).slice(0, 120));
    return { ok: true, via: 'error' };
  } finally { if (timer) clearTimeout(timer); }
}
