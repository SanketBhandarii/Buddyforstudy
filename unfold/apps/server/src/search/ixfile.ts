// The search index on disk (or in the bucket): what is in it and how it is written and read.
//
//   index/current.json                the pointer: which version is live, with its size and checksum
//   index/<version>/meta.json.gz      every document (concepts, figures, pages, chapters, books) and the row table
//   index/<version>/vectors.bin       one row of `dims` signed bytes per vector, rows in the order of the row table
//
// A version is complete before the pointer names it, so a reader never sees half an index. Vectors are stored as
// signed bytes (a quarter of the size of floats): the whole library, about 100,000 rows, is about 75 MB in memory.
// A document may have several rows (a figure: its words and its picture; a page: its summary and its full text).
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { LibDepartment, LibFigureKind, LibLanguage, LibSource, LibSubject } from '@living-book/scene';

export const INDEX_FORMAT = 1;

export type IxBook = {
  id: string; source: LibSource; title: string; series?: string; classLevel: number; subject: LibSubject; subjectLabel: string;
  language: LibLanguage; publisher: string; ready: boolean; credit?: string; sourceUrl?: string; coverUrl?: string;
  chapters: { n: number; title: string; pageCount: number }[];
  /** books outside classes 1..12 have classLevel 0 and a level ('Undergraduate') */
  level?: string; department?: LibDepartment; departments?: LibDepartment[]; collection?: string; licence?: string; licenceUrl?: string;
};

const DEPT_LABEL: Record<LibDepartment, string> = { cse: 'CSE', it: 'IT', me: 'Mechanical', ee: 'Electrical', ece: 'ECE', ce: 'Civil', che: 'Chemical' };
/** Where a book stands, in words: department label, or class/level fallback. */
export const gradeOf = (b: Pick<IxBook, 'classLevel' | 'level' | 'department'>, capital = false) =>
  (b.department ? DEPT_LABEL[b.department] : b.classLevel ? `${capital ? 'Class' : 'class'} ${b.classLevel}` : b.level ?? '');
/** 'Science, class 10' or 'Biology, College': the subject and where the book stands. */
export const subjectAndGrade = (b: Pick<IxBook, 'classLevel' | 'level' | 'subjectLabel'>, capital = false) => [b.subjectLabel, gradeOf(b, capital)].filter(Boolean).join(', ');
/** For ordering books from easy to hard: a book without a class comes after class 12. */
export const gradeRank = (b: Pick<IxBook, 'classLevel'>) => b.classLevel || 13;

/** where a concept is taught: book, chapter, page in the chapter (0: named for the chapter as a whole) */
export type Occ = [bookId: string, chapter: number, page: number];

export type IxConcept = { t: 'concept'; id: string; title: string; key: string; alt?: string[]; occ: Occ[]; n: number; figs: number };
export type IxFigure = {
  t: 'figure'; id: string; title: string; b: string; ch: number; pg: string; kind: LibFigureKind; label?: string; caption?: string; shows?: string;
  tags: string[]; sim: number; idea?: string; img: string; th?: string; w: number; h: number; les?: string;
};
export type IxPage = { t: 'page'; id: string; title: string; snip?: string; b: string; ch: number; n: number; printed?: string; tags: string[]; img: string; th: string; les?: string; figs: number };
export type IxChapter = { t: 'chapter'; id: string; title: string; snip?: string; b: string; ch: number; tags: string[]; pages: number };
export type IxBookDoc = { t: 'book'; id: string; title: string; snip?: string; b: string };
export type IxDoc = IxConcept | IxFigure | IxPage | IxChapter | IxBookDoc;
export type IxType = IxDoc['t'];

/** what a row was made from */
export const ROW = { gist: 0, name: 1, text: 2, image: 3 } as const;

