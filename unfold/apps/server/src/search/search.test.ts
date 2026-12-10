// The search without models: reading a query, spelling mistakes, the word index and filters, the cheap order, the
// ranking step with a stand-in for the Decisions API, suggestions, the gallery, and the index file round trip.
import { describe, expect, it } from 'vitest';
import { editDistance, fold, parseQuery, prefixDistance, stem } from './text.js';
import { SearchIndex } from './memory.js';
import { fuse, pick, rankByDecision } from './rank.js';
import { SearchEngine, type EngineDeps } from './engine.js';
import { quantize, readIndex, readPointer, writeIndex, type IxDoc, type IxMeta, type IndexFiles } from './ixfile.js';
import { conceptKey } from './builddocs.js';
import { withoutListed } from './listed.js';

const D = 8;
const unit = (...xs: number[]) => { const v = new Float32Array(D); xs.forEach((x, i) => (v[i] = x)); let n = 0; for (const x of v) n += x * x; return v.map((x) => x / Math.sqrt(n)); };
// directions: 0 electricity, 1 wind/weather, 2 heart, 3 maps, 4 maths
const docs: IxDoc[] = [
  { t: 'concept', id: 'c-ohm-law', title: "Ohm's law", key: 'ohm law', alt: ['ohm ka niyam'], occ: [['jesc1', 11, 5]], n: 3, figs: 1 },
  { t: 'concept', id: 'c-wind', title: 'Wind', key: 'wind', alt: ['hawa', 'पवन'], occ: [['fees1', 3, 2]], n: 2, figs: 1 },
  { t: 'concept', id: 'c-resistor-in-parallel', title: 'Resistors in parallel', key: 'resistor parallel', occ: [['jesc1', 11, 12]], n: 2, figs: 1 },
  { t: 'figure', id: 'jesc1-11-005-f2', title: "Electric circuit for studying Ohm's law", b: 'jesc1', ch: 11, pg: 'jesc1-11-005', kind: 'circuit', label: 'Figure 11.2', caption: "Electric circuit for studying Ohm's law", shows: 'A circuit with cells, an ammeter and a voltmeter.', tags: ['ohm law'], sim: 4, img: '/f1.jpg', w: 400, h: 300 },
  { t: 'figure', id: 'jesc1-11-012-f1', title: 'Resistors in parallel', b: 'jesc1', ch: 11, pg: 'jesc1-11-012', kind: 'circuit', label: 'Figure 11.7', caption: 'Resistors in parallel', tags: ['resistor parallel'], sim: 4, img: '/f2.jpg', w: 400, h: 300 },
  { t: 'figure', id: 'fees1-03-002-f1', title: 'Winds blowing from the sea to the land', b: 'fees1', ch: 3, pg: 'fees1-03-002', kind: 'map', tags: ['wind'], sim: 2, img: '/f3.jpg', w: 400, h: 300 },
  { t: 'page', id: 'jesc1-11-005', title: "11.4 Ohm's law", snip: 'Current and potential difference.', b: 'jesc1', ch: 11, n: 5, tags: ['ohm law'], img: '/p.jpg', th: '/p.t.webp', figs: 1 },
  { t: 'chapter', id: 'jesc1-11', title: 'Electricity', b: 'jesc1', ch: 11, tags: ['ohm law', 'resistor parallel'], pages: 24 },
  { t: 'chapter', id: 'fees1-03', title: 'Landforms and Life', b: 'fees1', ch: 3, tags: ['wind'], pages: 20 },
  { t: 'book', id: 'jesc1', title: 'Science', snip: 'Science, Class 10', b: 'jesc1' },
  { t: 'book', id: 'rd-sharma-10', title: 'RD Sharma: Mathematics for Class 10', b: 'rd-sharma-10' },
];
const vecOf: Record<string, Float32Array> = {
  'c-ohm-law': unit(1, 0, 0, 0, 0, 0.2), 'c-wind': unit(0, 1), 'c-resistor-in-parallel': unit(1, 0, 0, 0, 0, 0, 0.5), 'jesc1-11-005-f2': unit(1, 0, 0, 0, 0, 0.3),
  'jesc1-11-012-f1': unit(1, 0, 0, 0, 0, 0, 0.6), 'fees1-03-002-f1': unit(0.1, 1, 0, 0.4), 'jesc1-11-005': unit(1, 0, 0, 0, 0, 0.25), 'jesc1-11': unit(1, 0.05),
  'fees1-03': unit(0, 0.6, 0, 0.6), jesc1: unit(0.6, 0.1, 0.3), 'rd-sharma-10': unit(0, 0, 0, 0, 1),
};
const books: IxMeta['books'] = [
  { id: 'jesc1', source: 'ncert', title: 'Science', classLevel: 10, subject: 'science', subjectLabel: 'Science', language: 'en', publisher: 'NCERT', ready: true, credit: '© NCERT', chapters: [{ n: 10, title: 'The Human Eye', pageCount: 12 }, { n: 11, title: 'Electricity', pageCount: 24 }, { n: 12, title: 'Magnetic Effects', pageCount: 18 }] },
  { id: 'fees1', source: 'ncert', title: 'Exploring Society', classLevel: 6, subject: 'social-science', subjectLabel: 'Social Science', language: 'en', publisher: 'NCERT', ready: true, chapters: [{ n: 3, title: 'Landforms and Life', pageCount: 20 }] },
  { id: 'rd-sharma-10', source: 'catalogue', series: 'RD Sharma', title: 'Mathematics for Class 10', classLevel: 10, subject: 'maths', subjectLabel: 'Mathematics', language: 'en', publisher: 'Dhanpat Rai', ready: false, chapters: [{ n: 1, title: 'Real Numbers', pageCount: 0 }] },
];
function meta(): { meta: IxMeta; vectors: Int8Array } {
  const vs = docs.map((d) => vecOf[d.id]!);
  const { data, scale } = quantize(vs, D);
  return { meta: { format: 1, version: 'vtest', builtAt: '2026-11-19T00:00:00Z', model: 'test', dims: D, scale, books, docs, rowDoc: docs.map((_, i) => i), rowKind: docs.map((d) => (d.t === 'concept' ? 1 : 0)), paths: { 'jesc1-11': ['ohm law', 'resistor parallel'] } }, vectors: data };
}
const index = () => { const m = meta(); return new SearchIndex(m.meta, m.vectors); };
const id = (ix: SearchIndex, doc: number) => ix.docs[doc]!.id;

