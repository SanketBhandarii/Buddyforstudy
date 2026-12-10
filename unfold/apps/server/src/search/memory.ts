// The index in memory: every document, its vectors as signed bytes, and a word index over names. Three questions
// are answered here, all without a model call and all in a few milliseconds:
//   nearest()  which documents are closest to a vector (a scan of every row; fast enough for the whole library)
//   match()    which documents have these words in their name, their other names or their concepts (spelling
//              mistakes allowed, and the beginning of a word while it is still being typed)
//   figures()  the gallery, best simulations first
import type { LibDepartment, LibFigureKind, LibSubject } from '@living-book/scene';
import { ROW, type IxBook, type IxConcept, type IxDoc, type IxFigure, type IxMeta, type IxType } from './ixfile.js';
import { figureUrl } from '../library/figureurl.js';
import { allowedEdits, editDistance, fold, nameTokens, prefixDistance, stem, words, isStop, type ParsedQuery, type FigureKindHint } from './text.js';

export const TYPES: IxType[] = ['concept', 'figure', 'page', 'chapter', 'book'];
export const DEPARTMENTS: LibDepartment[] = ['cse', 'it', 'me', 'ee', 'ece', 'ce', 'che'];
export const SUBJECTS: LibSubject[] = [
  'computer-networks', 'operating-systems', 'dbms', 'data-structures', 'computer-architecture', 'artificial-intelligence',
  'software-engineering', 'information-security', 'computer-science',
  'mechanics', 'thermodynamics', 'fluid-mechanics', 'strength-of-materials', 'heat-transfer',
  'circuits', 'electromagnetics', 'signals-systems', 'electronics', 'control-systems', 'power-systems',
  'structural-analysis', 'geotechnical', 'infrastructure',
  'process-control', 'transport-phenomena', 'reaction-engineering',
  'maths', 'science', 'physics', 'chemistry', 'biology', 'evs', 'social-science', 'history', 'geography', 'civics', 'economics', 'english', 'hindi',
];
export const KINDS: LibFigureKind[] = ['diagram', 'graph', 'chart', 'table', 'map', 'photo', 'illustration', 'circuit', 'geometry', 'apparatus', 'flowchart', 'timeline', 'other'];

export type DocFilter = { classLevel?: number; department?: LibDepartment; subject?: LibSubject; type?: IxType; kind?: LibFigureKind };
export type Scored = { doc: number; score: number };
export type EntryKind = 'name' | 'alias' | 'label' | 'tag';
export type LexHit = {
  doc: number; score: number;
  /** how much of the topic words this name covers, 0..1 (1: every word, spelled as typed) */
  cover: number;
  /** every topic word was found, in the name or in the name of its book */
  full: boolean;
  /** the name is the query: nothing missing and nothing extra */
  exact: boolean;
  via: EntryKind;
  /** the name that matched (an other name such as "hawa", or the document's own title) */
  text: string;
};
export type LexResult = { hits: LexHit[]; fixes: Map<string, string>; unknown: string[] };

