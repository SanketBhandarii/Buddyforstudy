// The ingestion run: NCERT archives in, library files out. Resumable: run it again and it does only what is not done
// (failed chapters included). Progress: _work/status.json (whole run) and _work/books/<id>/status.json; log:
// _work/ingest.log.
//
//   pnpm exec tsx scripts/library/ingest.mts --pilot            the five pilot books
//   pnpm exec tsx scripts/library/ingest.mts --all              every book in scope, most used first
//   pnpm exec tsx scripts/library/ingest.mts --books jesc1,jemh1 [--chapters 9,10] [--keep-unpacked]
//   --redo does finished chapters again from the cached model answers (after a change to boxes or tags)
//   options: --book-par 2 (books at a time), --chapter-par 3 (chapters at a time in a book)
//
// Needs LIBRARY_DIR (the main checkout's data/library), SPEND_LEDGER and SPEND_WHO=ingest.
import fs from 'node:fs';
import path from 'node:path';
import { BUDGET_CAP_USD, checkBudget, mapLimit, setPauseListener, WHO } from '../../src/library/ingest/ai.js';
import { processBook } from '../../src/library/ingest/book.js';
import { writeCatalog } from '../../src/library/ingest/catalog.js';
import { libFiles } from '../../src/library/files.js';
import { rel, WORK } from '../../src/library/ingest/paths.js';
import { readScope, runOrder, titleOf, type ScopeBook } from '../../src/library/ingest/scope.js';
import { freeGb, log, readBookStatus, writeRunStatus, type BookStatus, type RunStatus } from '../../src/library/ingest/status.js';
import { spentUsd } from '../../src/spend.js';

const PILOT = ['jesc1', 'jemh1', 'fees1', 'aejm1', 'jhsp1'];
const MIN_FREE_GB = 4;

const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const has = (name: string) => args.includes(name);

if (process.env.SPEND_WHO !== WHO) { console.error(`set SPEND_WHO=${WHO}`); process.exit(1); }
const scope = readScope();
let books: ScopeBook[];
if (has('--all')) books = runOrder(scope);
else if (has('--pilot')) books = PILOT.map((id) => scope.find((b) => b.id === id)!);
else if (opt('--books')) books = opt('--books')!.split(',').map((id) => { const b = scope.find((x) => x.id === id.trim()); if (!b) { console.error(`not in scope: ${id}`); process.exit(1); } return b; });
else { console.error('say which books: --pilot, --all or --books id,id'); process.exit(1); }
const chapters = opt('--chapters')?.split(',').map(Number);
const bookPar = Number(opt('--book-par') ?? 2), chapterPar = Number(opt('--chapter-par') ?? 3);

// one run at a time
const lock = path.join(WORK, 'run.pid');
fs.mkdirSync(WORK, { recursive: true });
try {
  const other = Number(fs.readFileSync(lock, 'utf8'));
  if (other && other !== process.pid) { try { process.kill(other, 0); console.error(`another ingestion run is going (pid ${other}); stop it first or wait`); process.exit(1); } catch { /* stale */ } }
} catch { /* no lock */ }
fs.writeFileSync(lock, String(process.pid));

const statuses = new Map<string, BookStatus>();
for (const b of scope) { const s = readBookStatus(b.id); if (s) statuses.set(b.id, s); }
let paused: string | undefined, stopped: string | undefined, current = new Set<string>();
setPauseListener((p) => { paused = p ? 'the Google sign-in has expired: run "gcloud auth login"' : undefined; writeStatus(); });

