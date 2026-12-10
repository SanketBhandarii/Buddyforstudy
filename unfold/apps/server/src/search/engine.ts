// The search engine: one index in memory, swapped for a newer version when the builder writes one, and the three
// questions the API asks of it.
//
//   suggest()  while the reader types: words only, no model call, a few milliseconds
//   search()   a query: the name match and the vector search together, the best candidates scored in ONE Decisions
//              call, grouped by type, with what to learn before and after
//   figures()  the gallery, and one figure with the figures most like it
//
// The slow step of a search is embedding the query (0.5-2 s). It is skipped when it can be: a query that names a
// known concept, chapter or book uses that document's own vector, and recent queries are remembered.
import type { LibDepartment, LibFigureKind, LibSubject, SearchDocType, SearchSuggestion } from '@living-book/scene';
import type { DecideResult, Question } from '../decide.js';
import { gradeOf, gradeRank, readIndex, readPointer, ROW, subjectAndGrade, type IndexFiles, type IxConcept, type IxDoc, type IxFigure, type IxPointer, type IxType } from './ixfile.js';
import { SearchIndex, type DocFilter, type LexHit } from './memory.js';
import { fuse, pick, rankByDecision, type Candidate } from './rank.js';
import { bookTitle, toFigureCard, toHit, urls, type FigureCard, type RichHit } from './hits.js';
import { parseQuery, stem, sentenceCase, type ParsedQuery } from './text.js';
import { chapterId } from './builddocs.js';
import { withoutListed } from './listed.js';
import { listedBooksOn } from '../library/catalog.js';

export type EngineDeps = {
  embed: (text: string) => Promise<Float32Array>;
  decide: (input: string, questions: Record<string, Question>, opts?: { label?: string; timeoutMs?: number; noFallback?: boolean }) => Promise<DecideResult<Record<string, Question>>>;
  /** a short English search phrase for a query typed in Hindi or Hinglish */
  rewrite?: (text: string) => Promise<string>;
  /** the library pages that have their lesson now (page id → lesson id); asked when an index is loaded and now and then */
  lessons?: () => Promise<Map<string, string>>;
};

const LESSONS_EVERY_MS = 30 * 60_000;

export type SearchParams = { q: string; classLevel?: number; department?: LibDepartment; subject?: LibSubject; type?: IxType; kind?: LibFigureKind; rank?: boolean };
export type RichSuggestion = SearchSuggestion & { thumbUrl?: string; figureKind?: LibFigureKind; id?: string };
export type RichResponse = {
  query: string;
  understood?: { text: string; language: string; intent: 'concept' | 'figure' | 'book' | 'question' };
  hits: RichHit[];
  groups: Partial<Record<SearchDocType, RichHit[]>>;
  learnNext: SearchSuggestion[];
  didYouMean?: string;
  canMake: boolean;
  ms: number;
  /** how this answer was made, for the evaluation and for debugging */
  how: { vector: 'known' | 'cache' | 'model' | 'none'; ranked: boolean; via?: string; embedMs?: number; rankMs?: number; rewrite?: string; candidates: number; index: string };
};
export type FigurePage = { figure: FigureCard & { caption?: string; shows?: string; simIdea?: string; concepts: string[]; credit?: string; sourceUrl?: string; licence?: string; licenceUrl?: string; publisher?: string }; related: FigureCard[] };

const GROUP_SIZE: Record<IxType, number> = { figure: 12, page: 8, concept: 6, chapter: 6, book: 4 };
const KIND_LABEL: Record<string, string> = { diagram: 'Diagram', graph: 'Graph', chart: 'Chart', table: 'Table', map: 'Map', photo: 'Photo', illustration: 'Picture', circuit: 'Circuit', geometry: 'Geometry', apparatus: 'Apparatus', flowchart: 'Flowchart', timeline: 'Timeline', other: 'Figure' };

class Lru<V> {
  private m = new Map<string, V>();
  constructor(private max: number) {}
  get(k: string) { const v = this.m.get(k); if (v !== undefined) { this.m.delete(k); this.m.set(k, v); } return v; }
  set(k: string, v: V) { this.m.delete(k); this.m.set(k, v); if (this.m.size > this.max) this.m.delete(this.m.keys().next().value!); }
}

const timeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> => {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p.catch(() => null), new Promise<null>((r) => { t = setTimeout(() => r(null), ms); })]).finally(() => clearTimeout(t));
};

export class SearchEngine {
  ix: SearchIndex | null = null;
  pointer: IxPointer | null = null;
  private loading: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private vectors = new Lru<Float32Array>(3000);
  private rewrites = new Lru<string>(2000);
  private lastUse = 0;
  error = '';

  constructor(private files: IndexFiles, private deps: EngineDeps, private opts: { pollMs?: number; rankTimeoutMs?: number; embedTimeoutMs?: number; rewriteTimeoutMs?: number; skipRowKinds?: number[]; /** keep the listed-only books (default: listedBooksOn()) */ listed?: boolean } = {}) {}

  /** Load the live version, then look for a newer one now and then. */
  start() {
    this.loading ??= this.refresh();
    if (!this.timer && (this.opts.pollMs ?? 30_000) > 0) {
      this.timer = setInterval(() => { void this.refresh(); this.keepWarm(); if (this.lessonsDue()) void this.refreshLessons(); }, this.opts.pollMs ?? 30_000);
      this.timer.unref?.();
    }
    return this.loading;
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  async ready(): Promise<SearchIndex | null> { await (this.loading ??= this.refresh()); return this.ix; }
  /** Use an index that is already in memory (tests). */
  use(ix: SearchIndex) { this.ix = ix; this.loading = Promise.resolve(); }

  private async refresh() {
    try {
      const p = await readPointer(this.files);
      if (!p || (this.pointer && p.version === this.pointer.version && p.sha256 === this.pointer.sha256)) { if (!p && !this.ix) this.error = 'no index yet'; return; }
      const t0 = Date.now();
      const read = await readIndex(this.files, p);
      // listed-only books are taken out here when they are off: an index built with them needs no rebuild
      const { meta, vectors, removed } = (this.opts.listed ?? listedBooksOn()) ? { ...read, removed: 0 } : withoutListed(read.meta, read.vectors);
      const ix = new SearchIndex(meta, vectors);
      this.ix = ix; this.pointer = p; this.error = '';
      void this.refreshLessons(); // the index is older than the lessons made since
      this.vectors = new Lru(3000); // vectors of an older version may come from another model or size
      console.log(`[search] index ${p.version}: ${p.docs} documents, ${p.rows} rows, loaded in ${Date.now() - t0} ms${removed ? ` (${removed} documents of listed-only books left out)` : ''}`);
    } catch (e: any) {
      this.error = String(e?.message || e);
      console.warn(`[search] could not load the index: ${this.error.slice(0, 200)}`);
    }
  }

  /** The first call to each model after a pause is slow; while people are searching, keep the line open. */
  private lessonsAt = 0;
  private lessonsBusy = false;
  /** Lessons are made all the time: the list is read again every half hour while the search is in use. */
  private lessonsDue() { return !!this.ix && !!this.deps.lessons && !!this.lastUse && Date.now() - this.lastUse < 15 * 60_000 && Date.now() - this.lessonsAt > LESSONS_EVERY_MS; }
  /** Tell the index which pages have their lesson. The number of pages, or null when the list could not be read. */
  async refreshLessons(): Promise<number | null> {
    const ix = this.ix;
    if (!ix || !this.deps.lessons || this.lessonsBusy) return null;
    this.lessonsBusy = true;
    try {
      const map = await this.deps.lessons();
      this.lessonsAt = Date.now();
      const pages = ix.setLessons(map);
      console.log(`[search] ${pages} pages of the index have their lesson`);
      return pages;
    } catch (e: any) {
      console.warn(`[search] could not read the list of lessons: ${String(e?.message || e).slice(0, 160)}`);
      return null;
    } finally { this.lessonsBusy = false; }
  }

  private keepWarm() {
    if (!this.lastUse || Date.now() - this.lastUse > 15 * 60_000) return;
    void this.deps.embed('warm').catch(() => {});
    void this.deps.decide('warm', { a: { type: 'yesno', ask: 'Is this a word?' } }, { label: 'search-warm', timeoutMs: 5000, noFallback: true }).catch(() => {});
  }

  // ---------------------------------------------------------------- suggestions

  suggest(q: string, limit = 8): RichSuggestion[] {
    const ix = this.ix;
    if (!ix || !q.trim()) return [];
    const pq = parseQuery(q);
    const lex = { hits: this.withTagged(ix, ix.match(pq, { typing: true, limit: 120 }).hits, { ...pq, intent: 'figure' }, {}) };
    const caps: Partial<Record<IxType, number>> = pq.intent === 'figure' ? { figure: 4, concept: 3, chapter: 2, book: 1 } : { concept: 4, figure: 3, chapter: 2, book: 2 };
    const out: (RichSuggestion & { s: number })[] = [];
    const used: Record<string, number> = {};
    const seen = new Set<string>();
    for (const h of lex.hits) {
      const d = ix.docs[h.doc]!;
      const cap = caps[d.t];
      if (!cap || (used[d.t] ?? 0) >= cap) continue;
      if (h.cover < 0.5) continue;
      const s = this.suggestionOf(ix, d, h);
      const k = `${s.type}|${s.text.toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      used[d.t] = (used[d.t] ?? 0) + 1;
      out.push({ ...s, s: h.score + (pq.intent === 'figure' && d.t === 'figure' ? 0.2 : 0) });
      if (out.length >= limit) break;
    }
    // grouped by type, the group with the best match first
    const order: string[] = [];
    for (const s of [...out].sort((a, b) => b.s - a.s)) if (!order.includes(s.type)) order.push(s.type);
    return out.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || b.s - a.s).map(({ s: _s, ...rest }) => rest);
  }

  private suggestionOf(ix: SearchIndex, d: IxDoc, h: LexHit): RichSuggestion {
    const matched = h.via === 'alias' && h.text !== d.title ? h.text : undefined;
    if (d.t === 'concept') {
      const b = ix.books.get(d.occ[0]?.[0] ?? '');
      const where = b ? subjectAndGrade(b) : undefined;
      return { type: 'concept', id: d.id, text: d.title, url: urls.search(d.title), hint: matched ? `"${matched}"${where ? ` · ${where}` : ''}` : where };
    }
    const b = ix.books.get(d.b);
    if (d.t === 'figure') return { type: 'figure', id: d.id, text: d.title, url: urls.figure(d.id), hint: `${KIND_LABEL[d.kind] ?? 'Figure'}${b ? ` · ${[b.subjectLabel, b.classLevel || b.level].filter(Boolean).join(' ')}` : ''}`, thumbUrl: d.th ?? d.img, figureKind: d.kind };
    if (d.t === 'chapter') return { type: 'chapter', id: d.id, text: d.title, url: urls.chapter(b, d.b, d.ch), hint: b ? `Chapter ${d.ch} · ${[bookTitle(b), gradeOf(b)].filter(Boolean).join(', ')}` : `Chapter ${d.ch}` };
    if (d.t === 'book') return { type: 'book', id: d.id, text: d.title, url: urls.book(d.b), hint: b ? `${subjectAndGrade(b)}${b.source !== 'ncert' && b.publisher ? ` · ${b.publisher}` : ''}` : undefined };
    return { type: 'query', text: d.title, url: urls.search(d.title) };
  }

  // ---------------------------------------------------------------- search

  async search(p: SearchParams): Promise<RichResponse> {
    const t0 = Date.now();
    this.lastUse = t0;
    const ix = await this.ready();
    const q = p.q.trim().slice(0, 200);
    const pq = parseQuery(q);
    const how: RichResponse['how'] = { vector: 'none', ranked: false, candidates: 0, index: this.pointer?.version ?? '' };
    const empty: RichResponse = { query: q, hits: [], groups: {}, learnNext: [], canMake: !!q, ms: 0, how };
    if (!ix || !q || !pq.all.length) return { ...empty, ms: Date.now() - t0 };
    const filter: DocFilter = { classLevel: p.classLevel, department: p.department, subject: p.subject, type: p.type, kind: p.kind };
    if (p.kind && !p.type) filter.type = 'figure';

    // 1. names: instant, and it may already know the query's vector
    const lex = ix.match(pq, { limit: 80, filter });
    let lexHits = this.withTagged(ix, lex.hits, pq, filter);
    const fullAlias = lexHits.some((h) => h.full && h.cover > 0.9);
    let qv: Float32Array | null = null;
    const exact = lexHits.find((h) => h.exact && ['concept', 'chapter', 'book'].includes(ix.docs[h.doc]!.t));
    // only when nothing but the name was typed: "wind" may reuse the concept's vector, "wind diagram" may not
    if (exact && pq.need.length === pq.all.filter((w) => !['class', 'chapter'].includes(w)).length) {
      qv = ix.vectorOf(exact.doc, ix.docs[exact.doc]!.t === 'concept' ? ROW.name : ROW.gist);
      if (qv) how.vector = 'known';
    }
    if (!qv) { const c = this.vectors.get(pq.norm); if (c) { qv = c; how.vector = 'cache'; } }

    // 2. the model calls that are needed, at the same time
    const wantRewrite = pq.lang !== 'en' && !fullAlias && !!this.deps.rewrite;
    const tEmbed = Date.now();
    const embedP = qv ? Promise.resolve(qv) : timeout(this.deps.embed(q), this.opts.embedTimeoutMs ?? 3000).then((v) => { how.embedMs = Date.now() - tEmbed; return v; });
    const cachedRewrite = wantRewrite ? this.rewrites.get(pq.norm) : undefined;
    const rewriteP = !wantRewrite ? Promise.resolve(null) : cachedRewrite !== undefined ? Promise.resolve(cachedRewrite) : timeout(this.deps.rewrite!(q), this.opts.rewriteTimeoutMs ?? 2000);
    const [v, english] = await Promise.all([embedP, rewriteP]);
    if (v && !qv) { qv = v; how.vector = 'model'; this.vectors.set(pq.norm, v); }
    let understood = pq.norm;
    if (english && wantRewrite) {
      this.rewrites.set(pq.norm, english);
      how.rewrite = english; understood = english;
      const pr = parseQuery(english);
      const more = this.withTagged(ix, ix.match({ ...pr, kind: pr.kind ?? pq.kind, intent: pr.intent === 'concept' ? pq.intent : pr.intent }, { limit: 60, filter }).hits, pq, filter);
      const by = new Map(lexHits.map((h) => [h.doc, h]));
      for (const h of more) { const o = by.get(h.doc); if (!o || o.score < h.score * 0.95) by.set(h.doc, { ...h, score: h.score * 0.95 }); }
      lexHits = [...by.values()].sort((a, b) => b.score - a.score);
      if (!pq.kind && pr.kind) pq.kind = pr.kind;
      if (pq.intent === 'concept' && pr.intent === 'figure') pq.intent = 'figure';
    }

    // 3. the vector search, then one list
    const dense = qv ? ix.nearest(qv, 60, filter, this.opts.skipRowKinds) : [];
    const cands = fuse(ix, pq, dense, lexHits);
    how.candidates = cands.length;
    const picked = pick(ix, pq, cands, 32);
    let ranked = false;
    if (p.rank !== false && picked.length > 1) {
      const r = await rankByDecision(ix, pq, picked, this.deps.decide as any, { understood: understood !== pq.norm ? understood : undefined, wantClass: pq.classLevel ?? p.classLevel, timeoutMs: this.opts.rankTimeoutMs ?? 1800 });
      ranked = r.ok; how.ranked = r.ok; how.via = r.via; how.rankMs = r.ms;
    }

    // 4. what is kept: scored candidates that are at least about a related topic; without scores, the cheap order
    let list: Candidate[];
    if (ranked) {
      // a picture was asked for: among answers about as good, the picture comes first
      if (pq.intent === 'figure') for (const c of picked) if (ix.docs[c.doc]!.t === 'figure' && (c.rel ?? 0) >= 0.5) c.score = Math.min(1, c.score + 0.1);
      list = picked.filter((c) => (c.rel ?? 0) >= 0.4).sort((a, b) => b.score - a.score);
    }
    else {
      const top = Math.max(1e-6, picked[0]?.fused ?? 0);
      list = picked.filter((c) => c.fused >= top * 0.45).map((c) => ({ ...c, score: Math.min(1, c.fused / Math.max(1, top)) * 0.9 }));
    }
    const hits = list.map((c) => toHit(ix, c.doc, c.score, c.lex?.via === 'alias' ? c.lex.text : undefined));
    const groups: RichResponse['groups'] = {};
    for (const h of hits) { const g = (groups[h.type] ??= []); if (g.length < GROUP_SIZE[h.type as IxType]) g.push(h); }

    const best = list[0];
    const strongName = lexHits.some((h) => h.full && h.cover > 0.95);
    const canMake = !best || (ranked ? (best.rel ?? 0) < 0.6 : !strongName && (best.dense ?? 0) < 0.62);
    return {
      query: q,
      understood: { text: understood, language: pq.lang, intent: pq.intent },
      hits: hits.slice(0, 24), groups, learnNext: this.learnNext(ix, list), didYouMean: this.didYouMean(pq, lex.fixes),
      canMake, ms: Date.now() - t0, how,
    };
  }

  /** A concept found by another name ("dil" for the heart) brings the figures and pages tagged with it: their own
   *  words are English, so the other name alone would never reach them. */
  private withTagged(ix: SearchIndex, hits: LexHit[], pq: ParsedQuery, filter: DocFilter): LexHit[] {
    const by = new Map(hits.map((h) => [h.doc, h]));
    for (const h of hits.slice(0, 6)) {
      const d = ix.docs[h.doc]!;
      if (d.t !== 'concept' || h.via !== 'alias' || !h.full) continue;
      for (const doc of ix.taggedWith(d.key).slice(0, 40)) {
        if (!ix.accept(doc, filter)) continue;
        const t = ix.docs[doc]!.t;
        const score = h.score * (t === 'figure' && pq.intent === 'figure' ? 0.97 : 0.8);
        const o = by.get(doc);
        if (!o || o.score < score) by.set(doc, { doc, score, cover: h.cover, full: true, exact: false, via: 'alias', text: h.text });
      }
    }
    return [...by.values()].sort((a, b) => b.score - a.score);
  }

  private didYouMean(pq: ParsedQuery, fixes: Map<string, string>): string | undefined {
    if (!fixes.size) return undefined;
    let changed = false;
    const out = pq.all.map((w) => { const f = fixes.get(stem(w)); if (f && f !== w) { changed = true; return f; } return w; });
    return changed ? out.join(' ') : undefined;
  }

  /** What to learn before and after the best match: the concepts taught just before and after it in its chapter, the
   *  same idea in an earlier or later class, and the chapters around it. */
  learnNext(ix: SearchIndex, list: { doc: number }[]): SearchSuggestion[] {
    let concept: IxConcept | undefined;
    for (const c of list.slice(0, 6)) {
      const d = ix.docs[c.doc]!;
      if (d.t === 'concept') { concept = d; break; }
      const tags = d.t === 'figure' || d.t === 'page' || d.t === 'chapter' ? d.tags : [];
      for (const t of tags) { const k = ix.concept(t); if (k && k.occ.length) { concept = k; break; } }
      if (concept) break;
    }
    if (!concept) return [];
    const out: SearchSuggestion[] = [];
    const add = (s: SearchSuggestion) => { if (!out.some((o) => o.text.toLowerCase() === s.text.toLowerCase()) && s.text.toLowerCase() !== concept!.title.toLowerCase()) out.push(s); };
    const [bookId, ch] = concept.occ[0]!;
    const b = ix.books.get(bookId);
    const path = ix.paths[chapterId(bookId, ch)] ?? [];
    const at = path.indexOf(concept.key);
    const name = (key: string) => ix.concept(key)?.title ?? sentenceCase(key);
    if (at > 0) add({ type: 'concept', text: name(path[at - 1]!), url: urls.search(name(path[at - 1]!)), hint: 'Learn first' });
    // a book without a class (college, general reading) stands after class 12
    const myClass = b ? gradeRank(b) : 0;
    const lower = concept.occ.map((o) => ix.books.get(o[0])).filter((x) => x && gradeRank(x) < myClass).sort((x, y) => gradeRank(y!) - gradeRank(x!))[0];
    const lowerOcc = lower ? concept.occ.find((o) => o[0] === lower.id) : undefined;
    if (lower && lowerOcc) add({ type: 'chapter', text: lower.chapters.find((c) => c.n === lowerOcc[1])?.title ?? concept.title, url: urls.chapter(lower, lower.id, lowerOcc[1]), hint: `Learn first · ${gradeOf(lower)}` });
    for (const k of at >= 0 ? path.slice(at + 1, at + 3) : []) add({ type: 'concept', text: name(k), url: urls.search(name(k)), hint: 'Learn next' });
    const higher = concept.occ.map((o) => ix.books.get(o[0])).filter((x) => x && gradeRank(x) > myClass).sort((x, y) => gradeRank(x!) - gradeRank(y!))[0];
    const higherOcc = higher ? concept.occ.find((o) => o[0] === higher.id) : undefined;
    if (higher && higherOcc) add({ type: 'chapter', text: higher.chapters.find((c) => c.n === higherOcc[1])?.title ?? concept.title, url: urls.chapter(higher, higher.id, higherOcc[1]), hint: `Go further · ${gradeOf(higher)}` });
    if (b && out.length < 4) {
      const next = b.chapters.find((c) => c.n === ch + 1);
      if (next) add({ type: 'chapter', text: next.title, url: urls.chapter(b, b.id, next.n), hint: `Next chapter · ${[b.subjectLabel, b.classLevel || b.level].filter(Boolean).join(' ')}` });
    }
    return out.slice(0, 5);
  }

  // ---------------------------------------------------------------- the gallery

  figures(f: { kind?: LibFigureKind; classLevel?: number; department?: LibDepartment; subject?: LibSubject }, offset: number, limit: number) {
    const ix = this.ix;
    if (!ix) return { items: [] as FigureCard[], total: 0, kinds: {}, classes: [] as number[], departments: [] as LibDepartment[], subjects: [] as LibSubject[], next: null as number | null };
    const r = ix.figures({ kind: f.kind, classLevel: f.classLevel, department: f.department, subject: f.subject }, offset, limit);
    const items = r.docs.map((d) => toFigureCard(ix, ix.docs[d] as IxFigure));
    return { items, total: r.total, kinds: r.kinds, classes: r.classes, departments: r.departments, subjects: r.subjects, next: offset + items.length < r.total ? offset + items.length : null };
  }

  figure(id: string): FigurePage | null {
    const ix = this.ix;
    const doc = ix?.byId.get(id);
    if (!ix || doc === undefined) return null;
    const d = ix.docs[doc]!;
    if (d.t !== 'figure') return null;
    const b = ix.books.get(d.b);
    const v = ix.vectorOf(doc, ROW.gist);
    const related = v ? ix.nearest(v, 9, { type: 'figure' }).filter((s) => s.doc !== doc).slice(0, 8).map((s) => toFigureCard(ix, ix.docs[s.doc] as IxFigure)) : [];
    return {
      figure: { ...toFigureCard(ix, d), caption: d.caption, shows: d.shows, simIdea: d.idea, concepts: d.tags.map((t) => ix.concept(t)?.title ?? sentenceCase(t)).slice(0, 8),
        credit: b?.credit, sourceUrl: b?.sourceUrl, licence: b?.licence, licenceUrl: b?.licenceUrl, publisher: b?.publisher },
      related,
    };
  }

  status() {
    const ix = this.ix;
    return { ready: !!ix, version: this.pointer?.version ?? null, builtAt: this.pointer?.builtAt ?? null, counts: this.pointer?.counts ?? {}, error: this.error || undefined };
  }
}