const ENTRY_KINDS: EntryKind[] = ['name', 'alias', 'label', 'tag'];
const ENTRY_WEIGHT = [1, 0.96, 0.9, 0.72];
// Other words readers use for a subject. They are matched as part of a book's name, never on their own.
const SUBJECT_WORDS: Record<LibSubject, string[]> = {
  'computer-networks': ['cn', 'network', 'networks', 'networking', 'tcp', 'ip'],
  'operating-systems': ['os', 'operating', 'system', 'systems', 'kernel'],
  dbms: ['dbms', 'database', 'databases', 'sql', 'relational'],
  'data-structures': ['dsa', 'data', 'structures', 'algorithms'],
  'computer-architecture': ['coa', 'architecture', 'organization', 'cpu'],
  'artificial-intelligence': ['ai', 'ml', 'artificial', 'intelligence', 'machine', 'learning'],
  'software-engineering': ['se', 'software', 'engineering'],
  'information-security': ['security', 'infosec', 'crypto', 'cryptography'],
  'computer-science': ['cs', 'cse', 'computer', 'computing'],
  mechanics: ['mechanics', 'statics', 'dynamics'],
  thermodynamics: ['thermo', 'thermodynamics', 'entropy', 'carnot'],
  'fluid-mechanics': ['fluid', 'fluids', 'hydraulics', 'bernoulli'],
  'strength-of-materials': ['som', 'strength', 'materials', 'stress', 'strain'],
  'heat-transfer': ['heat', 'transfer', 'conduction', 'convection'],
  circuits: ['circuit', 'circuits', 'kirchhoff', 'ohm', 'thevenin'],
  electromagnetics: ['em', 'electromagnetics', 'maxwell', 'waveguide'],
  'signals-systems': ['signals', 'systems', 'fourier', 'laplace', 'dsp'],
  electronics: ['ece', 'electronics', 'semiconductor', 'diode', 'transistor', 'opamp'],
  'control-systems': ['control', 'pid', 'bode', 'nyquist', 'feedback'],
  'power-systems': ['power', 'grid', 'transformer', 'machines'],
  'structural-analysis': ['structural', 'structure', 'truss', 'beam'],
  geotechnical: ['geotech', 'geotechnical', 'soil', 'foundation'],
  infrastructure: ['civil', 'infrastructure'],
  'process-control': ['process', 'control', 'chemical'],
  'transport-phenomena': ['transport', 'mass', 'momentum'],
  'reaction-engineering': ['reaction', 'kinetics', 'reactor'],
  maths: ['math', 'maths', 'mathematics', 'calculus', 'linear', 'algebra'], science: ['science'], physics: ['physics'], chemistry: ['chemistry'],
  biology: ['biology', 'bio'], evs: ['evs', 'environmental'], 'social-science': ['social'], history: ['history'],
  geography: ['geography'], civics: ['civics'], economics: ['economics'], english: ['english'], hindi: ['hindi'],
};
const KIND_COMPATIBLE: Record<FigureKindHint, LibFigureKind[] | null> = {
  any: null, diagram: ['diagram', 'circuit', 'geometry', 'apparatus', 'flowchart', 'illustration'], graph: ['graph', 'chart'], chart: ['chart', 'graph', 'table'], table: ['table', 'chart'],
  map: ['map'], circuit: ['circuit', 'diagram'], flowchart: ['flowchart', 'diagram'], timeline: ['timeline'], photo: ['photo', 'illustration'],
};
/** Does a figure of this kind answer a query that asked for that kind of picture? */
export const kindFits = (hint: FigureKindHint | undefined, kind: LibFigureKind) => !hint || !KIND_COMPATIBLE[hint] || KIND_COMPATIBLE[hint]!.includes(kind);

const lowerBound = (xs: string[], x: string) => { let lo = 0, hi = xs.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (xs[mid]! < x) lo = mid + 1; else hi = mid; } return lo; };

export class SearchIndex {
  readonly version: string;
  readonly builtAt: string;
  readonly dims: number;
  readonly docs: IxDoc[];
  readonly books = new Map<string, IxBook>();
  readonly byId = new Map<string, number>();
  readonly conceptByKey = new Map<string, number>();
  readonly paths: Record<string, string[]>;
  readonly rows: number;

  // one entry per document, for filters
  private typeOf: Uint8Array;
  private classMask: Uint16Array;
  private deptMask: Uint16Array;
  private subjMask: BigUint64Array;
  private kindOf: Uint8Array;

  // vectors
  private vec: Int8Array;
  private head: Int8Array | null = null;   // the first HEAD numbers of every row, packed, for a quick first pass
  private rowDoc: Uint32Array;
  private rowKind: Uint8Array;
  private firstRow: Int32Array;
  private inv: number;

  // the word index: a name of a document is an "entry"
  private eDoc: number[] = [];
  private eKind: number[] = [];
  private eLen: number[] = [];
  private eText: string[] = [];
  private postings = new Map<string, number[]>();
  private vocab: string[] = [];
  private byLen = new Map<number, string[]>();
  private surface = new Map<string, string>();
  private bookWords = new Map<string, Set<string>>();
  private maxIdf = 1;
  // scratch space for match(), one slot per entry, cleared after each call
  private sAcc!: Float32Array; private sCnt!: Uint8Array; private sNice!: Uint8Array; private sMask!: Uint16Array; private sBest!: Float32Array; private sWord!: Uint32Array; private sSeen!: Uint32Array;
  private serial = 0;

