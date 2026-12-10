import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameGovernor, rememberedTier, rememberTier } from './support';

/** Feeds `n` frames of `ms` each to a governor whose clock moves with the frames. */
function governor(opts: { warmupMs?: number } = {}) {
  let now = 0, slow = 0;
  const g = new FrameGovernor(() => { slow++; }, 45, 60, 3, opts.warmupMs ?? 0, () => now);
  const feed = (n: number, ms: number) => { for (let i = 0; i < n; i++) { now += ms; g.frame(ms); } };
  return { g, feed, get slow() { return slow; }, wait: (ms: number) => { now += ms; } };
}

describe('the watch on slow frames', () => {
  it('does not call 30 frames a second slow (a phone that saves battery never draws more)', () => {
    const t = governor();
    t.feed(3000, 1000 / 30);
    expect(t.slow).toBe(0);
  });

  it('does not call 24 frames a second slow', () => {
    const t = governor();
    t.feed(2000, 1000 / 24);
    expect(t.slow).toBe(0);
  });

  it('says so when a device draws 15 frames a second for a long stretch', () => {
    const t = governor();
    t.feed(8 + 180, 1000 / 15); // the first frames are not counted, then three windows of 60
    expect(t.slow).toBe(1);
  });

  it('needs three slow windows in a row: a good window in between starts the count again', () => {
    const t = governor();
    t.feed(8 + 120, 70);
    t.feed(60, 16);
    t.feed(120, 70);
    expect(t.slow).toBe(0);
    t.feed(60, 70);
    expect(t.slow).toBe(1);
  });

  it('is not fooled by long frames while pictures arrive: the middle frame time counts, not the average', () => {
    const t = governor();
    // a third of the frames take 200 ms (uploads, decoding), the rest are quick: the average is 77 ms
    for (let i = 0; i < 400; i++) t.feed(1, i % 3 === 0 ? 200 : 16);
    expect(t.slow).toBe(0);
  });

  it('does not count the first seconds', () => {
    const t = governor({ warmupMs: 4000 });
    t.feed(50, 80); // 4 seconds of slow start-up work
    t.feed(300, 16);
    expect(t.slow).toBe(0);
  });

  it('does not count a frame after the tab was away, nor the first frames after a pause', () => {
    const t = governor();
    t.feed(8 + 59, 16);
    t.feed(1, 5000); // the tab was away
    t.feed(60, 16);
    t.g.rest();
    t.feed(6, 240); // waking up
    t.feed(200, 16);
    expect(t.slow).toBe(0);
  });

  it('keeps what it measured across pauses: a library is moved in short bursts', () => {
    const t = governor();
    t.feed(8, 70);
    for (let burst = 0; burst < 12; burst++) { t.g.rest(); t.feed(6 + 20, 70); } // 12 short drags of 20 counted frames
    expect(t.slow).toBe(1);
  });
});

describe('the step a device is remembered on', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const DAY = 24 * 3600 * 1000;
  function storage(start: Record<string, string> = {}) {
    const kept = new Map(Object.entries(start));
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
    return kept;
  }

  it('is the light step for a week, then the device gets another try', () => {
    storage();
    rememberTier('light', 1000);
    expect(rememberedTier(1000 + 6 * DAY)).toBe('light');
    expect(rememberedTier(1000 + 8 * DAY)).toBeNull();
    rememberTier(null);
    expect(rememberedTier(2000)).toBeNull();
  });

  it('does not read what the old watch kept: a device it put on the plain version gets its 3D back', () => {
    storage({ 'lb.3d.tier': 'plain' });
    expect(rememberedTier()).toBeNull();
  });

  it('is never the plain version, whatever is in the storage', () => {
    for (const v of ['{"t":"plain","at":1}', '"plain"', 'plain', '{"t":"light"}', '{']) {
      storage({ 'lb.3d.step': v });
      expect(rememberedTier(2)).toBeNull();
    }
  });
});
