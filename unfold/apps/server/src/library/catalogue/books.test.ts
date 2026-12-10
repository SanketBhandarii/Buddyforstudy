import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// The catalogue of commercial textbooks holds metadata only: titles, classes and chapter lists.
const raw = readFileSync(new URL('./books.json', import.meta.url), 'utf8');

const SUBJECTS = ['maths', 'science', 'physics', 'chemistry', 'biology'];
const STRING_FIELDS = ['id', 'source', 'series', 'title', 'spineTitle', 'publisher', 'subject', 'subjectLabel', 'language', 'board', 'notes'];

describe('catalogue books.json', () => {
  const books = JSON.parse(raw) as Array<Record<string, any>>;

  it('is a non-empty JSON array', () => {
    expect(Array.isArray(books)).toBe(true);
    expect(books.length).toBeGreaterThan(0);
  });

  it('has unique, lowercase slug ids', () => {
    const ids = books.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('has every required field with the right type', () => {
    for (const b of books) {
      for (const f of STRING_FIELDS) expect(typeof b[f], `${b.id}.${f}`).toBe('string');
      expect(b.source, b.id).toBe('catalogue');
      expect(b.language, b.id).toBe('en');
      expect(SUBJECTS, b.id).toContain(b.subject);
      expect(Number.isInteger(b.classLevel) && b.classLevel >= 1 && b.classLevel <= 12, b.id).toBe(true);
      expect(typeof b.verified, b.id).toBe('boolean');
      expect(Array.isArray(b.authors) && b.authors.length > 0, b.id).toBe(true);
      expect(Array.isArray(b.sourceUrls) && b.sourceUrls.length > 0, b.id).toBe(true);
      for (const u of b.sourceUrls) expect(u, b.id).toMatch(/^https:\/\//);
      expect(b.spineTitle.length, `${b.id} spine title is short`).toBeLessThanOrEqual(32);
    }
  });

  it('has a verified book confirmed by at least two sources', () => {
    for (const b of books) if (b.verified) expect(b.sourceUrls.length, b.id).toBeGreaterThanOrEqual(2);
  });

  it('numbers chapters 1..n without gaps, each with a title and 2 to 5 topics', () => {
    for (const b of books) {
      expect(Array.isArray(b.chapters) && b.chapters.length > 0, b.id).toBe(true);
      b.chapters.forEach((c: any, i: number) => {
        expect(c.n, `${b.id} chapter ${i + 1}`).toBe(i + 1);
        expect(typeof c.title === 'string' && c.title.trim().length > 0, `${b.id} chapter ${c.n} title`).toBe(true);
        expect(Array.isArray(c.topics), `${b.id} chapter ${c.n} topics`).toBe(true);
        expect(c.topics.length, `${b.id} chapter ${c.n} topics`).toBeGreaterThanOrEqual(2);
        expect(c.topics.length, `${b.id} chapter ${c.n} topics`).toBeLessThanOrEqual(5);
        for (const t of c.topics) expect(typeof t === 'string' && t.trim().length > 0).toBe(true);
      });
    }
  });
});
