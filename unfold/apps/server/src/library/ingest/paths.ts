// Where the ingestion reads and writes. Everything is inside the library folder on disk (LIBRARY_DIR):
//
//   _raw/ncert-scope.json            the list of books
//   _raw/ncert/<id>dd.zip            the book archives, as downloaded (never changed here)
//   _work/unpack/<id>/               one archive unpacked (deleted when the book is done)
//   _work/books/<id>/status.json     how far this book is
//   _work/books/<id>/ch<NN>/...      what the models answered for a chapter, kept so a re-run does not pay twice
//   _work/status.json, ingest.log    the whole run
//   books/..., catalog.json          the result (layout in ../files.ts)
//
// The ingestion only ever writes to disk. It refuses to start against the bucket.
import path from 'node:path';
import { libFiles } from '../files.js';

if (!process.env.LIBRARY_DIR) throw new Error('ingest: set LIBRARY_DIR to the library folder on disk (the main checkout\'s data/library)');
if (process.env.STORE === 'cloud' || libFiles.home.startsWith('gs://')) throw new Error('ingest: never runs against the bucket; unset STORE=cloud');

export const HOME = libFiles.home;
export const RAW = path.join(HOME, '_raw');
export const WORK = path.join(HOME, '_work');

export const scopeFile = path.join(RAW, 'ncert-scope.json');
export const rawZip = (bookId: string) => path.join(RAW, 'ncert', `${bookId}dd.zip`);
export const unpackDir = (bookId: string) => path.join(WORK, 'unpack', bookId);
export const bookWorkDir = (bookId: string) => path.join(WORK, 'books', bookId);

export const chKey = (n: number) => `ch${String(n).padStart(2, '0')}`;
export const pKey = (n: number) => `p${String(n).padStart(3, '0')}`;

/** Paths relative to the library folder, as libFiles wants them. */
export const rel = {
  catalog: 'catalog.json',
  book: (bookId: string) => `books/${bookId}/book.json`,
  cover: (bookId: string) => `books/${bookId}/cover.jpg`,
  chapter: (bookId: string, n: number) => `books/${bookId}/${chKey(n)}.json`,
  chapterDir: (bookId: string, n: number) => `books/${bookId}/${chKey(n)}`,
  page: (bookId: string, ch: number, p: number) => `books/${bookId}/${chKey(ch)}/${pKey(p)}.jpg`,
  pageThumb: (bookId: string, ch: number, p: number) => `books/${bookId}/${chKey(ch)}/${pKey(p)}.t.webp`,
  pageText: (bookId: string, ch: number, p: number) => `books/${bookId}/${chKey(ch)}/${pKey(p)}.txt`,
  figure: (bookId: string, ch: number, p: number, k: number) => `books/${bookId}/${chKey(ch)}/${pKey(p)}-f${k}.jpg`,
  figureThumb: (bookId: string, ch: number, p: number, k: number) => `books/${bookId}/${chKey(ch)}/${pKey(p)}-f${k}.t.webp`,
};

/** The address a browser uses for a library file. It has no host in it, so the same files work on a laptop and on
 *  the live site (this is libUrl() with an empty PUBLIC_BASE). */
export const URL_PREFIX = '/api/lib/files/';
export const urlOf = (relPath: string) => `${URL_PREFIX}${relPath}`;
/** The file behind an address (a figure's address may carry a version: '...-f1.jpg?v=2'). */
export const relOfUrl = (url: string) => (url.startsWith(URL_PREFIX) ? url.slice(URL_PREFIX.length).split(/[?#]/)[0]! : null);

export const abs = (relPath: string) => path.join(HOME, relPath);
