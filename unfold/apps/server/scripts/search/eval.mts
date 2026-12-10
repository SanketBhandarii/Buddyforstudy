// Evaluates the search on the labelled queries in eval-queries.json against the live index version: recall@5 and MRR
// before ranking (the cheap order of names and vectors) and after (one Decisions call), latency percentiles, and how
// figures are best embedded (their words, their picture, or both).
//
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=<main>/apps/server/.env.local LIBRARY_DIR=<main>/data/library \
//     SPEND_LEDGER=<main>/data/spend/ledger.jsonl SPEND_WHO=search pnpm exec tsx scripts/search/eval.mts [--only hinglish] [--show] [--lessons]
//
// --lessons (with STORE=cloud) tells the index which pages have their lesson, as the live site does, so the small
// preference for such pages is part of what is measured.
//
// Latency is measured on the ranked pass, which runs first, so every query pays for its own embedding as a new query
// on a warm server would. The pass without ranking reuses those vectors (its time is not reported).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide } from '../../src/decide.js';
import { embedText } from '../../src/embed.js';
import { assertBudget, spentUsd } from '../../src/spend.js';
import { SearchEngine, type EngineDeps, type RichResponse } from '../../src/search/engine.js';
import { conceptKey } from '../../src/search/builddocs.js';
import { indexFiles } from '../../src/search/ixhome.js';
import { ROW } from '../../src/search/ixfile.js';
import { rewriteQuery } from '../../src/search/routes.js';

assertBudget(30, 'search');
const here = path.dirname(fileURLToPath(import.meta.url));
type Q = { q: string; cat: string; want: string[] };
const all: Q[] = JSON.parse(fs.readFileSync(path.join(here, 'eval-queries.json'), 'utf8')).queries;
const argv = process.argv.slice(2);
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : '';
const show = argv.includes('--show');
const queries = all.filter((q) => !only || q.cat === only);

// the same model answers for every pass: the first call is timed, later ones reuse it
const embeds = new Map<string, Promise<Float32Array>>(), rewrites = new Map<string, Promise<string>>();
const deps: EngineDeps = {
  embed: (t) => { let p = embeds.get(t); if (!p) embeds.set(t, (p = embedText(t, { label: 'search-eval' }))); return p; },
  decide: (i, qs, o) => decide(i, qs, { ...o, label: 'search-eval-rank' }),
  rewrite: (t) => { let p = rewrites.get(t); if (!p) rewrites.set(t, (p = rewriteQuery(t))); return p; },
};
const engine = new SearchEngine(indexFiles(), deps, { pollMs: 0 });
const ix = await engine.ready();
if (!ix) throw new Error(`no index: ${engine.error}`);
console.log(`index ${engine.pointer?.version}: ${ix.docs.length} documents, ${ix.rows} rows`);
if (process.argv.includes('--lessons')) {
  const { store } = await import('../../src/store.js');
  const lessons = new Map((await store.listReadyLibLessons()).map((d) => [d.pageId, d.lessonId] as const));
  console.log(`lessons: ${lessons.size} pages have one, ${ix.setLessons(lessons)} of them are page documents of this index`);
}

const resolve = (w: string) => (w.startsWith('concept:') ? `c-${conceptKey(w.slice(8)).replace(/ /g, '-')}` : w);
const usable = queries.map((q) => ({ ...q, ids: new Set(q.want.map(resolve).filter((id) => ix.byId.has(id))) }));
const skipped = usable.filter((q) => !q.ids.size);
const live = usable.filter((q) => q.ids.size);
if (skipped.length) console.log(`skipped ${skipped.length} queries whose documents are not in this index: ${skipped.map((q) => `"${q.q}"`).join(', ')}`);

const rankOf = (r: RichResponse, ids: Set<string>) => { const i = r.hits.findIndex((h) => ids.has(h.id)); return i < 0 ? Infinity : i + 1; };
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : 0; };
type Row = { q: Q & { ids: Set<string> }; ranked: number; cheap: number; ms: number; how: RichResponse['how']; top: string[] };

