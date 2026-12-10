// Where the index is kept. Normally under index/ in the library (a folder on disk in development, the bucket in
// production); SEARCH_INDEX_DIR points somewhere else on disk, for a trial build that must not replace the shared one.
import fs from 'node:fs';
import path from 'node:path';
import { libFiles } from '../library/files.js';
import type { IndexFiles } from './ixfile.js';

export function indexFiles(dir = process.env.SEARCH_INDEX_DIR): IndexFiles {
  if (!dir) return { home: `${libFiles.home}/index`, read: (rel) => libFiles.read(`index/${rel}`), write: (rel, bytes) => libFiles.write(`index/${rel}`, bytes) };
  return diskIndexFiles(dir);
}

export function diskIndexFiles(dir: string): IndexFiles {
  const root = path.resolve(dir);
  const at = (rel: string) => { const f = path.resolve(root, rel); if (!f.startsWith(root + path.sep)) throw new Error(`bad index path: ${rel}`); return f; };
  return {
    home: root,
    read: async (rel) => { try { return await fs.promises.readFile(at(rel)); } catch { return null; } },
    write: async (rel, bytes) => {
      const f = at(rel);
      await fs.promises.mkdir(path.dirname(f), { recursive: true });
      const tmp = `${f}.${process.pid}.tmp`; // write then rename, so a reader never sees half a file
      await fs.promises.writeFile(tmp, bytes);
      await fs.promises.rename(tmp, f);
    },
  };
}
