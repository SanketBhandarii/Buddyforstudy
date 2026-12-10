import { describe, expect, it } from 'vitest';
import { FileMemo, type MemoFile } from './filememo.js';

const file = (n: number): Promise<MemoFile | null> => Promise.resolve({ bytes: Buffer.alloc(n), mime: 'audio/wav' });

describe('the files a server keeps in memory', () => {
  it('gives back what was kept', async () => {
    const m = new FileMemo(10, 1000);
    const f = file(100);
    m.set('a', f, 100);
    expect(m.get('a')).toBe(f);
    expect(m.get('b')).toBeUndefined();
    expect(m.bytes).toBe(100);
  });

  it('drops the oldest files when the size limit is passed, however many lessons are written', () => {
    const m = new FileMemo(1000, 1000);
    for (let i = 0; i < 500; i++) m.set(`f${i}`, file(100), 100);
    expect(m.bytes).toBeLessThanOrEqual(1000);
    expect(m.count).toBe(10);
    expect(m.get('f0')).toBeUndefined();
    expect(m.get('f499')).toBeDefined();
  });

  it('drops the oldest files when there are too many', () => {
    const m = new FileMemo(3, 1_000_000);
    for (const k of ['a', 'b', 'c', 'd']) m.set(k, file(1), 1);
    expect(m.keys()).toEqual(['b', 'c', 'd']);
  });

  it('counts a file that was still being read once its size is known', () => {
    const m = new FileMemo(10, 250);
    const a = file(100), b = file(200);
    m.set('a', a, 100);
    m.set('b', b); // being read: its size is not known yet
    expect(m.bytes).toBe(100);
    m.sized('b', b, 200);
    expect(m.keys()).toEqual(['b']); // 300 is over the limit: the oldest went
    expect(m.bytes).toBe(200);
  });

  it('does not count a size for an entry that was replaced or dropped', () => {
    const m = new FileMemo(10, 1000);
    const old = file(100);
    m.set('a', old);
    m.set('a', file(50), 50);
    m.sized('a', old, 100);
    expect(m.bytes).toBe(50);
    m.delete('a');
    m.sized('a', old, 100);
    expect(m.bytes).toBe(0);
    expect(m.count).toBe(0);
  });

  it('keeps one size per key when a file is written again', () => {
    const m = new FileMemo(10, 1000);
    m.set('a', file(100), 100);
    m.set('a', file(300), 300);
    expect(m.bytes).toBe(300);
    expect(m.count).toBe(1);
  });
});
