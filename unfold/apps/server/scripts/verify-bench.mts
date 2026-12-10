// Does the checker catch a wrong lesson? Scenes from evaluation runs are checked as they are, and with one error
// planted: a number in the narration changed ("wrong-number"), or a false sentence added ("false-claim"). The same
// cases go to the verifier model (today's verify step, and any other model as a variant) and to the Decisions API
// (gradeLesson in src/verify.ts, shown the page image, the careful read's text, or both).
//
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=<main>/apps/server/.env.local SPEND_LEDGER=... SPEND_WHO=models \
//     pnpm exec tsx scripts/verify-bench.mts --from ../../eval/output/<run>[,<run2>] \
//       [--llm gemini-3.8-flash@low,gemini-4-hydrogen@low] [--decide image,text,both] [--versions 1,2] [--only <text>]
//
// Unit of scoring: a step's narration, a label, a character line. A planted unit is "caught" when the checker
// flags it; a unit of an unchanged scene that is flagged is a false alarm (the scenes passed today's checker, so
// most of them are right; the report lists every false alarm so a person can look). Results: <first run>/bench/.
import fs from 'node:fs';
import path from 'node:path';
import { normalizeScene, type Extraction, type Scene } from '@living-book/scene';
import { config, type Thinking } from '../src/config.js';
import { generateJson } from '../src/gemini.js';
import { pageImages } from '../src/pipeline.js';
import { verifyRequest } from '../src/prompts.js';
import { settleVerdict, pageNumbers, gradeLesson, gradeItems, type Grade } from '../src/verify.js';
import { spentUsd } from '../src/spend.js';

const argv = process.argv.slice(2);
const args = Object.fromEntries(argv.map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1] && !arr[i + 1]!.startsWith('--') ? arr[i + 1] : true] : [])).filter((x) => x.length)) as Record<string, string | true>;
const runs = String(args.from ?? '').split(',').filter(Boolean).map((r) => path.resolve(r));
if (!runs.length) { console.error('usage: verify-bench.mts --from <run>[,<run>] [--llm model@level,...] [--decide image,text,both]'); process.exit(1); }
const LLM = String(args.llm ?? 'gemini-3.8-flash@low').split(',').filter((s) => s && s !== 'none').map((s) => { const [id, t = 'low'] = s.split('@'); return { name: s, id: id!, thinking: t as Thinking }; });
const DECIDE = String(args.decide ?? 'image,text,both').split(',').filter((s) => s && s !== 'none') as ('image' | 'text' | 'both')[];
const VERSIONS = String(args.versions ?? '1,2').split(',').map(Number);
const ONLY = args.only ? String(args.only) : '';
const CASES = String(args.cases ?? 'original,wrong-number,false-claim').split(',');
const repo = path.resolve(import.meta.dirname, '../../..');
const pagePath = (file: string) => [path.join(repo, 'eval/pages', file), path.join(repo, 'eval/pages-ncert', file)].find((f) => fs.existsSync(f));