describe('reading a query', () => {
  it('folds case, accents and apostrophes', () => {
    expect(fold("Ohm’s  LAW!")).toBe('ohms law');
    expect(conceptKey("Ohm's law")).toBe(conceptKey('ohms law'));
  });
  it('finds the kind of picture, the class and the language', () => {
    const p = parseQuery('hawa ka diagram');
    expect(p.lang).toBe('hinglish'); expect(p.kind).toBe('diagram'); expect(p.need).toEqual(['hawa']); expect(p.intent).toBe('figure');
    const c = parseQuery('science class 10 chapter 9');
    expect(c.classLevel).toBe(10); expect(c.chapterNumber).toBe(9); expect(c.intent).toBe('book');
    expect(parseQuery('दिल का चित्र').lang).toBe('hi');
    expect(parseQuery('दिल का चित्र').kind).toBe('any');
    expect(parseQuery('distance time graph').kind).toBe('graph');
  });
  it('counts spelling mistakes', () => {
    expect(editDistance('curcuit', 'circuit')).toBe(1);
    expect(editDistance('refractoin', 'refraction')).toBe(1); // two letters swapped
    expect(editDistance('photosynthsis', 'photosynthesis')).toBe(1);
    expect(editDistance('ion', 'iron', 0)).toBe(1);
    expect(prefixDistance('photsy', 'photosynthesis')).toBe(1);
    expect(stem('resistors')).toBe('resistor');
  });
});