  private figOrder: number[] = [];
  /** concept key -> the figures and pages tagged with it */
  private tagged = new Map<string, number[]>();

  constructor(meta: IxMeta, vectors: Int8Array) {
    this.version = meta.version; this.builtAt = meta.builtAt; this.dims = meta.dims; this.docs = meta.docs; this.paths = meta.paths ?? {};
    // the index may be older than the last re-cut of the figures: their pictures get the current version on their
    // address here, once, for everything that is answered from the index (results, suggestions, the gallery)
    for (const d of this.docs) if (d.t === 'figure') { d.img = figureUrl(d.img); if (d.th) d.th = figureUrl(d.th); }
    this.vec = vectors; this.inv = 1 / meta.scale; this.rows = meta.rowDoc.length;
    this.rowDoc = Uint32Array.from(meta.rowDoc); this.rowKind = Uint8Array.from(meta.rowKind);
    for (const b of meta.books) this.books.set(b.id, b);
    const n = this.docs.length;
    this.typeOf = new Uint8Array(n); this.classMask = new Uint16Array(n); this.deptMask = new Uint16Array(n); this.subjMask = new BigUint64Array(n); this.kindOf = new Uint8Array(n);
    this.firstRow = new Int32Array(n).fill(-1);
    for (let r = this.rows - 1; r >= 0; r--) this.firstRow[this.rowDoc[r]!] = r;
    const deptBits = (b: IxBook) => {
      let dm = 0;
      const list = [...(b.departments ?? []), ...(b.department ? [b.department] : []), ...(b.collection && DEPARTMENTS.includes(b.collection as LibDepartment) ? [b.collection as LibDepartment] : [])];
      for (const d of list) { const di = DEPARTMENTS.indexOf(d); if (di >= 0) dm |= 1 << di; }
      return dm;
    };
    const maskOf = (bookId: string): [number, number, bigint] => {
      const b = this.books.get(bookId);
      if (!b) return [0, 0, 0n];
      const si = Math.max(0, SUBJECTS.indexOf(b.subject));
      return [1 << b.classLevel, deptBits(b), 1n << BigInt(si)];
    };
    this.docs.forEach((d, i) => {
      this.byId.set(d.id, i);
      this.typeOf[i] = TYPES.indexOf(d.t);
      if (d.t === 'concept') {
        this.conceptByKey.set(d.key, i);
        for (const o of d.occ) { const [c, dm, s] = maskOf(o[0]); this.classMask[i] = this.classMask[i]! | c; this.deptMask[i] = this.deptMask[i]! | dm; this.subjMask[i] = this.subjMask[i]! | s; }
      } else { const [c, dm, s] = maskOf(d.b); this.classMask[i] = c; this.deptMask[i] = dm; this.subjMask[i] = s; }
      if (d.t === 'figure') this.kindOf[i] = KINDS.indexOf(d.kind) + 1;
    });
    if (this.rows > 30_000) this.packHeads();
    this.buildWords();
    this.buildGallery();
  }

  // ---------------------------------------------------------------- filters

  accept(doc: number, f?: DocFilter): boolean {
    if (!f) return true;
    if (f.type && this.typeOf[doc] !== TYPES.indexOf(f.type)) return false;
    if (f.classLevel && !(this.classMask[doc]! & (1 << f.classLevel))) return false;
    if (f.department) { const di = DEPARTMENTS.indexOf(f.department); if (di < 0 || !(this.deptMask[doc]! & (1 << di))) return false; }
    if (f.subject) { const si = SUBJECTS.indexOf(f.subject); if (si < 0 || !(this.subjMask[doc]! & (1n << BigInt(si)))) return false; }
    if (f.kind && this.kindOf[doc] !== KINDS.indexOf(f.kind) + 1) return false;
    return true;
  }
  hasClass(doc: number, classLevel: number) { return !!(this.classMask[doc]! & (1 << classLevel)); }
  bookOf(doc: number): IxBook | undefined { const d = this.docs[doc]!; return this.books.get(d.t === 'concept' ? d.occ[0]?.[0] ?? '' : d.b); }

  // ---------------------------------------------------------------- vectors