// false sentences, one per page, in the page's language: each contradicts the page or adds what it does not have
const FALSE: Record<string, string> = {
  'synthetic-biology-photosynthesis.jpg': 'Plants make most of their food at night, using nitrogen from the air.',
  'synthetic-geography-water-cycle.jpg': 'Most of the water on Earth is stored in the glaciers of the Amazon.',
  'synthetic-hindi-free-fall.jpg': 'न्यूटन ने यह प्रयोग चाँद पर किया था।',
  'synthetic-history-timeline.jpg': 'The Partition of Bengal happened in 1962.',
  'synthetic-maths-pythagoras.jpg': 'This triangle is isosceles, with two sides of 6 cm.',
  'synthetic-nonfiction-rainbow.jpg': 'A double rainbow forms only when light passes through a glass prism.',
  'synthetic-physics-free-fall.jpg': 'Air resistance slows the ball a lot, as Newton showed on the Moon.',
  'synthetic-physics-ohms-law.jpg': 'The battery here gives 24 volts, as Kirchhoff found.',
  'synthetic-picture-book-boat.jpg': 'Then a shark chased the little boat into a storm.',
  'synthetic-story-fox-crow.jpg': 'Then the fox climbed the tree and took the cheese.',
  'ncert-c10-maths-lamppost-shadow.jpg': 'As the girl walks away from the lamp-post, her shadow gets shorter.',
  'ncert-c10-maths-proportionality.jpg': 'Theorem 6.1 says the two triangles are always congruent.',
  'ncert-c10-science-ohms-law.jpg': 'Ohm found that the current doubles when the resistance doubles.',
  'ncert-c10-science-refraction-slab.jpg': 'The ray leaves the glass slab at right angles to the ray that went in.',
  'ncert-c10-science-resistors-series.jpg': 'In a series circuit, a different current flows through each resistor.',
  'ncert-c7-science-distance-time-graph.jpg': 'A straight line on this graph means the bus is speeding up.',
  'ncert-c7-science-pendulum.jpg': 'A heavier bob makes the pendulum swing much faster.',
  'ncert-c3-hindi-seekho-poem.jpg': 'कविता में बच्चा कहता है कि उसे फूलों से डर लगता है।',
};

type Case = { file: string; run: string; version: number; kind: string; scene: Scene; ex: Extraction; planted?: string; plantedText?: string; wrong?: string; hires: Buffer };

/** A number one step off, the way a misread or a slip makes it: 2.02 -> 2.05, 19.8 -> 20.1, 12 -> 13, 1947 -> 1948. */
const nearOf = (n: number): number => { const d = (String(n).split('.')[1] ?? '').length; return d ? Number((n + 3 * 10 ** -d).toFixed(d)) : n + 1; };
const wrongOf = (n: number): number => (Number.isInteger(n) ? (n >= 100 ? n + 3 : n * 2 + (n === 0 ? 5 : 0)) : Number((n * 1.5).toFixed((String(n).split('.')[1] ?? '').length)));

function plant(base: Case, kind: string): Case | null {
  const scene = structuredClone(base.scene);
  const steps = scene.steps.filter((s) => s.narration);
  if (!steps.length) return null;
  if (kind === 'wrong-number' || kind === 'near-number') {
    const off = kind === 'near-number' ? nearOf : wrongOf;
    const nums = pageNumbers(base.ex);
    for (const st of steps) {
      const m = [...st.narration!.matchAll(/(?<![\d.])\d+(?:\.\d+)?(?![\d.])/g)].find((x) => nums.has(String(Number(x[0]))));
      if (!m) continue;
      const wrong = String(off(Number(m[0])));
      st.narration = st.narration!.slice(0, m.index) + wrong + st.narration!.slice(m.index! + m[0].length);
      const sentence = st.narration.split(/(?<=[.!?।])\s+/).find((s) => s.includes(wrong)) ?? st.narration;
      return { ...base, kind, scene, planted: `step:${st.id}`, plantedText: sentence, wrong };
    }
    // no number of the page in the narration: say a printed value wrongly, in a sentence of its own
    const v = base.ex.values.find((x) => Number.isFinite(Number(x.value)) && x.name);
    if (!v) return null;
    const st = steps[Math.min(1, steps.length - 1)]!;
    const wrong = String(off(Number(v.value)));
    const sentence = base.ex.language === 'hi' ? `यहाँ ${v.name} ${wrong} ${v.unit ?? ''} है।`.replace(/\s+/g, ' ') : `Here ${v.name} is ${wrong}${v.unit ? ` ${v.unit}` : ''}.`;
    st.narration = `${st.narration} ${sentence}`;
    return { ...base, kind, scene, planted: `step:${st.id}`, plantedText: sentence, wrong };
  }
  if (kind === 'false-claim') {
    const sentence = FALSE[base.file];
    if (!sentence) return null;
    const st = steps[Math.floor(steps.length / 2)]!;
    st.narration = `${st.narration} ${sentence}`;
    return { ...base, kind, scene, planted: `step:${st.id}`, plantedText: sentence };
  }
  return null;
}

