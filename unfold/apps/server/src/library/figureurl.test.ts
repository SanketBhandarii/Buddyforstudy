import { describe, expect, it } from 'vitest';
import { bareUrl, figureUrl, FIGURES_VERSION } from './figureurl.js';
import { relOfFileUrl } from './catalog.js';

const v = `?v=${FIGURES_VERSION}`;

describe('the address of a figure picture', () => {
  it('carries the current version, for the crop and for its thumbnail', () => {
    expect(figureUrl('/api/lib/files/books/jesc1/ch11/p004-f2.jpg')).toBe(`/api/lib/files/books/jesc1/ch11/p004-f2.jpg${v}`);
    expect(figureUrl('/api/lib/files/books/jesc1/ch11/p004-f12.t.webp')).toBe(`/api/lib/files/books/jesc1/ch11/p004-f12.t.webp${v}`);
    expect(figureUrl('https://site.example/api/lib/files/books/a/ch01/p001-f1.jpg')).toBe(`https://site.example/api/lib/files/books/a/ch01/p001-f1.jpg${v}`);
  });

  it('is stamped once, and an older version is replaced', () => {
    const once = figureUrl('/api/lib/files/books/a/ch01/p001-f1.jpg');
    expect(figureUrl(once)).toBe(once);
    expect(figureUrl('/api/lib/files/books/a/ch01/p001-f1.jpg?v=1')).toBe(once);
  });

  it('leaves page images, page thumbnails and covers alone', () => {
    for (const u of ['/api/lib/files/books/a/ch01/p001.jpg', '/api/lib/files/books/a/ch01/p001.t.webp', '/api/lib/files/books/a/cover.jpg', '/api/lib/files/books/a/cover.t.webp']) expect(figureUrl(u)).toBe(u);
    expect(figureUrl(undefined)).toBeUndefined();
  });

  it('still names its file', () => {
    expect(bareUrl(figureUrl('/api/lib/files/books/a/ch01/p001-f1.jpg'))).toBe('/api/lib/files/books/a/ch01/p001-f1.jpg');
    expect(relOfFileUrl(figureUrl('/api/lib/files/books/a/ch01/p001-f1.jpg'))).toBe('books/a/ch01/p001-f1.jpg');
  });
});