  private static HEAD = 192;
  private packHeads() {
    const H = SearchIndex.HEAD, D = this.dims;
    this.head = new Int8Array(this.rows * H);
    for (let r = 0; r < this.rows; r++) this.head.set(this.vec.subarray(r * D, r * D + H), r * H);
  }

  private dotRow(q: Float32Array, r: number): number {
    const v = this.vec, D = this.dims, o = r * D;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, j = 0;
    for (; j + 3 < D; j += 4) { s0 += q[j]! * v[o + j]!; s1 += q[j + 1]! * v[o + j + 1]!; s2 += q[j + 2]! * v[o + j + 2]!; s3 += q[j + 3]! * v[o + j + 3]!; }
    for (; j < D; j++) s0 += q[j]! * v[o + j]!;
    return (s0 + s1 + s2 + s3) * this.inv;
  }

  /** The k documents closest to a vector of length 1, best first. A document with several rows counts once, with
   *  its best row. On a large index a first pass over the beginning of every row picks the rows worth a full look. */
  nearest(q: Float32Array, k: number, f?: DocFilter, skipKinds?: number[]): Scored[] {
    const best = new Map<number, number>();
    const consider = (r: number) => {
      const d = this.rowDoc[r]!;
      const s = this.dotRow(q, r);
      const b = best.get(d);
      if (b === undefined || s > b) best.set(d, s);
    };
    const rowOk = (r: number) => (!skipKinds || !skipKinds.includes(this.rowKind[r]!)) && this.accept(this.rowDoc[r]!, f);
    if (this.head && this.rows > 30_000) {
      const H = SearchIndex.HEAD, h = this.head, keep = Math.max(400, k * 6);
      const scores = new Float32Array(this.rows).fill(-Infinity);
      for (let r = 0; r < this.rows; r++) {
        if (!rowOk(r)) continue;
        const o = r * H;
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
        for (let j = 0; j < H; j += 4) { s0 += q[j]! * h[o + j]!; s1 += q[j + 1]! * h[o + j + 1]!; s2 += q[j + 2]! * h[o + j + 2]!; s3 += q[j + 3]! * h[o + j + 3]!; }
        scores[r] = s0 + s1 + s2 + s3;
      }
      // the `keep` best rows of the first pass: find the cut with a sample, then collect
      const order = Array.from(topRows(scores, keep));
      for (const r of order) consider(r);
    } else {
      for (let r = 0; r < this.rows; r++) if (rowOk(r)) consider(r);
    }
    return [...best].map(([doc, score]) => ({ doc, score })).sort((a, b) => b.score - a.score).slice(0, k);
  }

  /** A document's own vector as floats of length 1 (its name row when it has one, else its first row). */
  vectorOf(doc: number, prefer: number = ROW.name): Float32Array | null {
    let r = this.firstRow[doc]!;
    if (r < 0) return null;
    for (let x = r; x < this.rows && this.rowDoc[x] === doc; x++) if (this.rowKind[x] === prefer) { r = x; break; }
    const D = this.dims, out = new Float32Array(D);
    let n = 0;
    for (let j = 0; j < D; j++) { const x = this.vec[r * D + j]! * this.inv; out[j] = x; n += x * x; }
    const k = 1 / Math.sqrt(n || 1);
    for (let j = 0; j < D; j++) out[j] = out[j]! * k;
    return out;
  }

  // ---------------------------------------------------------------- words

  private addEntry(doc: number, kind: EntryKind, text: string, tokens = nameTokens(text)) {
    const uniq = [...new Set(tokens)];
    if (!uniq.length || uniq.length > 24) return;
    const e = this.eDoc.push(doc) - 1;
    this.eKind.push(ENTRY_KINDS.indexOf(kind)); this.eLen.push(uniq.length); this.eText.push(text);
    for (const t of uniq) { const p = this.postings.get(t); if (p) p.push(e); else this.postings.set(t, [e]); }
    if (kind !== 'tag') for (const w of words(text)) { const s = stem(w); if (!isStop(w) && !this.surface.has(s)) this.surface.set(s, w); }
  }

