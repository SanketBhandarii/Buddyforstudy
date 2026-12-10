// Where the library's files live. One layout, two homes: a folder on disk (LIBRARY_DIR; development and ingestion)
// and the prefix `library/` in the bucket (production). Paths are relative and the same in both:
//
//   catalog.json                          the school books with their chapter titles (LibCatalog; the NCERT run)
//   catalogs/<collection>.json            the books of another collection ('open-textbooks'; same shape)
//   books/<bookId>/book.json              one book (LibBook)
//   books/<bookId>/cover.jpg              the book's own cover page (hosted books)
//   books/<bookId>/cover.t.webp           the cover, 320 px wide, a texture for the 3D shelves (see covers.ts)
//   books/<bookId>/cover.colors.json      { main, dark, light }: colours taken from the cover
//   books/<bookId>/ch<NN>.json            one chapter with its pages and figures (LibChapter)
//   books/<bookId>/ch<NN>/p<NNN>.jpg      page image, 1400 px wide
//   books/<bookId>/ch<NN>/p<NNN>.t.webp   page thumbnail, 320 px wide
//   books/<bookId>/ch<NN>/p<NNN>.txt      page text in reading order
//   books/<bookId>/ch<NN>/p<NNN>-f<K>.jpg figure crop (and -f<K>.t.webp, its thumbnail)
//   index/...                             the search index (owned by the search code)
//   _raw/... and _work/...                downloads and work files: never served, never uploaded
//
// Files under books/ are served to the browser at /api/lib/files/<path> (see routes.ts).
import fs from 'node:fs';
import path from 'node:path';
import { Storage } from '@google-cloud/storage';
import { config } from '../config.js';
import { gcloudAuthClient } from '../gemini.js';

export interface LibFiles {
  readonly home: string;
  read(rel: string): Promise<Buffer | null>;
  readJson<T>(rel: string): Promise<T | null>;
  write(rel: string, bytes: Buffer | string, mime?: string): Promise<void>;
  exists(rel: string): Promise<boolean>;
  /** relative paths of the files under a prefix (a folder), not recursive unless `deep` */
  list(prefix: string, deep?: boolean): Promise<string[]>;
}

const MIME: Record<string, string> = { '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.bin': 'application/octet-stream', '.gz': 'application/gzip', '.mind': 'application/octet-stream' };
export const mimeOf = (rel: string) => MIME[path.extname(rel).toLowerCase()] ?? 'application/octet-stream';

/** A relative path with no way out of the library: no "..", no leading slash, a short list of characters. */
export function safeRel(rel: string): string | null {
  const clean = rel.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.split('/').some((s) => s === '..' || s === '.' || !/^[A-Za-z0-9._-]+$/.test(s))) return null;
  return clean;
}

class DiskLib implements LibFiles {
  constructor(readonly home: string) {}
  private p(rel: string) { const s = safeRel(rel); if (!s) throw new Error(`bad library path: ${rel}`); return path.join(this.home, s); }
  async read(rel: string) { try { return await fs.promises.readFile(this.p(rel)); } catch { return null; } }
  async readJson<T>(rel: string) { const b = await this.read(rel); return b ? (JSON.parse(b.toString('utf8')) as T) : null; }
  async write(rel: string, bytes: Buffer | string) {
    const f = this.p(rel);
    await fs.promises.mkdir(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.tmp`; // write then rename, so a reader never sees half a file
    await fs.promises.writeFile(tmp, bytes);
    await fs.promises.rename(tmp, f);
  }
  async exists(rel: string) { try { await fs.promises.access(this.p(rel)); return true; } catch { return false; } }
  async list(prefix: string, deep = false) {
    const root = this.p(prefix);
    const out: string[] = [];
    const walk = async (dir: string) => {
      let entries: fs.Dirent[];
      try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { if (deep) await walk(full); } else if (!e.name.endsWith('.tmp')) out.push(path.relative(this.home, full).split(path.sep).join('/'));
      }
    };
    await walk(root);
    return out.sort();
  }
}

class BucketLib implements LibFiles {
  readonly home: string;
  private bucket;
  private ready: Promise<void>;
  constructor(bucketName: string, private prefix: string) {
    this.home = `gs://${bucketName}/${prefix}`;
    this.bucket = new Storage({ projectId: config.project }).bucket(bucketName);
    // local development uses the gcloud CLI token (see gemini.ts); on Cloud Run the service account is picked up
    this.ready = (config.useGcloudToken ? gcloudAuthClient() : Promise.resolve(undefined)).then((client) => {
      if (client) this.bucket = new Storage({ projectId: config.project, authClient: client as any }).bucket(bucketName);
    });
  }
  private key(rel: string) { const s = safeRel(rel); if (!s) throw new Error(`bad library path: ${rel}`); return `${this.prefix}/${s}`; }
  async read(rel: string) { await this.ready; try { const [b] = await this.bucket.file(this.key(rel)).download(); return b; } catch { return null; } }
  async readJson<T>(rel: string) { const b = await this.read(rel); return b ? (JSON.parse(b.toString('utf8')) as T) : null; }
  async write(rel: string, bytes: Buffer | string, mime?: string) {
    await this.ready;
    const immutable = /\.(jpg|jpeg|png|webp)$/i.test(rel);
    await this.bucket.file(this.key(rel)).save(typeof bytes === 'string' ? Buffer.from(bytes) : bytes, { contentType: mime ?? mimeOf(rel), resumable: false, metadata: { cacheControl: immutable ? 'public, max-age=31536000, immutable' : 'no-cache' } });
  }
  async exists(rel: string) { await this.ready; try { const [ok] = await this.bucket.file(this.key(rel)).exists(); return ok; } catch { return false; } }
  async list(prefix: string, deep = false) {
    await this.ready;
    const base = `${this.key(prefix).replace(/\/+$/, '')}/`;
    const [files] = await this.bucket.getFiles({ prefix: base, ...(deep ? {} : { delimiter: '/' }) });
    return files.map((f) => f.name.slice(this.prefix.length + 1)).sort();
  }
}

/** The main checkout's data folder when the server runs from apps/server (so a worktree needs LIBRARY_DIR). */
const defaultDir = () => path.resolve(process.cwd(), '../../data/library');

export const libFiles: LibFiles = process.env.LIBRARY_DIR
  ? new DiskLib(path.resolve(process.env.LIBRARY_DIR))
  : process.env.STORE === 'cloud'
    ? new BucketLib(process.env.GCS_BUCKET || 'unfold-app-media', process.env.LIBRARY_PREFIX || 'library')
    : new DiskLib(defaultDir());

/** The address the browser uses for a library file. */
export const libUrl = (rel: string) => `${config.publicBase}/api/lib/files/${rel}`;