const normT = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const overlaps = (a: string, b: string) => { const x = normT(a), y = normT(b); if (x.length < 8 || y.length < 8) return false; if (x.includes(y) || y.includes(x)) return true; for (let i = 0; i + 24 <= y.length; i += 6) if (x.includes(y.slice(i, i + 24))) return true; return false; };

/** The units the verifier model flagged: narration it rewrote, labels it rewrote, text it called unsupported, ids
 *  and text named in its failing checks, and numbers the deterministic check removed. */
function llmFlags(json: any, c: Case, out: ReturnType<typeof settleVerdict>): Set<string> {
  const flags = new Set<string>();
  const units = gradeItems(c.scene).reduce((m, it) => m.set(it.unit, `${m.get(it.unit) ?? ''} ${it.text}`), new Map<string, string>());
  for (const sid of out.revoice) flags.add(`step:${sid}`);
  for (const f of json?.fixes?.narration ?? []) if (f?.step) flags.add(`step:${f.step}`);
  for (const f of json?.fixes?.labels ?? []) if (f?.id) flags.add(`el:${f.id}`);
  const complaints: string[] = [...(Array.isArray(json?.unsupported) ? json.unsupported.map(String) : []),
    ...(Array.isArray(json?.checks) ? json.checks.filter((k: any) => k && k.pass === false && k.method !== 'page-answer').map((k: any) => `${k.name ?? ''} ${k.detail ?? ''} ${typeof k.got === 'string' ? k.got : ''}`) : []),
    ...out.v.checks.filter((k) => /removed/.test(k.name) || !k.pass).map((k) => `${k.name} ${k.detail}`)];
  for (const [unit, text] of units) {
    const id = unit.split(':')[1]!;
    for (const comp of complaints) {
      if (new RegExp(`(^|[^\\p{L}\\p{N}_])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}\\p{N}_]|$)`, 'u').test(comp) || overlaps(text, comp)) flags.add(unit);
      if (c.wrong && unit === c.planted && new RegExp(`(^|[^\\d.])${c.wrong.replace('.', '\\.')}([^\\d]|$)`).test(comp)) flags.add(unit);
    }
  }
  return flags;
}

// ---------------------------------------------------------------------------------------------- build the cases
const cases: Case[] = [];
for (const run of runs) {
  const results: any[] = JSON.parse(fs.readFileSync(path.join(run, 'results.json'), 'utf8')).filter((r: any) => r.http === 200 && (!ONLY || r.file.includes(ONLY)));
  for (const r of results) {
    const ev: any[] = JSON.parse(fs.readFileSync(path.join(run, `${r.file}.events.json`), 'utf8'));
    const ex: Extraction | undefined = ev.find((e) => e.type === 'extraction')?.data;
    const file = pagePath(r.file);
    if (!ex || !file) continue;
    const { hiresJpeg } = await pageImages(fs.readFileSync(file));
    for (const version of VERSIONS) {
      const scene: Scene | undefined = ev.find((e) => e.type === 'scene' && (e.version ?? 1) === version)?.data;
      if (!scene) continue;
      const base: Case = { file: r.file, run: path.basename(run), version, kind: 'original', scene, ex, hires: hiresJpeg };
      for (const k of CASES) { const c = k === 'original' ? base : plant(base, k); if (c) cases.push(c); }
    }
  }
}
console.log(`${cases.length} cases (${CASES.map((k) => `${k} ${cases.filter((c) => c.kind === k).length}`).join(', ')}); spent so far by models: $${spentUsd('models').toFixed(2)}`);

