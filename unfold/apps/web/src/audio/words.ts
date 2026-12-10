// Which word is being spoken now. Neither the recorded narration nor Gemini Live gives word timestamps, so the time of
// each word is estimated from the sound: a word takes time in proportion to its syllables, and punctuation adds a
// pause. Given how far the audio has played (a fraction of its length), this finds the word at that point.
// Measured on 10 recorded narration clips (2026-11-19), at the 12 pauses after punctuation: the lit word was 0.34 s
// (0.75 of a word) off on average, within one word 75% of the time, at worst 1.8 words. Allowing for the silence at
// the start and end of a clip, or longer pauses, did not make it better. Live speech is mapped the same way onto the
// text received so far (not measured: it would need a paid session).

export type Word = { text: string; start: number; end: number; at: number; until: number }; // at/until: 0..1 of the spoken time

const VOWELS = /[aeiouy]+/gi;
const DEVANAGARI = /[ऀ-ॿ]/;
/** Rough syllable count: vowel groups in Latin script, consonant-vowel units in Devanagari, digits read out. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!w) return 0;
  if (/^\d+([.,]\d+)?$/.test(w)) return Math.max(1, w.replace(/[.,]/g, '').length * 1.5); // "1975" is said in several syllables
  if (DEVANAGARI.test(w)) return Math.max(1, (w.match(/[क-हक़-य़अ-औ]/g) ?? []).length);
  let n = (w.match(VOWELS) ?? []).length;
  if (w.length > 2 && w.endsWith('e') && !/[aeiouy]le$/.test(w)) n--; // a silent final e
  return Math.max(1, n);
}
/** Pause after a word, in syllables: a comma is a short breath, the end of a sentence a longer one. */
function pauseAfter(word: string): number {
  if (/[.!?।]["')\]]*$/.test(word)) return 2;
  if (/[,;:]["')\]]*$/.test(word)) return 1;
  if (/[—–-]$/.test(word)) return 0.6;
  return 0.15;
}

/** The words of a text with the share of the spoken time each one takes. */
export function timeWords(text: string): Word[] {
  const out: Word[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null, total = 0;
  const raw: { text: string; start: number; end: number; w: number; p: number }[] = [];
  while ((m = re.exec(text))) {
    const w = syllables(m[0]), p = pauseAfter(m[0]);
    raw.push({ text: m[0], start: m.index, end: m.index + m[0].length, w, p });
    total += w + p;
  }
  let t = 0;
  for (const r of raw) {
    const at = total ? t / total : 0;
    t += r.w;
    out.push({ text: r.text, start: r.start, end: r.end, at, until: total ? t / total : 1 });
    t += r.p;
  }
  return out;
}

/** The index of the word being spoken when `fraction` (0..1) of the audio has played; -1 before it starts. */
export function wordAt(words: Word[], fraction: number): number {
  if (!words.length || fraction < 0) return -1;
  if (fraction >= 1) return words.length - 1;
  let lo = 0, hi = words.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (words[mid]!.at <= fraction) lo = mid; else hi = mid - 1; }
  return lo;
}

/** Live speech arrives as a stream: text and audio grow together, and the text usually runs a little ahead of what
 *  has been heard. Given how much audio has played and how much has arrived, and the text so far, the word now. */
export function wordAtStream(words: Word[], playedSec: number, receivedSec: number, done: boolean): number {
  if (!words.length || receivedSec <= 0) return -1;
  // while the turn is still arriving, the text covers about the audio that has arrived: map played time onto it
  const f = Math.min(1, playedSec / receivedSec);
  return wordAt(words, done ? f : Math.min(f, 0.999));
}
