// "Report a mistake": a reader says what is wrong in a lesson or a story film.
//
//   POST /api/experiences/:id/report   { kind, note?, step?, totalSteps? }
//   POST /api/stories/:id/report       the same, for a story film
//
// A report keeps what was wrong, the reader's short note, the step, and who sent it as the same id the app already
// uses for that reader (the signed-in uid or the device's anonymous id). No name, email, internet address or browser.
// Reports go to the `reports` collection; the team reads them there. A report that a lesson every reader sees (a
// library lesson or a homepage sample) is "not suitable for children" is also logged at ALERT level, so it is seen
// at once in Cloud Logging.
import { randomUUID } from 'node:crypto';
import type { Context, Hono } from 'hono';
import type { ReportDoc, ReportKind, Store } from './store.js';
import type { User } from './auth.js';
import { deviceId } from './account.js';

export const REPORT_KINDS: readonly ReportKind[] = ['wrong-fact', 'wrong-place', 'voice', 'not-for-children', 'other'];
const KIND_WORDS: Record<ReportKind, string> = {
  'wrong-fact': 'a wrong fact or number', 'wrong-place': 'a drawing in the wrong place', voice: 'the voice said something wrong',
  'not-for-children': 'not suitable for children', other: 'something else',
};
export const NOTE_MAX = 500;
/** reports a visitor may send: a few a minute, a few dozen a day */
export const REPORT_LIMITS = { perMinute: Number(process.env.REPORTS_PER_MINUTE || 5), perDay: Number(process.env.REPORTS_PER_DAY || 30) };

export type ReportDeps = {
  store: Pick<Store, 'putReport' | 'getRecord' | 'getStory' | 'bumpQuota'>;
  user: (c: Context) => Promise<User | null>;
  /** the lessons and stories every visitor sees (homepage samples) */
  samples: () => { lessons: Set<string>; stories: Set<string> };
  /** owner ids of the shared library lessons */
  libraryOwners: Set<string>;
  day?: () => string;
  now?: () => number;
  log?: (line: string) => void;
};

/** A plain sliding window per key: how many hits in the last `ms`. Kept small; cleared when it grows large. */
export class Window {
  private hits = new Map<string, number[]>();
  constructor(private limit: number, private ms: number, private now: () => number = Date.now) {}
  take(key: string): boolean {
    const t = this.now(), list = (this.hits.get(key) ?? []).filter((x) => t - x < this.ms);
    if (list.length >= this.limit) { this.hits.set(key, list); return false; }
    list.push(t); this.hits.set(key, list);
    if (this.hits.size > 20_000) this.hits.clear();
    return true;
  }
}

export type ReportInput = { kind?: unknown; note?: unknown; step?: unknown; totalSteps?: unknown };
/** The parts of a report a reader may send, cleaned. Null when the kind is missing or unknown. */
export function cleanReport(body: ReportInput): { kind: ReportKind; note?: string; step?: number; totalSteps?: number } | null {
  const kind = REPORT_KINDS.find((k) => k === body?.kind);
  if (!kind) return null;
  const note = typeof body.note === 'string' ? body.note.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) : '';
  const int = (v: unknown, hi: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= hi ? v : undefined);
  return { kind, ...(note ? { note } : {}), step: int(body.step, 500), totalSteps: int(body.totalSteps, 500) };
}

export function mountReports(app: Hono, d: ReportDeps) {
  const minute = new Window(REPORT_LIMITS.perMinute, 60_000, d.now);
  const log = d.log ?? ((line: string) => console.log(line));
  const day = d.day ?? (() => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10));

  const handle = (target: 'lesson' | 'story') => async (c: Context) => {
    const id = String(c.req.param('id') ?? '').slice(0, 80);
    const body = cleanReport(await c.req.json().catch(() => ({})));
    if (!body) return c.json({ error: 'Choose what is wrong first.', code: 'kind-required' }, 400);
    const user = await d.user(c);
    const reporter = user?.uid ?? deviceId(c.req.header('x-owner-id')) ?? 'anonymous';
    // per visitor; a reader without an id shares one allowance with every other reader without one
    if (!minute.take(reporter)) return c.json({ error: 'Thank you. You sent several reports just now. Please wait a minute before you send another.', code: 'rate-limited' }, 429);
    const daily = await d.store.bumpQuota(`report-${reporter.replace(/[^A-Za-z0-9_-]/g, '')}-${day()}`, reporter === 'anonymous' ? REPORT_LIMITS.perDay * 10 : REPORT_LIMITS.perDay).catch(() => ({ allowed: true, used: 0 }));
    if (!daily.allowed) return c.json({ error: 'Thank you. You sent many reports today. Please try again tomorrow.', code: 'daily-limit' }, 429);

    let title = '', shared: ReportDoc['shared'] = 'other';
    const samples = d.samples();
    if (target === 'lesson') {
      const rec = await d.store.getRecord(id).catch(() => null);
      if (!rec) return c.json({ error: 'We cannot find this lesson.', code: 'not-found' }, 404);
      title = rec.quick?.title ?? '';
      shared = d.libraryOwners.has(rec.ownerId) ? 'library' : samples.lessons.has(id) ? 'sample' : 'other';
    } else {
      const story = await d.store.getStory(id).catch(() => null);
      if (!story) return c.json({ error: 'We cannot find this story.', code: 'not-found' }, 404);
      title = story.title ?? '';
      shared = samples.stories.has(id) ? 'sample' : 'other';
    }
    const doc: ReportDoc = {
      id: randomUUID(), createdAt: new Date((d.now ?? Date.now)()).toISOString(), kind: body.kind, ...(body.note ? { note: body.note } : {}),
      target, targetId: id, ...(body.step !== undefined ? { step: body.step } : {}), ...(body.totalSteps !== undefined ? { totalSteps: body.totalSteps } : {}),
      title: title.slice(0, 120), shared, reporter, signedIn: !!user, status: 'new',
    };
    await d.store.putReport(doc);
    if (doc.kind === 'not-for-children' && shared !== 'other') {
      // a page that every reader can open was reported as unsafe: loud, so the team sees it at once
      log(JSON.stringify({ severity: 'ALERT', message: `[report] NOT SUITABLE FOR CHILDREN: ${shared} ${target} ${id} "${doc.title}" step ${doc.step ?? '-'} (report ${doc.id})` }));
    } else log(`[report] ${target} ${id.slice(0, 8)}: ${KIND_WORDS[doc.kind]}${doc.step !== undefined ? ` at step ${doc.step + 1}` : ''} (report ${doc.id.slice(0, 8)})`);
    return c.json({ ok: true, id: doc.id });
  };

  app.post('/api/experiences/:id/report', handle('lesson'));
  app.post('/api/stories/:id/report', handle('story'));
}
