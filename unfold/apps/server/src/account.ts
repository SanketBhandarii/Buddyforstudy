// "Your data": what the app keeps about a reader, and deleting all of it.
//
//   GET    /api/me/data           what is kept: for a signed-in reader their account, else this device's anonymous id
//   DELETE /api/me?confirm=1      a signed-in reader deletes everything (and the lessons made on this device before)
//   DELETE /api/me/device?confirm=1   a reader who is not signed in deletes what was made under this device's id
//
// What "everything" is, and what it cannot reach, is written on the page (apps/web/src/views/DataView.tsx) and in the
// privacy policy (apps/web/src/content/legal.ts). Keep the three in step.
//
// Learning events live in BigQuery, which cannot delete rows that are still in its streaming buffer (up to about 90
// minutes after they were written). Those rows are deleted by a retry that runs on the server every 15 minutes; the
// pending deletion is a document in `deletions` (the reader's id and a time), so it survives a restart.
import type { Context, Hono } from 'hono';
import type { DeletionDoc, Store } from './store.js';
import type { User } from './auth.js';
import type { EventDeletion } from './bq.js';

type AccountStore = Pick<Store,
  'listRecords' | 'deleteOwner' | 'listLessons' | 'deleteLessons' | 'getUser' | 'getProfile' | 'deleteUser' | 'listJobs' | 'deleteJob' | 'deleteFolder'
  | 'listStories' | 'patchStory' | 'deleteStory' | 'deletePageEntries' | 'deleteQuotaPrefix' | 'forgetReporter' | 'listDevKeys'
  | 'putDeletion' | 'listDeletions' | 'dropDeletion'>;
export type AccountDeps = {
  store: AccountStore;
  events: {
    deleteEvents: (uid: string | null, owners: string[], before: string) => Promise<EventDeletion>;
    countEvents: (uid: string | null, owners: string[]) => Promise<number | null>;
    dropQueued: (uid: string | null, owners: string[]) => number;
  };
  /** the reader's Google sign-in record in Firebase Authentication; false when it could not be removed */
  removeSignIn?: (uid: string) => Promise<boolean>;
  /** stories the homepage plays to every visitor: their film stays, only the reader's name on them goes */
  protectedStories?: () => Set<string>;
  now?: () => number;
};
export type Who = { uid: string | null; device: string | null };

/** The device's anonymous id is a random UUID made in the browser. Anything else (a shared id like "anonymous", a
 *  partner's or the library's owner id) is never accepted, so this can only reach what this device made. */
export const deviceId = (s: string | undefined | null): string | null => (s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s.toLowerCase() : null);
const owners = (who: Who) => [who.uid, who.device].filter((x): x is string => !!x);
const safe = (uid: string) => uid.replace(/[^A-Za-z0-9_-]/g, '');
/** the daily counts that carry a signed-in reader's id (see quota.ts and index.ts) */
export const quotaPrefixes = (uid: string) => ['lesson', 'short', 'chapter', 'story'].map((k) => `${k}-u-${safe(uid)}-`);
const RETRY_MS = 30 * 60_000, FIRST_RETRY_MS = 45 * 60_000, OLDER_MS = 3 * 3600_000, GIVE_UP = 48;

export type DataSummary = {
  signedIn: boolean;
  lessons: number; stories: number; videos: number; progress: number; profile: boolean; account: boolean;
  /** learning events; null when they cannot be counted (BigQuery off or not reachable) */
  events: number | null;
  /** API keys of the developer platform: not deleted here */
  apiKeys: number;
  /** a deletion of events that is still waiting for BigQuery */
  pendingEvents: boolean;
};

