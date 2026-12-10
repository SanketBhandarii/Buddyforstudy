// Writes the current pictures version onto the address of every figure in the library on disk (see
// src/library/figureurl.ts for why). Run it after the figures were cut again, then upload the chapters:
//
//   cd apps/server && LIBRARY_DIR=<repo>/data/library pnpm exec tsx scripts/library/stamp-figures.mts [--dry]
//
// It looks at every address in every chapter, book and catalogue file, so a figure's picture is stamped wherever it is
// named. Only addresses change: no picture is read or written. Safe to run again (an address is stamped once). It does
// not run while the figures are being cut (that run writes the same chapter files).
import fs from 'node:fs';
import path from 'node:path';
import { figureUrl, FIGURES_VERSION } from '../../src/library/figureurl.js';

const home = process.env.LIBRARY_DIR ? path.resolve(process.env.LIBRARY_DIR) : '';
if (!home || !fs.existsSync(path.join(home, 'books'))) { console.error('set LIBRARY_DIR to the library folder on disk'); process.exit(1); }
const DRY = process.argv.includes('--dry');

const lock = path.join(home, '_work/recrop.pid');
let cutting = 0;
try { const pid = Number(fs.readFileSync(lock, 'utf8')); if (pid) { process.kill(pid, 0); cutting = pid; } } catch { /* no run is going */ }
if (cutting && !DRY) { console.error(`the figures are being cut right now (pid ${cutting}); run this when that has ended`); process.exit(1); }

/** Stamps every figure address inside a JSON value, in place. How many changed. */
function stamp(v: unknown): number {
  if (Array.isArray(v)) { let n = 0; for (let i = 0; i < v.length; i++) { const x = v[i]; if (typeof x === 'string') { const y = fresh(x); if (y !== x) { v[i] = y; n++; } } else n += stamp(x); } return n; }
  if (v && typeof v === 'object') {
    let n = 0;
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) { const x = o[k]; if (typeof x === 'string') { const y = fresh(x); if (y !== x) { o[k] = y; n++; } } else n += stamp(x); }
    return n;
  }
  return 0;
}
const fresh = (s: string) => (s.includes('/api/lib/files/') ? figureUrl(s) : s);

function writeWhole(file: string, text: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

let files = 0, changedFiles = 0, addresses = 0;
function doFile(file: string) {
  let json: unknown, text: string;
  try { text = fs.readFileSync(file, 'utf8'); json = JSON.parse(text); } catch { return; }
  files++;
  const n = stamp(json);
  if (!n) return;
  changedFiles++; addresses += n;
  // a file keeps its layout: book files are written one field a line, chapters and catalogues on one line
  if (!DRY) writeWhole(file, /^[{[]\n/.test(text) ? JSON.stringify(json, null, 1) : JSON.stringify(json));
}

for (const f of ['catalog.json', ...(fs.existsSync(path.join(home, 'catalogs')) ? fs.readdirSync(path.join(home, 'catalogs')).filter((f) => f.endsWith('.json')).map((f) => `catalogs/${f}`) : [])]) doFile(path.join(home, f));
for (const id of fs.readdirSync(path.join(home, 'books')).sort()) {
  const dir = path.join(home, 'books', id);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir).filter((f) => /^(book|ch\d+)\.json$/.test(f))) doFile(path.join(dir, f));
}
console.log(`${DRY ? 'would stamp' : 'stamped'} ${addresses} figure addresses with v=${FIGURES_VERSION} in ${changedFiles} of ${files} files`);
