import { describe, it, expect } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { LocalStore } from './store.js';
import { parseProfile, profileRoutes } from './profile.js';

const tmpStore = async () => new LocalStore(await fs.mkdtemp(path.join(os.tmpdir(), 'profile-')));
const J = async (r: Response | Promise<Response>): Promise<any> => (await r).json();
const now = new Date('2026-11-19T10:00:00.000Z');

describe('a profile sent by the app', () => {
  it('keeps what is valid and stamps the time on the server', () => {
    const r = parseProfile({ role: 'student', classLevel: 10, subjects: ['science', 'maths', 'science'], onboardedAt: '2026-11-19T09:59:00Z', updatedAt: '1999-01-01T00:00:00Z' }, now);
    expect(r).toEqual({ ok: true, profile: { role: 'student', classLevel: 10, subjects: ['maths', 'science'], onboardedAt: '2026-11-19T09:59:00.000Z', updatedAt: now.toISOString() } });
  });

  it('an empty profile (every step skipped) is still a profile', () => {
    expect(parseProfile({ onboardedAt: now.toISOString() }, now)).toEqual({ ok: true, profile: { onboardedAt: now.toISOString(), updatedAt: now.toISOString() } });
  });

  it('a teacher keeps the classes they teach, in order, and the class shown first is among them', () => {
    const r = parseProfile({ role: 'teacher', classes: [9, 6, 9], classLevel: 8 }, now);
    expect(r.ok && r.profile).toMatchObject({ role: 'teacher', classLevel: 8, classes: [6, 8, 9] });
    const first = parseProfile({ role: 'teacher', classes: [11, 7] }, now);
    expect(first.ok && first.profile).toMatchObject({ classLevel: 7, classes: [7, 11] });
  });

  it('only a teacher has a list of classes', () => {
    const r = parseProfile({ role: 'student', classes: [4, 5] }, now);
    expect(r.ok && r.profile.classes).toBeUndefined();
  });

  it.each([
    ['a class out of range', { classLevel: 13 }],
    ['a class that is not a whole number', { classLevel: 7.5 }],
    ['a class as text', { classLevel: '10' }],
    ['an unknown role', { role: 'principal' }],
    ['an unknown subject', { subjects: ['astrology'] }],
    ['too many classes', { role: 'teacher', classes: Array.from({ length: 13 }, () => 5) }],
    ['a date that is not a date', { onboardedAt: 'yesterday' }],
    ['accessibility settings, which stay on the device', { a11y: { motion: 'reduced' } }],
    ['a field nobody asked for', { name: 'Asha' }],
    ['not an object', 'class 10'],
    ['nothing', null],
  ])('refuses %s', (_why, body) => {
    expect(parseProfile(body, now).ok).toBe(false);
  });
});

describe('/api/me/profile', () => {
  const setup = async (signedIn: string | null = 'asha') => {
    const store = await tmpStore();
    const app = profileRoutes({ store, user: async () => (signedIn ? { uid: signedIn } : null) });
    const put = (body: unknown, q = '') => app.request(`/api/me/profile${q}`, { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    const get = () => app.request('/api/me/profile');
    return { store, app, put, get };
  };

  it('needs a signed-in reader', async () => {
    const { get, put } = await setup(null);
    expect((await get()).status).toBe(401);
    expect((await put({ classLevel: 5 })).status).toBe(401);
  });

  it('a new account has no profile; a saved one comes back on another device', async () => {
    const { get, put } = await setup();
    expect(await J(get())).toEqual({ profile: null });
    const saved = await J(put({ role: 'student', classLevel: 10 }));
    expect(saved.profile).toMatchObject({ role: 'student', classLevel: 10 });
    expect((await J(get())).profile).toMatchObject({ role: 'student', classLevel: 10 });
  });

  it('refuses a bad profile with a reason, and keeps the old one', async () => {
    const { get, put } = await setup();
    await put({ classLevel: 6 });
    const res = await put({ classLevel: 99 });
    expect(res.status).toBe(400);
    expect((await J(res)).code).toBe('bad-profile');
    expect((await put('{not json')).status).toBe(400);
    expect((await put({ subjects: ['maths'], filler: 'x'.repeat(5000) })).status).toBe(413);
    expect((await J(get())).profile.classLevel).toBe(6);
  });

  it('a saved profile replaces the old one whole: a field the reader cleared is gone', async () => {
    const { get, put } = await setup();
    await put({ role: 'teacher', classes: [6, 7] });
    await put({ role: 'student', classLevel: 7 });
    const p = (await J(get())).profile;
    expect(p.role).toBe('student');
    expect(p.classes).toBeUndefined();
  });

  it('keeps the rest of the user document', async () => {
    const { store, put } = await setup();
    await store.putUser('asha', { name: 'Asha', createdAt: 'x', lastSeenAt: 'y' });
    await put({ classLevel: 3 });
    expect(await store.getUser('asha')).toMatchObject({ name: 'Asha', profile: { classLevel: 3 } });
  });
});

describe('the device profile moves to the account at sign-in only when the account has none', () => {
  it('an account with no profile takes the device one', async () => {
    const store = await tmpStore();
    const app = profileRoutes({ store, user: async () => ({ uid: 'ravi' }) });
    const res = await app.request('/api/me/profile?if=empty', { method: 'PUT', body: JSON.stringify({ role: 'parent', classLevel: 4 }) });
    const j = await J(res);
    expect(j.kept).toBe(false);
    expect(j.profile).toMatchObject({ role: 'parent', classLevel: 4 });
    expect(await store.getProfile('ravi')).toMatchObject({ role: 'parent', classLevel: 4 });
  });

  it('an account that has one keeps it, and the device is told which one to use', async () => {
    const store = await tmpStore();
    const app = profileRoutes({ store, user: async () => ({ uid: 'ravi' }) });
    await app.request('/api/me/profile', { method: 'PUT', body: JSON.stringify({ role: 'teacher', classes: [9, 10] }) });
    const j = await J(app.request('/api/me/profile?if=empty', { method: 'PUT', body: JSON.stringify({ role: 'student', classLevel: 2 }) }));
    expect(j.kept).toBe(true);
    expect(j.profile).toMatchObject({ role: 'teacher', classLevel: 9, classes: [9, 10] });
    expect(await store.getProfile('ravi')).toMatchObject({ role: 'teacher' });
  });

  it('two devices signing in at the same moment: the first one wins, the second is told', async () => {
    const store = await tmpStore();
    const app = profileRoutes({ store, user: async () => ({ uid: 'mina' }) });
    const send = async (classLevel: number) => J(app.request('/api/me/profile?if=empty', { method: 'PUT', body: JSON.stringify({ classLevel }) }));
    const [a, b] = await Promise.all([send(5), send(8)]);
    expect([a.kept, b.kept].sort()).toEqual([false, true]);
    expect(a.profile.classLevel).toBe(b.profile.classLevel);
  });
});
