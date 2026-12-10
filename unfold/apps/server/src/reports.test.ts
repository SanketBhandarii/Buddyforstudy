import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import { LocalStore } from './store.js';
import { mountReports, cleanReport, REPORT_LIMITS } from './reports.js';

const DEVICE = '3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
let store: LocalStore, logs: string[], app: Hono;
beforeEach(async () => {
  store = new LocalStore(await fs.mkdtemp(path.join(os.tmpdir(), 'lb-reports-')));
  logs = [];
  await store.putRecord({ id: 'mine', ownerId: DEVICE, quick: { title: 'My page' } } as any);
  await store.putRecord({ id: 'lib', ownerId: 'library', quick: { title: 'A library page' } } as any);
  await store.putStory({ id: 'st', owner: 'x', title: 'A story' } as any);
  app = new Hono();
  mountReports(app, { store, user: async (c) => (c.req.header('x-dev-user') ? { uid: 'u1', name: 'Name', email: 'e@x' } : null), samples: () => ({ lessons: new Set(['mine-sample']), stories: new Set(['st']) }), libraryOwners: new Set(['library']), log: (l) => logs.push(l) });
});
const post = (url: string, body: unknown, headers: Record<string, string> = {}) => app.request(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-owner-id': DEVICE, ...headers } });

describe('report a mistake', () => {
  it('keeps what was wrong, the note and the step, and only the id the app already uses for the reader', async () => {
    const r = await post('/api/experiences/mine/report', { kind: 'wrong-fact', note: '  the  speed is\n 20, not 30 ', step: 2, totalSteps: 5, email: 'kid@example.com' }, { 'user-agent': 'Phone' });
    expect(r.status).toBe(200);
    const [doc] = await store.listReports();
    expect(doc).toMatchObject({ kind: 'wrong-fact', note: 'the speed is 20, not 30', step: 2, totalSteps: 5, target: 'lesson', targetId: 'mine', shared: 'other', reporter: DEVICE, signedIn: false, title: 'My page' });
    expect(JSON.stringify(doc)).not.toMatch(/kid@example|Phone/);
    await post('/api/experiences/mine/report', { kind: 'voice' }, { 'x-dev-user': 'a' });
    expect((await store.listReports()).find((d) => d.kind === 'voice')).toMatchObject({ reporter: 'u1', signedIn: true });
  });

  it('refuses a report without a known kind, and a lesson that does not exist', async () => {
    expect((await post('/api/experiences/mine/report', { kind: 'spam' })).status).toBe(400);
    expect((await post('/api/experiences/nope/report', { kind: 'other' })).status).toBe(404);
    expect(cleanReport({ kind: 'other', note: 'x'.repeat(900), step: -1 })).toEqual({ kind: 'other', note: 'x'.repeat(500), step: undefined, totalSteps: undefined });
  });

  it('logs loudly when a lesson or film that everyone sees is reported as not suitable for children', async () => {
    await post('/api/experiences/lib/report', { kind: 'not-for-children', step: 0 });
    await post('/api/stories/st/report', { kind: 'not-for-children' });
    await post('/api/experiences/mine/report', { kind: 'not-for-children' });
    const alerts = logs.filter((l) => l.includes('"severity":"ALERT"'));
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toMatch(/NOT SUITABLE FOR CHILDREN: library lesson lib/);
    expect(alerts[1]).toMatch(/sample story st/);
  });

  it('limits how many reports one visitor sends in a minute', async () => {
    const codes = [];
    for (let i = 0; i < REPORT_LIMITS.perMinute + 2; i++) codes.push((await post('/api/experiences/mine/report', { kind: 'other' })).status);
    expect(codes.filter((c) => c === 200)).toHaveLength(REPORT_LIMITS.perMinute);
    expect(codes.at(-1)).toBe(429);
    // another visitor is not affected
    expect((await post('/api/experiences/mine/report', { kind: 'other' }, { 'x-owner-id': '11111111-2222-4333-8444-555555555555' })).status).toBe(200);
  });
});