  private buildWords() {
    for (const b of this.books.values()) {
      const set = new Set<string>(b.classLevel ? ['class', String(b.classLevel)] : []);
      if (b.department) set.add(b.department);
      for (const d of b.departments ?? []) set.add(d);
      for (const w of [...SUBJECT_WORDS[b.subject] ?? [], b.subjectLabel, b.series ?? '', b.title, b.publisher, b.level ?? '']) for (const t of nameTokens(w)) set.add(t);
      this.bookWords.set(b.id, set);
    }
    this.docs.forEach((d, i) => {
      this.addEntry(i, 'name', d.title);
      if (d.t === 'concept') for (const a of d.alt ?? []) this.addEntry(i, 'alias', a);
      else if (d.t === 'figure') {
        const nums = d.label ? fold(d.label).split(' ').filter((w) => /^\d+$/.test(w)) : [];
        if (nums.length) this.addEntry(i, 'label', d.label!, nums);
        for (const k of d.tags) { this.addEntry(i, 'tag', '', k.split(' ')); this.tag(k, i); }
      } else if (d.t === 'page' || d.t === 'chapter') for (const k of d.tags) { this.addEntry(i, 'tag', '', k.split(' ')); if (d.t === 'page') this.tag(k, i); }
      else if (d.t === 'book') { const b = this.books.get(d.b); if (b) this.addEntry(i, 'alias', `${b.subjectLabel} ${b.classLevel || b.level || ''}`.trim()); }
    });
    const E = this.eDoc.length;
    this.vocab = [...this.postings.keys()].sort();
    for (const t of this.vocab) { const l = this.byLen.get(t.length); if (l) l.push(t); else this.byLen.set(t.length, [t]); }
    this.maxIdf = Math.log(1 + E);
    this.sAcc = new Float32Array(E); this.sCnt = new Uint8Array(E); this.sNice = new Uint8Array(E); this.sMask = new Uint16Array(E); this.sBest = new Float32Array(E); this.sWord = new Uint32Array(E); this.sSeen = new Uint32Array(E);
  }

  private tag(key: string, doc: number) { const l = this.tagged.get(key); if (l) l.push(doc); else this.tagged.set(key, [doc]); }
  /** The figures and pages that show or teach a concept. */
  taggedWith(key: string): number[] { return this.tagged.get(key) ?? []; }

  private idf(token: string) { return Math.log(1 + this.eDoc.length / (1 + (this.postings.get(token)?.length ?? 0))); }
  hasWord(token: string) { return this.postings.has(token); }

  /** The words of the index that a typed word may stand for, best first: itself, words that begin with it (while it
   *  is being typed), and words one or two letters away (a spelling mistake). */
  expand(word: string, typing: boolean): { token: string; q: number }[] {
    const out: { token: string; q: number }[] = [];
    if (this.postings.has(word)) out.push({ token: word, q: 1 });
    if (typing) {
      for (let i = lowerBound(this.vocab, word), n = 0; i < this.vocab.length && n < 60; i++) {
        const t = this.vocab[i]!;
        if (!t.startsWith(word)) break;
        if (t !== word) { out.push({ token: t, q: 0.9 }); n++; }
      }
    }
    const max = allowedEdits(word);
    if (max > 0 && (out.length === 0 || (typing && out.length < 3))) {
      const have = new Set(out.map((o) => o.token));
      for (let len = word.length - max; len <= word.length + max; len++) {
        for (const t of this.byLen.get(len) ?? []) {
          // people rarely mistype the first letter of a short word; without this rule "hawa" would find "dawa"
          if (have.has(t) || (word.length < 7 && t[0] !== word[0])) continue;
          const d = editDistance(word, t, max);
          if (d <= max) { out.push({ token: t, q: d === 1 ? 0.72 : 0.5 }); have.add(t); }
        }
      }
      if (typing && word.length >= 5) {
        // a slip in a word that is not finished: compare with the beginning of longer words that share its first letter
        const first = word[0]!;
        for (let i = lowerBound(this.vocab, first); i < this.vocab.length; i++) {
          const t = this.vocab[i]!;
          if (t[0] !== first) break;
          if (t.length <= word.length + max || have.has(t)) continue;
          if (prefixDistance(word, t, 1) <= 1) { out.push({ token: t, q: 0.6 }); have.add(t); }
        }
      }
    }
    if (out.length > 1) out.sort((a, b) => b.q - a.q || (this.postings.get(b.token)?.length ?? 0) - (this.postings.get(a.token)?.length ?? 0));
    return out.slice(0, typing ? 48 : 16);
  }