export type IxMeta = {
  format: number; version: string; builtAt: string; model: string; dims: number;
  /** a stored byte divided by `scale` is the original number */
  scale: number;
  books: IxBook[];
  docs: IxDoc[];
  /** for each row: the document it belongs to (rows of one document are next to each other) and what it was made from */
  rowDoc: number[];
  rowKind: number[];
  /** chapter id -> concept keys in the order the chapter teaches them */
  paths: Record<string, string[]>;
};

export type IxPointer = {
  format: number; version: string; builtAt: string; meta: string; vectors: string;
  rows: number; dims: number; docs: number; bytes: number; sha256: string; counts: Record<string, number>;
};

/** A place that holds the index files: the library's index/ folder, a trial folder, or memory in a test. */
export interface IndexFiles { readonly home: string; read(rel: string): Promise<Buffer | null>; write(rel: string, bytes: Buffer | string): Promise<void> }

/** Floats of length 1 to signed bytes. One scale for the whole index, chosen so that the largest number just fits. */
export function quantize(vectors: ArrayLike<number>[], dims: number): { data: Int8Array; scale: number } {
  let max = 1e-6;
  for (const v of vectors) for (let j = 0; j < dims; j++) { const a = Math.abs(v[j]!); if (a > max) max = a; }
  const scale = 127 / max;
  const data = new Int8Array(vectors.length * dims);
  vectors.forEach((v, r) => { for (let j = 0; j < dims; j++) data[r * dims + j] = Math.max(-127, Math.min(127, Math.round(v[j]! * scale))); });
  return { data, scale };
}

export async function writeIndex(files: IndexFiles, meta: IxMeta, vectors: Int8Array, counts: Record<string, number>): Promise<IxPointer> {
  if (vectors.length !== meta.rowDoc.length * meta.dims) throw new Error(`index: ${vectors.length} bytes for ${meta.rowDoc.length} rows of ${meta.dims}`);
  const bytes = Buffer.from(vectors.buffer, vectors.byteOffset, vectors.byteLength);
  const pointer: IxPointer = {
    format: INDEX_FORMAT, version: meta.version, builtAt: meta.builtAt, meta: `${meta.version}/meta.json.gz`, vectors: `${meta.version}/vectors.bin`,
    rows: meta.rowDoc.length, dims: meta.dims, docs: meta.docs.length, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), counts,
  };
  await files.write(pointer.vectors, bytes);
  await files.write(pointer.meta, zlib.gzipSync(Buffer.from(JSON.stringify(meta)), { level: 6 }));
  await files.write('current.json', JSON.stringify(pointer, null, 1)); // last: only now does a reader see the new version
  return pointer;
}

export async function readPointer(files: IndexFiles): Promise<IxPointer | null> {
  const b = await files.read('current.json');
  if (!b) return null;
  try { const p = JSON.parse(b.toString('utf8')) as IxPointer; return p.format === INDEX_FORMAT && p.version ? p : null; } catch { return null; }
}

/** Read one version whole and check it against its pointer. Throws when a file is missing or does not match. */
export async function readIndex(files: IndexFiles, pointer: IxPointer): Promise<{ meta: IxMeta; vectors: Int8Array }> {
  const [metaGz, vec] = await Promise.all([files.read(pointer.meta), files.read(pointer.vectors)]);
  if (!metaGz || !vec) throw new Error(`index ${pointer.version}: files are missing`);
  if (vec.length !== pointer.bytes || vec.length !== pointer.rows * pointer.dims) throw new Error(`index ${pointer.version}: vectors are ${vec.length} bytes, expected ${pointer.bytes}`);
  if (crypto.createHash('sha256').update(vec).digest('hex') !== pointer.sha256) throw new Error(`index ${pointer.version}: vectors do not match their checksum`);
  const meta = JSON.parse(zlib.gunzipSync(metaGz).toString('utf8')) as IxMeta;
  if (meta.version !== pointer.version || meta.rowDoc.length !== pointer.rows || meta.docs.length !== pointer.docs) throw new Error(`index ${pointer.version}: the documents do not match the pointer`);
  return { meta, vectors: new Int8Array(vec.buffer, vec.byteOffset, vec.length) };
}
