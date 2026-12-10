// Timings that the search design rests on, measured from this machine: one query embedding (the slow step), the
// same through the API key, one Decisions call that scores N candidates, and a rewrite by the quick model.
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=<main>/apps/server/.env.local SPEND_LEDGER=<ledger> SPEND_WHO=search \
//     pnpm exec tsx scripts/search/probe.mts
import { config } from '../../src/config.js';
import { decide, type Question } from '../../src/decide.js';
import { embedText, dot, normalize, EMBED_DIMS } from '../../src/embed.js';
import { clients, generateJson } from '../../src/gemini.js';
import { recordSpend, spentUsd, assertBudget } from '../../src/spend.js';

assertBudget(30, 'search');
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]!; };
const line = (name: string, xs: number[]) => console.log(`${name.padEnd(46)} n=${xs.length} min ${Math.min(...xs)} p50 ${pct(xs, 0.5)} p90 ${pct(xs, 0.9)} max ${Math.max(...xs)} ms`);
const timed = async <T>(fn: () => Promise<T>): Promise<[T, number]> => { const t0 = Date.now(); const r = await fn(); return [r, Date.now() - t0]; };

const queries = ['wind diagram', 'labelled diagram of heart', 'ohm law circuit', 'distance time graph', 'hawa ka diagram', 'dil ka chitra', 'प्रकाश का अपवर्तन', 'pythagoras proof picture', 'why does a pendulum swing', 'refraction through glass slab', 'photosynthesis', 'resistors in series'];

// 1. one embedding at a time, then eight at once
await embedText('warm up', { label: 'probe' });
const seq: number[] = [];
const vecs: Float32Array[] = [];
for (const q of queries) { const [v, ms] = await timed(() => embedText(q, { label: 'probe' })); seq.push(ms); vecs.push(v); }
line('embed (Vertex), one at a time', seq);
const par = await Promise.all(queries.slice(0, 8).map((q) => timed(() => embedText(`${q} `, { label: 'probe' }))));
line('embed (Vertex), eight at once', par.map((p) => p[1]));
console.log(`  wind diagram ~ hawa ka diagram ${dot(vecs[0]!, vecs[4]!).toFixed(3)}; heart ~ dil ka chitra ${dot(vecs[1]!, vecs[5]!).toFixed(3)}; wind ~ ohm ${dot(vecs[0]!, vecs[2]!).toFixed(3)}`);

// 2. the same model through the API key, if it is offered there
const { keyAi } = await clients();
if (keyAi) {
  const viaKey: number[] = [];
  try {
    for (const q of queries.slice(0, 6)) {
      const [r, ms] = await timed(() => keyAi.models.embedContent({ model: config.embedModel, contents: [{ role: 'user', parts: [{ text: q }] }] as any, config: { outputDimensionality: EMBED_DIMS } as any }));
      const v = normalize((r as any).embeddings?.[0]?.values ?? []);
      recordSpend({ purpose: 'probe', model: config.embedModel, inTokens: Math.ceil(q.length / 4), outTokens: 0, usd: (q.length / 4) * 0.2 / 1e6 });
      viaKey.push(ms);
      if (q === queries[0]) console.log(`  same vector as Vertex? cosine ${dot(v, vecs[0]!).toFixed(4)}`);
    }
    line('embed (API key), one at a time', viaKey);
  } catch (e: any) { console.log(`embed (API key): not available (${String(e?.message || e).slice(0, 140)})`); }
}

// 3. one Decisions call scoring N candidates
const levels = ['Not related.', 'Same subject, another topic.', 'A related topic.', 'About this topic.', 'Exactly what was asked for.'];
const titles = ['Sea breeze and land breeze', 'Wind patterns of the Earth', 'The human heart', 'Ohm\'s law circuit', 'Distance-time graph of a car', 'Refraction through a glass slab', 'Pythagoras theorem proof', 'Photosynthesis in a leaf', 'Resistors in series', 'A simple pendulum', 'Water cycle', 'Structure of an atom'];
for (const n of [8, 16, 24, 40]) {
  const ms: number[] = [];
  let via = '';
  for (let rep = 0; rep < 4; rep++) {
    const qs: Record<string, Question> = {};
    for (let i = 0; i < n; i++) qs[`c${i}`] = { type: 'score', ask: `How well does this answer the search? Diagram: "${titles[i % titles.length]}" (variant ${i}), Science, class ${6 + (i % 5)}.`, levels };
    const [r, t] = await timed(() => decide(`A student searches a library of school textbooks for: "${queries[rep]}"`, qs, { label: 'probe' }));
    ms.push(t); via = r.via;
    if (rep === 0 && n === 16) console.log(`  scores for "${queries[0]}": ${Object.values(r.answers).slice(0, 12).map((a: any) => a.score.toFixed(1)).join(' ')}`);
  }
  line(`decide, ${n} candidates (${via})`, ms);
}

// 4. a rewrite by the quick model
const rw: number[] = [];
for (const q of ['hawa ka diagram', 'dil ka chitra', 'प्रकाश का अपवर्तन', 'paudhe khana kaise banate hain']) {
  const [r, ms] = await timed(() => generateJson<{ english: string }>({ model: 'quick', label: 'probe', thinking: 'minimal', temperature: 0, maxTokens: 60,
    system: 'A student in India typed a search in Hindi, Hinglish or English. Write it as a short English search phrase. JSON only.',
    parts: [{ text: q }], schema: { type: 'object', properties: { english: { type: 'string' } }, required: ['english'] } }));
  rw.push(ms);
  console.log(`  ${q} -> ${r.json.english} (first word ${r.usage.ttfbMs} ms)`);
}
line('rewrite (quick model)', rw);
console.log(`search spend so far: $${spentUsd('search').toFixed(4)}`);
