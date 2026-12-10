// The search engine's API. Public and read-only.
//
//   GET /api/search?q=&class=&subject=&type=&kind=      results: best match, groups, learn next, did you mean
//   GET /api/search/suggest?q=                          { suggestions } while the reader types; no model call
//   GET /api/search/status                              which index version is live
//   GET /api/figures?kind=&class=&subject=&offset=&limit=   the gallery of diagrams, graphs and charts
//   GET /api/figures/:id                                one figure with the figures most like it
//
// Types are in packages/scene/src/library.ts; the richer fields are in engine.ts and hits.ts.
import type { Context, Hono } from 'hono';
import type { LibDepartment, LibFigureKind, LibSubject } from '@living-book/scene';
import { decide } from '../decide.js';
import { embedText } from '../embed.js';
import { generateJson } from '../gemini.js';
import { SearchEngine } from './engine.js';
import { DEPARTMENTS, KINDS, SUBJECTS, TYPES } from './memory.js';
import { indexFiles } from './ixhome.js';
import type { IxType } from './ixfile.js';
import { addLessons } from './lessons.js';
import { pageLessons } from '../library/routes.js';
import { store } from '../store.js';

/** A short English search phrase for a query typed in Hindi or Hinglish, by the quickest model. */
export async function rewriteQuery(text: string): Promise<string> {
  const r = await generateJson<{ english: string }>({
    model: 'quick', label: 'search-rewrite', thinking: 'minimal', temperature: 0, maxTokens: 40,
    system: 'An engineering student typed a search for their engineering textbooks (possibly in Hindi, Hinglish or English). Write it as a short English technical search phrase with the textbook terms (for example "tcp handshake kya hai" -> "TCP three-way handshake"). JSON only.',
    parts: [{ text }], schema: { type: 'object', properties: { english: { type: 'string' } }, required: ['english'] },
  });
  return String(r.json?.english ?? '').trim().slice(0, 120);
}

export const engine = new SearchEngine(indexFiles(), {
  embed: (text) => embedText(text, { label: 'search-query' }),
  decide: (input, questions, opts) => decide(input, questions, opts),
  rewrite: rewriteQuery,
  lessons: async () => new Map((await store.listReadyLibLessons()).map((d) => [d.pageId, d.lessonId])),
});

/** Hits and figures whose page already has its lesson link straight to it. */
const lessonsOf = (bookId: string) => pageLessons.ofBook(bookId);

const num = (s: string | undefined, lo: number, hi: number) => { const n = Number(s); return Number.isInteger(n) && n >= lo && n <= hi ? n : undefined; };
const oneOf = <T extends string>(s: string | undefined, xs: readonly T[]) => (s && (xs as readonly string[]).includes(s) ? (s as T) : undefined);

export function mountSearch(app: Hono) {
  void engine.start();

  app.get('/api/search', async (c: Context) => {
    const q = (c.req.query('q') ?? '').slice(0, 200);
    const r = await engine.search({
      q, classLevel: num(c.req.query('class'), 1, 12), department: oneOf<LibDepartment>(c.req.query('dept'), DEPARTMENTS), subject: oneOf<LibSubject>(c.req.query('subject'), SUBJECTS),
      type: oneOf<IxType>(c.req.query('type'), TYPES), kind: oneOf<LibFigureKind>(c.req.query('kind'), KINDS), rank: c.req.query('rank') !== '0',
    });
    if (!engine.ix) return c.json({ ...r, error: 'The search is getting ready. Try again in a minute.', code: 'not-ready' }, 503);
    const [hits, ...groups] = await Promise.all([addLessons(r.hits, lessonsOf), ...Object.values(r.groups).map((g) => addLessons(g ?? [], lessonsOf))]);
    return c.json({ ...r, hits, groups: Object.fromEntries(Object.keys(r.groups).map((k, i) => [k, groups[i]])) }, 200, { 'Cache-Control': 'public, max-age=300' });
  });

  app.get('/api/search/suggest', async (c: Context) => {
    await engine.ready();
    const t0 = performance.now();
    const suggestions = engine.suggest((c.req.query('q') ?? '').slice(0, 120));
    return c.json({ suggestions, ms: Math.round((performance.now() - t0) * 10) / 10 }, 200, { 'Cache-Control': 'public, max-age=600' });
  });

  app.get('/api/search/status', (c: Context) => c.json(engine.status()));

  app.get('/api/figures', async (c: Context) => {
    await engine.ready();
    const limit = num(c.req.query('limit'), 1, 60) ?? 24;
    const offset = num(c.req.query('offset'), 0, 1_000_000) ?? 0;
    const r = engine.figures({ kind: oneOf<LibFigureKind>(c.req.query('kind'), KINDS), classLevel: num(c.req.query('class'), 1, 12), department: oneOf<LibDepartment>(c.req.query('dept'), DEPARTMENTS), subject: oneOf<LibSubject>(c.req.query('subject'), SUBJECTS) }, offset, limit);
    return c.json({ ...r, items: await addLessons(r.items, lessonsOf) }, 200, { 'Cache-Control': 'public, max-age=300' });
  });

  app.get('/api/figures/:id', async (c: Context) => {
    await engine.ready();
    const r = engine.figure(c.req.param('id') ?? '');
    if (!r) return c.json({ error: 'There is no such figure.', code: 'not-found' }, 404);
    const [[figure], related] = await Promise.all([addLessons([r.figure], lessonsOf), addLessons(r.related, lessonsOf)]);
    return c.json({ figure, related }, 200, { 'Cache-Control': 'public, max-age=300' });
  });
}
