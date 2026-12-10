// Storage behind one small interface: local disk for development, Cloud Storage + Firestore in production.
import fs from 'node:fs/promises';
import path from 'node:path';
import { Storage } from '@google-cloud/storage';
import { Firestore, FieldPath } from '@google-cloud/firestore';
import { config } from './config.js';
import { FileMemo, type MemoFile } from './filememo.js';
import { gcloudAuthClient } from './gemini.js';
import type { ExperienceRecord } from '@living-book/scene';
import type { StoryDoc } from './story/types.js';
import type { PageEntry } from './story/pages.js';

export type UserDoc = { uid: string; name?: string; email?: string; picture?: string; createdAt: string; lastSeenAt: string };
/** Who a reader is and which class they are in (see profile.ts). Kept on the reader's user document, field `profile`. */
export type ProfileDoc = {
  role?: 'student' | 'teacher' | 'parent'; department?: string; departments?: string[]; classLevel?: number; classes?: number[]; subjects?: string[];
  onboardedAt?: string; updatedAt: string;
};
export type LessonDoc = {
  experienceId: string; title: string; subject: string; kind: string; language: string; pageImageUrl: string;
  openedAt: string; lastAt: string; opens: number; steps: number; totalSteps: number; completed: boolean; seconds: number; questions: number;
  quiz?: { score: number; total: number; at: string; best: number; attempts: number };
};

/** A long generation (short video, chapter film) that runs in the background and outlives the page that asked for it. */
export type JobKind = 'short' | 'chapter' | 'story';
export type JobStatus = 'queued' | 'running' | 'ready' | 'failed';
export type JobSection = { page: number; concept: string; score: number; status: 'waiting' | 'making' | 'recording' | 'done' | 'skipped'; experienceId?: string; thumb?: string; title?: string };
export type JobDoc = {
  id: string; kind: JobKind; owner: string; createdAt: string; updatedAt: number;
  status: JobStatus; stage: string; detail: string; attempts: number;
  input: { url: string; mime: string; name?: string };
  options: { seconds?: number; sections?: number; pages?: string[] };
  title?: string; subject?: string; grade?: string; pages?: number; sections?: JobSection[]; questions?: string[];
  experienceId?: string; storyId?: string; url?: string; poster?: string; seconds?: number; error?: string;
};

/** A developer's API key. Only the SHA-256 hash of the key is kept (it is also the document id); the key itself is
 *  shown once, when it is made. Secret keys call the REST API from a server; publishable keys open the scanner
 *  embed on the sites listed in `origins`. */
export type DevKeyKind = 'secret' | 'publishable';
export type DevKeyDoc = {
  hash: string; id: string; owner: string; name: string; kind: DevKeyKind;
  prefix: string; last4: string; origins: string[];
  createdAt: string; lastUsedAt?: string; revokedAt?: string; uses: number;
  /** a publishable key in full: it is public by design (it sits in partners' web pages), so the dashboard may show it */
  plain?: string;
};
/** Lessons made with a developer's keys on one day (IST), in total and per key. */
export type DevUsageDoc = { owner: string; day: string; total: number; byKey: Record<string, number> };
/** The one lesson of a page of a library book, shared by every reader (collection lib_lessons; the key is the page
 *  id). It is 'making' while the first reader's lesson is being made (`updatedAt` moves while the maker is alive;
 *  `usable` says its first version can already be opened) and 'ready' when it is whole. */
export type LibLessonDoc = {
  pageId: string; bookId: string; chapter: number; lessonId: string; status: 'making' | 'ready'; usable?: boolean;
  startedAt: number; updatedAt: number; readyAt?: string; title?: string; verification?: string;
};

