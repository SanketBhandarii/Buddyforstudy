// Page text: tidy what pdftotext gives, and tell when it cannot be trusted.
// Older Hindi books are set in legacy fonts that put Devanagari shapes on Latin letter codes, so their extracted
// text reads like "osQ fy, gS". Newer Hindi books give Devanagari, but with vowel signs on the wrong letter.
// Scanned pages have no text at all. In all three cases a model reads the page instead.
import type { LibLanguage } from '@living-book/scene';

/** Lines that are printed on every page and say nothing about it. */
const NOISE = [
  /^\s*Reprint\s+20\d\d\s*-\s*\d\d\s*$/i,
  /^\s*Rationali[sz]ed[\s-]+20\d\d\s*-\s*\d\d\s*$/i,
  /^\s*\d{4}\s*-\s*\d{2}\s*$/,                                  // a bare "2026-27"
  /^\s*[\w .()-]+\.(indd|p65|pmd|qxd)\b.*$/i,                    // the layout file's name
  /^\s*\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4},?\s+\d{1,2}:\d{2}(:\d{2})?\s*(AM|PM)?\s*$/i, // a date stamp
  /^\s*(\(c\)|©)\s*NCERT\s*$/i,
  /^\s*not to be republished\s*$/i,
  /^\s*Access for free at openstax\.org\.?\s*$/i,               // OpenStax prints this on every page
];

const CONTROL = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g;

export function cleanText(raw: string): string {
  const lines = raw.replace(/\r/g, '').replace(CONTROL, '').split('\n')
    // a bullet from a symbol font comes out as the letter n at the start of a line
    .map((l) => l.replace(/[ \t]+$/g, '').replace(/^n (?=[A-Z(])/, '- '))
    .filter((l) => !NOISE.some((re) => re.test(l)));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export type TextCheck = { ok: boolean; reason: 'ok' | 'empty' | 'garbage'; letters: number; note?: string };

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const cp = (code: number) => String.fromCodePoint(code);

// codes that are never real text: private-use shapes and the replacement mark
const JUNK = new RegExp(`[\\p{Co}${cp(0xfffd)}]`, 'gu');
const DEVA = /\p{Script=Devanagari}/gu;
const DEVA_LETTER = /(?=\p{Script=Devanagari})\p{L}/gu;
// Signs that must sit on a consonant: the vowel signs (aa .. au), the virama and the nukta. After a space, at the
// start of a line, or after a nasal or visarga sign they are in the wrong place.
const SIGN = `${cp(0x93c)}${cp(0x93e)}-${cp(0x94d)}`;
const DEVA_SIGN = new RegExp(`[${SIGN}]`, 'gu');
const DEVA_SIGN_LOOSE = new RegExp(`(^|[\\s${cp(0x901)}-${cp(0x903)}])[${SIGN}]`, 'gmu');
// a vowel sign straight after a virama, or two different vowel signs in a row, is also wrong
const DEVA_SIGN_CLASH = new RegExp(`${cp(0x94d)}[${cp(0x93e)}-${cp(0x94c)}]`, 'gu');

/** How many of a Hindi text's vowel signs are in a place where they cannot be, as a share of all of them. */
export function devanagariDamage(text: string): { signs: number; loose: number; share: number } {
  const signs = count(text, DEVA_SIGN);
  const loose = count(text, DEVA_SIGN_LOOSE) + count(text, DEVA_SIGN_CLASH);
  return { signs, loose, share: signs ? loose / signs : 0 };
}

/** Can this extracted text be used as the page's text? `empty` means too little to judge (a picture page, a blank
 *  page or a scan); `garbage` means letters that are not the page's words. */
export function checkText(text: string, lang: LibLanguage): TextCheck {
  const letters = count(text, /\p{L}/gu);
  if (letters < 25) return { ok: false, reason: 'empty', letters };
  const nonSpace = count(text, /\S/g) || 1;
  const junk = count(text, JUNK) + 6 * count(text, /\(cid:\d+\)/g);
  if (junk / nonSpace > 0.04) return { ok: false, reason: 'garbage', letters, note: `junk codes ${(100 * junk / nonSpace).toFixed(0)}%` };
  const deva = count(text, DEVA);
  const latin = count(text, /[A-Za-z]/g);
  if (lang === 'hi') {
    // a Hindi page that is mostly Latin letters is set in a legacy font
    if (deva < latin) return { ok: false, reason: 'garbage', letters, note: `latin ${latin} > devanagari ${deva}` };
    const d = devanagariDamage(text);
    if (d.signs >= 20 && d.share > 0.012) return { ok: false, reason: 'garbage', letters, note: `misplaced vowel signs ${d.loose}/${d.signs}` };
    if (count(text, DEVA_LETTER) < 20) return { ok: false, reason: 'empty', letters };
    return { ok: true, reason: 'ok', letters };
  }
  // English: real words have vowels and are mostly plain letters
  const words = text.match(/[A-Za-z]{4,}/g) ?? [];
  if (words.length >= 12) {
    const vowelless = words.filter((w) => !/[aeiouyAEIOUY]/.test(w)).length;
    if (vowelless / words.length > 0.3) return { ok: false, reason: 'garbage', letters, note: `words without vowels ${vowelless}/${words.length}` };
  }
  // a page of English that is mostly marks from a symbol font
  const plain = count(text, /[\p{L}\p{N}\p{P}\p{Sm}\p{Sc}\s]/gu);
  const total = text.length || 1;
  if ((total - plain) / total > 0.2) return { ok: false, reason: 'garbage', letters, note: `odd symbols ${(100 * (total - plain) / total).toFixed(0)}%` };
  return { ok: true, reason: 'ok', letters };
}
