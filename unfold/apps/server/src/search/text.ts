// Words, not vectors: how a query and a name are cut into comparable tokens, which words carry no meaning for a
// search, which words say what kind of thing the reader wants ("diagram", "graph", "chitra"), and how close two
// spellings are. Everything here is pure and fast: the suggestions use it on every key press.

export const DEVANAGARI = /[ऀ-ॿ]/;

/** Lower case, no accents, no punctuation, one space between words. Devanagari letters and their signs are kept. */
export function fold(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')        // accents on Latin letters
    .replace(/[​-‍﻿]/g, '')  // zero-width joiners, which Hindi keyboards add freely
    .toLowerCase()
    .replace(/['‘’`ʼ]/g, '')  // ohm's -> ohms
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

/** A light stemmer for English plurals, so "resistors" finds "resistor". The same rule runs on names and queries,
 *  which is all that matters: it does not have to give real words. */
export function stem(w: string): string {
  if (w.length < 4 || !/^[a-z]+$/.test(w)) return w;
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (/(sses|shes|ches|xes|zes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

export const words = (s: string): string[] => { const f = fold(s); return f ? f.split(' ') : []; };

// Words that say nothing about the topic. English, Hinglish (Hindi typed in Latin letters) and Hindi.
const STOP = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'for', 'to', 'and', 'or', 'is', 'are', 'was', 'be', 'it', 'its', 'this', 'that', 'these', 'those', 'with', 'by', 'from', 'at', 'as', 'into', 'about',
  'what', 'which', 'who', 'how', 'why', 'when', 'where', 'does', 'do', 'did', 'can', 'me', 'my', 'i', 'we', 'you', 'show', 'tell', 'give', 'find', 'explain', 'define', 'please',
  'ka', 'ki', 'ke', 'ko', 'kya', 'kyu', 'kyun', 'kyon', 'kaise', 'kaisa', 'kaisi', 'kab', 'kaha', 'kahan', 'kaun', 'kon', 'hai', 'hain', 'h', 'hota', 'hoti', 'hote', 'tha', 'thi', 'ho',
  'mein', 'mai', 'main', 'se', 'par', 'pe', 'aur', 'ya', 'wala', 'wali', 'wale', 'ek', 'yeh', 'ye', 'woh', 'wo', 'kuch', 'batao', 'bataiye', 'bataye', 'samjhao', 'samjhaiye', 'dikhao', 'dikhaiye', 'chahiye', 'karo', 'kare', 'karte', 'karta', 'karti',
  'का', 'की', 'के', 'को', 'क्या', 'क्यों', 'कैसे', 'कैसा', 'कैसी', 'कब', 'कहाँ', 'कहां', 'कौन', 'है', 'हैं', 'होता', 'होती', 'होते', 'था', 'थी', 'हो', 'में', 'से', 'पर', 'और', 'या', 'वाला', 'वाली', 'एक', 'यह', 'ये', 'वह', 'कुछ', 'बताओ', 'बताइए', 'समझाओ', 'दिखाओ', 'चाहिए', 'करो', 'किसे', 'कहते',
]);
export const isStop = (w: string) => STOP.has(w);

// Small Hinglish words that give the language away even when every other word is English.
const HINGLISH_MARKS = new Set(['ka', 'ki', 'ke', 'ko', 'kya', 'kyu', 'kyun', 'kyon', 'kaise', 'kaisa', 'kaisi', 'hai', 'hain', 'hota', 'hoti', 'hote', 'mein', 'aur', 'wala', 'wali', 'batao', 'samjhao', 'dikhao', 'chahiye', 'kaun', 'kab', 'kahan']);

export type FigureKindHint = 'any' | 'diagram' | 'graph' | 'chart' | 'table' | 'map' | 'circuit' | 'flowchart' | 'timeline' | 'photo';
// Words that say what kind of picture is wanted. They are not required to appear in a name ("wind diagram" must find a
// figure whose caption never says "diagram"), but they still count when they do ("electric circuit").
// Only words that are safe to read this way are listed: "bar" (bar magnet), "plot" and "structure" are not.
const KIND_WORDS: Record<string, FigureKindHint> = {
  diagram: 'diagram', labelled: 'diagram', labeled: 'diagram', sketch: 'diagram', drawing: 'diagram',
  figure: 'any', fig: 'any', picture: 'any', pic: 'any', image: 'any', illustration: 'any', simulation: 'any', animation: 'any',
  graph: 'graph', chart: 'chart', histogram: 'chart',
  table: 'table', map: 'map', circuit: 'circuit', flowchart: 'flowchart', timeline: 'timeline', photo: 'photo', photograph: 'photo',
  chitra: 'any', chitr: 'any', tasveer: 'any', tasvir: 'any', aakriti: 'any', akriti: 'any', aarekh: 'diagram', arekh: 'diagram', naksha: 'map', manchitra: 'map', talika: 'table', sarani: 'table', paripath: 'circuit', graf: 'graph',
  'चित्र': 'any', 'तस्वीर': 'any', 'आकृति': 'any', 'आरेख': 'diagram', 'रेखाचित्र': 'diagram', 'नक्शा': 'map', 'मानचित्र': 'map', 'तालिका': 'table', 'सारणी': 'table', 'परिपथ': 'circuit', 'ग्राफ': 'graph', 'ग्राफ़': 'graph', 'चार्ट': 'chart', 'डायग्राम': 'diagram', 'फोटो': 'photo',
};
const BOOK_WORDS = new Set(['book', 'textbook', 'kitab', 'pustak', 'ncert', 'किताब', 'पुस्तक']);
const CHAPTER_WORDS = new Set(['chapter', 'lesson', 'paath', 'adhyay', 'adhyaya', 'अध्याय', 'पाठ']);
const CLASS_WORDS = new Set(['class', 'grade', 'std', 'standard', 'kaksha', 'कक्षा']);
const QUESTION_WORDS = new Set(['what', 'why', 'how', 'when', 'explain', 'define', 'difference', 'kya', 'kyu', 'kyun', 'kyon', 'kaise', 'क्या', 'क्यों', 'कैसे']);
const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
const DEVA_DIGITS = '०१२३४५६७८९';

export type QueryLang = 'en' | 'hi' | 'hinglish';
export type QueryIntent = 'concept' | 'figure' | 'book' | 'question';

export type ParsedQuery = {
  raw: string;
  /** the folded text: the key for caches */
  norm: string;
  /** every word, folded, in order */
  all: string[];
  /** stemmed words that must be found: the topic */
  need: string[];
  /** stemmed words that help when found but are not required: kind words, "class", "chapter", "book" */
  nice: string[];
  lang: QueryLang;
  intent: QueryIntent;
  kind?: FigureKindHint;
  classLevel?: number;
  chapterNumber?: number;
  /** the last word is still being typed (no space after it) */
  open: boolean;
};

const toNumber = (w: string): number | undefined => {
  const d = w.replace(/[०-९]/g, (c) => String(DEVA_DIGITS.indexOf(c)));
  const m = /^(\d{1,2})(st|nd|rd|th|vi|vin|ve)?$/.exec(d);
  return m ? Number(m[1]) : undefined;
};

/** Read a query as typed: its language, what kind of thing is wanted, the class if one is named, and the topic words. */
export function parseQuery(raw: string): ParsedQuery {
  const all = words(raw);
  const need: string[] = [], nice: string[] = [];
  let kind: FigureKindHint | undefined, classLevel: number | undefined, chapterNumber: number | undefined;
  let book = false, chapter = false, question = false, hinglish = false;
  const used = new Set<number>();
  for (let i = 0; i < all.length; i++) {
    const w = all[i]!;
    if (HINGLISH_MARKS.has(w)) hinglish = true;
    if (QUESTION_WORDS.has(w)) question = true;
    // "class 10", "10th class", "class x", "kaksha 7"
    if (CLASS_WORDS.has(w)) {
      const next = all[i + 1], prev = all[i - 1];
      const n = (next !== undefined ? toNumber(next) ?? ROMAN[next] : undefined);
      const p = (prev !== undefined ? toNumber(prev) : undefined);
      if (n && n >= 1 && n <= 12) { classLevel = n; used.add(i).add(i + 1); }
      else if (p && p >= 1 && p <= 12) { classLevel = p; used.add(i).add(i - 1); }
    }
    if (CHAPTER_WORDS.has(w)) {
      chapter = true;
      const next = all[i + 1];
      const n = next !== undefined ? toNumber(next) : undefined;
      if (n) { chapterNumber = n; used.add(i + 1); }
    }
  }
  for (let i = 0; i < all.length; i++) {
    const w = all[i]!;
    if (used.has(i)) { nice.push(stem(w)); continue; }
    const m = /^(\d{1,2})th$/.exec(w); // "10th science"
    if (m && classLevel === undefined && Number(m[1]) >= 1 && Number(m[1]) <= 12) { classLevel = Number(m[1]); nice.push(m[1]!); continue; }
    const k = KIND_WORDS[w] ?? KIND_WORDS[stem(w)];
    if (k) { if (!kind || kind === 'any') kind = k; nice.push(stem(w)); continue; }
    if (BOOK_WORDS.has(w)) { book = true; nice.push(stem(w)); continue; }
    if (CHAPTER_WORDS.has(w)) { nice.push(stem(w)); continue; }
    // "class" with no number beside it is a topic word ("class interval")
    if (STOP.has(w)) continue;
    need.push(stem(w));
  }
  // a query made only of kind or book words ("diagram", "map") is about those words themselves
  if (!need.length && nice.length) { need.push(...nice); nice.length = 0; }
  const lang: QueryLang = DEVANAGARI.test(raw) ? 'hi' : hinglish ? 'hinglish' : 'en';
  const intent: QueryIntent = kind ? 'figure' : book || chapter ? 'book' : question && all.length > 3 ? 'question' : 'concept';
  return { raw, norm: all.join(' '), all, need: uniq(need), nice: uniq(nice), lang, intent, kind, classLevel, chapterNumber, open: all.length > 0 && !/\s$/.test(raw) };
}

const uniq = <T,>(xs: T[]) => [...new Set(xs)];

/** The topic words of a name, as they are indexed: folded, stemmed, without the empty words. */
export function nameTokens(name: string): string[] {
  const out: string[] = [];
  for (const w of words(name)) if (!STOP.has(w)) out.push(stem(w));
  return out;
}

/** How many single-letter edits turn `a` into `b` (insert, delete, replace, or swap two neighbours).
 *  Stops early and returns max + 1 when the answer would be larger than `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  if (a === b) return 0;
  let prev2: number[] = [], prev = Array.from({ length: lb + 1 }, (_, j) => j), cur = new Array<number>(lb + 1);
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let best = cur[0]!;
    for (let j = 1; j <= lb; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, prev2[j - 2]! + 1);
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev; prev = cur; cur = new Array<number>(lb + 1);
  }
  return prev[lb]! > max ? max + 1 : prev[lb]!;
}

/** The fewest edits that turn `q` into the beginning of `word`: for a word that is still being typed. */
export function prefixDistance(q: string, word: string, max = 1): number {
  if (word.startsWith(q)) return 0;
  const head = word.slice(0, q.length + max);
  let best = max + 1;
  for (let len = Math.max(1, q.length - max); len <= head.length; len++) {
    const d = editDistance(q, head.slice(0, len), max);
    if (d < best) best = d;
  }
  return best;
}

/** How many mistakes a word of this length may hold and still be matched. Short words get none: "ion" is not "iron". */
export const allowedEdits = (w: string) => (DEVANAGARI.test(w) ? (w.length >= 6 ? 1 : 0) : w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0);

/** A name fit for a URL or an id: "Ohm's law" -> "ohms-law". Devanagari is kept. */
export const slug = (s: string) => fold(s).replace(/ /g, '-').slice(0, 80);

/** The first letter as a capital, the rest as written: concept names arrive in lower case. */
export const sentenceCase = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
