// Measures how well a photo of a printed page is matched to its library page (src/library/match.ts).
//
// Phone photos are made from library pages (turned, darker or brighter, blurred, cropped, on a desk). Pages that must
// NOT match: every page of a few books that are left out of the vectors for the test (other NCERT books look the
// most alike), the NCERT pages in eval/pages-ncert from books that are not processed, and the synthetic pages in
// eval/pages. Each photo goes through the real matcher; the report says how often the right page was found, how often
// a wrong page was accepted, and how long it took.
//
//   cd apps/server && LB_USE_GCLOUD_TOKEN=1 LB_ENV_FILE=<main>/apps/server/.env.local LIBRARY_DIR=<main>/data/library \
//     SPEND_LEDGER=<main>/data/spend/ledger.jsonl SPEND_WHO=bridge SEARCH_INDEX_DIR=<dir with pages/> \
//     pnpm exec tsx scripts/search/eval-match.mts [--n 120] [--held iesc1,hemh1] [--out <dir>] [--raw]
//                                                 [--min-score 0.78] [--min-yes 0.6] [--seed 7]
//
// --raw also prints every photo's nearest pages and the confirmation's answer, to tune the thresholds.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { libFiles } from '../../src/library/files.js';
import { assertBudget, spentUsd } from '../../src/spend.js';
import { PageMatcher } from '../../src/library/match.js';
import { indexFiles } from '../../src/search/ixhome.js';
import { readPageVectors } from '../../src/search/pagevec.js';
import { parsePageId } from '@living-book/scene';

const argv = process.argv.slice(2);
const arg = (name: string, fallback: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] ?? fallback : fallback; };
const N = Number(arg('n', '120'));
const HELD = new Set(arg('held', 'iesc1,hemh1').split(',').filter(Boolean));
const OUT = arg('out', '');
const RAW = argv.includes('--raw');
const WHO = process.env.SPEND_WHO || 'bridge';
// the NCERT pages are not in git: in a worktree, EVAL_DIR points at the main checkout's eval/
const EVAL = process.env.EVAL_DIR || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../../eval');
const pad = (n: number, w: number) => String(n).padStart(w, '0');
assertBudget(10, WHO);

let seed = Number(arg('seed', '7'));
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const between = (a: number, b: number) => a + (b - a) * rnd();

/** A phone photo of a page: part of the edge cut off, turned a little, lit differently, a little soft, on a desk. */
async function phonePhoto(page: Buffer, hard = false): Promise<Buffer> {
  const m = await sharp(page).metadata();
  const W = m.width!, H = m.height!;
  const cut = hard ? 0.18 : 0.07;
  const l = Math.round(W * between(0, cut)), t = Math.round(H * between(0, cut)), r = Math.round(W * between(0, cut)), b = Math.round(H * between(0, cut));
  const w = 900, scaled = await sharp(page).extract({ left: l, top: t, width: W - l - r, height: H - t - b }).resize(w).toBuffer();
  const brightness = between(0.62, 1.08), blur = between(0.3, hard ? 2.2 : 1.4), angle = between(-9, 9);
  const warm = between(-12, 18);
  let img = sharp(scaled).modulate({ brightness }).linear(between(0.85, 1.1), between(-10, 10)).blur(blur)
    .tint({ r: 235 + Math.max(0, warm), g: 230, b: 230 - Math.max(0, warm) });
  const turned = await img.rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const tm = await sharp(turned).metadata();
  const fill = between(0.72, 0.95);
  const DW = Math.round(tm.width! / fill), DH = Math.round(Math.max(tm.height! / fill, DW * 1.33));
  const desk = [{ r: 120, g: 86, b: 58 }, { r: 92, g: 92, b: 96 }, { r: 200, g: 196, b: 188 }, { r: 60, g: 52, b: 46 }][Math.floor(rnd() * 4)]!;
  const photo = await sharp({ create: { width: DW, height: DH, channels: 3, background: desk, noise: { type: 'gaussian', mean: 128, sigma: 14 } } as any })
    .composite([{ input: Buffer.from(`<svg width="${DW}" height="${DH}"><rect width="100%" height="100%" fill="rgb(${desk.r},${desk.g},${desk.b})" fill-opacity="0.82"/></svg>`) },
      { input: turned, left: Math.round((DW - tm.width!) * between(0.2, 0.8)), top: Math.round((DH - tm.height!) * between(0.2, 0.8)) }])
    .jpeg({ quality: 72 }).toBuffer();
  return sharp(photo).resize(1280, 1280, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer();
}

const relOf = (id: string) => { const p = parsePageId(id)!; return `books/${p.bookId}/ch${pad(p.chapter, 2)}/p${pad(p.n, 3)}.jpg`; };

const loaded = await readPageVectors(indexFiles());
if (!loaded) throw new Error('no page vectors: set SEARCH_INDEX_DIR to a folder with pages/current.json');
const all = loaded.vectors.meta.ids;
const kept = all.filter((id) => !HELD.has(parsePageId(id)!.bookId));
const held = all.filter((id) => HELD.has(parsePageId(id)!.bookId));
console.log(`${all.length} pages; ${held.length} held out (${[...HELD].join(', ')}), ${kept.length} in the test library`);
// --min-score and --min-yes override the matcher's bars (a low --min-score asks for a confirmation of every photo,
// which shows where the bars should be)
const minScore = argv.includes('--min-score') ? Number(arg('min-score', '0')) : undefined;
const minYes = argv.includes('--min-yes') ? Number(arg('min-yes', '0')) : undefined;
const matcher = new PageMatcher({ vectors: loaded.vectors, skip: (id) => HELD.has(parsePageId(id)!.bookId), image: (id) => libFiles.read(relOf(id)), text: async (id) => (await libFiles.read(relOf(id).replace(/\.jpg$/, '.txt')))?.toString('utf8') ?? null, minScore, minYes });

type Case = { name: string; want: string | null; photo: () => Promise<Buffer> };
const cases: Case[] = [];
const pick = <T,>(xs: T[], n: number) => { const c = xs.slice(); const out: T[] = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(rnd() * c.length), 1)[0]!); return out; };
for (const id of pick(kept, N)) cases.push({ name: `in ${id}`, want: id, photo: async () => phonePhoto((await libFiles.read(relOf(id)))!) });
for (const id of pick(kept, Math.round(N / 4))) cases.push({ name: `in-hard ${id}`, want: id, photo: async () => phonePhoto((await libFiles.read(relOf(id)))!, true) });
for (const id of pick(held, Math.round(N / 2))) cases.push({ name: `held ${id}`, want: null, photo: async () => phonePhoto((await libFiles.read(relOf(id)))!) });
// pages of the library that the vectors leave out (notes pages, covers, twins): a photo of one must name no page
const inVectors = new Set(all);
const left: string[] = [];
for (const b of [...new Set(all.map((id) => parsePageId(id)!.bookId))]) {
  for (const f of (await libFiles.list(`books/${b}`)).filter((x) => /\/ch\d{2}\.json$/.test(x))) {
    const ch = await libFiles.readJson<{ pages: { id: string }[] }>(f);
    for (const p of ch?.pages ?? []) if (!inVectors.has(p.id)) left.push(p.id);
  }
}
for (const id of pick(left, Math.round(N / 4))) cases.push({ name: `left-out ${id}`, want: null, photo: async () => phonePhoto((await libFiles.read(relOf(id)))!) });
for (const dir of ['pages', 'pages-ncert']) {
  if (!fs.existsSync(path.join(EVAL, dir))) { console.warn(`no ${path.join(EVAL, dir)}`); continue; }
  for (const f of fs.readdirSync(path.join(EVAL, dir)).filter((x) => x.endsWith('.jpg'))) {
    // class 10 science and maths are processed books: those pages are in the library (their ids are not known here)
    const inLib = (/ncert-c10-science/.test(f) && !HELD.has('jesc1')) || (/ncert-c10-maths/.test(f) && !HELD.has('jemh1'));
    const buf = fs.readFileSync(path.join(EVAL, dir, f));
    cases.push({ name: `${inLib ? 'ncert-in' : 'other'} ${f}`, want: inLib ? '?' : null, photo: async () => phonePhoto(buf) });
    if (!inLib) cases.push({ name: `other-flat ${f}`, want: null, photo: async () => buf });
  }
}
console.log(`${cases.length} photos`);

