// The story-page confirmation (sameStory in src/story/pages.ts): the quick model's yes/no against the Decisions
// API's probability, on every page of the five demo stories (and a phone-like copy of each: turned, darker, softer)
// asked about its own story and the four others, plus pages of other tales from the same books (hard "no"s).
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=... SPEND_LEDGER=... SPEND_WHO=models \
//     pnpm exec tsx scripts/story-same-bench.mts --stories <main>/eval/output/stories --negatives <folder of jpgs>
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { sameStoryP, sameStoryModel } from '../src/story/pages.js';
import type { StoryDoc } from '../src/story/types.js';
import { spentUsd } from '../src/spend.js';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1]] : [])).filter((x) => x.length)) as Record<string, string>;
const dir = path.resolve(args.stories ?? '');
const ids = ['ashes', 'tiger', 'stag', 'gopal', 'questions'];
const stories: StoryDoc[] = ids.map((id) => JSON.parse(fs.readFileSync(path.join(dir, id, 'story.json'), 'utf8')));
const photos: { name: string; story: string | null; jpeg: Buffer }[] = [];
for (const f of fs.readdirSync(path.join(dir, 'pages')).filter((f) => f.endsWith('.jpg'))) {
  const story = ids.find((id) => f.startsWith(id))!;
  const jpeg = fs.readFileSync(path.join(dir, 'pages', f));
  photos.push({ name: f, story, jpeg });
  photos.push({ name: `${f} (phone-like)`, story, jpeg: await sharp(jpeg).rotate(4, { background: '#776' }).modulate({ brightness: 0.75 }).blur(1.2).jpeg({ quality: 60 }).toBuffer() });
}
if (args.negatives) for (const f of fs.readdirSync(args.negatives).filter((f) => /^fairy.*\.jpg$/.test(f))) photos.push({ name: f, story: null, jpeg: fs.readFileSync(path.join(args.negatives, f)) });

type Row = { photo: string; story: string; want: boolean; model?: boolean; modelMs?: number; p?: number; decideMs?: number; error?: string };
const rows: Row[] = [];
const lim = (() => { let a = 0; const q: (() => void)[] = []; return <T>(fn: () => Promise<T>) => new Promise<T>((res, rej) => { const go = () => { a++; fn().then(res, rej).finally(() => { a--; q.shift()?.(); }); }; a < 4 ? go() : q.push(go); }); })();
await Promise.all(photos.flatMap((ph) => stories.map((st) => lim(async () => {
  const name = ids[stories.indexOf(st)]!;
  const r: Row = { photo: ph.name, story: name, want: ph.story === name };
  try { let t = Date.now(); r.model = await sameStoryModel(ph.jpeg, st); r.modelMs = Date.now() - t; t = Date.now(); r.p = await sameStoryP(ph.jpeg, st); r.decideMs = Date.now() - t; }
  catch (e: any) { r.error = String(e?.message ?? e).slice(0, 120); }
  rows.push(r);
}))));
const ok = rows.filter((r) => !r.error);
const pct = (xs: number[], p: number) => { const a = [...xs].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))]; };
const acc = (f: (r: Row) => boolean) => { const pos = ok.filter((r) => r.want), neg = ok.filter((r) => !r.want); return `${pos.filter(f).length}/${pos.length} yes, ${neg.filter((r) => !f(r)).length}/${neg.length} no (${ok.filter((r) => f(r) === r.want).length}/${ok.length} right)`; };
console.log(`pairs ${rows.length}, failed ${rows.length - ok.length}`);
console.log(`| Method | Right | Time p50 / p90 |\n|---|---|---|`);
console.log(`| quick model (${'3.1 Flash-Lite'}) yes/no | ${acc((r) => !!r.model)} | ${pct(ok.map((r) => r.modelMs!), 50)} / ${pct(ok.map((r) => r.modelMs!), 90)} ms |`);
for (const th of [0.3, 0.5, 0.7]) console.log(`| Decisions, yes at ${th} | ${acc((r) => r.p! >= th)} | ${pct(ok.map((r) => r.decideMs!), 50)} / ${pct(ok.map((r) => r.decideMs!), 90)} ms |`);
console.log(`lowest p on a true pair ${Math.min(...ok.filter((r) => r.want).map((r) => r.p!)).toFixed(3)}; highest on a false pair ${Math.max(...ok.filter((r) => !r.want).map((r) => r.p!)).toFixed(3)}`);
for (const r of ok.filter((r) => r.model !== r.want || (r.p! >= 0.5) !== r.want)) console.log(`  wrong: ${r.photo} vs ${r.story} (want ${r.want}): model ${r.model}, p ${r.p!.toFixed(3)}`);
for (const r of rows.filter((r) => r.error)) console.log(`  failed: ${r.photo} vs ${r.story}: ${r.error}`);
fs.mkdirSync(path.resolve(import.meta.dirname, '../../../eval/output/bench'), { recursive: true });
fs.writeFileSync(path.resolve(import.meta.dirname, `../../../eval/output/bench/story-same-${Date.now()}.json`), JSON.stringify(rows, null, 1));
console.log(`spent so far by models $${spentUsd('models').toFixed(2)}`);
process.exit(0);
