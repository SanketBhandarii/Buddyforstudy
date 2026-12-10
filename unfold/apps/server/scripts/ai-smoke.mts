// A one-minute check that this machine can reach every AI service the app uses, with timings.
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 pnpm exec tsx scripts/ai-smoke.mts [page.jpg]
// In a worktree add LB_ENV_FILE=<main checkout>/apps/server/.env.local so the API key is found.
import fs from 'node:fs';
import { config } from '../src/config.js';
import { decide } from '../src/decide.js';
import { embedText, embedImage, dot } from '../src/embed.js';
import { generateJson, imagePart } from '../src/gemini.js';
import { spentUsd } from '../src/spend.js';

const pagePath = process.argv[2];
const page = pagePath && fs.existsSync(pagePath) ? fs.readFileSync(pagePath) : null;
const time = async <T>(name: string, fn: () => Promise<T>): Promise<T | null> => {
  const t0 = Date.now();
  try { const r = await fn(); console.log(`ok   ${name} (${Date.now() - t0} ms)`); return r; }
  catch (e: any) { console.log(`FAIL ${name} (${Date.now() - t0} ms): ${String(e?.message || e).slice(0, 200)}`); return null; }
};

console.log(`project ${config.project}, location ${config.location}, API key ${config.apiKey ? 'found' : 'MISSING'}, gcloud token ${config.useGcloudToken ? 'on' : 'off'}`);

const d = await time('decide: three questions about a text', () => decide(
  "Ohm's law: the potential difference V across a conductor is proportional to the current I through it. V = IR.",
  {
    textbook: { type: 'yesno', ask: 'Is this text from a school textbook?' },
    subject: { type: 'choice', ask: 'Which school subject is it about?', options: { physics: 'Physics.', chemistry: 'Chemistry.', maths: 'Mathematics.', other: 'Anything else.' } },
    sim: { type: 'score', ask: 'How well would it work as an interactive simulation?', levels: ['Not at all.', 'A little.', 'Well.', 'Very well: a formula with quantities to vary.'] },
  }, { label: 'smoke' }));
if (d) console.log(`     via ${d.via}: textbook ${d.answers.textbook.yes.toFixed(2)}, subject ${d.answers.subject.choice} (${d.answers.subject.confidence.toFixed(2)}), sim ${d.answers.sim.score.toFixed(2)}`);

if (page) {
  const p = await time('decide: two questions about a page image', () => decide([{ image: page }], {
    page: { type: 'yesno', ask: 'Is this a photo or scan of a printed book page?' },
    figure: { type: 'yesno', ask: 'Does the page contain a diagram, graph or illustration?' },
  }, { label: 'smoke' }));
  if (p) console.log(`     via ${p.via}: page ${p.answers.page.yes.toFixed(2)}, figure ${p.answers.figure.yes.toFixed(2)}`);
}

const [a, b, c] = await Promise.all([
  time('embed: text (English)', () => embedText('sea breeze and land breeze diagram', { label: 'smoke' })),
  time('embed: text (Hinglish)', () => embedText('hawa ka diagram samundar ke paas', { label: 'smoke' })),
  time('embed: text (unrelated)', () => embedText('quadratic equations and their roots', { label: 'smoke' })),
]);
if (a && b && c) console.log(`     ${a.length} numbers; breeze~hawa ${dot(a, b).toFixed(3)}, breeze~quadratic ${dot(a, c).toFixed(3)}`);
if (page) { const v = await time('embed: page image', () => embedImage(page, { label: 'smoke' })); if (v) console.log(`     ${v.length} numbers`); }

const schema = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] };
for (const model of ['quick', 'understand', 'deep'] as const) {
  const r = await time(`generate: ${model} = ${config.models[model].id}`, () => generateJson<{ answer: string }>({
    model, label: 'smoke', thinking: 'low', maxTokens: 400, schema,
    system: 'Answer with JSON {"answer": "..."} in one short sentence.',
    parts: page ? [imagePart(page), { text: 'What is this page about?' }] : [{ text: "State Ohm's law." }],
  }));
  if (r) console.log(`     ${r.usage.model}: first word ${r.usage.ttfbMs} ms, ${r.usage.inTokens} in / ${r.usage.outTokens}+${r.usage.thoughtTokens} out, $${r.usage.costUsd.toFixed(5)}: ${r.json.answer?.slice(0, 90)}`);
}
if (process.env.SPEND_LEDGER) console.log(`ledger total so far: $${spentUsd().toFixed(4)} (${process.env.SPEND_LEDGER})`);
