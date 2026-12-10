// Fetches single PDFs of one book from ncert.nic.in, for a book whose archive is broken on the server.
//   pnpm exec tsx scripts/library/fetch-pdfs.mts <bookId> <part> [<part> ...]     part: 01, 02, ..., ps
// Files go to _raw/ncert/<bookId>/ ; the unpack step uses that folder instead of the archive when it exists.
// One request at a time, with a pause, and a file that is already there is not asked for again.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { RAW } from '../../src/library/ingest/paths.js';

const execFileP = promisify(execFile);
const [bookId, ...parts] = process.argv.slice(2);
if (!bookId || !/^[a-z]{4}\d$/.test(bookId) || !parts.length || parts.some((p) => !/^(\d{2}|ps)$/.test(p))) { console.error('usage: fetch-pdfs.mts <bookId> <part> ...'); process.exit(2); }
const dir = path.join(RAW, 'ncert', bookId);
fs.mkdirSync(dir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

for (const part of parts) {
  const name = `${bookId}${part}.pdf`;
  const file = path.join(dir, name);
  if (fs.existsSync(file) && fs.statSync(file).size > 10_000) { console.log(`${name}: already here`); continue; }
  const tmp = `${file}.part`;
  try {
    await execFileP('curl', ['-fsSL', '--max-time', '600', '--retry', '2', '--retry-delay', '5', '-A', 'Mozilla/5.0 (Macintosh) textbook-fetch/1.0', '-o', tmp, `https://ncert.nic.in/textbook/pdf/${name}`]);
    const head = Buffer.alloc(5);
    const fd = fs.openSync(tmp, 'r'); fs.readSync(fd, head, 0, 5, 0); fs.closeSync(fd);
    if (head.toString('latin1') !== '%PDF-') throw new Error('the answer is not a PDF');
    fs.renameSync(tmp, file);
    console.log(`${name}: ok (${fs.statSync(file).size} bytes)`);
  } catch (e: any) {
    fs.rmSync(tmp, { force: true });
    console.log(`${name}: FAILED ${String(e?.message || e).slice(0, 120)}`);
  }
  await sleep(4000);
}
