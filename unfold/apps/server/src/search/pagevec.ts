// Page vectors: every page of the library as one picture embedding, so a photo of a printed page can be matched to
// the library page it shows (library/match.ts). They are built with the search index (scripts/search/build-index.mts)
// but kept apart from its versions, because the search does not use them:
//
//   index/pages/current.json          the pointer: which version is live, with its size and checksum
//   index/pages/<version>.json        the page ids, in row order, and the scale of the stored numbers
//   index/pages/<version>.bin         one row of `dims` signed bytes per page
//
// A page and a photo go through the same preparation (pagePicture) before they are embedded, so their numbers can be
// compared. About 18,000 pages of 768 numbers are 14 MB in memory and are all compared in a few milliseconds.
import crypto from 'node:crypto';
import sharp from 'sharp';
import type { IndexFiles } from './ixfile.js';

export const PAGEVEC_FORMAT = 1;
export type PageVecMeta = { format: number; version: string; builtAt: string; model: string; dims: number; scale: number; ids: string[] };
export type PageVecPointer = { format: number; version: string; builtAt: string; meta: string; vectors: string; rows: number; dims: number; sha256: string };

/** The picture that is embedded: the page (or the photo) turned upright and at most 768 pixels on its long side. */
export async function pagePicture(image: Buffer): Promise<Buffer> {
  return sharp(image).rotate().resize(768, 768, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
}

export async function writePageVectors(files: IndexFiles, meta: PageVecMeta, data: Int8Array): Promise<PageVecPointer> {
  if (data.length !== meta.ids.length * meta.dims) throw new Error(`page vectors: ${data.length} bytes for ${meta.ids.length} pages of ${meta.dims}`);
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const pointer: PageVecPointer = {
    format: PAGEVEC_FORMAT, version: meta.version, builtAt: meta.builtAt, meta: `pages/${meta.version}.json`, vectors: `pages/${meta.version}.bin`,
    rows: meta.ids.length, dims: meta.dims, sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  };
  await files.write(pointer.vectors, bytes);
  await files.write(pointer.meta, JSON.stringify(meta));
  await files.write('pages/current.json', JSON.stringify(pointer, null, 1)); // last: only now does a reader see it
  return pointer;
}

export type PageNeighbour = { id: string; score: number };

/** The page vectors of one version, in memory. */
export class PageVectors {
  readonly rows: number;
  constructor(readonly meta: PageVecMeta, private data: Int8Array) { this.rows = meta.ids.length; }

  /** The `k` pages most like a vector of length 1 (cosine similarity, from the stored bytes). */
  nearest(v: ArrayLike<number>, k = 5): PageNeighbour[] {
    const d = this.meta.dims, data = this.data, inv = 1 / this.meta.scale;
    const top: { r: number; score: number }[] = [];
    for (let r = 0; r < this.rows; r++) {
      let s = 0;
      const o = r * d;
      for (let j = 0; j < d; j++) s += data[o + j]! * v[j]!;
      s *= inv / this.norm(r); // a stored row is not exactly of length 1 after rounding to bytes
      if (top.length < k || s > top[top.length - 1]!.score) {
        top.push({ r, score: s });
        top.sort((a, b) => b.score - a.score);
        if (top.length > k) top.pop();
      }
    }
    return top.map((t) => ({ id: this.meta.ids[t.r]!, score: t.score }));
  }

  private norms: Float32Array | null = null;
  private norm(r: number): number {
    if (!this.norms) {
      const d = this.meta.dims, inv = 1 / this.meta.scale;
      const norms = new Float32Array(this.rows);
      for (let i = 0; i < this.rows; i++) { let s = 0; for (let j = 0; j < d; j++) { const x = this.data[i * d + j]! * inv; s += x * x; } norms[i] = Math.sqrt(s) || 1; }
      this.norms = norms;
    }
    return this.norms[r]!;
  }
}

export async function readPageVectors(files: IndexFiles): Promise<{ pointer: PageVecPointer; vectors: PageVectors } | null> {
  const pb = await files.read('pages/current.json');
  if (!pb) return null;
  const pointer = JSON.parse(pb.toString('utf8')) as PageVecPointer;
  if (pointer.format !== PAGEVEC_FORMAT) return null;
  const [mb, vb] = await Promise.all([files.read(pointer.meta), files.read(pointer.vectors)]);
  if (!mb || !vb) throw new Error(`page vectors ${pointer.version}: files are missing`);
  if (vb.length !== pointer.rows * pointer.dims || crypto.createHash('sha256').update(vb).digest('hex') !== pointer.sha256) throw new Error(`page vectors ${pointer.version}: the vectors do not match their pointer`);
  const meta = JSON.parse(mb.toString('utf8')) as PageVecMeta;
  if (meta.ids.length !== pointer.rows) throw new Error(`page vectors ${pointer.version}: ${meta.ids.length} ids for ${pointer.rows} rows`);
  return { pointer, vectors: new PageVectors(meta, new Int8Array(vb.buffer, vb.byteOffset, vb.length)) };
}