describe('the word index', () => {
  const ix = index();
  it('matches names, other names and spelling mistakes', () => {
    expect(id(ix, ix.match(parseQuery("ohm's law")).hits[0]!.doc)).toBe('c-ohm-law');
    const hawa = ix.match(parseQuery('hawa')).hits[0]!;
    expect(id(ix, hawa.doc)).toBe('c-wind'); expect(hawa.via).toBe('alias');
    expect(id(ix, ix.match(parseQuery('पवन')).hits[0]!.doc)).toBe('c-wind');
    const typo = ix.match(parseQuery('resistors in paralel'));
    expect(typo.hits.map((h) => id(ix, h.doc))).toContain('jesc1-11-012-f1');
    expect(typo.fixes.get('paralel')).toBe('parallel');
  });
  it('treats the last word as unfinished while typing', () => {
    const hits = ix.match(parseQuery('electr'), { typing: true }).hits.map((h) => id(ix, h.doc));
    expect(hits).toContain('jesc1-11');
    expect(ix.match(parseQuery('electr'), { typing: false }).hits.length).toBe(0);
  });
  it('filters by class, subject, type and kind', () => {
    const q = parseQuery('wind');
    expect(ix.match(q, { filter: { classLevel: 10 } }).hits.length).toBe(0);
    expect(ix.match(q, { filter: { classLevel: 6 } }).hits.length).toBeGreaterThan(0);
    expect(ix.match(q, { filter: { subject: 'science' } }).hits.length).toBe(0);
    const figs = ix.match(parseQuery('resistors parallel'), { filter: { type: 'figure', kind: 'circuit' } }).hits;
    expect(figs.every((h) => ix.docs[h.doc]!.t === 'figure')).toBe(true);
    expect(ix.nearest(unit(1), 5, { kind: 'map' }).map((s) => id(ix, s.doc))).toEqual(['fees1-03-002-f1']);
  });
  it('finds the nearest vectors, one score per document', () => {
    const near = ix.nearest(unit(1, 0, 0, 0, 0, 0.3), 3);
    expect(id(ix, near[0]!.doc)).toBe('jesc1-11-005-f2');
    expect(near[0]!.score).toBeGreaterThan(near[1]!.score);
  });
});

describe('ordering', () => {
  const ix = index();
  it('puts figures first when a picture is asked for', () => {
    const pq = parseQuery('ohm law circuit diagram');
    const c = fuse(ix, pq, ix.nearest(unit(1, 0, 0, 0, 0, 0.25), 10), ix.match(pq).hits);
    expect(ix.docs[c[0]!.doc]!.t).toBe('figure');
  });
  it('keeps room for every type of document', () => {
    const pq = parseQuery('electricity');
    const c = fuse(ix, pq, ix.nearest(unit(1), 11), ix.match(pq).hits);
    const types = new Set(pick(ix, pq, c, 6).map((x) => ix.docs[x.doc]!.t));
    expect(types.size).toBeGreaterThanOrEqual(3);
  });
  it('reorders by the scores of one Decisions call, and keeps the cheap order when it fails', async () => {
    const pq = parseQuery('wind');
    const cands = fuse(ix, pq, ix.nearest(unit(0, 1), 5), ix.match(pq).hits);
    let asked = 0;
    const decide = async (_input: string, qs: Record<string, any>) => {
      asked++;
      const answers: Record<string, any> = {};
      Object.entries(qs).forEach(([k, q]) => { answers[k] = { type: 'score', score: String(q.ask).includes('Winds blowing') ? 4 : 1, probabilities: [], confidence: 0.9 }; });
      return { answers, via: 'decisions' as const, ms: 5, inTokens: 10, usd: 0 };
    };
    const r = await rankByDecision(ix, pq, cands, decide as any, { timeoutMs: 500 });
    expect(r.ok).toBe(true); expect(asked).toBe(1);
    expect(id(ix, cands[0]!.doc)).toBe('fees1-03-002-f1');
    const failed = await rankByDecision(ix, pq, cands, (async () => { throw new Error('down'); }) as any, { timeoutMs: 100 });
    expect(failed.ok).toBe(false);
  });
});

const fakeDeps = (calls: string[]): EngineDeps => ({
  embed: async (t) => { calls.push(`embed:${t}`); return t.includes('wind') || t.includes('hawa') ? unit(0, 1) : unit(1); },
  decide: async (_i, qs) => { calls.push('decide'); const answers: Record<string, any> = {}; Object.keys(qs).forEach((k, i) => (answers[k] = { type: 'score', score: i === 0 ? 4 : 2, probabilities: [], confidence: 1 })); return { answers, via: 'decisions', ms: 1, inTokens: 1, usd: 0 }; },
  rewrite: async (t) => { calls.push(`rewrite:${t}`); return 'diagram of wind'; },
});