export async function dataSummary(d: AccountDeps, who: Who): Promise<DataSummary> {
  const { store } = d;
  const ids = owners(who);
  const count = async (owner: string) => (await store.listRecords(owner, 1000).catch(() => [])).length;
  const [lessonCounts, events, pending] = await Promise.all([Promise.all(ids.map(count)), d.events.countEvents(who.uid, who.device ? [who.device] : []), store.listDeletions().catch(() => [] as DeletionDoc[])]);
  const pendingEvents = pending.some((p) => (who.uid && p.uid === who.uid) || (who.device && p.owners.includes(who.device)));
  if (!who.uid) return { signedIn: false, lessons: lessonCounts.reduce((a, b) => a + b, 0), stories: 0, videos: 0, progress: 0, profile: false, account: false, events, apiKeys: 0, pendingEvents };
  const [stories, jobs, progress, user, profile, keys] = await Promise.all([
    store.listStories(who.uid, 500), store.listJobs(who.uid, 500), store.listLessons(who.uid, 1000), store.getUser(who.uid), store.getProfile(who.uid), store.listDevKeys(who.uid).catch(() => []),
  ]);
  return {
    signedIn: true, lessons: lessonCounts.reduce((a, b) => a + b, 0), stories: stories.length, videos: jobs.filter((j) => j.kind !== 'story').length,
    progress: progress.length, profile: !!profile, account: !!user, events, apiKeys: keys.filter((k) => !k.revokedAt).length, pendingEvents,
  };
}

export type DeleteSummary = {
  lessons: number; progress: number; videos: number; stillMaking: number;
  stories: number; storiesKept: number; profile: boolean; counts: number; reports: number;
  /** deleted now; pending (some rows are in BigQuery's streaming buffer and go within a few hours); off (no BigQuery
   *  here); failed (tried again later) */
  events: 'deleted' | 'pending' | 'off' | 'failed';
  signIn: 'removed' | 'kept' | 'not-signed-in';
};

/** Delete everything the app keeps for this reader. Each part goes on even when another part fails. */
export async function deleteEverything(d: AccountDeps, who: Who): Promise<DeleteSummary> {
  const { store } = d;
  const now = d.now ?? Date.now;
  const out: DeleteSummary = { lessons: 0, progress: 0, videos: 0, stillMaking: 0, stories: 0, storiesKept: 0, profile: false, counts: 0, reports: 0, events: 'off', signIn: 'not-signed-in' };
  const step = async (name: string, fn: () => Promise<void>) => { try { await fn(); } catch (e: any) { console.error(`[account] delete ${name} failed:`, String(e?.message || e).slice(0, 160)); } };
  const requestedAt = new Date(now()).toISOString();

  // events first: the queue of this server is emptied, so nothing of the reader is written after the deletion
  d.events.dropQueued(who.uid, who.device ? [who.device] : []);

  for (const owner of owners(who)) {
    // lessons (the record, the page photo, pictures, sound, a short video's film). A store lists a page of them at a time.
    await step('lessons', async () => { for (let i = 0; i < 40; i++) { const n = await store.deleteOwner(owner); out.lessons += n; if (!n) break; } });
    await step('reports', async () => { out.reports += await store.forgetReporter(owner); });
  }

  if (who.uid) {
    const uid = who.uid;
    await step('progress', async () => { out.progress = await store.deleteLessons(uid); });
    // short videos, chapter films and story jobs: the job, the upload, the chapter film's folder
    await step('jobs', async () => {
      for (const j of await store.listJobs(uid, 1000)) {
        if (j.status === 'queued' || j.status === 'running') out.stillMaking++;
        await store.deleteJob(j.id);
        await store.deleteFolder(`job-${j.id}`);
        if (j.kind === 'chapter') await store.deleteFolder(`chapter-${j.id}`);
        if (j.kind !== 'story') out.videos++;
      }
    });
    // stories: the film and every file made from the reader's pages, and the page index entries that let another
    // reader find it by scanning the same page. Stories deleted one by one before only lost their owner; they go too.
    await step('stories', async () => {
      const keep = d.protectedStories?.() ?? new Set<string>();
      const mine = [...(await store.listStories(uid, 1000)), ...(await store.listStories(`deleted-${uid}`, 1000))];
      for (const s of mine) {
        if (keep.has(s.id)) { await store.patchStory(s.id, { owner: 'removed' }); out.storiesKept++; continue; }
        await store.deletePageEntries(s.id);
        await store.deleteStory(s.id);
        out.stories++;
      }
    });
    await step('counts', async () => { for (const p of quotaPrefixes(uid)) out.counts += await store.deleteQuotaPrefix(p); });
    await step('profile', async () => { out.profile = !!(await store.getUser(uid)); await store.deleteUser(uid); });
  }

  // learning events. Older rows can go now; the newest may sit in BigQuery's streaming buffer for a while, and then the
  // whole deletion is tried again later (the document in `deletions` holds the reader's id until it succeeds).
  await step('events', async () => {
    const devs = who.device ? [who.device] : [];
    const older = await d.events.deleteEvents(who.uid, devs, new Date(now() - OLDER_MS).toISOString());
    if (older.status === 'off') { out.events = 'off'; return; }
    const all = await d.events.deleteEvents(who.uid, devs, requestedAt);
    if (all.status === 'deleted') { out.events = 'deleted'; return; }
    out.events = all.status === 'buffered' ? 'pending' : 'failed';
    if (all.status === 'failed') console.error('[account] events not deleted yet:', all.message);
    await store.putDeletion({ id: `del-${safe(who.uid ?? who.device ?? 'x')}-${now()}`, uid: who.uid, owners: devs, before: requestedAt, requestedAt, notBefore: now() + FIRST_RETRY_MS, attempts: 0 });
  });

  if (who.uid && d.removeSignIn) {
    const uid = who.uid;
    await step('sign-in', async () => { out.signIn = (await d.removeSignIn!(uid)) ? 'removed' : 'kept'; });
  }
  console.log(`[account] deleted the data of a ${who.uid ? 'signed-in reader' : 'device'}: ${out.lessons} lessons, ${out.progress} progress, ${out.videos} videos, ${out.stories} stories (${out.storiesKept} kept on the homepage), events ${out.events}`);
  return out;
}

