import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { griddedFigure } from './gridcrop.js';

const page = { w: 1400, h: 1908 };
const pageJpeg = await sharp({ create: { width: page.w, height: page.h, channels: 3, background: { r: 250, g: 248, b: 240 } } }).jpeg().toBuffer();
const sizeOf = async (b: Buffer) => { const m = await sharp(b).metadata(); return [m.width, m.height]; };

describe('the main figure with its grid', () => {
  it('is cut and gridded for a box inside the page', async () => {
    const g = (await griddedFigure(pageJpeg, page, [120, 300, 780, 760]))!;
    expect([g.bw, g.bh]).toEqual([660, 460]);
    expect(await sizeOf(g.jpeg)).toEqual([g.w, g.h]);
    expect(g.w).toBe(900); // the long edge is brought to 900
  });

  it('does not fail for a box that reaches past the page edge (it used to: the grid was larger than the picture)', async () => {
    for (const box of [[900, 1500, 1460, 1990], [1100, 200, 1400, 500], [1250, 1700, 1500, 2000], [-30, -20, 400, 300], [0, 0, 1400, 1908], [5, 5, 1399, 1907]]) {
      const g = (await griddedFigure(pageJpeg, page, box))!;
      expect(g, JSON.stringify(box)).not.toBeNull();
      expect(await sizeOf(g.jpeg)).toEqual([g.w, g.h]);
    }
  }, 15_000);

  it('does not fail for odd sizes, whatever the rounding', async () => {
    for (let i = 0; i < 60; i++) {
      const x0 = (i * 37) % 900, y0 = (i * 53) % 1300, bw = 41 + ((i * 97) % 480), bh = 41 + ((i * 61) % 590);
      const g = (await griddedFigure(pageJpeg, page, [x0, y0, x0 + bw, y0 + bh]))!;
      expect(await sizeOf(g.jpeg)).toEqual([g.w, g.h]);
    }
  }, 15_000);

  it('takes a very small box as 40 pixels, and numbers that are not whole', async () => {
    const g = (await griddedFigure(pageJpeg, page, [200.4, 300.6, 210.2, 305.9]))!;
    expect([g.bw, g.bh]).toEqual([40, 40]);
    expect(await sizeOf(g.jpeg)).toEqual([80, 80]); // never enlarged more than twice
  });

  it('gives nothing for a box that is not on the page', async () => {
    expect(await griddedFigure(pageJpeg, page, [1399, 1907, 1900, 2400])).toBeNull();
    expect(await griddedFigure(pageJpeg, page, [5000, 5000, 5600, 5400])).toBeNull();
  });
});
