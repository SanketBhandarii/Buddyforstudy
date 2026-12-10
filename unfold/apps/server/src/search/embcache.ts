// Embeddings kept on disk by the hash of what was embedded, so a rebuild of the index pays only for texts and pictures
// that changed. One append-only file per model and size; each record is
//   16 bytes  key (the first half of a sha256 of model, size, kind and content)
//    4 bytes  scale (float32): a stored number divided by it is the original
//   dims * 2  the vector as signed 16-bit numbers (plenty: the index itself keeps 8 bits)
// A torn last record (the process was stopped while writing) is ignored when the file is read.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type CacheKind = 'text' | 'image';

export class EmbedCache {
  private map = new Map<string, Float32Array>();
  private fd: number | null = null;
  private readonly rec: number;
  readonly file: string;
  added = 0;

  constructor(dir: string, readonly model: string, readonly dims: number) {
    this.rec = 16 + 4 + dims * 2;
    this.file = path.join(dir, `${model.replace(/[^a-z0-9.-]/gi, '_')}-${dims}.bin`);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(this.file)) {
      const buf = fs.readFileSync(this.file);
      const n = Math.floor(buf.length / this.rec);
      for (let i = 0; i < n; i++) {
        const o = i * this.rec;
        const key = buf.subarray(o, o + 16).toString('hex');
        const scale = buf.readFloatLE(o + 16);
        const v = new Float32Array(dims);
        for (let j = 0; j < dims; j++) v[j] = buf.readInt16LE(o + 20 + j * 2) / scale;
        this.map.set(key, v);
      }
      // cut a torn record off the end so the next append starts on a record boundary
      if (buf.length !== n * this.rec) fs.truncateSync(this.file, n * this.rec);
    }
  }

  get size() { return this.map.size; }

  key(kind: CacheKind, content: string | Buffer): string {
    const h = crypto.createHash('sha256').update(`${this.model}|${this.dims}|${kind}|`);
    h.update(content);
    return h.digest().subarray(0, 16).toString('hex');
  }

  get(key: string): Float32Array | undefined { return this.map.get(key); }

  put(key: string, v: Float32Array) {
    if (v.length !== this.dims) throw new Error(`embed cache: ${v.length} numbers, expected ${this.dims}`);
    this.map.set(key, v);
    let max = 1e-9;
    for (let j = 0; j < v.length; j++) max = Math.max(max, Math.abs(v[j]!));
    const scale = 32767 / max;
    const b = Buffer.alloc(this.rec);
    Buffer.from(key, 'hex').copy(b, 0);
    b.writeFloatLE(scale, 16);
    for (let j = 0; j < v.length; j++) b.writeInt16LE(Math.round(v[j]! * scale), 20 + j * 2);
    if (this.fd === null) this.fd = fs.openSync(this.file, 'a');
    fs.writeSync(this.fd, b);
    this.added++;
  }

  close() { if (this.fd !== null) { fs.closeSync(this.fd); this.fd = null; } }
}