describe('the engine', () => {
  it('suggests while typing, grouped by type, without a model', () => {
    const calls: string[] = [];
    const e = new SearchEngine({ home: '', read: async () => null, write: async () => {} }, fakeDeps(calls), { pollMs: 0 });
    e.use(index());
    const s = e.suggest('resis');
    expect(s.length).toBeGreaterThan(0);
    expect(s.some((x) => x.type === 'figure' && x.url === '/diagrams/jesc1-11-012-f1')).toBe(true);
    const types = s.map((x) => x.type);
    expect(types).toEqual([...types].sort((a, b) => types.indexOf(a) - types.indexOf(b))); // groups stay together
    expect(e.suggest('haw')[0]?.text).toBe('Wind');
    expect(e.suggest('')).toEqual([]);
    expect(calls).toEqual([]);
    const t0 = performance.now(); for (let i = 0; i < 200; i++) e.suggest('ohm la'); expect((performance.now() - t0) / 200).toBeLessThan(5);
  });
  it('reuses a known vector, ranks once, groups, and suggests what to learn next', async () => {
    const calls: string[] = [];
    const e = new SearchEngine({ home: '', read: async () => null, write: async () => {} }, fakeDeps(calls), { pollMs: 0 });
    e.use(index());
    const r = await e.search({ q: "Ohm's law" });
    expect(r.how.vector).toBe('known');
    expect(calls).toEqual(['decide']);
    expect(r.hits.length).toBeGreaterThan(0);
    expect(r.groups.figure?.[0]?.url).toBe('/diagrams/jesc1-11-005-f2');
    expect(r.learnNext.some((s) => s.text === 'Resistors in parallel' && s.hint === 'Learn next')).toBe(true);
    // a figure hit starts its page's lesson; a catalogue book opens its book page
    const f = r.hits.find((h) => h.type === 'figure') as any;
    expect(f.aliveUrl).toBe('/books/jesc1/11/5?alive=1');
  });
  it('embeds a new query once, and rewrites Hinglish only when the other names do not cover it', async () => {
    const calls: string[] = [];
    const e = new SearchEngine({ home: '', read: async () => null, write: async () => {} }, fakeDeps(calls), { pollMs: 0 });
    e.use(index());
    const a = await e.search({ q: 'hawa ka diagram' });
    expect(a.hits[0]?.id).toBe('fees1-03-002-f1');
    expect(calls.filter((c) => c.startsWith('rewrite')).length).toBe(0); // "hawa" is a known other name
    await e.search({ q: 'hawa ka diagram' });
    expect(calls.filter((c) => c.startsWith('embed')).length).toBe(1); // remembered
    await e.search({ q: 'toofani hawa kaise chalti hai' });
    expect(calls.some((c) => c.startsWith('rewrite'))).toBe(true);
  });
  it('offers to make a lesson when nothing fits, and filters', async () => {
    const e = new SearchEngine({ home: '', read: async () => null, write: async () => {} }, { ...fakeDeps([]), decide: async (_i, qs) => ({ answers: Object.fromEntries(Object.keys(qs).map((k) => [k, { type: 'score', score: 0, probabilities: [], confidence: 1 }])) as any, via: 'decisions', ms: 1, inTokens: 1, usd: 0 }) }, { pollMs: 0 });
    e.use(index());
    const r = await e.search({ q: 'quantum chromodynamics' });
    expect(r.canMake).toBe(true);
    expect(r.hits.length).toBe(0);
    const g = await new SearchEngine({ home: '', read: async () => null, write: async () => {} }, fakeDeps([]), { pollMs: 0 });
    g.use(index());
    const only = await g.search({ q: 'circuit', type: 'figure' });
    expect(only.hits.every((h) => h.type === 'figure')).toBe(true);
    expect((await g.search({ q: 'rd sharma 10' })).hits.some((h) => h.url === '/books/rd-sharma-10')).toBe(true);
  });
  it('lists the gallery with the best simulations first, and one figure with related ones', () => {
    const e = new SearchEngine({ home: '', read: async () => null, write: async () => {} }, fakeDeps([]), { pollMs: 0 });
    e.use(index());
    const g = e.figures({}, 0, 2);
    expect(g.items.length).toBe(2); expect(g.items[0]!.simScore).toBe(4); expect(g.total).toBe(3); expect(g.next).toBe(2);
    expect(e.figures({ kind: 'map' }, 0, 10).items.map((x) => x.id)).toEqual(['fees1-03-002-f1']);
    expect(e.figures({ classLevel: 6 }, 0, 10).total).toBe(1);
    const one = e.figure('jesc1-11-012-f1')!;
    expect(one.figure.aliveUrl).toBe('/books/jesc1/11/12?alive=1');
    expect(one.figure.credit).toBe('© NCERT');
    expect(one.related[0]!.id).toBe('jesc1-11-005-f2');
    expect(e.figure('nope')).toBeNull();
  });
});

