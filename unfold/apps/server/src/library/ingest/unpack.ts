// Unpacks one book archive into its own empty folder and says what is in it.
// The archive is untrusted data. Only files whose names look like NCERT's own (letters, digits, .pdf or .jpg) are
// taken out, folders inside the archive are flattened away, and anything that is not a plain file is removed again.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { rawZip, unpackDir } from './paths.js';

const execFileP = promisify(execFile);

export type Archive = {
  dir: string;
  /** chapter number → file, for the files named <id><NN>.pdf */
  chapters: Map<number, string>;
  /** the prelims (cover, title page, contents), if the archive has them */
  prelims?: string;
  /** a ready-made cover picture, if the archive has one (<id>cc.jpg) */
  coverJpg?: string;
  /** other parts found (answers 'an', appendices 'a1', glossary 'gl', ...): listed, not processed */
  extras: string[];
};

const NAME = /^[A-Za-z0-9_-]+\.(pdf|jpg|jpeg)$/i;

/** A book whose archive is broken on the server has its PDFs fetched one by one into _raw/ncert/<id>/
 *  (scripts/library/fetch-pdfs.mts). When that folder exists it is used instead of the archive. */
const singlesDir = (bookId: string) => path.join(path.dirname(rawZip(bookId)), bookId);
function singles(bookId: string): string[] {
  try { return fs.readdirSync(singlesDir(bookId)).filter((n) => NAME.test(n) && n.toLowerCase().startsWith(bookId.toLowerCase())); } catch { return []; }
}

export function archiveState(bookId: string): 'ok' | 'missing' | 'bad' {
  if (singles(bookId).some((n) => /\d{2}\.pdf$/i.test(n))) return 'ok';
  const zip = rawZip(bookId);
  let size = 0;
  try { size = fs.statSync(zip).size; } catch { return 'missing'; }
  if (size < 10_000) return 'bad'; // the site answers a tiny "ERROR" file for a book it no longer offers as an archive
  const fd = fs.openSync(zip, 'r');
  const head = Buffer.alloc(4);
  fs.readSync(fd, head, 0, 4, 0);
  fs.closeSync(fd);
  return head[0] === 0x50 && head[1] === 0x4b ? 'ok' : 'bad';
}

async function listZip(zip: string): Promise<string[]> {
  const { stdout } = await execFileP('zipinfo', ['-1', zip], { maxBuffer: 16 * 1024 * 1024 });
  return stdout.split('\n').map((s) => s.trim()).filter(Boolean);
}

export async function unpack(bookId: string): Promise<Archive> {
  const zip = rawZip(bookId);
  const dir = unpackDir(bookId);
  await fs.promises.rm(dir, { recursive: true, force: true });
  await fs.promises.mkdir(dir, { recursive: true });
  const single = singles(bookId);
  if (single.length) {
    for (const name of single) {
      const from = path.join(singlesDir(bookId), name);
      if ((await fs.promises.lstat(from)).isFile()) await fs.promises.copyFile(from, path.join(dir, name));
    }
    return readArchive(bookId, dir);
  }
  // an entry may sit in a folder ("fees1dd/fees101.pdf"); it may not start with "-" (unzip would read an option)
  const ENTRY = /^[A-Za-z0-9_][A-Za-z0-9_. ()\/-]*$/;
  const wanted = (await listZip(zip)).filter((e) => !e.endsWith('/') && !e.includes('..') && ENTRY.test(e) && NAME.test(path.posix.basename(e)));
  if (!wanted.length) throw new Error(`no PDF files in ${path.basename(zip)}`);
  // -j drops the folders stored in the archive, so nothing can land outside `dir`; names are passed after "--"
  // and brackets are escaped because unzip reads them as patterns
  const escaped = wanted.map((e) => e.replace(/([\[\]*?\\])/g, '\\$1'));
  await execFileP('unzip', ['-q', '-j', '-o', zip, ...escaped, '-d', dir], { maxBuffer: 16 * 1024 * 1024, timeout: 300_000 });
  for (const name of await fs.promises.readdir(dir)) {
    const st = await fs.promises.lstat(path.join(dir, name));
    if (!st.isFile() || !NAME.test(name)) await fs.promises.rm(path.join(dir, name), { recursive: true, force: true });
  }
  return readArchive(bookId, dir);
}

/** What an unpacked folder holds. File names are matched without regard to letter case. */
export async function readArchive(bookId: string, dir = unpackDir(bookId)): Promise<Archive> {
  const names = await fs.promises.readdir(dir);
  const a: Archive = { dir, chapters: new Map(), extras: [] };
  const id = bookId.toLowerCase();
  for (const name of names.sort()) {
    const lower = name.toLowerCase();
    if (!lower.startsWith(id)) { a.extras.push(name); continue; }
    const rest = lower.slice(id.length);
    const ch = /^(\d{2})\.pdf$/.exec(rest);
    if (ch) { const n = Number(ch[1]); if (n >= 1) a.chapters.set(n, path.join(dir, name)); else a.extras.push(name); continue; }
    if (rest === 'ps.pdf') { a.prelims = path.join(dir, name); continue; }
    if (rest === 'cc.jpg' || rest === 'cc.jpeg') { a.coverJpg = path.join(dir, name); continue; }
    a.extras.push(name);
  }
  return a;
}

export async function removeUnpacked(bookId: string): Promise<void> {
  await fs.promises.rm(unpackDir(bookId), { recursive: true, force: true });
}