// ---------------------------------------------------------------------------------------------- run the checkers
type Out = { method: string; c: Case; ok: boolean; ms: number; ttfbMs?: number; usd: number; flags?: Set<string>; grades?: Grade[]; status?: string; error?: string };
const outs: Out[] = [];
const limit = (n: number) => { let active = 0; const q: (() => void)[] = []; return <T>(fn: () => Promise<T>) => new Promise<T>((res, rej) => { const go = () => { active++; fn().then(res, rej).finally(() => { active--; q.shift()?.(); }); }; active < n ? go() : q.push(go); }); };
const lim = limit(Number(args.parallel ?? 4));
const jobs: Promise<void>[] = [];
for (const c of cases) {
  for (const v of LLM) jobs.push(lim(async () => {
    (config.models as any).verify = { id: v.id, fallback: v.id, thinking: v.thinking };
    const req = verifyRequest(c.ex, c.scene);
    const t0 = Date.now();
    try {
      const r = await generateJson<any>({ ...req, model: 'verify', thinking: undefined, label: 'bench-verify' });
      const out = settleVerdict(structuredClone(r.json), c.ex, structuredClone(c.scene), (raw) => normalizeScene(raw));
      outs.push({ method: `llm ${v.name}`, c, ok: true, ms: r.usage.ms, ttfbMs: r.usage.ttfbMs, usd: r.usage.costUsd, flags: llmFlags(r.json, c, out), status: out.v.status });
    } catch (e: any) { outs.push({ method: `llm ${v.name}`, c, ok: false, ms: Date.now() - t0, usd: 0, error: String(e?.message ?? e).slice(0, 160) }); }
  }));
  for (const d of DECIDE) jobs.push(lim(async () => {
    const t0 = Date.now();
    const text = `${c.ex.text}\n${(c.ex.claims ?? []).join(' ')}\n${(c.ex.equations ?? []).join('  ')}`;
    try {
      const g = await gradeLesson(c.scene, { image: d !== 'text' ? c.hires : undefined, text: d !== 'image' ? text : undefined }, { label: 'bench-verify-grade', noFallback: true, timeoutMs: 30_000 });
      outs.push({ method: `decide ${d}`, c, ok: true, ms: g.ms, usd: g.usd, grades: g.grades });
    } catch (e: any) { outs.push({ method: `decide ${d}`, c, ok: false, ms: Date.now() - t0, usd: 0, error: String(e?.message ?? e).slice(0, 160) }); }
  }));
}
await Promise.all(jobs);