// warm the connections the way a running server is warm
await engine.search({ q: 'warm up the line', rank: true });
const rows: Row[] = [];
for (const q of live) {
  const r = await engine.search({ q: q.q, rank: true });
  const c = await engine.search({ q: q.q, rank: false });
  rows.push({ q, ranked: rankOf(r, q.ids), cheap: rankOf(c, q.ids), ms: r.ms, how: r.how, top: r.hits.slice(0, 5).map((h) => `${h.type}:${h.id}`) });
  if (show || rankOf(r, q.ids) > 5) console.log(`${rankOf(r, q.ids) > 5 ? 'MISS' : 'ok  '} [${q.cat}] "${q.q}" ranked@${rankOf(r, q.ids)} cheap@${rankOf(c, q.ids)} ${r.ms}ms vec=${r.how.vector}${r.how.rewrite ? ` rw="${r.how.rewrite}"` : ''} top: ${r.hits.slice(0, 4).map((h) => h.id).join(', ')}`);
}

const summary = (label: string, xs: Row[]) => {
  if (!xs.length) return;
  const rec = (k: 'ranked' | 'cheap') => xs.filter((r) => r[k] <= 5).length / xs.length;
  const mrr = (k: 'ranked' | 'cheap') => xs.reduce((s, r) => s + (r[k] <= 10 ? 1 / r[k] : 0), 0) / xs.length;
  const ms = xs.map((r) => r.ms);
  console.log(`${label.padEnd(10)} n=${String(xs.length).padStart(2)}  recall@5 ${rec('cheap').toFixed(2)} -> ${rec('ranked').toFixed(2)}   MRR ${mrr('cheap').toFixed(2)} -> ${mrr('ranked').toFixed(2)}   latency p50 ${pct(ms, 0.5)} p95 ${pct(ms, 0.95)} max ${Math.max(...ms)} ms`);
};
console.log('\n            before -> after ranking');
summary('all', rows);
for (const cat of [...new Set(rows.map((r) => r.q.cat))]) summary(cat, rows.filter((r) => r.q.cat === cat));
const by = (v: string) => rows.filter((r) => r.how.vector === v).map((r) => r.ms);
console.log(`\nquery vector: known ${by('known').length} (p50 ${pct(by('known'), 0.5)} ms), model ${by('model').length} (p50 ${pct(by('model'), 0.5)} ms); embed p50 ${pct(rows.flatMap((r) => (r.how.embedMs ? [r.how.embedMs] : [])), 0.5)} ms; ranking p50 ${pct(rows.flatMap((r) => (r.how.rankMs ? [r.how.rankMs] : [])), 0.5)} ms, ranked ${rows.filter((r) => r.how.ranked).length}/${rows.length}`);

// how figures are best embedded: the figures closest to the query vector, with only one kind of row for figures
const diagramRows = rows.filter((r) => r.q.cat === 'diagram' || [...r.q.ids].some((id) => /-f\d+$/.test(id)));
const figWant = (r: Row) => new Set([...r.q.ids].filter((id) => /-f\d+$/.test(id)));
const figureModes: [string, number[]][] = [['words and picture', []], ['words only', [ROW.image]], ['picture only', [ROW.gist]]];
const lines: string[] = [];
for (const [label, skip] of figureModes) {
  let hit = 0, n = 0, rr = 0;
  for (const r of diagramRows) {
    const want = figWant(r);
    const p = embeds.get(r.q.q);
    if (!want.size || !p) continue;
    const v = await p;
    const top = ix.nearest(v, 10, { type: 'figure' }, skip);
    const at = top.findIndex((s) => want.has(ix.docs[s.doc]!.id));
    n++; if (at >= 0 && at < 5) hit++; if (at >= 0) rr += 1 / (at + 1);
  }
  lines.push(`  ${label.padEnd(18)} recall@5 ${(hit / Math.max(1, n)).toFixed(2)}  MRR ${(rr / Math.max(1, n)).toFixed(2)}  (n=${n}, vectors alone)`);
}
console.log(`\nfigures, nearest by vector only:\n${lines.join('\n')}`);
console.log(`\nsearch has spent $${spentUsd('search').toFixed(3)}`);
