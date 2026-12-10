import { describe, it, expect, vi, afterEach } from 'vitest';
import { LiveGate, SessionClock, readLiveLimits, hasSound, liveAddress, LIVE_MESSAGES, type LiveLimits } from './live.js';

const limits = (o: Partial<LiveLimits> = {}): LiveLimits => ({ perAddress: 3, total: 5, newPerAddressHour: 6, idleMs: 1000, maxMs: 10_000, ...o });

describe('the voice tutor limits: counting sessions', () => {
  it('lets a whole class behind one school address in with the default numbers', () => {
    const gate = new LiveGate(readLiveLimits({}));
    // 40 students, each with a lesson open and one dropped connection that came back: 80 sessions in the hour, 40 open
    const passes = [];
    for (let i = 0; i < 40; i++) { const p = gate.admit('10.0.0.1'); expect(p.ok).toBe(true); passes.push(p); }
    for (const p of passes.splice(0, 40)) if (p.ok) p.release();
    for (let i = 0; i < 40; i++) expect(gate.admit('10.0.0.1').ok).toBe(true);
    expect(gate.openFrom('10.0.0.1')).toBe(40);
  });

  it('caps sessions open at once from one address, and frees a place when one closes', () => {
    const gate = new LiveGate(limits());
    const a = gate.admit('1.1.1.1'), b = gate.admit('1.1.1.1'), c = gate.admit('1.1.1.1');
    expect([a.ok, b.ok, c.ok]).toEqual([true, true, true]);
    const d = gate.admit('1.1.1.1');
    expect(d).toMatchObject({ ok: false, code: 'address-busy', message: LIVE_MESSAGES['address-busy'] });
    expect(gate.admit('2.2.2.2').ok).toBe(true); // another address is not affected
    if (a.ok) { a.release(); a.release(); } // a second release does nothing
    expect(gate.openFrom('1.1.1.1')).toBe(2);
    expect(gate.openTotal).toBe(3);
    expect(gate.admit('1.1.1.1').ok).toBe(true);
  });

  it('caps sessions open at once on the server, from everyone', () => {
    const gate = new LiveGate(limits({ total: 4, perAddress: 10 }));
    for (let i = 0; i < 4; i++) expect(gate.admit(`10.0.0.${i}`).ok).toBe(true);
    expect(gate.admit('10.0.0.99')).toMatchObject({ ok: false, code: 'busy' });
  });

  it('caps new sessions per address in an hour, even when each one closes at once (a script in a loop)', () => {
    let now = 0;
    const gate = new LiveGate(limits({ newPerAddressHour: 6 }), () => now);
    for (let i = 0; i < 6; i++) { const p = gate.admit('3.3.3.3'); expect(p.ok).toBe(true); if (p.ok) p.release(); now += 1000; }
    expect(gate.admit('3.3.3.3')).toMatchObject({ ok: false, code: 'address-hour' });
    expect(gate.openTotal).toBe(0);
    now += 3600_000; // an hour later the count has gone
    expect(gate.admit('3.3.3.3').ok).toBe(true);
  });

  it('reads its numbers from the environment, and ignores values that are not positive numbers', () => {
    const l = readLiveLimits({ LIVE_MAX_PER_ADDRESS: '80', LIVE_MAX_OPEN: '0', LIVE_NEW_PER_ADDRESS_HOUR: 'many', LIVE_IDLE_SECONDS: '120', LIVE_MAX_MINUTES: '20' });
    expect(l).toEqual({ perAddress: 80, total: 300, newPerAddressHour: 600, idleMs: 120_000, maxMs: 20 * 60_000 });
    expect(readLiveLimits({})).toEqual({ perAddress: 60, total: 300, newPerAddressHour: 600, idleMs: 180_000, maxMs: 30 * 60_000 });
  });

  it('reads the address like the rest of the server (the first forwarded address, else the socket)', () => {
    expect(liveAddress({ headers: { 'x-forwarded-for': '49.36.1.2, 10.0.0.1' } })).toBe('49.36.1.2');
    expect(liveAddress({ headers: {}, socket: { remoteAddress: '::1' } })).toBe('::1');
    expect(liveAddress({ headers: {} })).toBe('local');
  });
});

describe('the voice tutor limits: idle and longest session', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('ends a session after the idle time, unless the reader does something', () => {
    vi.useFakeTimers();
    const ended: string[] = [];
    const clock = new SessionClock({ idleMs: 1000, maxMs: 60_000 }, (why) => ended.push(why));
    vi.advanceTimersByTime(900); clock.touch();
    vi.advanceTimersByTime(900); clock.touch();
    expect(ended).toEqual([]);
    vi.advanceTimersByTime(1001);
    expect(ended).toEqual(['idle']);
    vi.advanceTimersByTime(60_000);
    expect(ended).toEqual(['idle']); // ends once
  });

  it('ends a busy session at the longest length', () => {
    vi.useFakeTimers();
    const ended: string[] = [];
    const clock = new SessionClock({ idleMs: 1000, maxMs: 5000 }, (why) => ended.push(why));
    for (let t = 0; t < 6000; t += 500) { vi.advanceTimersByTime(500); clock.touch(); }
    expect(ended).toEqual(['max-length']);
  });

  it('stops counting when the socket closes', () => {
    vi.useFakeTimers();
    const ended: string[] = [];
    const clock = new SessionClock({ idleMs: 1000, maxMs: 5000 }, (why) => ended.push(why));
    clock.stop();
    vi.advanceTimersByTime(10_000);
    expect(ended).toEqual([]);
  });

  it('counts sound from the microphone as the reader, and silence not', () => {
    const pcm = (v: number) => { const b = Buffer.alloc(2 * 1600); for (let i = 0; i < 1600; i++) b.writeInt16LE(i % 2 ? v : -v, i * 2); return b.toString('base64'); };
    expect(hasSound(pcm(0))).toBe(false);
    expect(hasSound(pcm(200))).toBe(false); // room hiss
    expect(hasSound(pcm(4000))).toBe(true); // a voice
    expect(hasSound('')).toBe(false);
  });
});
