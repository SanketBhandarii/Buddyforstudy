import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import { LocalStore, type JobDoc } from './store.js';
import { deleteEverything, dataSummary, sweepDeletions, deviceId, mountAccount, type AccountDeps } from './account.js';
import type { EventDeletion } from './bq.js';

const UID = 'reader-1', OTHER = 'reader-2';
const DEVICE = '3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

/** BigQuery as a list of rows; `buffered` rows cannot be deleted, like BigQuery's streaming buffer. */
function fakeEvents() {
  const rows: { uid: string | null; owner: string; ts: string; buffered?: boolean }[] = [];
  let off = false;
  const match = (r: (typeof rows)[number], uid: string | null, owners: string[]) => (uid && r.uid === uid) || owners.includes(r.owner);
  const events: AccountDeps['events'] = {
    async deleteEvents(uid, owners, before): Promise<EventDeletion> {
      if (off) return { status: 'off' };
      const hit = rows.filter((r) => match(r, uid, owners) && r.ts <= before);
      if (hit.some((r) => r.buffered)) return { status: 'buffered' };
      for (const r of hit) rows.splice(rows.indexOf(r), 1);
      return { status: 'deleted', rows: hit.length };
    },
    async countEvents(uid, owners) { return off ? null : rows.filter((r) => match(r, uid, owners)).length; },
    dropQueued: () => 0,
  };
  return { rows, events, setOff: (v: boolean) => { off = v; } };
}

const rec = (id: string, ownerId: string) => ({ id, ownerId, createdAt: new Date().toISOString(), quick: { title: id }, page: {}, scene: {}, events: [] }) as any;
const job = (id: string, kind: JobDoc['kind'], owner: string, status: JobDoc['status'] = 'ready'): JobDoc => ({ id, kind, owner, createdAt: new Date().toISOString(), updatedAt: Date.now(), status, stage: '', detail: '', attempts: 1, input: { url: '', mime: 'image/jpeg' }, options: {} });
const story = (id: string, owner: string) => ({ id, owner, title: id, createdAt: new Date().toISOString(), status: 'ready', shots: [], characters: [], reviews: [] }) as any;
const exists = (p: string) => fs.stat(p).then(() => true, () => false);

let root: string, store: LocalStore, ev: ReturnType<typeof fakeEvents>, deps: AccountDeps, clock: number;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'lb-account-'));
  store = new LocalStore(root);
  ev = fakeEvents();
  clock = Date.parse('2026-11-19T10:00:00Z');
  deps = { store, events: ev.events, protectedStories: () => new Set(['sample-story']), removeSignIn: async () => true, now: () => clock };
  // the reader's things
  await store.putRecord(rec('l1', UID)); await store.putFile('l1', 'page.jpg', Buffer.from('photo'), 'image/jpeg'); await store.putFile('l1', 'short.mp4', Buffer.from('film'), 'video/mp4');
  await store.putRecord(rec('l2', UID));
  await store.putRecord(rec('d1', DEVICE)); // made on this device before signing in
  await store.putLesson(UID, 'l1', { experienceId: 'l1', title: 'l1' }); await store.putLesson(UID, 'lib-x', { experienceId: 'lib-x', title: 'a library page' });
  await store.putUser(UID, { name: 'R', email: 'r@example.com', createdAt: '', lastSeenAt: '' });
  await store.putProfile(UID, { role: 'student', classLevel: 7, updatedAt: '' });
  await store.putJob(job('j1', 'chapter', UID)); await store.putFile('job-j1', 'input.pdf', Buffer.from('%PDF'), 'application/pdf'); await store.putFile('chapter-j1', 'chapter.mp4', Buffer.from('film'), 'video/mp4');
  await store.putJob(job('j2', 'short', UID, 'running'));
  await store.putJob(job('j3', 'story', UID)); await store.putFile('job-j3', 'page-0.jpg', Buffer.from('photo'), 'image/jpeg');
  await store.putStory(story('s1', UID)); await store.putFile('s1', 'film-r1.mp4', Buffer.from('film'), 'video/mp4');
  await store.putPageEntry({ id: 's1-p1', storyId: 's1', page: 1, title: 's1', vector: [], pictures: [], at: 0 });
  await store.putStory(story('s-old', `deleted-${UID}`)); // "deleted" one by one before: only the owner was renamed
  await store.putStory(story('sample-story', UID)); // a homepage sample
  await store.bumpQuota(`lesson-u-${UID}-2026-11-19`, 60); await store.bumpQuota(`story-u-${UID}-2026-11-18`, 2);
  await store.putReport({ id: 'r1', createdAt: '', kind: 'other', target: 'lesson', targetId: 'l1', shared: 'other', reporter: UID, signedIn: true, status: 'new' });
  // someone else's things, which must stay
  await store.putRecord(rec('o1', OTHER)); await store.putLesson(OTHER, 'o1', { experienceId: 'o1' }); await store.putJob(job('oj', 'short', OTHER));
  await store.putStory(story('os', OTHER)); await store.bumpQuota(`lesson-u-${OTHER}-2026-11-19`, 60);
  const old = new Date(clock - 5 * 3600_000).toISOString(), recent = new Date(clock - 60_000).toISOString();
  ev.rows.push({ uid: UID, owner: UID, ts: old }, { uid: null, owner: DEVICE, ts: old }, { uid: UID, owner: UID, ts: recent }, { uid: OTHER, owner: OTHER, ts: old });
});

