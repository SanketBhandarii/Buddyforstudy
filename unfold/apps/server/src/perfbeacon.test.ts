import { describe, it, expect, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { mountPerfBeacon, cleanPerf, PERF_LIMITS } from './perfbeacon.js';

let app: Hono, logs: string[], clock: number;
beforeEach(() => {
  logs = []; clock = 1_700_000_000_000;
  app = new Hono();
  mountPerfBeacon(app, { log: (l) => logs.push(l), now: () => clock });
});
const send = (body: string) => app.request('/api/perf-beacon', { method: 'POST', body, headers: { 'content-type': 'text/plain;charset=UTF-8' } });
const report = { v: 1, seq: 2, tier: 'light', ua: 'Mozilla/5.0 (iPhone)', screen: '390x844', dpr: 3, cores: 6, fp: 412.34, ready: 900, worst: 133.3,
  parts: { start: { frames: 600, worst: 66.7, g50: 3, g100: 1, g250: 0, long: 0, loaf: 2, stalls: 0 } }, videos: [{ src: '/home/clips/ohm-hero.mp4', waits: 1, stalls: 0 }],
  loaf: [{ part: 'start', ms: 120, block: 70, src: 'https://x/assets/index.js', fn: 'apply' }] };

describe('the homepage perf beacon', () => {
  it('writes one line to the log and answers 204', async () => {
    const r = await send(JSON.stringify(report));
    expect(r.status).toBe(204);
    expect(logs).toHaveLength(1);
    const line = JSON.parse(logs[0]!);
    expect(line.perfBeacon).toMatchObject({ tier: 'light', screen: '390x844', dpr: 3, fp: 412.3, parts: { start: { frames: 600, g50: 3 } } });
    expect(line.perfBeacon.videos[0].src).toBe('/home/clips/ohm-hero.mp4');
  });

  it('keeps only the fields it knows, cut to size', () => {
    const c = cleanPerf({ ...report, email: 'kid@example.com', ua: 'x'.repeat(1000), parts: { 'Bad Id!': { frames: 1 }, ok: { frames: 'many', extra: 1 } } })!;
    expect(JSON.stringify(c)).not.toMatch(/kid@example/);
    expect((c.ua as string).length).toBe(300);
    expect(c.parts).toEqual({ ok: {} });
    expect(cleanPerf([1, 2])).toBeNull();
    expect(cleanPerf('text')).toBeNull();
  });

  it('refuses a body that is too big or not JSON, and logs nothing for it', async () => {
    expect((await send('x'.repeat(PERF_LIMITS.bytes + 10))).status).toBe(413);
    expect((await send('not json')).status).toBe(400);
    expect((await send('[]')).status).toBe(400);
    expect(logs).toHaveLength(0);
  });

  it('takes only so many reports a minute on one instance, then again the next minute', async () => {
    for (let i = 0; i < PERF_LIMITS.perMinute + 5; i++) await send(JSON.stringify({ v: 1, seq: i }));
    expect(logs).toHaveLength(PERF_LIMITS.perMinute);
    clock += 60_000;
    expect((await send(JSON.stringify({ v: 1 }))).status).toBe(204);
    expect(logs).toHaveLength(PERF_LIMITS.perMinute + 1);
  });
});
