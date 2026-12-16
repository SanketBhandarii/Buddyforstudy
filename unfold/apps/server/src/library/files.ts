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
import crypto from 'node:crypto';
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

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const sha256Hex = (data: Buffer | string) => crypto.createHash('sha256').update(data).digest('hex');
const hmac = (key: Buffer | string, data: string) => crypto.createHmac('sha256', key).update(data).digest();
const encSegment = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encPath = (p: string) => p.split('/').map(encSegment).join('/');

/** Generic S3-compatible bucket reader/writer (Backblaze B2, Cloudflare R2, AWS S3) via AWS SigV4. */
export class S3Lib implements LibFiles {
  readonly home: string;
  private readonly host: string;
  private readonly origin: string;
  private readonly region: string;
  private readonly prefix: string;

  constructor(
    private readonly bucket: string,
    endpoint: string,
    private readonly accessKeyId: string,
    private readonly secretAccessKey: string,
    prefix = '',
    region?: string,
  ) {
    const cleanEp = endpoint.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    this.host = cleanEp;
    this.origin = `https://${cleanEp}`;
    this.prefix = prefix.replace(/^\/+|\/+$/g, '');
    const m = /^s3\.([a-z0-9-]+)\.backblazeb2\.com$/i.exec(cleanEp);
    this.region = region || m?.[1] || 'us-east-1';
    this.home = `s3://${bucket}${this.prefix ? `/${this.prefix}` : ''}`;
  }

  private key(rel: string) {
    const s = safeRel(rel);
    if (!s) throw new Error(`bad library path: ${rel}`);
    return this.prefix ? `${this.prefix}/${s}` : s;
  }

  private async signedFetch(method: 'GET' | 'HEAD' | 'PUT', objectKey: string, query: Record<string, string> = {}, body?: Buffer, extraHeaders: Record<string, string> = {}) {
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = body ? sha256Hex(body) : EMPTY_SHA256;
    const canonicalUri = objectKey ? `/${encSegment(this.bucket)}/${encPath(objectKey)}` : `/${encSegment(this.bucket)}`;
    const qs = Object.keys(query)
      .sort()
      .map((k) => `${encSegment(k)}=${encSegment(query[k]!)}`)
      .join('&');
    const hdrs: Record<string, string> = {
      host: this.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    for (const [k, v] of Object.entries(extraHeaders)) hdrs[k.toLowerCase()] = v.trim();
    const signedNames = Object.keys(hdrs).sort();
    const canonicalHeaders = signedNames.map((k) => `${k}:${hdrs[k]}\n`).join('');
    const signedHeaders = signedNames.join(';');
    const canonicalRequest = `${method}\n${canonicalUri}\n${qs}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256Hex(canonicalRequest)}`;
    const kDate = hmac(`AWS4${this.secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, this.region);
    const kService = hmac(kRegion, 's3');
    const kSigning = hmac(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
    const auth = `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const url = `${this.origin}${canonicalUri}${qs ? `?${qs}` : ''}`;
    const headers: Record<string, string> = { ...hdrs, authorization: auth };
    delete headers.host;
    return fetch(url, { method, headers, body: body ? new Uint8Array(body) : undefined });
  }

  async read(rel: string) {
    const r = await this.signedFetch('GET', this.key(rel));
    if (r.status === 404 || r.status === 403) return null;
    if (!r.ok) throw new Error(`S3 read ${rel}: HTTP ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }

  async readJson<T>(rel: string) {
    const b = await this.read(rel);
    return b ? (JSON.parse(b.toString('utf8')) as T) : null;
  }

  async write(rel: string, bytes: Buffer | string, mime?: string) {
    const buf = typeof bytes === 'string' ? Buffer.from(bytes) : bytes;
    const immutable = /\.(jpg|jpeg|png|webp)$/i.test(rel);
    const r = await this.signedFetch('PUT', this.key(rel), {}, buf, {
      'content-type': mime ?? mimeOf(rel),
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (!r.ok) throw new Error(`S3 write ${rel}: HTTP ${r.status}`);
  }

  async exists(rel: string) {
    const r = await this.signedFetch('HEAD', this.key(rel));
    return r.ok;
  }

  async list(prefix: string, deep = false) {
    const base = `${this.key(prefix).replace(/\/+$/, '')}/`;
    const strip = this.prefix ? this.prefix.length + 1 : 0;
    const out: string[] = [];
    let token: string | undefined;
    for (;;) {
      const q: Record<string, string> = { 'list-type': '2', 'max-keys': '1000', prefix: base };
      if (!deep) q.delimiter = '/';
      if (token) q['continuation-token'] = token;
      const r = await this.signedFetch('GET', '', q);
      if (!r.ok) throw new Error(`S3 list ${prefix}: HTTP ${r.status}`);
      const xml = await r.text();
      for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) out.push(m[1]!.slice(strip));
      const next = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml);
      if (!next) break;
      token = next[1]!;
    }
    return out.sort();
  }
}

/** The main checkout's data folder when the server runs from apps/server (so a worktree needs LIBRARY_DIR). */
const defaultDir = () => path.resolve(process.cwd(), '../../data/library');

const s3Bucket = process.env.S3_BUCKET || process.env.B2_BUCKET || '';
const s3Endpoint = process.env.S3_ENDPOINT || process.env.B2_ENDPOINT || '';
const s3KeyId = process.env.S3_ACCESS_KEY_ID || process.env.B2_KEY_ID || '';
const s3Secret = process.env.S3_SECRET_ACCESS_KEY || process.env.B2_APPLICATION_KEY || '';
const hasS3 = Boolean(s3Bucket && s3Endpoint && s3KeyId && s3Secret);

export const libFiles: LibFiles = process.env.LIBRARY_DIR
  ? new DiskLib(path.resolve(process.env.LIBRARY_DIR))
  : hasS3
    ? new S3Lib(s3Bucket, s3Endpoint, s3KeyId, s3Secret, process.env.S3_PREFIX || '', process.env.S3_REGION || undefined)
    : process.env.STORE === 'cloud'
      ? new BucketLib(process.env.GCS_BUCKET || 'unfold-app-media', process.env.LIBRARY_PREFIX || 'library')
      : new DiskLib(defaultDir());

/** The address the browser uses for a library file. */
export const libUrl = (rel: string) => `${config.publicBase}/api/lib/files/${rel}`;
