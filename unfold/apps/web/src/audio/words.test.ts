import { describe, it, expect } from 'vitest';
import { syllables, timeWords, wordAt, wordAtStream } from './words';

describe('which word is being spoken', () => {
  it('counts syllables roughly', () => {
    expect(syllables('pendulum')).toBe(3);
    expect(syllables('bob')).toBe(1);
    expect(syllables('time')).toBe(1);
    expect(syllables('1975')).toBeGreaterThan(3);
    expect(syllables('पेंडुलम')).toBeGreaterThan(1);
  });
  it('gives longer words more time and puts a pause after a sentence', () => {
    const w = timeWords('A pendulum swings. It stops.');
    expect(w.map((x) => x.text)).toEqual(['A', 'pendulum', 'swings.', 'It', 'stops.']);
    expect(w[1]!.until - w[1]!.at).toBeGreaterThan(w[0]!.until - w[0]!.at);
    expect(w[3]!.at - w[2]!.until).toBeGreaterThan(0.05);
    expect(w[0]!.at).toBe(0);
  });
  it('finds the word at a point of the audio', () => {
    const w = timeWords('one two three four');
    expect(wordAt(w, -0.1)).toBe(-1);
    expect(wordAt(w, 0)).toBe(0);
    expect(wordAt(w, 0.6)).toBe(2);
    expect(wordAt(w, 1)).toBe(3);
  });
  it('maps live speech onto the text received so far', () => {
    const w = timeWords('one two three four');
    expect(wordAtStream(w, 0.8, 4, false)).toBe(0);
    expect(wordAtStream(w, 4, 4, false)).toBe(3);
    expect(wordAtStream(w, 1, 0, false)).toBe(-1);
  });
});