describe('Your data: what is kept', () => {
  it('lists a signed-in reader\'s lessons, stories, videos, progress, profile and events', async () => {
    const s = await dataSummary(deps, { uid: UID, device: DEVICE });
    expect(s).toMatchObject({ signedIn: true, lessons: 3, stories: 2, videos: 2, progress: 2, profile: true, account: true, events: 3, pendingEvents: false });
  });
  it('lists what a device made when nobody is signed in', async () => {
    expect(await dataSummary(deps, { uid: null, device: DEVICE })).toMatchObject({ signedIn: false, lessons: 1, events: 1 });
  });
});

describe('Delete everything', () => {
  it('deletes every part of a signed-in reader, and nothing of anyone else', async () => {
    const out = await deleteEverything(deps, { uid: UID, device: DEVICE });
    expect(out).toMatchObject({ lessons: 3, progress: 2, videos: 2, stillMaking: 1, stories: 2, storiesKept: 1, profile: true, reports: 1, events: 'deleted', signIn: 'removed' });
    expect(out.counts).toBe(2);
    for (const id of ['l1', 'l2', 'd1', 'job-j1', 'chapter-j1', 'job-j3', 's1']) expect(await exists(path.join(root, 'experiences', id))).toBe(false);
    expect(await store.listLessons(UID)).toEqual([]);
    expect(await store.getUser(UID)).toBeNull();
    expect(await store.getProfile(UID)).toBeNull();
    expect(await store.listJobs(UID)).toEqual([]);
    expect(await store.getStory('s1')).toBeNull();
    expect(await store.getStory('s-old')).toBeNull();
    expect((await store.listPageEntries()).filter((e) => e.storyId === 's1')).toEqual([]);
    expect(await store.getStory('sample-story')).toMatchObject({ owner: 'removed' }); // the homepage film stays, without the reader
    expect(await store.peekQuota(`lesson-u-${UID}-2026-11-19`)).toBe(0);
    expect((await store.listReports())[0]).toMatchObject({ id: 'r1', reporter: 'deleted' });
    expect(ev.rows).toEqual([expect.objectContaining({ uid: OTHER })]);
    // the other reader
    expect(await store.getRecord('o1')).not.toBeNull();
    expect(await store.listLessons(OTHER)).toHaveLength(1);
    expect(await store.getJob('oj')).not.toBeNull();
    expect(await store.getStory('os')).not.toBeNull();
    expect(await store.peekQuota(`lesson-u-${OTHER}-2026-11-19`)).toBe(1);
  });

  it('deletes only what the device made when nobody is signed in', async () => {
    const out = await deleteEverything(deps, { uid: null, device: DEVICE });
    expect(out).toMatchObject({ lessons: 1, progress: 0, stories: 0, events: 'deleted', signIn: 'not-signed-in' });
    expect(await store.getRecord('d1')).toBeNull();
    expect(await store.getRecord('l1')).not.toBeNull();
    expect(ev.rows.filter((r) => r.owner === DEVICE)).toEqual([]);
    expect(ev.rows.filter((r) => r.uid === UID)).toHaveLength(2);
  });

  it('deletes the older events now and the newest later, when BigQuery still holds them in its streaming buffer', async () => {
    ev.rows[2]!.buffered = true;
    const out = await deleteEverything(deps, { uid: UID, device: DEVICE });
    expect(out.events).toBe('pending');
    expect(ev.rows.filter((r) => r.uid === UID || r.owner === DEVICE)).toHaveLength(1); // only the buffered row is left
    expect(await dataSummary(deps, { uid: UID, device: DEVICE })).toMatchObject({ pendingEvents: true });
    // too early: nothing happens
    expect(await sweepDeletions(deps)).toEqual({ done: 0, waiting: 1 });
    // later, still in the buffer: tried again later
    clock += 50 * 60_000;
    expect(await sweepDeletions(deps)).toEqual({ done: 0, waiting: 1 });
    // the buffer has been written out: the deletion finishes and its note goes
    ev.rows[ev.rows.findIndex((r) => r.buffered)]!.buffered = false;
    clock += 31 * 60_000;
    expect(await sweepDeletions(deps)).toEqual({ done: 1, waiting: 0 });
    expect(ev.rows).toEqual([expect.objectContaining({ uid: OTHER })]);
    expect(await store.listDeletions()).toEqual([]);
  });

  it('says so when there is no BigQuery, and when the sign-in record could not be removed', async () => {
    ev.setOff(true);
    const out = await deleteEverything({ ...deps, removeSignIn: async () => false }, { uid: UID, device: null });
    expect(out).toMatchObject({ events: 'off', signIn: 'kept' });
    expect(await store.listDeletions()).toEqual([]);
  });

  it('goes on with the other parts when one part fails', async () => {
    const broken = Object.create(store) as LocalStore;
    broken.listJobs = async () => { throw new Error('the database is away'); };
    const out = await deleteEverything({ ...deps, store: broken }, { uid: UID, device: DEVICE });
    expect(out).toMatchObject({ lessons: 3, videos: 0, stories: 2, profile: true, events: 'deleted' });
  });
});

