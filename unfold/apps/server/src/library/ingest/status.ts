// The run's log and its status files. Status is small JSON written whole each time (write, then rename), so a
// reader never sees half a file and a killed run leaves the last good state.
import fs from 'node:fs';
import path from 'node:path';
import { WORK, bookWorkDir } from './paths.js';

let logFile = path.join(WORK, 'ingest.log');
/** A run beside the NCERT run (open books) keeps its own log. */
export function setLogFile(file: string) { logFile = file; }
const quiet = process.env.INGEST_QUIET === '1';

export function log(line: string): void {
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const text = `${stamp} ${line}`;
  if (!quiet) console.log(text);
  try { fs.mkdirSync(WORK, { recursive: true }); fs.appendFileSync(logFile, text + '\n'); } catch { /* the log must never break the run */ }
}

export function writeJsonAtomic(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1));
  fs.renameSync(tmp, file);
}
export function readJson<T>(file: string): T | null {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; } catch { return null; }
}

export type StageName = 'render' | 'understand' | 'text' | 'boxes' | 'tags' | 'write';
export type ChapterStatus = {
  n: number;
  state: 'pending' | 'done' | 'failed';
  pages: number;
  figures: number;
  /** figures the chapter pass listed that could not be found or did not pass the checks */
  dropped: number;
  /** pages whose text a model read because the PDF's own text was unusable */
  ocrPages: number;
  usd: number;
  ms: number;
  attempts: number;
  error?: string;
  failedAt?: StageName;
  /** the model that understood the chapter (the fallback model is recorded when it had to answer) */
  model?: string;
  finishedAt?: string;
};
export type BookStatus = {
  id: string;
  state: 'pending' | 'running' | 'done' | 'partial' | 'no-archive' | 'failed';
  title: string;
  chapters: ChapterStatus[];
  pages: number;
  figures: number;
  usd: number;
  /** files in the archive that are not chapters (answers, appendices, glossary): seen, not processed */
  extras: string[];
  notes: string[];
  startedAt?: string;
  finishedAt?: string;
  error?: string;
};
export type RunStatus = {
  updatedAt: string;
  pid: number;
  running: boolean;
  paused?: string;
  stopped?: string;
  current?: string;
  spentUsd: number;
  capUsd: number;
  freeGb: number;
  totals: { books: number; done: number; partial: number; failed: number; noArchive: number; pending: number; chapters: number; chaptersDone: number; chaptersFailed: number; pages: number; figures: number };
  books: Record<string, { state: BookStatus['state']; class: number; subject: string; title: string; chapters: number; done: number; failed: number; pages: number; figures: number; usd: number }>;
};

export const bookStatusFile = (bookId: string) => path.join(bookWorkDir(bookId), 'status.json');
export const runStatusFile = path.join(WORK, 'status.json');

export const readBookStatus = (bookId: string) => readJson<BookStatus>(bookStatusFile(bookId));
export const writeBookStatus = (s: BookStatus) => writeJsonAtomic(bookStatusFile(s.id), s);
export const readRunStatus = () => readJson<RunStatus>(runStatusFile);
export const writeRunStatus = (s: RunStatus) => writeJsonAtomic(runStatusFile, s);

/** Free space on the disk that holds the library, in GB. */
export function freeGb(): number {
  fs.mkdirSync(WORK, { recursive: true });
  const st = fs.statfsSync(WORK);
  return (st.bavail * st.bsize) / 1e9;
}