export interface Store {
  putFile(experienceId: string, name: string, bytes: Buffer, mime: string): Promise<string>; // returns URL path
  getFile(experienceId: string, name: string): Promise<{ bytes: Buffer; mime: string } | null>;
  putRecord(rec: ExperienceRecord): Promise<void>;
  patchRecord(id: string, patch: Partial<ExperienceRecord>): Promise<void>;
  getRecord(id: string): Promise<ExperienceRecord | null>;
  listRecords(ownerId: string, limit?: number): Promise<ExperienceRecord[]>;
  deleteOwner(ownerId: string): Promise<number>;
  // a signed-in reader's progress
  getUser(uid: string): Promise<UserDoc | null>;
  putUser(uid: string, doc: Partial<UserDoc>): Promise<void>;
  getLesson(uid: string, experienceId: string): Promise<LessonDoc | null>;
  putLesson(uid: string, experienceId: string, doc: Partial<LessonDoc>): Promise<void>;
  listLessons(uid: string, limit?: number): Promise<LessonDoc[]>;
  // a signed-in reader's profile (onboarding); `ifEmpty` writes only when the account has none, atomically, and the
  // answer is the profile stored afterwards
  getProfile(uid: string): Promise<ProfileDoc | null>;
  putProfile(uid: string, profile: ProfileDoc, opts?: { ifEmpty?: boolean }): Promise<ProfileDoc>;
  deleteRecord(id: string): Promise<void>;
  // background jobs
  putJob(doc: JobDoc): Promise<void>;
  patchJob(id: string, patch: Partial<JobDoc>): Promise<void>;
  getJob(id: string): Promise<JobDoc | null>;
  listJobs(owner: string, limit?: number): Promise<JobDoc[]>;
  /** queued, or running with no heartbeat for `staleMs` → running, atomically; null when another runner has it */
  claimJob(id: string, staleMs: number): Promise<JobDoc | null>;
  deleteJob(id: string): Promise<void>;
  /** count one use against `key` (which carries the day); false once `limit` is reached */
  bumpQuota(key: string, limit: number): Promise<{ allowed: boolean; used: number }>;
  peekQuota(key: string): Promise<number>;
  // developer platform: API keys and their daily usage
  putDevKey(doc: DevKeyDoc): Promise<void>;
  getDevKey(hash: string): Promise<DevKeyDoc | null>;
  patchDevKey(hash: string, patch: Partial<DevKeyDoc>): Promise<void>;
  listDevKeys(owner: string): Promise<DevKeyDoc[]>;
  /** count one lesson for `owner` on `day` (and for the key); false once `limit` is reached */
  bumpDevUsage(owner: string, day: string, keyId: string, limit: number): Promise<{ allowed: boolean; used: number }>;
  getDevUsage(owner: string, days: string[]): Promise<DevUsageDoc[]>;
  // stories made alive (see story/types.ts)
  putStory(doc: StoryDoc): Promise<void>;
  patchStory(id: string, patch: Partial<StoryDoc>): Promise<void>;
  getStory(id: string): Promise<StoryDoc | null>;
  listStories(owner: string, limit?: number): Promise<StoryDoc[]>;
  // story pages recognised from photos, shared by everyone (see story/pages.ts)
  putPageEntry(entry: PageEntry): Promise<void>;
  listPageEntries(): Promise<PageEntry[]>;
  // the shared lesson of each library page (see library/lessons.ts)
  getLibLesson(pageId: string): Promise<LibLessonDoc | null>;
  listLibLessons(bookId: string): Promise<LibLessonDoc[]>;
  /** every library page that has its lesson, in all books (the search engine asks now and then) */
  listReadyLibLessons(): Promise<{ pageId: string; lessonId: string }[]>;
  /** take the right to make a page's lesson: `doc` is written when the page has no lesson and nobody is making one
   *  (or its maker has been silent for `staleMs`); the answer is the entry that is stored afterwards. Atomic. */
  claimLibLesson(doc: LibLessonDoc, staleMs: number): Promise<LibLessonDoc>;
  /** change the entry, only while it still names `lessonId` */
  patchLibLesson(pageId: string, lessonId: string, patch: Partial<LibLessonDoc>): Promise<void>;
  /** remove the entry, only while it still names `lessonId` */
  dropLibLesson(pageId: string, lessonId: string): Promise<void>;

  // ---- trust and safety (reports.ts, account.ts): additions only
  /** a reader's report of a mistake in a lesson or a story (collection reports) */
  putReport(doc: ReportDoc): Promise<void>;
  listReports(limit?: number): Promise<ReportDoc[]>;
  /** reports keep no name; when a reader deletes their data, the reports they sent keep only "deleted" as the sender */
  forgetReporter(reporter: string): Promise<number>;
  /** the user document (with the profile in it) */
  deleteUser(uid: string): Promise<void>;
  /** every progress document of a reader (users/{uid}/lessons); the answer is how many */
  deleteLessons(uid: string): Promise<number>;
  /** every file saved under one folder id (a lesson, a job's upload, a chapter film, a story) */
  deleteFolder(id: string): Promise<void>;
  /** a story document and all of its files */
  deleteStory(id: string): Promise<void>;
  /** the shared page index entries of one story, so a new scan of its pages no longer finds it */
  deletePageEntries(storyId: string): Promise<number>;
  /** daily counts whose key starts with `prefix` (they carry the reader's id) */
  deleteQuotaPrefix(prefix: string): Promise<number>;
  /** learning events in BigQuery that could not be deleted yet (rows in the streaming buffer); retried later */
  putDeletion(doc: DeletionDoc): Promise<void>;
  listDeletions(): Promise<DeletionDoc[]>;
  dropDeletion(id: string): Promise<void>;
}

/** A reader's report of a mistake. `reporter` is the uid or the device's anonymous id, nothing more. */
export type ReportKind = 'wrong-fact' | 'wrong-place' | 'voice' | 'not-for-children' | 'other';
export type ReportDoc = {
  id: string; createdAt: string; kind: ReportKind; note?: string;
  target: 'lesson' | 'story'; targetId: string; step?: number; totalSteps?: number; title?: string;
  /** who else sees what was reported: a library lesson or a homepage sample is seen by everyone */
  shared: 'library' | 'sample' | 'other';
  reporter: string; signedIn: boolean; status: 'new';
};
/** A deletion of learning events still to finish: rows of `uid` or of the `owners` written up to `before`. */
export type DeletionDoc = { id: string; uid: string | null; owners: string[]; before: string; requestedAt: string; notBefore: number; attempts: number };

const MIME_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'audio/wav': 'wav', 'audio/mpeg': 'mp3', 'video/mp4': 'mp4', 'application/octet-stream': 'bin', 'application/json': 'json' };
const fileName = (name: string, mime: string) => (name.includes('.') ? name : `${name}.${MIME_EXT[mime] ?? 'bin'}`);
const safeId = (id: string) => path.basename(id).replace(/[^A-Za-z0-9_-]/g, '');
/** Firestore refuses an array inside an array (a lesson's text boxes, a scene's points): such an inner array is kept
 *  as {__json: "..."} and read back as it was. Records saved before keep their arrays and read the same. */
function packNested(v: any, inArray = false): any {
  if (Array.isArray(v)) return inArray ? { __json: JSON.stringify(v) } : v.map((x) => packNested(x, true));
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, packNested(x)]));
  return v;
}
function unpackNested(v: any): any {
  if (Array.isArray(v)) return v.map(unpackNested);
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    if (typeof v.__json === 'string' && Object.keys(v).length === 1) { try { return JSON.parse(v.__json); } catch { return v; } }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpackNested(x)]));
  }
  return v;
}
/** files larger than this are not kept in memory after they are served (a story has dozens of 4 MB clips) */
const MEMO_MAX = 3 * 1024 * 1024;

