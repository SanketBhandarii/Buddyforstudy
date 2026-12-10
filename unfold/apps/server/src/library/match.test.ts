// Recognising a photo of a library page, without models: stand-ins for the embedding and the Decisions API, page
// vectors in memory, and the lesson ids added to search answers.
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { MIN_SCORE, MIN_WORDS, MIN_YES, PageMatcher, textToFind, type Confirmation } from './match.js';
import { PageVectors, readPageVectors, writePageVectors } from '../search/pagevec.js';
import { quantize, type IndexFiles } from '../search/ixfile.js';
import { addLessons } from '../search/lessons.js';

const D = 8;
const unit = (...xs: number[]) => { const v = new Float32Array(D); xs.forEach((x, i) => (v[i] = x)); let n = 0; for (const x of v) n += x * x; return v.map((x) => x / Math.sqrt(n)); };
const ids = ['jesc1-11-005', 'jesc1-11-006', 'fees1-03-002', 'hemh1-01-004'];
const vecs = [unit(1, 0, 0, 0), unit(0.9, 0.3, 0, 0), unit(0, 1, 0, 0), unit(0, 0, 1, 0.2)];
function vectors() { const { data, scale } = quantize(vecs, D); return new PageVectors({ format: 1, version: 'ptest', builtAt: '', model: 'test', dims: D, scale, ids }, data); }
const photo = await sharp({ create: { width: 60, height: 80, channels: 3, background: { r: 240, g: 236, b: 228 } } }).jpeg().toBuffer();

function matcher(opts: { photoVec: Float32Array; confirm?: Confirmation | Error; skip?: (id: string) => boolean }) {
  const calls: string[] = [];
  const m = new PageMatcher({
    vectors: vectors(),
    image: async (id) => { calls.push(id); return photo; },
    text: async () => 'Ohm’s law\nThe current through a conductor',
    embed: async () => opts.photoVec,
    confirm: async () => { if (opts.confirm instanceof Error) throw opts.confirm; return opts.confirm ?? { same: 0.9, words: 0.8 }; },
    skip: opts.skip,
  });
  return { m, calls };
}

describe('page vectors', () => {
  it('finds the nearest pages, best first, with scores close to the cosine', () => {
    const top = vectors().nearest(unit(1, 0.1, 0, 0), 3);
    expect(top.map((t) => t.id)).toEqual(['jesc1-11-005', 'jesc1-11-006', 'fees1-03-002']);
    expect(top[0]!.score).toBeGreaterThan(0.98);
    expect(top[0]!.score).toBeLessThanOrEqual(1.001);
  });
  it('are written and read back whole, and a damaged file is refused', async () => {
    const mem = new Map<string, Buffer>();
    const files: IndexFiles = { home: 'mem', read: async (rel) => mem.get(rel) ?? null, write: async (rel, b) => { mem.set(rel, Buffer.from(b)); } };
    expect(await readPageVectors(files)).toBeNull();
    const { data, scale } = quantize(vecs, D);
    await writePageVectors(files, { format: 1, version: 'p1', builtAt: '', model: 'test', dims: D, scale, ids }, data);
    const got = await readPageVectors(files);
    expect(got!.pointer.rows).toBe(4);
    expect(got!.vectors.nearest(unit(0, 1, 0, 0), 1)[0]!.id).toBe('fees1-03-002');
    mem.get('pages/p1.bin')![0]! ^= 1;
    await expect(readPageVectors(files)).rejects.toThrow(/do not match/);
  });
});