type Row = { name: string; want: string | null; got: string | null; ok: boolean; wrong: boolean; ms: number; embedMs: number; confirmMs: number; top: { id: string; score: number }[]; why: string; yes?: number; answers?: unknown };
const rows: Row[] = [];
let next = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: Number(arg('concurrency', '4')) }, async () => {
  for (;;) {
    const i = next++; if (i >= cases.length) return;
    const c = cases[i]!;
    const photo = await c.photo();
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${i}.jpg`), photo); }
    const r = await matcher.match(photo, { trace: true });
    const got = r.match?.pageId ?? null;
    const known = c.want && c.want !== '?';
    const ok = known ? got === c.want : c.want === '?' ? !!got : !got;
    const wrong = !!got && (known ? got !== c.want : c.want === null);
    rows.push({ name: c.name, want: c.want, got, ok, wrong, ms: r.ms, embedMs: r.trace?.embedMs ?? 0, confirmMs: r.trace?.confirmMs ?? 0, top: r.trace?.top ?? [], why: r.trace?.why ?? '', yes: r.trace?.yes, answers: r.trace?.answers });
    if (RAW) console.log(`${ok ? 'ok ' : wrong ? 'BAD' : 'miss'} ${c.name} -> ${got ?? '-'} ${r.ms} ms [${r.trace?.why}] yes=${r.trace?.yes?.toFixed(3) ?? '-'} ${(r.trace?.top ?? []).slice(0, 3).map((t) => `${t.id}:${t.score.toFixed(3)}`).join(' ')}`);
  }
}));
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : '-');
const groups = new Map<string, Row[]>();
for (const r of rows) { const g = r.name.split(' ')[0]!; groups.set(g, [...(groups.get(g) ?? []), r]); }
console.log('\ngroup        photos  right   wrong page accepted');
for (const [g, rs] of groups) console.log(`${g.padEnd(12)} ${String(rs.length).padStart(6)}  ${pct(rs.filter((r) => r.ok).length, rs.length).padStart(6)}  ${rs.filter((r) => r.wrong).length}`);
const q = (xs: number[], p: number) => { const s = xs.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };
const ms = rows.map((r) => r.ms), em = rows.map((r) => r.embedMs), cm = rows.filter((r) => r.confirmMs).map((r) => r.confirmMs);
console.log(`\ntime: p50 ${q(ms, 0.5)} ms, p90 ${q(ms, 0.9)} ms, max ${q(ms, 1)} ms; embedding p50 ${q(em, 0.5)} ms; confirmation p50 ${q(cm, 0.5)} ms (${cm.length} asked)`);
console.log(`wall ${((Date.now() - t0) / 1000).toFixed(0)} s; ${WHO} has spent $${spentUsd(WHO).toFixed(3)}`);
if (OUT) fs.writeFileSync(path.join(OUT, 'rows.json'), JSON.stringify(rows, null, 1));
process.exit(0);