/** Finish event deletions that BigQuery refused because the rows were still in its streaming buffer. */
export async function sweepDeletions(d: AccountDeps): Promise<{ done: number; waiting: number }> {
  const now = (d.now ?? Date.now)();
  let done = 0, waiting = 0;
  for (const p of await d.store.listDeletions()) {
    if (p.notBefore > now) { waiting++; continue; }
    const r = await d.events.deleteEvents(p.uid, p.owners, p.before);
    if (r.status === 'deleted' || r.status === 'off') { await d.store.dropDeletion(p.id); done++; continue; }
    const attempts = p.attempts + 1;
    if (attempts >= GIVE_UP) console.error(JSON.stringify({ severity: 'ERROR', message: `[account] events of a deleted reader are still not deleted after ${attempts} tries (${p.id}); delete them by hand`, status: r.status }));
    await d.store.putDeletion({ ...p, attempts, notBefore: now + RETRY_MS });
    waiting++;
  }
  return { done, waiting };
}

export function mountAccount(app: Hono, d: AccountDeps & { user: (c: Context) => Promise<User | null> }) {
  const who = async (c: Context): Promise<Who> => ({ uid: (await d.user(c))?.uid ?? null, device: deviceId(c.req.header('x-owner-id')) });

  app.get('/api/me/data', async (c) => {
    const w = await who(c);
    if (!w.uid && !w.device) return c.json({ error: 'This device has no data with us yet.', code: 'no-device' }, 400);
    return c.json(await dataSummary(d, w), 200, { 'Cache-Control': 'no-store' });
  });
  app.delete('/api/me', async (c) => {
    const w = await who(c);
    if (!w.uid) return c.json({ error: 'Sign in to delete your account. To delete what this device made, use the device button.', code: 'signin-required' }, 401);
    if (c.req.query('confirm') !== '1') return c.json({ error: 'Confirm the deletion first.', code: 'confirm' }, 400);
    return c.json(await deleteEverything(d, w));
  });
  app.delete('/api/me/device', async (c) => {
    const w = await who(c);
    if (w.uid) return c.json({ error: 'You are signed in. Use "Delete everything" to delete your account and this device\'s lessons.', code: 'signed-in' }, 400);
    if (!w.device) return c.json({ error: 'This device has no data with us.', code: 'no-device' }, 400);
    if (c.req.query('confirm') !== '1') return c.json({ error: 'Confirm the deletion first.', code: 'confirm' }, 400);
    return c.json(await deleteEverything(d, w));
  });

  const sweep = () => { sweepDeletions(d).then((r) => { if (r.done) console.log(`[account] finished ${r.done} event deletions (${r.waiting} waiting)`); }).catch((e) => console.warn('[account] sweep', String(e?.message || e).slice(0, 120))); };
  setTimeout(sweep, 60_000).unref?.();
  setInterval(sweep, 15 * 60_000).unref?.();
}