describe('the routes', () => {
  const app = () => { const a = new Hono(); mountAccount(a, { ...deps, user: async (c) => (c.req.header('x-dev-user') ? { uid: c.req.header('x-dev-user')! } : null) }); return a; };
  it('accepts only a random device id, never a shared owner id', () => {
    expect(deviceId(DEVICE.toUpperCase())).toBe(DEVICE);
    for (const bad of ['anonymous', 'library', 'showcase', 'eval', 'api:abc', '', undefined]) expect(deviceId(bad)).toBeNull();
  });
  it('needs a sign-in and a confirmation to delete an account', async () => {
    const a = app();
    expect((await a.request('/api/me?confirm=1', { method: 'DELETE' })).status).toBe(401);
    expect((await a.request('/api/me', { method: 'DELETE', headers: { 'x-dev-user': UID } })).status).toBe(400);
    const r = await a.request('/api/me?confirm=1', { method: 'DELETE', headers: { 'x-dev-user': UID, 'x-owner-id': DEVICE } });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ lessons: 3, events: 'deleted' });
  });
  it('lets a device without a sign-in delete what it made', async () => {
    const a = app();
    expect((await a.request('/api/me/device?confirm=1', { method: 'DELETE', headers: { 'x-owner-id': 'anonymous' } })).status).toBe(400);
    const r = await a.request('/api/me/device?confirm=1', { method: 'DELETE', headers: { 'x-owner-id': DEVICE } });
    expect(await r.json()).toMatchObject({ lessons: 1 });
    expect(await store.getRecord('l1')).not.toBeNull();
  });
});