export class LocalStore implements Store {
  constructor(private root = path.resolve(config.dataDir)) {}
  private dir(id: string) { return path.join(this.root, 'experiences', safeId(id)); }
  async putFile(id: string, name: string, bytes: Buffer, mime: string) {
    await fs.mkdir(this.dir(id), { recursive: true });
    const file = fileName(name, mime);
    await fs.writeFile(path.join(this.dir(id), file), bytes);
    await fs.writeFile(path.join(this.dir(id), `${file}.mime`), mime);
    return `${config.publicBase}/api/files/${safeId(id)}/${file}`;
  }
  async getFile(id: string, name: string) {
    try {
      const safe = path.basename(name);
      const bytes = await fs.readFile(path.join(this.dir(id), safe));
      const mime = await fs.readFile(path.join(this.dir(id), `${safe}.mime`), 'utf8').catch(() => 'application/octet-stream');
      return { bytes, mime };
    } catch { return null; }
  }
  async putRecord(rec: ExperienceRecord) {
    await fs.mkdir(this.dir(rec.id), { recursive: true });
    await fs.writeFile(path.join(this.dir(rec.id), 'record.json'), JSON.stringify(rec));
  }
  async getRecord(id: string) {
    try { return JSON.parse(await fs.readFile(path.join(this.dir(id), 'record.json'), 'utf8')) as ExperienceRecord; } catch { return null; }
  }