  /** Documents whose names hold the query's words. `typing` treats the last word as unfinished. */
  match(pq: ParsedQuery, opts: { typing?: boolean; limit?: number; filter?: DocFilter } = {}): LexResult {
    const need = pq.need.slice(0, 12), nice = pq.nice.slice(0, 4);
    const fixes = new Map<string, string>(), unknown: string[] = [];
    if (!need.length) return { hits: [], fixes, unknown };
    const acc = this.sAcc, cnt = this.sCnt, niceCnt = this.sNice, mask = this.sMask, best = this.sBest, word = this.sWord, seen = this.sSeen;
    const run = ++this.serial;
    const touched: number[] = [];
    const idfs: number[] = [];
    let total = 0;
    const lastTyped = opts.typing && pq.open ? stem(pq.all[pq.all.length - 1] ?? '') : '';
    [...need, ...nice].forEach((w, i) => {
      const needed = i < need.length;
      const typing = !!lastTyped && w === lastTyped;
      const exp = this.expand(w, typing);
      const idf = exp.length ? this.idf(exp[0]!.token) : this.maxIdf;
      idfs.push(idf);
      if (needed) total += idf;
      if (!exp.length) { if (needed) unknown.push(w); return; }
      if (needed && !typing && exp[0]!.q < 1) fixes.set(w, this.surface.get(exp[0]!.token) ?? exp[0]!.token);
      const serial = ++this.serial;
      const mine: number[] = [];
      for (const { token, q } of exp) for (const e of this.postings.get(token)!) {
        if (word[e] !== serial) { word[e] = serial; best[e] = q; mine.push(e); } else if (q > best[e]!) best[e] = q;
      }
      for (const e of mine) {
        if (seen[e] !== run) { seen[e] = run; touched.push(e); acc[e] = 0; cnt[e] = 0; niceCnt[e] = 0; mask[e] = 0; }
        cnt[e] = cnt[e]! + 1;
        if (needed) { acc[e] = acc[e]! + idf * best[e]!; mask[e] = mask[e]! | (1 << i); } else niceCnt[e] = niceCnt[e]! + 1;
      }
    });
    const per = new Map<number, LexHit>();
    for (const e of touched) {
      const d = this.eDoc[e]!;
      if (!this.accept(d, opts.filter)) continue;
      let sum = acc[e]!, full = true;
      if (mask[e] !== (1 << need.length) - 1) {
        const doc = this.docs[d]!;
        const ctx = doc.t === 'concept' ? undefined : this.bookWords.get(doc.b);
        for (let i = 0; i < need.length; i++) if (!(mask[e]! & (1 << i))) { if (ctx?.has(need[i]!)) sum += idfs[i]! * 0.9; else full = false; }
      }
      if (sum <= 0) continue; // only the nice words matched: "diagram" alone does not make a name relevant
      const cover = total > 0 ? Math.min(1, sum / total) : 0;
      const precision = Math.min(1, cnt[e]! / this.eLen[e]!);
      const niceShare = nice.length ? niceCnt[e]! / nice.length : 0;
      const kind = this.eKind[e]!;
      const score = cover * (0.55 + 0.35 * precision + 0.1 * niceShare) * ENTRY_WEIGHT[kind]!;
      const prev = per.get(d);
      if (!prev || score > prev.score) per.set(d, { doc: d, score, cover, full, exact: full && kind < 2 && precision === 1 && acc[e]! >= total * 0.999, via: ENTRY_KINDS[kind]!, text: this.eText[e] || this.docs[d]!.title });
    }
    const hits = [...per.values()].sort((a, b) => b.score - a.score || this.typeOf[a.doc]! - this.typeOf[b.doc]!).slice(0, opts.limit ?? 80);
    return { hits, fixes, unknown };
  }

  // ---------------------------------------------------------------- the gallery