function writeStatus(running = true) {
  const t: RunStatus['totals'] = { books: scope.length, done: 0, partial: 0, failed: 0, noArchive: 0, pending: 0, chapters: 0, chaptersDone: 0, chaptersFailed: 0, pages: 0, figures: 0 };
  const per: RunStatus['books'] = {};
  for (const b of scope) {
    const s = statuses.get(b.id);
    const state = s?.state ?? 'pending';
    if (state === 'done') t.done++; else if (state === 'partial') t.partial++; else if (state === 'failed') t.failed++; else if (state === 'no-archive') t.noArchive++; else t.pending++;
    const done = s?.chapters.filter((c) => c.state === 'done').length ?? 0, failed = s?.chapters.filter((c) => c.state === 'failed').length ?? 0;
    t.chapters += b.chapters; t.chaptersDone += done; t.chaptersFailed += failed; t.pages += s?.pages ?? 0; t.figures += s?.figures ?? 0;
    per[b.id] = { state, class: b.classLevel, subject: b.subject, title: titleOf(b), chapters: b.chapters, done, failed, pages: s?.pages ?? 0, figures: s?.figures ?? 0, usd: s?.usd ?? 0 };
  }
  let gb = 0; try { gb = Math.round(freeGb() * 10) / 10; } catch { /* */ }
  writeRunStatus({
    updatedAt: new Date().toISOString(), pid: process.pid, running, ...(paused ? { paused } : {}), ...(stopped ? { stopped } : {}),
    ...(current.size ? { current: [...current].join(', ') } : {}),
    spentUsd: Math.round(spentUsd(WHO) * 100) / 100, capUsd: BUDGET_CAP_USD, freeGb: gb, totals: t, books: per,
  });
}

const isDone = async (b: ScopeBook) => statuses.get(b.id)?.state === 'done' && !chapters && !has('--redo') && (await libFiles.readJson<{ ready: boolean }>(rel.book(b.id)))?.ready === true;

async function pass(list: ScopeBook[], label: string) {
  const todo: ScopeBook[] = [];
  for (const b of list) if (!(await isDone(b))) todo.push(b);
  log(`${label}: ${todo.length} of ${list.length} books to do; spent so far $${spentUsd(WHO).toFixed(2)} of $${BUDGET_CAP_USD}`);
  const res = await mapLimit(todo, bookPar, async (b) => {
    if (stopped) return;
    const gb = freeGb();
    if (gb < MIN_FREE_GB) { stopped = `only ${gb.toFixed(1)} GB free on the disk (the run stops under ${MIN_FREE_GB} GB). Free some space and start the run again.`; log(`STOPPED: ${stopped}`); return; }
    checkBudget(true);
    current.add(b.id); writeStatus();
    try {
      const s = await processBook(b, { chapters, chapterPar, keepUnpacked: has('--keep-unpacked'), redo: has('--redo'), onChange: (x) => { statuses.set(b.id, x); writeStatus(); } });
      statuses.set(b.id, s);
      log(`${b.id}: ${s.state}, ${s.pages} pages, ${s.figures} figures, $${s.usd.toFixed(2)}`);
    } finally { current.delete(b.id); await writeCatalog(); writeStatus(); }
  });
  const fatal = res.find((r) => !r.ok);
  if (fatal && !fatal.ok) throw fatal.error;
}

const timer = setInterval(() => writeStatus(), 30_000);
const finish = (code: number) => { clearInterval(timer); writeStatus(false); try { fs.rmSync(lock); } catch { /* */ } process.exit(code); };
process.on('SIGTERM', () => { stopped = 'stopped by SIGTERM'; log('STOPPED by SIGTERM; start the run again to go on'); finish(143); });
process.on('SIGINT', () => { stopped = 'stopped by Ctrl-C'; log('STOPPED by Ctrl-C; start the run again to go on'); finish(130); });

try {
  checkBudget(true);
  log(`START ${books.length} books (pid ${process.pid}), ${freeGb().toFixed(1)} GB free`);
  await writeCatalog();
  await pass(books, 'pass 1');
  // chapters that failed get one more try in this run; what still fails waits for the next run
  const again = books.filter((b) => statuses.get(b.id)?.chapters.some((c) => c.state === 'failed'));
  if (again.length && !stopped) await pass(again, 'pass 2 (failed chapters)');
  await writeCatalog();
  const t = [...statuses.values()].filter((s) => books.some((b) => b.id === s.id));
  log(`END ${t.filter((s) => s.state === 'done').length}/${books.length} books done, ${t.reduce((s, x) => s + x.pages, 0)} pages, ${t.reduce((s, x) => s + x.figures, 0)} figures; ${WHO} spent $${spentUsd(WHO).toFixed(2)}${stopped ? `; ${stopped}` : ''}`);
  finish(stopped ? 2 : 0);
} catch (e: any) {
  stopped = `${e?.name ?? 'Error'}: ${String(e?.message || e).slice(0, 300)}`;
  log(`STOPPED: ${stopped}`);
  finish(2);
}