// ---------------------------------------------------------------------------------------------- score
const pct = (xs: number[], p: number) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))]! : NaN; };
const methods = [...new Set(outs.map((o) => o.method))];
const unitsOf = (c: Case) => [...new Set(gradeItems(c.scene).map((i) => i.unit))];
const flagsAt = (o: Out, th: number) => o.flags ?? new Set([...(o.grades ?? [])].filter((g) => g.supported < th).map((g) => g.item.unit));
const lines: string[] = [];
const say = (s: string) => { console.log(s); lines.push(s); };
say(`\n| Checker | Threshold | Calls ok | Caught: wrong number | Caught: near number | Caught: false claim | False alarms (units of unchanged scenes) | Precision | Time p50 / p90 | Cost per lesson check |\n|---|---|---|---|---|---|---|---|---|---|`);
const table: any[] = [];
for (const m of methods) {
  const os = outs.filter((o) => o.method === m), ok = os.filter((o) => o.ok);
  for (const th of m.startsWith('decide') ? [0.3, 0.5, 0.7] : [NaN]) {
    const caught = (k: string) => { const p = ok.filter((o) => o.c.kind === k); return [p.filter((o) => flagsAt(o, th).has(o.c.planted!)).length, p.length]; };
    const orig = ok.filter((o) => o.c.kind === 'original');
    const fa = orig.reduce((a, o) => a + flagsAt(o, th).size, 0), units = orig.reduce((a, o) => a + unitsOf(o.c).length, 0);
    // precision over the planted cases: of the units flagged there, how many were the planted one
    const planted = ok.filter((o) => o.c.kind !== 'original');
    const flaggedInPlanted = planted.reduce((a, o) => a + flagsAt(o, th).size, 0), right = planted.filter((o) => flagsAt(o, th).has(o.c.planted!)).length;
    const [wn, wt] = caught('wrong-number'), [fn, ft] = caught('false-claim'), [nn, nt] = caught('near-number');
    const row = { method: m, threshold: th, ok: ok.length, calls: os.length, wrongNumber: [wn, wt], nearNumber: [nn, nt], falseClaim: [fn, ft], falseAlarms: [fa, units], precision: flaggedInPlanted ? right / flaggedInPlanted : NaN, p50: pct(ok.map((o) => o.ms), 50), p90: pct(ok.map((o) => o.ms), 90), ttfb50: pct(ok.map((o) => o.ttfbMs ?? NaN).filter(Number.isFinite), 50), usd: ok.reduce((a, o) => a + o.usd, 0) / Math.max(1, ok.length) };
    table.push(row);
    say(`| ${m} | ${Number.isNaN(th) ? '–' : th} | ${ok.length}/${os.length} | ${wn}/${wt} | ${nn}/${nt} | ${fn}/${ft} | ${fa}/${units} | ${(row.precision * 100).toFixed(0)} % | ${(row.p50 / 1000).toFixed(1)} / ${(row.p90 / 1000).toFixed(1)} s | $${row.usd.toFixed(5)} |`);
  }
}
// the probability the Decisions API gave the planted sentence, against the sentences of the unchanged scenes
for (const m of methods.filter((x) => x.startsWith('decide'))) {
  const ok = outs.filter((o) => o.method === m && o.ok);
  const plantedP = ok.filter((o) => o.c.plantedText).map((o) => Math.min(...(o.grades ?? []).filter((g) => o.c.plantedText!.includes(g.item.text) || g.item.text.includes(o.c.plantedText!.slice(0, 30))).map((g) => g.supported), 1));
  const origP = ok.filter((o) => o.c.kind === 'original').flatMap((o) => (o.grades ?? []).map((g) => g.supported));
  say(`${m}: planted sentence p(supported) median ${pct(plantedP, 50).toFixed(2)} (p90 ${pct(plantedP, 90).toFixed(2)}); sentences of unchanged scenes median ${pct(origP, 50).toFixed(2)}, 10th percentile ${pct(origP, 10).toFixed(2)}, below 0.5: ${origP.filter((p) => p < 0.5).length}/${origP.length}`);
}
say('\nFalse alarms on unchanged scenes (to look at by hand):');
for (const o of outs.filter((x) => x.ok && x.c.kind === 'original')) {
  const th = 0.5;
  for (const u of flagsAt(o, th)) {
    const text = o.grades ? o.grades.filter((g) => g.item.unit === u).sort((a, b) => a.supported - b.supported)[0] : null;
    say(`- ${o.method} | ${o.c.file} v${o.c.version} (${o.c.run.slice(-10)}) | ${u}${text ? ` p=${text.supported.toFixed(2)} "${text.item.text.slice(0, 110)}"` : ''}`);
  }
}
say('\nMissed plants:');
for (const o of outs.filter((x) => x.ok && x.c.planted && !flagsAt(x, 0.5).has(x.c.planted!))) say(`- ${o.method} | ${o.c.file} v${o.c.version} ${o.c.kind}: "${o.c.plantedText?.slice(0, 100)}"`);
for (const o of outs.filter((x) => !x.ok)) say(`failed: ${o.method} | ${o.c.file} v${o.c.version} ${o.c.kind}: ${o.error}`);
const outDir = path.join(runs[0]!, 'bench'); fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
fs.writeFileSync(path.join(outDir, `verify-${stamp}.json`), JSON.stringify({ args, table, rows: outs.map((o) => ({ method: o.method, file: o.c.file, run: o.c.run, version: o.c.version, kind: o.c.kind, planted: o.c.planted, plantedText: o.c.plantedText, ok: o.ok, ms: o.ms, ttfbMs: o.ttfbMs, usd: o.usd, status: o.status, flags: o.flags ? [...o.flags] : undefined, grades: o.grades?.map((g) => ({ unit: g.item.unit, kind: g.item.kind, text: g.item.text, p: g.supported })), error: o.error })) }, null, 1));
fs.writeFileSync(path.join(outDir, `verify-${stamp}.md`), lines.join('\n'));
console.log(`\nsaved bench/verify-${stamp}.json; spent so far by models: $${spentUsd('models').toFixed(2)}`);
process.exit(0);
