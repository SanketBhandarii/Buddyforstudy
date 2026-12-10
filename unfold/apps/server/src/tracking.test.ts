import { describe, expect, it } from 'vitest';
import { decode } from '@msgpack/msgpack';
import { compileTracking } from './tracking.js';

/** A page-like test image: blobs on paper, different for each seed. */
function page(width: number, height: number, seed: number) {
  const grey = new Uint8Array(width * height).fill(235);
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let b = 0; b < 120; b++) {
    const cx = (rnd() * width) | 0, cy = (rnd() * height) | 0, r = 3 + rnd() * 8, v = (rnd() * 120) | 0;
    for (let y = Math.max(0, cy - r); y < Math.min(height, cy + r); y++) for (let x = Math.max(0, cx - r); x < Math.min(width, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) grey[y * width + x] = v;
  }
  return grey;
}

describe('compileTracking', () => {
  it('keeps each page\'s own detection levels when several pages compile at once', async () => {
    const sizes = [[300, 400], [300, 520], [300, 360]] as const;
    const results = await Promise.all(sizes.map(([w, h], i) => compileTracking(page(w, h, 11 + i), w, h)));
    results.forEach((r, i) => {
      const [w, h] = sizes[i]!;
      const levels = (decode(r.buffer) as any).dataList[0].matchingData as { width: number; height: number; scale: number }[];
      expect(levels.length).toBeGreaterThan(3);
      for (const k of levels) {
        expect(k.width).toBe(Math.round(w * k.scale));
        expect(k.height).toBe(Math.round(h * k.scale));
      }
    });
  }, 60000);
});