  async patchRecord(id: string, patch: Partial<ExperienceRecord>) {
    const rec = await this.getRecord(id); if (!rec) return;
    await fs.writeFile(path.join(this.dir(id), 'record.json'), JSON.stringify({ ...rec, ...patch }));
  }
  private userDir(uid: string) { return path.join(this.root, 'users', safeId(uid)); }
  async getUser(uid: string) { try { return JSON.parse(await fs.readFile(path.join(this.userDir(uid), 'user.json'), 'utf8')); } catch { return null; } }
  async putUser(uid: string, doc: Partial<UserDoc>) { await fs.mkdir(this.userDir(uid), { recursive: true }); const cur = (await this.getUser(uid)) ?? {}; await fs.writeFile(path.join(this.userDir(uid), 'user.json'), JSON.stringify({ ...cur, ...doc, uid })); }
  async getProfile(uid: string) { const u = (await this.getUser(uid)) as (UserDoc & { profile?: ProfileDoc }) | null; return u?.profile ?? null; }
  private profileTurn: Promise<unknown> = Promise.resolve();
  putProfile(uid: string, profile: ProfileDoc, opts: { ifEmpty?: boolean } = {}): Promise<ProfileDoc> {
    // one write at a time, so "only if empty" holds when two devices sign in at once
    const run = this.profileTurn.then(async () => {
      const cur = await this.getProfile(uid);
      if (opts.ifEmpty && cur) return cur;
      await this.putUser(uid, { profile } as Partial<UserDoc>);
      return profile;
    });
    this.profileTurn = run.catch(() => {});
    return run;
  }
  async getLesson(uid: string, experienceId: string) { try { return JSON.parse(await fs.readFile(path.join(this.userDir(uid), 'lessons', `${safeId(experienceId)}.json`), 'utf8')); } catch { return null; } }
  async putLesson(uid: string, experienceId: string, doc: Partial<LessonDoc>) { await fs.mkdir(path.join(this.userDir(uid), 'lessons'), { recursive: true }); const cur = (await this.getLesson(uid, experienceId)) ?? {}; await fs.writeFile(path.join(this.userDir(uid), 'lessons', `${safeId(experienceId)}.json`), JSON.stringify({ ...cur, ...doc, experienceId })); }
  async listLessons(uid: string, limit = 100) {
    const dir = path.join(this.userDir(uid), 'lessons');
    const files = await fs.readdir(dir).catch(() => [] as string[]);
    const docs: LessonDoc[] = [];
    for (const f of files) { try { docs.push(JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'))); } catch { /* skip */ } }
    return docs.sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || '')).slice(0, limit);
  }  async deleteRecord(id: string) { await fs.rm(this.dir(id), { recursive: true, force: true }); }
  private jobFile(id: string) { return path.join(this.root, 'jobs', `${safeId(id)}.json`); }
  async putJob(doc: JobDoc) { await fs.mkdir(path.join(this.root, 'jobs'), { recursive: true }); await fs.writeFile(this.jobFile(doc.id), JSON.stringify(doc)); }
  async patchJob(id: string, patch: Partial<JobDoc>) { const cur = await this.getJob(id); if (cur) await this.putJob({ ...cur, ...patch }); }
  async getJob(id: string) { try { return JSON.parse(await fs.readFile(this.jobFile(id), 'utf8')) as JobDoc; } catch { return null; } }
  async listJobs(owner: string, limit = 100) {
    const files = await fs.readdir(path.join(this.root, 'jobs')).catch(() => [] as string[]);
    const docs: JobDoc[] = [];
    for (const f of files) { try { const d = JSON.parse(await fs.readFile(path.join(this.root, 'jobs', f), 'utf8')) as JobDoc; if (d.owner === owner) docs.push(d); } catch { /* skip */ } }
    return docs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  private claiming = Promise.resolve<unknown>(null);
  async claimJob(id: string, staleMs: number) {
    const next = this.claiming.then(async () => {
      const d = await this.getJob(id); if (!d) return null;
      const free = d.status === 'queued' || (d.status === 'running' && Date.now() - d.updatedAt > staleMs);
      if (!free) return null;
      const claimed = { ...d, status: 'running' as const, updatedAt: Date.now(), attempts: (d.attempts ?? 0) + 1 };
      await this.putJob(claimed); return claimed;
    });
    this.claiming = next.catch(() => null);
    return next;
  }
  async deleteJob(id: string) { await fs.rm(this.jobFile(id), { force: true }); }
  private quota = new Map<string, number>();
  async bumpQuota(key: string, limit: number) { const used = this.quota.get(key) ?? 0; if (used >= limit) return { allowed: false, used }; this.quota.set(key, used + 1); return { allowed: true, used: used + 1 }; }
  async peekQuota(key: string) { return this.quota.get(key) ?? 0; }
  async listRecords(ownerId: string, limit = 50) {
    const base = path.join(this.root, 'experiences');
    let ids: string[] = [];
    try { ids = await fs.readdir(base); } catch { return []; }
    const recs: ExperienceRecord[] = [];
    for (const id of ids) { const r = await this.getRecord(id); if (r && r.ownerId === ownerId) recs.push(r); }
    return recs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  async deleteOwner(ownerId: string) {
    const recs = await this.listRecords(ownerId, 10000);
    for (const r of recs) await fs.rm(this.dir(r.id), { recursive: true, force: true });
    return recs.length;
  }
  private devKeyFile(hash: string) { return path.join(this.root, 'devkeys', `${safeId(hash)}.json`); }
  async putDevKey(doc: DevKeyDoc) { await fs.mkdir(path.join(this.root, 'devkeys'), { recursive: true }); await fs.writeFile(this.devKeyFile(doc.hash), JSON.stringify(doc)); }
  async getDevKey(hash: string) { try { return JSON.parse(await fs.readFile(this.devKeyFile(hash), 'utf8')) as DevKeyDoc; } catch { return null; } }
  async patchDevKey(hash: string, patch: Partial<DevKeyDoc>) { const cur = await this.getDevKey(hash); if (cur) await this.putDevKey({ ...cur, ...patch }); }
  async listDevKeys(owner: string) {
    const dir = path.join(this.root, 'devkeys');
    const files = await fs.readdir(dir).catch(() => [] as string[]);
    const docs: DevKeyDoc[] = [];
    for (const f of files) { try { const d = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')) as DevKeyDoc; if (d.owner === owner) docs.push(d); } catch { /* skip */ } }
    return docs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  private usageFile(owner: string, day: string) { return path.join(this.root, 'devusage', `${safeId(owner)}_${day}.json`); }
  private usageChain = Promise.resolve<unknown>(null);
  async bumpDevUsage(owner: string, day: string, keyId: string, limit: number) {
    const next = this.usageChain.then(async () => {
      const cur = (await this.getDevUsage(owner, [day]))[0] ?? { owner, day, total: 0, byKey: {} };
      if (cur.total >= limit) return { allowed: false, used: cur.total };
      const doc: DevUsageDoc = { ...cur, total: cur.total + 1, byKey: { ...cur.byKey, [keyId]: (cur.byKey[keyId] ?? 0) + 1 } };
      await fs.mkdir(path.join(this.root, 'devusage'), { recursive: true });
      await fs.writeFile(this.usageFile(owner, day), JSON.stringify(doc));
      return { allowed: true, used: doc.total };
    });
    this.usageChain = next.catch(() => null);
    return next;
  }
  async getDevUsage(owner: string, days: string[]) {
    const out: DevUsageDoc[] = [];
    for (const day of days) { try { out.push(JSON.parse(await fs.readFile(this.usageFile(owner, day), 'utf8'))); } catch { /* no lessons that day */ } }
    return out;
  }
  private storyFile(id: string) { return path.join(this.root, 'stories', `${safeId(id)}.json`); }
  async putStory(doc: StoryDoc) { await fs.mkdir(path.join(this.root, 'stories'), { recursive: true }); await fs.writeFile(this.storyFile(doc.id), JSON.stringify(doc)); }
  async patchStory(id: string, patch: Partial<StoryDoc>) { const cur = await this.getStory(id); if (cur) await this.putStory({ ...cur, ...patch }); }
  async getStory(id: string) { try { return JSON.parse(await fs.readFile(this.storyFile(id), 'utf8')) as StoryDoc; } catch { return null; } }
  async listStories(owner: string, limit = 100) {
    const files = await fs.readdir(path.join(this.root, 'stories')).catch(() => [] as string[]);
    const docs: StoryDoc[] = [];
    for (const f of files) { try { const d = JSON.parse(await fs.readFile(path.join(this.root, 'stories', f), 'utf8')) as StoryDoc; if (d.owner === owner) docs.push(d); } catch { /* skip */ } }
    return docs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  async putPageEntry(entry: PageEntry) { await fs.mkdir(path.join(this.root, 'pageindex'), { recursive: true }); await fs.writeFile(path.join(this.root, 'pageindex', `${safeId(entry.id)}.json`), JSON.stringify(entry)); }
  async listPageEntries() {
    const dir = path.join(this.root, 'pageindex');
    const files = await fs.readdir(dir).catch(() => [] as string[]);
    const out: PageEntry[] = [];
    for (const f of files) { try { out.push(JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'))); } catch { /* skip */ } }
    return out;
  }
  private libLessonFile(pageId: string) { return path.join(this.root, 'lib_lessons', `${safeId(pageId)}.json`); }
  private libChain = Promise.resolve<unknown>(null); // one change at a time, so a claim is atomic in this process
  private libTurn<T>(fn: () => Promise<T>): Promise<T> { const next = this.libChain.then(fn); this.libChain = next.catch(() => null); return next; }
  private async putLibLesson(doc: LibLessonDoc) { await fs.mkdir(path.join(this.root, 'lib_lessons'), { recursive: true }); await fs.writeFile(this.libLessonFile(doc.pageId), JSON.stringify(doc)); }
  async getLibLesson(pageId: string) { try { return JSON.parse(await fs.readFile(this.libLessonFile(pageId), 'utf8')) as LibLessonDoc; } catch { return null; } }
  async listLibLessons(bookId: string) {
    const files = (await fs.readdir(path.join(this.root, 'lib_lessons')).catch(() => [] as string[])).filter((f) => f.startsWith(`${safeId(bookId)}-`));
    const docs: LibLessonDoc[] = [];
    for (const f of files) { try { const d = JSON.parse(await fs.readFile(path.join(this.root, 'lib_lessons', f), 'utf8')) as LibLessonDoc; if (d.bookId === bookId) docs.push(d); } catch { /* skip */ } }
    return docs;
  }
  async listReadyLibLessons() {
    const out: { pageId: string; lessonId: string }[] = [];
    for (const f of await fs.readdir(path.join(this.root, 'lib_lessons')).catch(() => [] as string[])) {
      try { const d = JSON.parse(await fs.readFile(path.join(this.root, 'lib_lessons', f), 'utf8')) as LibLessonDoc; if (d.status === 'ready') out.push({ pageId: d.pageId, lessonId: d.lessonId }); } catch { /* skip */ }
    }
    return out;
  }
  claimLibLesson(doc: LibLessonDoc, staleMs: number) {
    return this.libTurn(async () => {
      const cur = await this.getLibLesson(doc.pageId);
      if (cur && (cur.status === 'ready' || Date.now() - cur.updatedAt < staleMs)) return cur;
      await this.putLibLesson(doc);
      return doc;
    });
  }
  patchLibLesson(pageId: string, lessonId: string, patch: Partial<LibLessonDoc>) {
    return this.libTurn(async () => { const cur = await this.getLibLesson(pageId); if (cur?.lessonId === lessonId) await this.putLibLesson({ ...cur, ...patch, pageId: cur.pageId, lessonId }); });
  }
  dropLibLesson(pageId: string, lessonId: string) {
    return this.libTurn(async () => { const cur = await this.getLibLesson(pageId); if (cur?.lessonId === lessonId) await fs.rm(this.libLessonFile(pageId), { force: true }); });
  }

  // ---- trust and safety (reports.ts, account.ts)
  private async jsonDir<T>(sub: string): Promise<T[]> {
    const dir = path.join(this.root, sub);
    const files = await fs.readdir(dir).catch(() => [] as string[]);
    const out: T[] = [];
    for (const f of files) { try { out.push(JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'))); } catch { /* skip */ } }
    return out;
  }
  async putReport(doc: ReportDoc) { await fs.mkdir(path.join(this.root, 'reports'), { recursive: true }); await fs.writeFile(path.join(this.root, 'reports', `${safeId(doc.id)}.json`), JSON.stringify(doc)); }
  async listReports(limit = 200) { return (await this.jsonDir<ReportDoc>('reports')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit); }
  async forgetReporter(reporter: string) {
    let n = 0;
    for (const r of await this.jsonDir<ReportDoc>('reports')) if (r.reporter === reporter) { await this.putReport({ ...r, reporter: 'deleted' }); n++; }
    return n;
  }
  async deleteUser(uid: string) { await fs.rm(path.join(this.userDir(uid), 'user.json'), { force: true }); }
  async deleteLessons(uid: string) {
    const dir = path.join(this.userDir(uid), 'lessons');
    const n = (await fs.readdir(dir).catch(() => [] as string[])).length;
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rmdir(this.userDir(uid)).catch(() => { /* not empty, or gone */ });
    return n;
  }
  async deleteFolder(id: string) { if (safeId(id)) await fs.rm(this.dir(id), { recursive: true, force: true }); }
  async deleteStory(id: string) { await fs.rm(this.storyFile(id), { force: true }); await this.deleteFolder(id); }
  async deletePageEntries(storyId: string) {
    let n = 0;
    for (const e of await this.jsonDir<PageEntry>('pageindex')) if (e.storyId === storyId) { await fs.rm(path.join(this.root, 'pageindex', `${safeId(e.id)}.json`), { force: true }); n++; }
    return n;
  }
  async deleteQuotaPrefix(prefix: string) { let n = 0; for (const k of [...this.quota.keys()]) if (k.startsWith(prefix)) { this.quota.delete(k); n++; } return n; }
  async putDeletion(doc: DeletionDoc) { await fs.mkdir(path.join(this.root, 'deletions'), { recursive: true }); await fs.writeFile(path.join(this.root, 'deletions', `${safeId(doc.id)}.json`), JSON.stringify(doc)); }
  async listDeletions() { return this.jsonDir<DeletionDoc>('deletions'); }
  async dropDeletion(id: string) { await fs.rm(path.join(this.root, 'deletions', `${safeId(id)}.json`), { force: true }); }
}

/** Cloud Storage for files (served through the API with long cache headers) and Firestore for records. */
export class CloudStore implements Store {
  private bucket;
  private db;
  private memo = new FileMemo();
  private ready: Promise<void>;
  constructor(bucketName: string, databaseId: string) {
    // In local development the gcloud CLI token is used (see gemini.ts); on Cloud Run the service account is picked up automatically.
    const auth = config.useGcloudToken ? gcloudAuthClient() : Promise.resolve(undefined);
    this.bucket = new Storage({ projectId: config.project }).bucket(bucketName);
    this.db = new Firestore({ projectId: config.project, databaseId, ignoreUndefinedProperties: true });
    this.ready = auth.then((client) => {
      if (!client) return;
      this.bucket = new Storage({ projectId: config.project, authClient: client as any }).bucket(bucketName);
      this.db = new Firestore({ projectId: config.project, databaseId, authClient: client as any, ignoreUndefinedProperties: true });
    });
  }
  private objectPath(id: string, file: string) { return `experiences/${safeId(id)}/${file}`; }
  async putFile(id: string, name: string, bytes: Buffer, mime: string) {
    await this.ready;
    const file = fileName(name, mime);
    await this.bucket.file(this.objectPath(id, file)).save(bytes, { contentType: mime, resumable: false, metadata: { cacheControl: 'public, max-age=31536000, immutable' } });
    const url = `${config.publicBase}/api/files/${safeId(id)}/${file}`;
    if (bytes.length <= MEMO_MAX) this.memo.set(url, Promise.resolve({ bytes, mime }), bytes.length); // serve what we just wrote without a round trip
    return url;
  }
  async getFile(id: string, name: string) {
    const key = `${config.publicBase}/api/files/${safeId(id)}/${path.basename(name)}`;
    const kept = this.memo.get(key);
    if (kept) return kept;
    const reading = this.download(id, path.basename(name));
    this.memo.set(key, reading);
    const forget = (ms: number) => { setTimeout(() => { if (this.memo.get(key) === reading) this.memo.delete(key); }, ms).unref?.(); };
    void reading.then((f) => {
      if (!f) return forget(5_000); // a file that is not there yet may be written by another server a moment later
      this.memo.sized(key, reading, f.bytes.length);
      if (f.bytes.length > MEMO_MAX) forget(30_000); // big media (story clips) is not kept
    });
    return reading;
  }
  private async download(id: string, file: string): Promise<MemoFile | null> {
    try {
      await this.ready;
      const f = this.bucket.file(this.objectPath(id, file));
      const [bytes] = await f.download();
      const [meta] = await f.getMetadata();
      return { bytes, mime: meta.contentType ?? 'application/octet-stream' };
    } catch { return null; }
  }
  async putRecord(rec: ExperienceRecord) {
    await this.ready;
    const { events, ...doc } = rec;
    await this.db.collection('experiences').doc(rec.id).set(packNested({ ...doc, eventsCount: events.length }));
    await this.bucket.file(this.objectPath(rec.id, 'events.json')).save(JSON.stringify(events), { contentType: 'application/json', resumable: false });
  }
  async getRecord(id: string) {
    await this.ready;
    const snap = await this.db.collection('experiences').doc(safeId(id)).get();
    if (!snap.exists) return null;
    return { events: [], ...(unpackNested(snap.data()) as Omit<ExperienceRecord, 'events'>) } as ExperienceRecord;
  }
  async patchRecord(id: string, patch: Partial<ExperienceRecord>) {
    await this.ready;
    const { events, ...doc } = patch as any;
    await this.db.collection('experiences').doc(safeId(id)).set(packNested(doc), { merge: true });
  }
  async getUser(uid: string) { await this.ready; const s = await this.db.collection('users').doc(safeId(uid)).get(); return s.exists ? (s.data() as UserDoc) : null; }
  async putUser(uid: string, doc: Partial<UserDoc>) { await this.ready; await this.db.collection('users').doc(safeId(uid)).set({ ...doc, uid }, { merge: true }); }
  async getProfile(uid: string) { await this.ready; const s = await this.db.collection('users').doc(safeId(uid)).get(); return (s.exists ? (s.get('profile') as ProfileDoc | undefined) : undefined) ?? null; }
  async putProfile(uid: string, profile: ProfileDoc, opts: { ifEmpty?: boolean } = {}) {
    await this.ready;
    const ref = this.db.collection('users').doc(safeId(uid));
    return this.db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const cur = s.exists ? (s.get('profile') as ProfileDoc | undefined) : undefined;
      if (opts.ifEmpty && cur) return cur;
      // mergeFields replaces the whole profile (a field the reader cleared does not linger) and leaves the rest of the user
      tx.set(ref, { profile, uid }, { mergeFields: ['profile', 'uid'] });
      return profile;
    });
  }
  async getLesson(uid: string, experienceId: string) { await this.ready; const s = await this.db.collection('users').doc(safeId(uid)).collection('lessons').doc(safeId(experienceId)).get(); return s.exists ? (s.data() as LessonDoc) : null; }
  async putLesson(uid: string, experienceId: string, doc: Partial<LessonDoc>) { await this.ready; await this.db.collection('users').doc(safeId(uid)).collection('lessons').doc(safeId(experienceId)).set({ ...doc, experienceId }, { merge: true }); }
  async listLessons(uid: string, limit = 100) {
    await this.ready;
    const q = await this.db.collection('users').doc(safeId(uid)).collection('lessons').limit(500).get();
    return q.docs.map((d) => d.data() as LessonDoc).sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || '')).slice(0, limit);
  }
  async deleteRecord(id: string) {
    await this.ready;
    await this.db.collection('experiences').doc(safeId(id)).delete();
    await this.bucket.deleteFiles({ prefix: `experiences/${safeId(id)}/` }).catch(() => {});
  }
  async putJob(doc: JobDoc) { await this.ready; await this.db.collection('jobs').doc(safeId(doc.id)).set(doc); }
  async patchJob(id: string, patch: Partial<JobDoc>) { await this.ready; await this.db.collection('jobs').doc(safeId(id)).set(patch, { merge: true }); }
  async getJob(id: string) { await this.ready; const s = await this.db.collection('jobs').doc(safeId(id)).get(); return s.exists ? (s.data() as JobDoc) : null; }
  async listJobs(owner: string, limit = 100) {
    await this.ready;
    const q = await this.db.collection('jobs').where('owner', '==', owner).limit(300).get();
    return q.docs.map((d) => d.data() as JobDoc).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  async claimJob(id: string, staleMs: number) {
    await this.ready;
    const ref = this.db.collection('jobs').doc(safeId(id));
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref); if (!snap.exists) return null;
      const d = snap.data() as JobDoc;
      const free = d.status === 'queued' || (d.status === 'running' && Date.now() - d.updatedAt > staleMs);
      if (!free) return null;
      const claimed: JobDoc = { ...d, status: 'running', updatedAt: Date.now(), attempts: (d.attempts ?? 0) + 1 };
      tx.set(ref, { status: claimed.status, updatedAt: claimed.updatedAt, attempts: claimed.attempts }, { merge: true });
      return claimed;
    });
  }
  async deleteJob(id: string) {
    await this.ready;
    await this.db.collection('jobs').doc(safeId(id)).delete();
    await this.bucket.deleteFiles({ prefix: `experiences/job-${safeId(id)}/` }).catch(() => {});
  }
  async bumpQuota(key: string, limit: number) {
    await this.ready;
    const ref = this.db.collection('quota').doc(safeId(key));
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref); const used = snap.exists ? Number(snap.data()!.count ?? 0) : 0;
      if (used >= limit) return { allowed: false, used };
      tx.set(ref, { count: used + 1, at: Date.now() }, { merge: true });
      return { allowed: true, used: used + 1 };
    });
  }
  async peekQuota(key: string) { await this.ready; const s = await this.db.collection('quota').doc(safeId(key)).get(); return s.exists ? Number(s.data()!.count ?? 0) : 0; }
  async listRecords(ownerId: string, limit = 50) {
    await this.ready;
    // single-field filter only (no composite index needed); sorted in memory
    const q = await this.db.collection('experiences').where('ownerId', '==', ownerId).limit(300).get();
    return q.docs.map((d) => ({ events: [], ...(unpackNested(d.data()) as Omit<ExperienceRecord, 'events'>) }) as ExperienceRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  async deleteOwner(ownerId: string) {
    await this.ready;
    const recs = await this.listRecords(ownerId, 1000);
    for (const r of recs) {
      await this.db.collection('experiences').doc(r.id).delete();
      await this.bucket.deleteFiles({ prefix: `experiences/${safeId(r.id)}/` }).catch(() => {});
    }
    return recs.length;
  }
  async putDevKey(doc: DevKeyDoc) { await this.ready; await this.db.collection('devkeys').doc(safeId(doc.hash)).set(doc); }
  async getDevKey(hash: string) { await this.ready; const s = await this.db.collection('devkeys').doc(safeId(hash)).get(); return s.exists ? (s.data() as DevKeyDoc) : null; }
  async patchDevKey(hash: string, patch: Partial<DevKeyDoc>) { await this.ready; await this.db.collection('devkeys').doc(safeId(hash)).set(patch, { merge: true }); }
  async listDevKeys(owner: string) {
    await this.ready;
    const q = await this.db.collection('devkeys').where('owner', '==', owner).limit(100).get();
    return q.docs.map((d) => d.data() as DevKeyDoc).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async bumpDevUsage(owner: string, day: string, keyId: string, limit: number) {
    await this.ready;
    const ref = this.db.collection('devusage').doc(`${safeId(owner)}_${day}`);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? (snap.data() as DevUsageDoc) : { owner, day, total: 0, byKey: {} };
      if (cur.total >= limit) return { allowed: false, used: cur.total };
      tx.set(ref, { owner, day, total: cur.total + 1, byKey: { ...cur.byKey, [keyId]: (cur.byKey?.[keyId] ?? 0) + 1 } });
      return { allowed: true, used: cur.total + 1 };
    });
  }
  async getDevUsage(owner: string, days: string[]) {
    await this.ready;
    if (!days.length) return [];
    const snaps = await this.db.getAll(...days.map((d) => this.db.collection('devusage').doc(`${safeId(owner)}_${d}`)));
    return snaps.filter((s) => s.exists).map((s) => s.data() as DevUsageDoc);
  }
  async putStory(doc: StoryDoc) { await this.ready; await this.db.collection('stories').doc(safeId(doc.id)).set(doc); }
  async patchStory(id: string, patch: Partial<StoryDoc>) { await this.ready; await this.db.collection('stories').doc(safeId(id)).set(patch, { merge: true }); }
  async getStory(id: string) { await this.ready; const s = await this.db.collection('stories').doc(safeId(id)).get(); return s.exists ? (s.data() as StoryDoc) : null; }
  async listStories(owner: string, limit = 100) {
    await this.ready;
    const q = await this.db.collection('stories').where('owner', '==', owner).limit(200).get();
    return q.docs.map((d) => d.data() as StoryDoc).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  async putPageEntry(entry: PageEntry) { await this.ready; await this.db.collection('pageindex').doc(safeId(entry.id)).set(entry); }
  async listPageEntries() { await this.ready; const q = await this.db.collection('pageindex').limit(5000).get(); return q.docs.map((d) => d.data() as PageEntry); }
  private libLessonRef(pageId: string) { return this.db.collection('lib_lessons').doc(safeId(pageId)); }
  async getLibLesson(pageId: string) { await this.ready; const s = await this.libLessonRef(pageId).get(); return s.exists ? (s.data() as LibLessonDoc) : null; }
  async listLibLessons(bookId: string) {
    await this.ready;
    const q = await this.db.collection('lib_lessons').where('bookId', '==', bookId).limit(3000).get(); // a single-field filter: no index to create
    return q.docs.map((d) => d.data() as LibLessonDoc);
  }
  async listReadyLibLessons() {
    await this.ready;
    // two fields of each entry, one single-field filter: a few thousand small reads, asked by the search engine at most twice an hour
    const q = await this.db.collection('lib_lessons').where('status', '==', 'ready').select('pageId', 'lessonId').get();
    return q.docs.map((d) => d.data() as { pageId: string; lessonId: string }).filter((d) => d.pageId && d.lessonId);
  }
  async claimLibLesson(doc: LibLessonDoc, staleMs: number) {
    await this.ready;
    const ref = this.libLessonRef(doc.pageId);
    // a transaction, so that of two servers asked at the same moment only one is told to make the lesson
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? (snap.data() as LibLessonDoc) : null;
      if (cur && (cur.status === 'ready' || Date.now() - cur.updatedAt < staleMs)) return cur;
      tx.set(ref, doc);
      return doc;
    });
  }
  async patchLibLesson(pageId: string, lessonId: string, patch: Partial<LibLessonDoc>) {
    await this.ready;
    const ref = this.libLessonRef(pageId);
    await this.db.runTransaction(async (tx) => { const snap = await tx.get(ref); if (snap.exists && (snap.data() as LibLessonDoc).lessonId === lessonId) tx.set(ref, { ...patch, pageId: (snap.data() as LibLessonDoc).pageId, lessonId }, { merge: true }); });
  }
  async dropLibLesson(pageId: string, lessonId: string) {
    await this.ready;
    const ref = this.libLessonRef(pageId);
    await this.db.runTransaction(async (tx) => { const snap = await tx.get(ref); if (snap.exists && (snap.data() as LibLessonDoc).lessonId === lessonId) tx.delete(ref); });
  }

  // ---- trust and safety (reports.ts, account.ts)
  /** delete every document a query finds, a page at a time; the answer is how many */
  private async deleteAll(q: () => FirebaseFirestore.Query): Promise<number> {
    let n = 0;
    for (let round = 0; round < 50; round++) {
      const snap = await q().limit(300).get();
      if (snap.empty) break;
      const batch = this.db.batch();
      for (const d of snap.docs) batch.delete(d.ref);
      await batch.commit();
      n += snap.size;
      if (snap.size < 300) break;
    }
    return n;
  }
  async putReport(doc: ReportDoc) { await this.ready; await this.db.collection('reports').doc(safeId(doc.id)).set(doc); }
  async listReports(limit = 200) { await this.ready; const q = await this.db.collection('reports').orderBy('createdAt', 'desc').limit(limit).get(); return q.docs.map((d) => d.data() as ReportDoc); }
  async forgetReporter(reporter: string) {
    await this.ready;
    const q = await this.db.collection('reports').where('reporter', '==', reporter).limit(500).get();
    if (q.empty) return 0;
    const batch = this.db.batch();
    for (const d of q.docs) batch.set(d.ref, { reporter: 'deleted' }, { merge: true });
    await batch.commit();
    return q.size;
  }
  async deleteUser(uid: string) { await this.ready; await this.db.collection('users').doc(safeId(uid)).delete(); }
  async deleteLessons(uid: string) { await this.ready; return this.deleteAll(() => this.db.collection('users').doc(safeId(uid)).collection('lessons')); }
  async deleteFolder(id: string) {
    await this.ready;
    if (!safeId(id)) return;
    await this.bucket.deleteFiles({ prefix: `experiences/${safeId(id)}/` });
    for (const k of this.memo.keys()) if (k.includes(`/api/files/${safeId(id)}/`)) this.memo.delete(k);
  }
  async deleteStory(id: string) { await this.ready; await this.db.collection('stories').doc(safeId(id)).delete(); await this.deleteFolder(id); }
  async deletePageEntries(storyId: string) { await this.ready; return this.deleteAll(() => this.db.collection('pageindex').where('storyId', '==', storyId)); }
  async deleteQuotaPrefix(prefix: string) {
    await this.ready;
    const p = safeId(prefix); // document ids are the keys with only [A-Za-z0-9_-] kept
    const id = FieldPath.documentId();
    return this.deleteAll(() => this.db.collection('quota').where(id, '>=', p).where(id, '<', `${p}`));
  }
  async putDeletion(doc: DeletionDoc) { await this.ready; await this.db.collection('deletions').doc(safeId(doc.id)).set(doc); }
  async listDeletions() { await this.ready; const q = await this.db.collection('deletions').limit(200).get(); return q.docs.map((d) => d.data() as DeletionDoc); }
  async dropDeletion(id: string) { await this.ready; await this.db.collection('deletions').doc(safeId(id)).delete(); }
}

export const store: Store = process.env.STORE === 'cloud'
  ? new CloudStore(process.env.GCS_BUCKET || 'unfold-app-media', process.env.FIRESTORE_DB || 'living-book')
  : new LocalStore();
console.log(`[store] ${process.env.STORE === 'cloud' ? 'cloud (GCS + Firestore)' : 'local disk'}`);
