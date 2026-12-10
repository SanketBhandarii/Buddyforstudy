import { describe, it, expect, vi, afterEach } from 'vitest';

const safety = vi.hoisted(() => ({ result: null as any, throws: false }));
vi.mock('./safety.js', () => ({
  safeForStudents: async () => { if (safety.throws) throw new Error('down'); return safety.result; },
}));
import { guardWords, setGuard, safetyCheck, GUARD_MESSAGES } from './guard.js';

const r = (o: Record<string, unknown>) => ({ ok: true, category: 'learning', unsafe: 0, learning: 0.9, via: 'decisions', ms: 300, ...o });

describe('the child-safe check on a reader\'s words', () => {
  afterEach(() => { setGuard(safetyCheck); safety.throws = false; vi.useRealTimers(); });

  it('lets a learning question through', async () => {
    safety.result = r({});
    expect(await guardWords('why does the moon change shape', 'search')).toEqual({ ok: true, via: 'check' });
  });

  it('holds back an unsafe text, with the safety message when it has one (a helpline), else a kind one', async () => {
    safety.result = r({ ok: false, category: 'self-harm', unsafe: 0.9, message: 'Please talk to someone you trust.' });
    expect(await guardWords('...', 'tutor')).toMatchObject({ ok: false, reason: 'unsafe', message: 'Please talk to someone you trust.' });
    safety.result = r({ ok: false, category: 'dangerous', unsafe: 0.9 });
    expect(await guardWords('...', 'search')).toMatchObject({ ok: false, reason: 'unsafe', message: GUARD_MESSAGES.search.unsafe });
  });

  it('holds back off-topic text only when the model is sure it is not about learning', async () => {
    safety.result = r({ ok: false, category: 'off-topic', learning: 0.05 });
    expect(await guardWords('who won the cricket last night', 'search')).toMatchObject({ ok: false, reason: 'off-topic' });
    safety.result = r({ ok: false, category: 'off-topic', learning: 0.3 });
    expect((await guardWords('tell me about rockets', 'search')).ok).toBe(true);
  });

  it('never blocks on the fallback rule, a failure or a slow answer', async () => {
    safety.result = r({ ok: false, category: 'off-topic', learning: 0, via: 'rules' });
    expect((await guardWords('a long question '.repeat(30), 'ask')).ok).toBe(true);
    safety.throws = true;
    expect(await guardWords('anything', 'ask')).toEqual({ ok: true, via: 'error' });
    setGuard(() => Promise.reject(new Error('boom')));
    expect(await guardWords('anything', 'ask')).toEqual({ ok: true, via: 'error' });
    setGuard(() => new Promise(() => {}));
    expect(await guardWords('anything', 'search', 50)).toEqual({ ok: true, via: 'timeout' });
  });

  it('passes empty text and everything when switched off', async () => {
    expect(await guardWords(' ', 'search')).toEqual({ ok: true, via: 'pass' });
    setGuard(null);
    expect(await guardWords('anything at all', 'search')).toEqual({ ok: true, via: 'pass' });
  });
});
