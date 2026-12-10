// Makes the shared lesson of library pages ahead of time, so a reader who opens one of them (from the shelves, the
// search, the diagrams gallery or a scan) gets it at once, at full quality. It uses the same one-lesson-per-page code
// as the app, so a page that already has its lesson costs nothing and the run can be stopped and started again.
//
//   cd apps/server && STORE=cloud LB_USE_GCLOUD_TOKEN=1 LIBRARY_DIR=<repo>/data/library \
//     SPEND_LEDGER=<repo>/data/spend/ledger.jsonl SPEND_WHO=premade LB_PATIENCE=2.5 \
//     pnpm exec tsx scripts/library/premake.mts --kinds real --par 5 --cap 385 [--dry]
//
// LB_PATIENCE=2.5 lets every model answer take 2.5 times as long as a reader would wait (nobody is waiting here), so
// fewer lessons are lost to a slow answer. A page that fails is tried once more at the end of the run.
//
// Which pages: --kinds real      every page with a real diagram (diagram, graph, chart, circuit, geometry, map,
//                                apparatus, flowchart, timeline); photos, story pictures and tables alone do not count
//              --min-sim 2.5     only pages whose best figure scores at least this as a simulation (0-4)
//              --per-book 40     at most this many pages a book; --max 1500 at most this many pages in all
// Full quality: a lesson counts only when it has the rich animation (not just the first draft), its narration, and a
// check against the page that did not fail. One that falls short is made once more; --no-gate turns this off.
// STORE=cloud writes the lessons where the live site reads them. Without it they stay on this machine.
// To stop it: kill $(cat <LIBRARY_DIR>/_work/premake.pid). It finishes the pages in hand first (a minute or two), so
// nothing is paid for twice. It also stops by itself when the disk is nearly full or the Google sign-in runs out.
import fs from 'node:fs';
import path from 'node:path';
import type { LibBook, LibCatalog, LibChapter } from '@living-book/scene';
import { libFiles } from '../../src/library/files.js';
import { pageLessons } from '../../src/library/routes.js';
import { store } from '../../src/store.js';
import { assertBudget, spentUsd } from '../../src/spend.js';

const flag = (name: string) => process.argv.includes(`--${name}`);
const opt = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const num = (name: string, d: number) => { const v = Number(opt(name)); return Number.isFinite(v) && opt(name) !== undefined ? v : d; };
const REAL = ['diagram', 'graph', 'chart', 'circuit', 'geometry', 'map', 'apparatus', 'flowchart', 'timeline'];
const kindsArg = opt('kinds');
const KINDS = kindsArg ? new Set(kindsArg === 'real' ? REAL : kindsArg.split(',')) : null;
const MAX = num('max', KINDS ? 100_000 : 1500), PER_BOOK = num('per-book', KINDS ? 100_000 : 14), PAR = num('par', 3), MIN_SIM = num('min-sim', KINDS ? 0 : 3), CAP = num('cap', 110);
const DRY = flag('dry'), GATE = !flag('no-gate');
const WHO = process.env.SPEND_WHO || 'premade';
const workDir = path.resolve(process.env.LIBRARY_DIR || '.', '_work');
const logFile = path.join(workDir, 'premake.log');
const MIN_FREE_GB = Number(process.env.PREMAKE_MIN_FREE_GB || 1);
const freeGb = () => { try { const s = fs.statfsSync(workDir); return (s.bavail * s.bsize) / 1e9; } catch { return Infinity; } };
const memoryMb = () => Math.round(process.memoryUsage().rss / 1048576);
const say = (line: string) => { const l = `${new Date().toISOString().slice(0, 19)} ${line}`; console.log(l); try { fs.appendFileSync(logFile, l + '\n'); } catch { /* the log is a convenience */ } };

type Pick = { id: string; bookId: string; chapter: number; n: number; score: number };