describe('lessons made after the index was built', () => {
  const les = (ix: SearchIndex, docId: string) => (ix.docs[ix.byId.get(docId)!] as { les?: string }).les;

  it('are told to the index: the page and its figures know their lesson, and a lesson that is gone is forgotten', () => {
    const ix = index();
    expect(les(ix, 'jesc1-11-005')).toBeUndefined();
    expect(ix.setLessons(new Map([['jesc1-11-005', 'L1'], ['fees1-03-002', 'L2']]))).toBe(1); // one page document has a lesson
    expect(les(ix, 'jesc1-11-005')).toBe('L1');
    expect(les(ix, 'jesc1-11-005-f2')).toBe('L1');
    expect(les(ix, 'fees1-03-002-f1')).toBe('L2');
    expect(les(ix, 'jesc1-11-012-f1')).toBeUndefined();
    ix.setLessons(new Map([['fees1-03-002', 'L3']]));
    expect(les(ix, 'jesc1-11-005')).toBeUndefined();
    expect(les(ix, 'jesc1-11-005-f2')).toBeUndefined();
    expect(les(ix, 'fees1-03-002-f1')).toBe('L3');
  });

  it('reach a search result: the figure links straight to its lesson', async () => {
    const e = new SearchEngine({ home: '', read: async () => null, write: async () => {} }, { ...fakeDeps([]), lessons: async () => new Map([['fees1-03-002', 'L9']]) }, { pollMs: 0 });
    e.use(index());
    expect(await e.refreshLessons()).toBe(0); // the wind figure's page has no page document in this small index
    const r = await e.search({ q: 'wind', rank: false });
    const hit = r.hits.find((h) => h.id === 'fees1-03-002-f1')!;
    expect(hit.lessonId).toBe('L9');
    expect(hit.aliveUrl).toContain('L9');
  });

  it('leave the index as it is when the list cannot be read', async () => {
    const e = new SearchEngine({ home: '', read: async () => null, write: async () => {} }, { ...fakeDeps([]), lessons: async () => { throw new Error('the store is away'); } }, { pollMs: 0 });
    const ix = index();
    ix.setLessons(new Map([['jesc1-11-005', 'L1']]));
    e.use(ix);
    expect(await e.refreshLessons()).toBeNull();
    expect(les(ix, 'jesc1-11-005')).toBe('L1');
  });
});

describe('the index files', () => {
  it('writes a version, checks it when read, and the engine picks up a newer one', async () => {
    const store = new Map<string, Buffer>();
    const files: IndexFiles = { home: 'mem', read: async (r) => store.get(r) ?? null, write: async (r, b) => { store.set(r, Buffer.isBuffer(b) ? b : Buffer.from(b)); } };
    const m = meta();
    await writeIndex(files, m.meta, m.vectors, { docs: docs.length });
    const p = (await readPointer(files))!;
    expect(p.version).toBe('vtest');
    const back = await readIndex(files, p);
    expect(back.meta.docs.length).toBe(docs.length);
    const e = new SearchEngine(files, fakeDeps([]), { pollMs: 0 });
    await e.ready();
    expect(e.pointer?.version).toBe('vtest');
    await writeIndex(files, { ...m.meta, version: 'vtest2' }, m.vectors, {});
    await (e as any).refresh();
    expect(e.pointer?.version).toBe('vtest2');
    // a damaged version is refused and the one in memory stays
    const bad = Buffer.from(store.get('vtest2/vectors.bin')!); bad[0] = (bad[0]! + 1) % 127;
    store.set('vtest2/vectors.bin', bad);
    await writeIndex(files, { ...m.meta, version: 'vtest3' }, m.vectors, {});
    store.set('vtest3/vectors.bin', bad);
    await (e as any).refresh();
    expect(e.pointer?.version).toBe('vtest2');
  });
});