  private buildGallery() {
    // best simulations first; among equals, one from each chapter before a second from any, so the first screen is varied
    const seenInChapter = new Map<string, number>();
    const rank: { doc: number; sim: number; turn: number; cap: number; id: string }[] = [];
    this.docs.forEach((d, i) => {
      if (d.t !== 'figure') return;
      const key = `${d.b}|${d.ch}|${d.sim}`;
      const turn = seenInChapter.get(key) ?? 0;
      seenInChapter.set(key, turn + 1);
      rank.push({ doc: i, sim: d.sim, turn, cap: d.caption ? 0 : 1, id: d.id });
    });
    rank.sort((a, b) => b.sim - a.sim || a.turn - b.turn || a.cap - b.cap || (a.id < b.id ? -1 : 1));
    this.figOrder = rank.map((r) => r.doc);
  }

  /** A page of the gallery, with how many figures of each kind the class and subject filters leave. */
  /** Which pages have their lesson now (page id → lesson id). The index is built once and lessons are made every day,
   *  so the server tells it: a page or a figure whose lesson exists ranks a little higher and opens at once. A page that
   *  is not in the list has no lesson (one that was thrown away is forgotten here too). How many pages have one. */
  setLessons(lessons: ReadonlyMap<string, string>): number {
    let pages = 0;
    for (const d of this.docs) {
      if (d.t !== 'page' && d.t !== 'figure') continue;
      const les = lessons.get(d.t === 'page' ? d.id : d.pg);
      if (les) { d.les = les; if (d.t === 'page') pages++; } else delete d.les;
    }
    return pages;
  }

  figures(f: DocFilter, offset: number, limit: number): { docs: number[]; total: number; kinds: Partial<Record<LibFigureKind, number>>; classes: number[]; departments: LibDepartment[]; subjects: LibSubject[] } {
    const out: number[] = [];
    const kinds: Partial<Record<LibFigureKind, number>> = {};
    let total = 0, classes = 0, depts = 0, subjects = 0n;
    const loose: DocFilter = { classLevel: f.classLevel, department: f.department, subject: f.subject };
    for (const d of this.figOrder) {
      classes |= this.classMask[d]!; depts |= this.deptMask[d]!; subjects |= this.subjMask[d]!;
      if (!this.accept(d, loose)) continue;
      const kind = (this.docs[d] as IxFigure).kind;
      kinds[kind] = (kinds[kind] ?? 0) + 1;
      if (f.kind && kind !== f.kind) continue;
      if (total >= offset && out.length < limit) out.push(d);
      total++;
    }
    return {
      docs: out, total, kinds,
      classes: Array.from({ length: 12 }, (_, i) => i + 1).filter((c) => classes & (1 << c)),
      departments: DEPARTMENTS.filter((_, i) => depts & (1 << i)),
      subjects: SUBJECTS.filter((_, i) => subjects & (1n << BigInt(i))),
    };
  }

  concept(key: string): IxConcept | undefined { const i = this.conceptByKey.get(key); return i === undefined ? undefined : (this.docs[i] as IxConcept); }
  count(type: IxType) { let n = 0; const t = TYPES.indexOf(type); for (let i = 0; i < this.typeOf.length; i++) if (this.typeOf[i] === t) n++; return n; }
}

/** The indices of the `keep` largest values (in no particular order). */
function topRows(scores: Float32Array, keep: number): number[] {
  if (scores.length <= keep) return Array.from({ length: scores.length }, (_, i) => i).filter((i) => scores[i]! > -Infinity);
  // a sample gives a cut close to the keep-th value; a second pass collects everything above it
  const step = Math.max(1, Math.floor(scores.length / 4000));
  const sample: number[] = [];
  for (let i = 0; i < scores.length; i += step) if (scores[i]! > -Infinity) sample.push(scores[i]!);
  sample.sort((a, b) => b - a);
  const share = Math.min(sample.length - 1, Math.max(0, Math.ceil((keep * 1.5 * sample.length) / scores.length)));
  const cut = sample[share] ?? -Infinity;
  const out: number[] = [];
  for (let i = 0; i < scores.length; i++) if (scores[i]! >= cut) out.push(i);
  if (out.length > keep * 4) { out.sort((a, b) => scores[b]! - scores[a]!); out.length = keep * 2; }
  return out;
}