/** The pages worth a lesson in one book, best first. */
async function picksOf(book: LibBook): Promise<Pick[]> {
  const out: Pick[] = [];
  for (const ref of book.chapters) {
    const ch = await libFiles.readJson<LibChapter>(`books/${book.id}/ch${String(ref.n).padStart(2, '0')}.json`).catch(() => null);
    for (const p of ch?.pages ?? []) {
      if (p.kind === 'cover' || p.kind === 'blank' || p.kind === 'contents' || p.kind === 'answers') continue;
      if (!KINDS && p.kind !== 'content' && p.kind !== 'activity') continue;
      const figs = KINDS ? p.figures.filter((f) => KINDS.has(f.kind)) : p.figures;
      if (!figs.length) continue;
      const best = Math.max(0, ...p.figures.map((f) => f.simScore));
      if (best < MIN_SIM) continue;
      out.push({ id: p.id, bookId: book.id, chapter: p.chapter, n: p.n, score: best + Math.min(0.3, 0.1 * p.figures.length) });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, PER_BOOK);
}

/** Is this lesson the full thing: the rich animation, its narration, and a check that did not fail? */
async function shortfall(lessonId: string): Promise<string | null> {
  const r = await store.getRecord(lessonId).catch(() => null);
  if (!r) return 'no record';
  if ((r.sceneVersion ?? 1) < 2) return 'only the first-draft animation';
  if (!r.audio?.length) return 'no narration';
  const v = r.verification?.status;
  if (!v || v === 'failed' || v === 'unverified') return `the check against the page: ${v ?? 'missing'}`;
  return null;
}

const catalogs = [await libFiles.readJson<LibCatalog>('catalog.json'), ...(await Promise.all((await libFiles.list('catalogs').catch(() => [])).map((f) => libFiles.readJson<LibCatalog>(f).catch(() => null))))];
const books = catalogs.flatMap((c) => c?.books ?? []).filter((b) => b.ready);
const perBook = await Promise.all(books.map(picksOf));
// the pages that move best first, one book after another in turn, so a stop half-way leaves every book with its best
const picks: Pick[] = [];
for (let round = 0; picks.length < MAX && perBook.some((l) => l.length > round); round++) for (const l of perBook) if (l[round] && picks.length < MAX) picks.push(l[round]!);
say(`${books.length} books, ${picks.length} pages chosen (${KINDS ? `pages with a ${kindsArg === 'real' ? 'real diagram' : [...KINDS].join('/')}` : `figures that score ${MIN_SIM} or more`}${PER_BOOK < 100_000 ? `, at most ${PER_BOOK} a book` : ''}); quality gate ${GATE ? 'on' : 'off'}; ${WHO} has spent $${spentUsd(WHO).toFixed(2)} of $${CAP}`);
if (DRY) { for (const p of picks.slice(0, 12)) console.log(' ', p.id, p.score.toFixed(1)); process.exit(0); }

let next = 0, made = 0, had = 0, failed = 0, remade = 0, short = 0, stopped = '';
// this process's own id, so `kill $(cat premake.pid)` reaches it (and not the pnpm or tsx process around it)
if (!DRY) try { fs.writeFileSync(path.join(workDir, 'premake.pid'), String(process.pid)); } catch { /* a convenience */ }
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => { if (!stopped) { stopped = 'asked to stop'; say(`asked to stop: finishing the ${PAR} pages in hand`); } });
const pulse = setInterval(() => say(`still going: ${line()}; page ${Math.min(next, picks.length)} of ${picks.length}${again.length ? `, ${again.length} to try again` : ''}; memory ${memoryMb()} MB; ${freeGb().toFixed(1)} GB free`), 10 * 60_000);
pulse.unref();
const line = () => `${made} made, ${had} already there, ${remade} made again, ${short} still short, ${failed} failed, $${spentUsd(WHO).toFixed(2)}`;

/** Make (or make again) the page's lesson and wait for it. The lesson id, or null when it failed. */
async function make(p: Pick, remake: boolean): Promise<{ id: string | null; was: 'ready' | 'made' }> {
  const opened = await pageLessons.open(p, { charge: async () => null, remake });
  if (opened.kind === 'ready') return { id: opened.lessonId, was: 'ready' };
  if (opened.kind === 'flight') { await opened.flight.done; return { id: opened.flight.ok ? opened.flight.lessonId : null, was: 'made' }; }
  if (opened.kind === 'elsewhere') return { id: await pageLessons.waitFor(p.id, { timeoutMs: 150_000 }), was: 'made' };
  return { id: null, was: 'made' };
}

/** the pages that failed in the first pass: a slow answer or a lost connection is usually gone a while later */
const again: Pick[] = [];

/** One pass over a list of pages, PAR at a time. In the last pass a page that fails is counted as failed. */
async function pass(list: Pick[], last: boolean) {
  let i = 0;
  const lost = (p: Pick, why: string) => { if (last) { failed++; say(`FAILED ${p.id}${why ? `: ${why}` : ''} (${line()})`); } else { again.push(p); say(`later  ${p.id}: it failed${why ? ` (${why})` : ''}, to be tried again at the end`); } };
  const worker = async () => {
    for (;;) {
      const p = list[i++];
      if (!p || stopped) return;
      if (!last) next = i;
      try {
        assertBudget(CAP, WHO);
        if (freeGb() < MIN_FREE_GB) { stopped = `only ${freeGb().toFixed(1)} GB free on the disk`; return; }
        let r = await make(p, false);
        if (!r.id) { lost(p, ''); continue; }
        if (r.was === 'ready') had++; else made++;
        let why = GATE ? await shortfall(r.id) : null;
        if (why) {
          assertBudget(CAP, WHO);
          const anew = await make(p, true);
          if (anew.id) { remade++; r = anew; why = await shortfall(anew.id); }
          if (why) { short++; say(`SHORT  ${p.id} -> ${r.id}: ${why} (${line()})`); continue; }
        }
        if (r.was === 'made') say(`made   ${p.id} -> ${r.id} (${line()})`);
      } catch (e: any) {
        const msg = String(e?.message || e);
        if (/budget/i.test(msg)) { stopped = msg; return; }
        // a lost sign-in fails every page at once: stop instead of marking hundreds of pages as failed
        if (/UNAUTHENTICATED|invalid authentication|Reauthentication/i.test(msg)) { stopped = 'the Google sign-in has expired (run gcloud auth login, then start this again)'; return; }
        lost(p, msg.slice(0, 140));
      }
    }
  };
  await Promise.all(Array.from({ length: PAR }, worker));
}
await pass(picks, false);
if (!stopped && again.length) {
  say(`the first pass is done (${line()}); a second try for the ${again.length} pages that failed`);
  await pass(again.splice(0), true);
} else failed += again.length;
// lessons write their quiz a moment after they are saved: give the last ones time to finish
await new Promise((r) => setTimeout(r, 15_000));
say(`END ${line()}; memory ${memoryMb()} MB${stopped ? `; stopped: ${stopped}` : ''}`);
process.exit(0);
