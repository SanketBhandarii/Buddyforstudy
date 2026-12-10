// Capture triage (src/triage.ts) against the quick read it would sit beside: on real pages and on photos that are not
// usable (made here from the pages: too dark, blurred, a corner only; plus a blank sheet, noise and a room photo).
// For each image both run at the same moment, as they would in the pipeline; we time when each one knows (a) whether
// the photo is a usable page and (b) the kind of page.
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=... SPEND_LEDGER=... SPEND_WHO=models pnpm exec tsx scripts/triage-bench.mts [--repeat 2]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { generateJson, imagePart } from '../src/gemini.js';
import { pageImages } from '../src/pipeline.js';
import { QUICK_SYSTEM, QUICK_SCHEMA } from '../src/prompts.js';
import { triagePage, shouldRefuse } from '../src/triage.js';
import { spentUsd } from '../src/spend.js';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1] && !arr[i + 1]!.startsWith('--') ? arr[i + 1] : true] : [])).filter((x) => x.length)) as Record<string, any>;
const REPEAT = Number(args.repeat ?? 1);
const repo = path.resolve(import.meta.dirname, '../../..');
const set = fs.readFileSync(path.join(repo, 'eval/sets/models-2026-11.txt'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const truthKind = (file: string): string | null => {
  const f = path.join(repo, 'eval/truth', path.basename(file).replace(/\.jpe?g$/, '.json'));
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8')).kind ?? null;
  const b = path.basename(file);
  return /maths/.test(b) ? 'maths' : /science/.test(b) ? 'science' : /poem|story/.test(b) ? 'story' : null;
};

type Img = { name: string; jpeg: Buffer; usable: boolean; kind: string | null };
const imgs: Img[] = [];
for (const rel of set) {
  const jpeg = fs.readFileSync(path.join(repo, 'eval', rel));
  imgs.push({ name: path.basename(rel), jpeg, usable: true, kind: truthKind(rel) });
}
// unusable photos, made from three of the pages and from nothing
const src = (n: string) => imgs.find((i) => i.name.includes(n))!.jpeg;
const meta = await sharp(src('ohms-law')).metadata();
imgs.push({ name: 'dark ohms-law', jpeg: await sharp(src('ncert-c10-science-ohms-law')).modulate({ brightness: 0.08 }).jpeg().toBuffer(), usable: false, kind: null });
imgs.push({ name: 'blurred pendulum', jpeg: await sharp(src('pendulum')).blur(14).jpeg().toBuffer(), usable: false, kind: null });
imgs.push({ name: 'corner of photosynthesis', jpeg: await sharp(src('photosynthesis')).extract({ left: 0, top: 0, width: 220, height: 160 }).resize({ width: 900 }).jpeg().toBuffer(), usable: false, kind: null });
imgs.push({ name: 'blank sheet', jpeg: await sharp({ create: { width: 900, height: 1200, channels: 3, background: { r: 236, g: 232, b: 222 } } }).jpeg().toBuffer(), usable: false, kind: null });
imgs.push({ name: 'noise', jpeg: await sharp(Buffer.from(Array.from({ length: 300 * 400 * 3 }, () => Math.floor(Math.random() * 256))), { raw: { width: 300, height: 400, channels: 3 } }).resize({ width: 900 }).jpeg().toBuffer(), usable: false, kind: null });
// the homepage's desk photo is an open science book (a usable page); its right side is a pencil and an eraser only
const desk = path.join(repo, 'apps/web/public/home/desk.jpg');
if (fs.existsSync(desk)) {
  imgs.push({ name: 'open book on a desk (homepage photo)', jpeg: fs.readFileSync(desk), usable: true, kind: 'science' });
  imgs.push({ name: 'pencil and eraser (no page)', jpeg: await sharp(desk).extract({ left: 1120, top: 200, width: 280, height: 700 }).jpeg().toBuffer(), usable: false, kind: null });
}
void meta;

const rows: any[] = [];
for (let rep = 0; rep < REPEAT; rep++) for (const img of imgs) {
  const { quickJpeg } = await pageImages(img.jpeg);
  const t0 = Date.now();
  let quickKindAt: number | undefined;
  const quickP = generateJson<any>({
    model: 'quick', system: QUICK_SYSTEM, schema: QUICK_SCHEMA, parts: [imagePart(quickJpeg), { text: 'Read this page.' }], maxTokens: 700, mediaResolution: 'low', temperature: 0.2, label: 'bench-quick',
    onText: (so) => { if (quickKindAt === undefined && /"kind"\s*:\s*"[^"]+"/.test(so)) quickKindAt = Date.now() - t0; },
  }).then((r) => ({ ok: true as const, r, at: Date.now() - t0 }), (e) => ({ ok: false as const, e: String(e?.message ?? e), at: Date.now() - t0 }));
  const triP = triagePage(quickJpeg, { timeoutMs: 20_000 }).then((t) => ({ ok: true as const, t, at: Date.now() - t0 }), (e) => ({ ok: false as const, e: String(e?.message ?? e), at: Date.now() - t0 }));
  const [q, t] = await Promise.all([quickP, triP]);
  const qKind = q.ok ? q.r.json.kind : null;
  const row = {
    name: img.name, rep, usable: img.usable, truthKind: img.kind,
    quick: q.ok ? { kind: qKind, kindAt: quickKindAt, ttfb: q.r.usage.ttfbMs, total: q.at, refuses: qKind === 'unsupported', conf: q.r.json.confidence } : { error: q.e },
    triage: t.ok ? { page: t.t.page, problem: t.t.problem, kind: t.t.kind, kindP: t.t.kindP, figure: t.t.figure, ms: t.at, refuses: shouldRefuse(t.t), quality: t.t.quality } : { error: t.e, ms: t.at },
  };
  rows.push(row);
  const T = row.triage as any, Q = row.quick as any;
  console.log(`${img.usable ? 'page ' : 'BAD  '} ${img.name.padEnd(44)} | triage ${T.error ? `FAILED ${T.error.slice(0, 60)}` : `${String(T.ms).padStart(5)} ms page ${T.page.toFixed(2)} ${T.problem ?? 'ok'} ${T.kind} (${T.kindP.toFixed(2)})${T.refuses ? ' REFUSE' : ''}`} | quick kind at ${Q.kindAt ?? '-'} ms, done ${Q.total ?? '-'} ms: ${Q.kind ?? Q.error}`);
}
const ok = rows.filter((r) => !r.triage.error && !r.quick.error);
const pct = (xs: number[], p: number) => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : NaN; };
const kindRight = (k: string, truth: string | null) => truth && (k === truth || (truth === 'story' && k === 'picture-book') || (truth === 'picture-book' && k === 'story'));
const pages = ok.filter((r) => r.usable), bad = ok.filter((r) => !r.usable), known = pages.filter((r) => r.truthKind);
console.log(`\n| | Triage (Decisions, small photo) | Quick read (${'3.1 Flash-Lite'}) |\n|---|---|---|`);
console.log(`| knows the kind, p50 / p90 | ${pct(ok.map((r) => r.triage.ms), 50)} / ${pct(ok.map((r) => r.triage.ms), 90)} ms | ${pct(ok.map((r) => r.quick.kindAt), 50)} / ${pct(ok.map((r) => r.quick.kindAt), 90)} ms |`);
console.log(`| kind right (story = picture book) | ${known.filter((r) => kindRight(r.triage.kind, r.truthKind)).length}/${known.length} | ${known.filter((r) => kindRight(r.quick.kind, r.truthKind)).length}/${known.length} |`);
console.log(`| unusable photos refused | ${bad.filter((r) => r.triage.refuses).length}/${bad.length} | ${bad.filter((r) => r.quick.refuses).length}/${bad.length} (kind "unsupported") |`);
console.log(`| good pages refused (must be 0) | ${pages.filter((r) => r.triage.refuses).length}/${pages.length} | ${pages.filter((r) => r.quick.refuses).length}/${pages.length} |`);
console.log(`| lowest "page" probability on a good page | ${Math.min(...pages.map((r) => r.triage.page)).toFixed(3)} | |`);
console.log(`| highest "page" probability on an unusable photo | ${Math.max(...bad.map((r) => r.triage.page)).toFixed(3)} | |`);
console.log(`failed calls: triage ${rows.filter((r) => r.triage.error).length}, quick ${rows.filter((r) => r.quick.error).length}; spent so far by models $${spentUsd('models').toFixed(2)}`);
fs.mkdirSync(path.join(repo, 'eval/output/bench'), { recursive: true });
fs.writeFileSync(path.join(repo, 'eval/output/bench', `triage-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(rows, null, 1));
process.exit(0);