describe('listed-only books in an index built while they were on', () => {
  // an index with RD Sharma's chapter, a concept named only by its topics, and Ohm's law taught in both books
  function withListed() {
    const m = meta();
    const extra: IxDoc[] = [
      { t: 'concept', id: 'c-quadratic-equation', title: 'Quadratic equations', key: 'quadratic equation', occ: [['rd-sharma-10', 1, 0]], n: 1, figs: 0 },
      { t: 'chapter', id: 'rd-sharma-10-01', title: 'Quadratic Equations', b: 'rd-sharma-10', ch: 1, tags: ['quadratic equation', 'ohm law'], pages: 0 },
    ];
    const docs2 = [...m.meta.docs.map((d) => (d.id === 'c-ohm-law' ? { ...d, occ: [...(d as any).occ, ['rd-sharma-10', 1, 0]] } : d)), ...extra] as IxDoc[];
    const vs = docs2.map((d) => vecOf[d.id] ?? unit(0, 0, 0, 0, 1, 0.1));
    const { data, scale } = quantize(vs, D);
    return { meta: { ...m.meta, scale, docs: docs2, rowDoc: docs2.map((_, i) => i), rowKind: docs2.map((d) => (d.t === 'concept' ? 1 : 0)), paths: { ...m.meta.paths, 'rd-sharma-10-01': ['quadratic equation', 'ohm law'] } }, vectors: data };
  }

  it('takes out the books, their chapters and the concepts only they name, keeping the rows in step', () => {
    const before = withListed();
    const { meta: m, vectors, removed } = withoutListed(before.meta, before.vectors);
    expect(removed).toBe(3);
    expect(m.books.map((b) => b.id)).toEqual(['jesc1', 'fees1']);
    expect(m.docs.some((d) => d.id.startsWith('rd-sharma') || d.id === 'c-quadratic-equation')).toBe(false);
    expect((m.docs.find((d) => d.id === 'c-ohm-law') as any).occ).toEqual([['jesc1', 11, 5]]);
    expect(Object.keys(m.paths)).toEqual(['jesc1-11']);
    expect(vectors.length).toBe(m.rowDoc.length * m.dims);
    // every kept row is the same vector it was before
    m.rowDoc.forEach((doc, r) => {
      const was = before.meta.docs.findIndex((d) => d.id === m.docs[doc]!.id);
      expect([...vectors.subarray(r * D, (r + 1) * D)]).toEqual([...before.vectors.subarray(was * D, (was + 1) * D)]);
    });
    // an index without listed books comes back as it was
    const plain = meta(), hosted = { ...plain.meta, books: plain.meta.books.filter((b) => b.source !== 'catalogue') };
    expect(withoutListed(hosted, plain.vectors).meta).toBe(hosted);
  });

  it('the engine leaves them out when it loads the index, unless the switch is on', async () => {
    const store = new Map<string, Buffer>();
    const files: IndexFiles = { home: 'mem', read: async (r) => store.get(r) ?? null, write: async (r, b) => { store.set(r, Buffer.isBuffer(b) ? b : Buffer.from(b)); } };
    const m = withListed();
    await writeIndex(files, m.meta, m.vectors, {});
    const off = new SearchEngine(files, fakeDeps([]), { pollMs: 0, listed: false });
    await off.ready();
    const quad = await off.search({ q: 'quadratic equations' });
    expect(quad.hits.some((h) => h.bookId === 'rd-sharma-10' || h.id.startsWith('rd-sharma'))).toBe(false);
    const rd = await off.search({ q: 'RD Sharma class 10' });
    expect(rd.hits.some((h) => h.bookId === 'rd-sharma-10')).toBe(false);
    expect(off.suggest('quadr').length).toBe(0);
    expect(off.suggest('rd sharma').some((x) => x.url?.includes('rd-sharma'))).toBe(false);
    const on = new SearchEngine(files, fakeDeps([]), { pollMs: 0, listed: true });
    await on.ready();
    expect(on.suggest('quadr').some((x) => x.text === 'Quadratic equations')).toBe(true);
  });
});
