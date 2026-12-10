import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { COLOURS_VERSION, CoverStore, coverColorsOf, coverColorsRel, coverThumbRel, hslToRgb, isHexColour, pickCoverColors, rgbToHsl } from './covers.js';
import type { LibFiles } from './files.js';

/** A picture made of horizontal bands: [r, g, b, share of the height]. */
async function bands(list: [number, number, number, number][], width = 200, height = 300): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  let y = 0;
  for (const [r, g, b, share] of list) {
    const rows = Math.round(height * share);
    for (let yy = y; yy < Math.min(height, y + rows); yy++) for (let x = 0; x < width; x++) data.set([r, g, b], (yy * width + x) * 3);
    y += rows;
  }
  return sharp(data, { raw: { width, height, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
}
const hsl = (hex: string) => rgbToHsl(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16));
const near = (a: string, b: string, tol = 24) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= tol);

function memFiles(files: Record<string, Buffer> = {}) {
  const writes: string[] = [];
  const lib: LibFiles = {
    home: 'memory',
    async read(rel) { return files[rel] ?? null; },
    async readJson<T>(rel: string) { const b = files[rel]; return b ? (JSON.parse(b.toString('utf8')) as T) : null; },
    async write(rel, bytes) { writes.push(rel); files[rel] = Buffer.from(bytes); },
    async exists(rel) { return rel in files; },
    async list() { return []; },
  };
  return { lib, files, writes };
}

describe('cover colours', () => {
  it('round-trips between RGB and HSL', () => {
    for (const [r, g, b] of [[200, 30, 40], [10, 120, 200], [128, 128, 128], [250, 240, 200]] as const) {
      const back = hslToRgb(rgbToHsl(r, g, b)).map(Math.round);
      expect(back).toEqual([r, g, b]);
    }
  });

  it('names a cover by its colour, not by its white paper or its black print', async () => {
    // a white cover with a blue band and black title lines: a reader calls it blue
    const c = await coverColorsOf(await bands([[250, 250, 248, 0.5], [30, 90, 200, 0.25], [15, 15, 15, 0.1], [250, 250, 248, 0.15]]));
    expect(near(c.main, '#1e5ac8', 30)).toBe(true);
  });

  it('takes the colour that covers the most of a cover with two colours', async () => {
    const c = await coverColorsOf(await bands([[200, 40, 40, 0.65], [40, 160, 70, 0.35]]));
    expect(near(c.main, '#c82828')).toBe(true);
  });

  it('keeps a grey cover grey', async () => {
    const c = await coverColorsOf(await bands([[120, 120, 120, 1]]));
    expect(hsl(c.main).s).toBeLessThan(0.08);
    expect(near(c.main, '#787878')).toBe(true);
  });

  it('gives a dark and a light of the same hue, far enough apart to write one on the other', () => {
    for (const rgb of [[200, 40, 40], [30, 90, 200], [240, 220, 60], [20, 20, 30], [245, 245, 240]] as const) {
      const px = Buffer.from(Array.from({ length: 100 }, () => [...rgb]).flat());
      const c = pickCoverColors(px, 3);
      for (const v of [c.main, c.dark, c.light]) expect(isHexColour(v), v).toBe(true);
      expect(hsl(c.dark).l).toBeLessThanOrEqual(0.25);
      expect(hsl(c.light).l).toBeGreaterThanOrEqual(0.89);
      const main = hsl(c.main);
      if (main.s > 0.2) expect(Math.abs(hsl(c.dark).h - main.h)).toBeLessThan(8);
    }
  });

  it('skips see-through pixels', () => {
    const px = Buffer.from([...Array.from({ length: 50 }, () => [255, 0, 0, 0]).flat(), ...Array.from({ length: 10 }, () => [0, 0, 255, 255]).flat()]);
    expect(pickCoverColors(px, 4).main).toBe('#0000ff');
  });
});

describe('the cover store', () => {
  it('makes the thumbnail and the colours on the first request, keeps them as files and in memory', async () => {
    const cover = await bands([[30, 90, 200, 1]], 900, 1200);
    const { lib, files, writes } = memFiles({ 'books/abc/cover.jpg': cover });
    const store = new CoverStore(lib);
    const [a, b] = await Promise.all([store.get('abc', 'books/abc/cover.jpg'), store.get('abc', 'books/abc/cover.jpg')]);
    expect(a).toEqual(b);
    expect(a?.thumbRel).toBe(coverThumbRel('abc'));
    expect(writes.sort()).toEqual([coverColorsRel('abc'), coverThumbRel('abc')]); // made once, though asked twice
    const meta = await sharp(files[coverThumbRel('abc')]!).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(320);
    expect(JSON.parse(files[coverColorsRel('abc')]!.toString())).toEqual({ ...a!.colors, v: COLOURS_VERSION });
    // a new server reads the files it kept, and makes nothing
    const again = memFiles({ ...files });
    expect(await new CoverStore(again.lib).get('abc', 'books/abc/cover.jpg')).toEqual(a);
    expect(again.writes).toEqual([]);
    // colours picked by an older rule are picked again
    const old = memFiles({ ...files, [coverColorsRel('abc')]: Buffer.from(JSON.stringify({ main: '#ffffff', dark: '#000000', light: '#ffffff' })) });
    expect((await new CoverStore(old.lib).get('abc', 'books/abc/cover.jpg'))!.colors).toEqual(a!.colors);
    expect(old.writes).toContain(coverColorsRel('abc'));
  });

  it('takes a white title page by its coloured title, not by its paper', async () => {
    const c = await coverColorsOf(await bands([[252, 252, 250, 0.4], [190, 30, 45, 0.05], [252, 252, 250, 0.45], [40, 40, 40, 0.02], [252, 252, 250, 0.08]]));
    expect(near(c.main, '#be1e2d', 30)).toBe(true);
  });

  it('answers null for a book without a cover, and still gives colours when the library cannot be written', async () => {
    const { lib } = memFiles();
    expect(await new CoverStore(lib).get('none', 'books/none/cover.jpg')).toBeNull();
    const ro = memFiles({ 'books/ro/cover.jpg': await bands([[200, 40, 40, 1]]) });
    ro.lib.write = async () => { throw new Error('read-only'); };
    const got = await new CoverStore(ro.lib).get('ro', 'books/ro/cover.jpg');
    expect(got?.thumbRel).toBeUndefined();
    expect(near(got!.colors.main, '#c82828')).toBe(true);
  });
});