describe('matching a photo', () => {
  it('names the page when the nearest page is near and the Decisions API agrees', async () => {
    const { m } = matcher({ photoVec: unit(1, 0.05, 0, 0) });
    const r = await m.match(photo);
    expect(r.match?.pageId).toBe('jesc1-11-005');
    expect(r.match?.yes).toBe(0.9);
  });
  it('asks nothing when no page is near', async () => {
    const { m, calls } = matcher({ photoVec: unit(0.5, 0.5, 0.5, 0.5, 0.5) });
    const r = await m.match(photo, { trace: true });
    expect(r.trace!.top[0]!.score).toBeLessThan(MIN_SCORE);
    expect(r.match).toBeNull();
    expect(calls).toEqual([]);
  });
  it('names no page when the confirmation says no, is unsure, cannot find the words, or fails', async () => {
    for (const confirm of [{ same: 0.3, words: 0.9 }, { same: MIN_YES - 0.01, words: 0.9 }, { same: 0.95, words: MIN_WORDS - 0.01 }, new Error('timeout')]) {
      const { m } = matcher({ photoVec: unit(1, 0.05, 0, 0), confirm });
      expect((await m.match(photo)).match).toBeNull();
    }
  });
  it('asks a second time when the first confirmation is slow or fails, and takes the first answer', async () => {
    const yes = { same: 0.9, words: 0.8 };
    const make = (answers: ((n: number) => Promise<Confirmation>)) => { let n = 0; return { asked: () => n, m: new PageMatcher({ vectors: vectors(), image: async () => photo, text: async () => 'Ohm’s law', embed: async () => unit(1, 0.05, 0, 0), confirm: () => answers(++n), secondAskMs: 20 }) }; };
    // the first never answers: the second, asked after a moment, names the page
    const slow = make((n) => (n === 1 ? new Promise<Confirmation>(() => {}) : Promise.resolve(yes)));
    expect((await slow.m.match(photo)).match?.pageId).toBe('jesc1-11-005');
    expect(slow.asked()).toBe(2);
    // the first fails at once: the second is asked without waiting
    const broken = make((n) => (n === 1 ? Promise.reject(new Error('timeout')) : Promise.resolve(yes)));
    expect((await broken.m.match(photo)).match?.pageId).toBe('jesc1-11-005');
    // a quick first answer is the only ask, and a "no" is never asked again
    const quick = make(() => Promise.resolve({ same: 0.2, words: 0.9 }));
    expect((await quick.m.match(photo)).match).toBeNull();
    expect(quick.asked()).toBe(1);
    // both fail: no page
    const dead = make(() => Promise.reject(new Error('timeout')));
    expect((await dead.m.match(photo)).match).toBeNull();
    expect(dead.asked()).toBe(2);
  });
  it('a page without text is judged by the pictures alone', async () => {
    const { m } = matcher({ photoVec: unit(1, 0.05, 0, 0), confirm: { same: 0.8 } });
    expect((await m.match(photo)).match?.pageId).toBe('jesc1-11-005');
  });
  it('never names a page that is left out', async () => {
    const { m, calls } = matcher({ photoVec: unit(1, 0.05, 0, 0), skip: (id) => id.startsWith('jesc1') });
    expect((await m.match(photo)).match).toBeNull();
    expect(calls).toEqual([]);
  });
  it('without page vectors, there is no match', async () => {
    const m = new PageMatcher({ vectors: () => null, image: async () => photo });
    expect(m.ready).toBe(false);
    expect((await m.match(photo)).match).toBeNull();
  });
  it('looks for the heading and the first lines, not the page number or the reprint line', () => {
    expect(textToFind('12\nOhm’s law\n\nThe   current\nReprint 2025-26\n')).toBe('Ohm’s law\nThe current');
  });
});

describe('lessons in search answers', () => {
  it('a hit whose page has its lesson opens it; others are left as they are', async () => {
    const lookup = async (bookId: string) => new Map(bookId === 'jesc1' ? [['jesc1-11-005', 'L1']] : []);
    const out = await addLessons([
      { id: 'a', pageId: 'jesc1-11-005', aliveUrl: '/books/jesc1/11/5?alive=1' },
      { id: 'b', pageId: 'jesc1-11-006', aliveUrl: '/books/jesc1/11/6?alive=1' },
      { id: 'c' },
    ], lookup);
    expect(out[0]).toMatchObject({ lessonId: 'L1', aliveUrl: '/x/L1' });
    expect(out[1]!.aliveUrl).toBe('/books/jesc1/11/6?alive=1');
    expect(out[2]).toEqual({ id: 'c' });
  });
});
