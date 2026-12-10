// The story planner (planStory in src/story/plan.ts) with Argon and with Carbon on the same story pages. No film is
// made: only the plan. Each plan is measured (time, tokens, cost, shots, pages covered), its spoken lines are checked
// against the printed pages by the Decisions API (the planner must copy the book's sentences), and the two plans of a
// story are compared by a judge model that sees the pages, twice with the order swapped.
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=... SPEND_LEDGER=... SPEND_WHO=models \
//     pnpm exec tsx scripts/planner-bench.mts --pages <main>/eval/output/stories/pages --stories stag,questions \
//       [--variants gemini-4-argon@medium,gemini-4-carbon@medium] [--judge gemini-3.1-pro-preview]
import fs from 'node:fs';
import path from 'node:path';
import { config, type Thinking } from '../src/config.js';
import { generateJson, imagePart } from '../src/gemini.js';
import { decide, type Question } from '../src/decide.js';
import { planStory, type StoryPlan } from '../src/story/plan.js';
import { spentUsd } from '../src/spend.js';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1]] : [])).filter((x) => x.length)) as Record<string, string>;
const pagesDir = path.resolve(args.pages ?? '');
const storyIds = (args.stories ?? 'stag,questions').split(',');
const variants = (args.variants ?? 'gemini-4-argon@medium,gemini-4-carbon@medium').split(',').map((s) => { const [id, t = 'medium'] = s.split('@'); return { name: s, id: id!, thinking: t as Thinking }; });
const JUDGE = args.judge ?? 'gemini-3.1-pro-preview';
const repo = path.resolve(import.meta.dirname, '../../..');

type Got = { story: string; variant: string; ok: boolean; ms: number; usd: number; plan?: StoryPlan; error?: string; lines?: number; printed?: number; shots?: number; covered?: string };
const got: Got[] = [];
const pagesOf: Record<string, Buffer[]> = {};
for (const s of storyIds) pagesOf[s] = fs.readdirSync(pagesDir).filter((f) => f.startsWith(`${s}-`) && f.endsWith('.jpg')).sort().map((f) => fs.readFileSync(path.join(pagesDir, f)));

// planStory reads the step's model from config at every call (it may plan twice), so the plans run one at a time
for (const s of storyIds) for (const v of variants) {
  (config.models as any).storyPlan = { id: v.id, fallback: v.id, thinking: v.thinking };
  const t0 = Date.now();
  try {
    let usd = 0;
    const plan = await planStory(pagesOf[s]!, (_m, u) => { usd += u; });
    const ms = Date.now() - t0;
    const lines = plan.shots.flatMap((sh) => sh.lines).map((l) => l.text).filter(Boolean);
    const qs: Record<string, Question> = Object.fromEntries(lines.map((t, i) => [`l${i}`, { type: 'yesno', ask: `Is this line printed on these book pages, word for word (leaving out a clause or "he said" is fine; any added or changed word is not)? Line: "${t}"` } as Question]));
    let printed = NaN;
    if (lines.length) { const d = await decide(pagesOf[s]!.map((b) => ({ image: b, resolution: 'high' as const })), qs, { label: 'bench-plan-lines', noFallback: true, timeoutMs: 60_000 }); printed = lines.filter((_, i) => (d.answers as any)[`l${i}`].yes >= 0.5).length; }
    const covered = new Set(plan.shots.map((sh: any) => sh.page).filter((n: any) => Number.isInteger(n)));
    got.push({ story: s, variant: v.name, ok: plan.isStory, ms, usd, plan, lines: lines.length, printed, shots: plan.shots.length, covered: `${covered.size}/${pagesOf[s]!.length}` });
  } catch (e: any) { got.push({ story: s, variant: v.name, ok: false, ms: Date.now() - t0, usd: 0, error: String(e?.message ?? e).slice(0, 200) }); }
  console.log(`${s} | ${v.name}: ${JSON.stringify({ ...got.at(-1), plan: undefined })}`);
}
(config.models as any).deep = { id: JUDGE, fallback: JUDGE, thinking: 'low' };

const abridge = (p: StoryPlan) => JSON.stringify({ title: p.title, summary: p.summary, artStyle: p.artStyle, characters: p.characters.map((c) => ({ id: c.id, name: c.name, look: c.look, voice: c.voice })), shots: p.shots.map((s: any) => ({ title: s.title, page: s.page, picture: s.picture, motion: s.motion, lines: s.lines.map((l: any) => `${l.speaker}: ${l.text} (${l.style ?? ''})`) })), choices: p.choices, quiz: p.quiz });
const judgements: any[] = [];
for (const s of storyIds) {
  const [a, b] = variants.map((v) => got.find((g) => g.story === s && g.variant === v.name && g.ok));
  if (!a || !b) continue;
  for (const [first, second] of [[a, b], [b, a]] as const) {
    const r = await generateJson<any>({
      model: 'deep', label: 'bench-plan-judge', maxTokens: 8000, thinking: 'low', temperature: 0.2,
      system: 'You review two plans for a short animated film made from the story on these book pages, for children aged 6 to 12. Judge: (1) faithful: lines are the book\'s own sentences and dialogue, in order, nothing invented; (2) complete: the whole story on the pages is told, to the end; (3) filmable: each shot is one clear 10-second moment a video model can draw, matching its lines; (4) cast: looks and voices fit and stay consistent; (5) the choice and the quiz make sense for the story. Answer JSON {"a": {"faithful":1-10,"complete":1-10,"filmable":1-10,"cast":1-10,"interaction":1-10,"overall":1-10}, "b": {...}, "better": "a"|"b"|"same", "why": "one sentence"}.',
      parts: [...pagesOf[s]!.map((buf) => imagePart(buf)), { text: `PLAN A:\n${abridge(first.plan!)}\n\nPLAN B:\n${abridge(second.plan!)}` }],
    }).catch((e) => ({ json: { error: String(e?.message ?? e) } }) as any);
    judgements.push({ story: s, A: first.variant, B: second.variant, scoreA: r.json?.a, scoreB: r.json?.b, better: r.json?.better === 'a' ? first.variant : r.json?.better === 'b' ? second.variant : r.json?.better, why: r.json?.why, error: r.json?.error });
  }
}
console.log(`\n| Story | Planner | Time | Cost | Shots | Pages covered | Lines printed on the page (Decisions) |\n|---|---|---|---|---|---|---|`);
for (const g of got) console.log(`| ${g.story} | ${g.variant} | ${(g.ms / 1000).toFixed(1)} s | $${g.usd.toFixed(3)} | ${g.shots ?? '-'} | ${g.covered ?? '-'} | ${g.ok ? `${g.printed}/${g.lines}` : `FAILED ${g.error ?? 'not a story'}`} |`);
console.log(`\nJudge (${JUDGE}; each pair twice, order swapped):`);
for (const j of judgements) console.log(j.error ? `- ${j.story}: judge failed ${j.error}` : `- ${j.story}: ${j.A} overall ${j.scoreA?.overall} (${JSON.stringify(j.scoreA)}) vs ${j.B} overall ${j.scoreB?.overall} (${JSON.stringify(j.scoreB)}); better: ${j.better}. ${j.why}`);
fs.mkdirSync(path.join(repo, 'eval/output/bench'), { recursive: true });
const out = path.join(repo, 'eval/output/bench', `planner-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(out, JSON.stringify({ got: got.map(({ plan, ...g }) => ({ ...g, plan })), judgements }, null, 1));
console.log(`saved ${out}; spent so far by models $${spentUsd('models').toFixed(2)}`);
process.exit(0);
