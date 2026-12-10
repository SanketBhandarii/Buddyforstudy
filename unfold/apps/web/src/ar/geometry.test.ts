import { describe, expect, it } from 'vitest';
import { cornersToMatrix3d, detectionLevelsFit } from './geometry';

/** The levels MindAR's buildImageList makes for a target: from 100 px on the short side up, by 2^(1/3). */
function levelsOf(w: number, h: number) {
  const out: { width: number; height: number; scale: number }[] = [];
  for (let c = 100 / Math.min(w, h); c < 0.95; c *= Math.pow(2, 1 / 3)) out.push({ width: Math.round(w * c), height: Math.round(h * c), scale: c });
  return out.filter((k) => k.width <= 640);
}

describe('detection data of the page', () => {
  it('fits when every level is the page scaled', () => {
    expect(detectionLevelsFit(levelsOf(1000, 1363), 1000, 1363)).toBe(true);
  });
  it('does not fit when a level is another page (seen on library lessons: 400x585 in a 1000x1363 page)', () => {
    const levels = levelsOf(1000, 1363);
    levels[2] = levelsOf(1000, 1462)[2]!;
    expect(detectionLevelsFit(levels, 1000, 1363)).toBe(false);
  });
  it('does not fit when there is nothing to check', () => {
    expect(detectionLevelsFit([], 1000, 1363)).toBe(false);
    expect(detectionLevelsFit(undefined, 1000, 1363)).toBe(false);
    expect(detectionLevelsFit(levelsOf(1000, 1363), 0, 0)).toBe(false);
  });
});

describe('the layer on the page', () => {
  it('maps the page rectangle onto the four corners', () => {
    const m = cornersToMatrix3d(100, 200, [10, 20, 110, 25, 105, 230, 5, 220])!;
    const v = m.slice(9, -1).split(',').map(Number);
    const at = (x: number, y: number) => { const X = v[0]! * x + v[4]! * y + v[12]!, Y = v[1]! * x + v[5]! * y + v[13]!, W = v[3]! * x + v[7]! * y + v[15]!; return [X / W, Y / W]; };
    expect(at(0, 0)[0]).toBeCloseTo(10); expect(at(0, 0)[1]).toBeCloseTo(20);
    expect(at(100, 200)[0]).toBeCloseTo(105); expect(at(100, 200)[1]).toBeCloseTo(230);
    expect(at(0, 200)[0]).toBeCloseTo(5); expect(at(0, 200)[1]).toBeCloseTo(220);
  });
});
