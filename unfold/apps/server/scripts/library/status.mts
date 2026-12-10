// How far the ingestion is. Reads _work/status.json and the book status files; changes nothing, calls no model.
//   pnpm exec tsx scripts/library/status.mts [--failed]
import fs from 'node:fs';
import path from 'node:path';
import { WORK } from '../../src/library/ingest/paths.js';
import { readBookStatus, readRunStatus } from '../../src/library/ingest/status.js';

const s = readRunStatus();
if (!s) { console.log('no run yet (_work/status.json is missing)'); process.exit(0); }
let alive = false;
try { process.kill(s.pid, 0); alive = true; } catch { /* not running */ }
const t = s.totals;
const age = Math.round((Date.now() - Date.parse(s.updatedAt)) / 1000);
console.log(`run pid ${s.pid}: ${alive && s.running ? 'RUNNING' : 'not running'} (status written ${age} s ago)`);
if (s.paused) console.log(`PAUSED: ${s.paused}`);
if (s.stopped) console.log(`STOPPED: ${s.stopped}`);
if (s.current) console.log(`now: ${s.current}`);
const running = Object.values(s.books).filter((b) => b.state === 'running').length;
console.log(`books: ${t.done} done, ${running} running, ${t.partial} partial, ${t.failed} failed, ${t.noArchive} without archive, ${t.pending - running} pending (of ${t.books})`);
console.log(`chapters: ${t.chaptersDone} done, ${t.chaptersFailed} failed (the NCERT list has ${t.chapters}); ${t.pages} pages, ${t.figures} figures`);
console.log(`spent (ingest): $${s.spentUsd.toFixed(2)} of $${s.capUsd}; ${s.freeGb} GB free`);
if (process.argv.includes('--failed')) {
  for (const id of Object.keys(s.books)) {
    const b = readBookStatus(id);
    for (const c of b?.chapters ?? []) if (c.state === 'failed') console.log(`  ${id} ch${c.n} (${c.attempts} tries) at ${c.failedAt ?? '?'}: ${c.error}`);
  }
}
const log = path.join(WORK, 'ingest.log');
if (fs.existsSync(log)) console.log(`\nlast lines of ${log}:\n${fs.readFileSync(log, 'utf8').trimEnd().split('\n').slice(-8).join('\n')}`);
