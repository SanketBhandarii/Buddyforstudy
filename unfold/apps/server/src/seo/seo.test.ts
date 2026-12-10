import { LIBRARY_OWNER } from '../library/lessons.js';
import { describe as group, it, expect, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import sharp from 'sharp';
import { escHtml, escXml, jsonForScript, plain } from './escape.js';
import type { BookFacts, ChapterFacts, Facts, LessonFacts, StoryFacts } from './data.js';
import { describe, splitPath, canonicalOrigin, cardPath, STATIC_CARDS } from './meta.js';
import { setDeskModels } from './desk.js';
import { headTags, inject } from './head.js';
import { robotsTxt, sitemapXml, resetSitemap, urlset, PER_FILE } from './sitemap.js';
import { cardSpecFor, renderCard } from './cards.js';
import { TtlCache, within } from './cache.js';
import { pageHtml, mountSeo, resetPageCache } from '../seo.js';

const EVIL = `"><script>alert(1)</script><!-- '&\` </script ></SCRIPT>\u2028`;
const ORIGIN = 'https://example.test';
const HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8" />\n  <title>Unfold</title>\n</head><body><div id="root"></div></body></html>';

function book(over: Partial<BookFacts> = {}): BookFacts {
  return {
    id: 'jesc1', source: 'ncert', title: 'Science', publisher: 'NCERT', classLevel: 10, subject: 'science', subjectLabel: 'Science', language: 'en', pageCount: 20, ready: true, credit: '© NCERT',
    chapters: [{ n: 1, title: 'Light', pageCount: 2, topics: ['reflection'] }, { n: 2, title: 'Electricity', pageCount: 2 }], ...over,
  } as BookFacts;
}
function chapter(bookId: string, n: number, title = 'Light'): ChapterFacts {
  return {
    bookId, n, title, topics: ['reflection', 'refraction'], pageCount: 2,
    pages: [1, 2].map((p) => ({
      id: `${bookId}-${String(n).padStart(2, '0')}-${String(p).padStart(3, '0')}`, n: p, kind: 'content', concepts: [], imageUrl: '/api/lib/files/books/x.jpg', thumbUrl: '/api/lib/files/books/x.t.webp',
      figures: [{ id: `${bookId}-${String(n).padStart(2, '0')}-${String(p).padStart(3, '0')}-f1`, pageId: '', label: 'Fig. 1.1', caption: 'A mirror', kind: 'diagram' as const, shows: 'Light bounces off a mirror.', concepts: ['reflection'], imageUrl: '/api/lib/files/books/f.jpg', w: 10, h: 10 }],
    })),
  };
}

type Opts = { books?: BookFacts[]; lessons?: Record<string, LessonFacts>; stories?: Record<string, StoryFacts>; throws?: boolean; slow?: number; chapterTitle?: string };
function fakeFacts(o: Opts = {}): Facts {
  const books = new Map((o.books ?? [book(), book({ id: 'rd-sharma-10', source: 'catalogue', series: 'RD Sharma', title: 'Mathematics for Class 10', publisher: 'Dhanpat Rai', subject: 'maths', subjectLabel: 'Mathematics', ready: false, pageCount: 0 })]).map((b) => [b.id, b]));
  const wait = () => (o.slow ? new Promise((r) => setTimeout(r, o.slow)) : Promise.resolve());
  const boom = () => { if (o.throws) throw new Error('database down'); };
  return {
    catalog: async () => { await wait(); boom(); return { updatedAt: '2026-11-18T10:00:00.000Z', books }; },
    chapter: async (id, n) => { await wait(); boom(); const b = books.get(id); return b && b.chapters.some((c) => c.n === n) ? chapter(id, n, o.chapterTitle ?? b.chapters.find((c) => c.n === n)!.title) : null; },
    lesson: async (id) => { await wait(); boom(); return o.lessons?.[id] ?? null; },
    story: async (id) => { await wait(); boom(); return o.stories?.[id] ?? null; },
    image: async () => null,
    cover: async () => null,
  };
}
const lesson = (id: string, over: Partial<LessonFacts> = {}): LessonFacts => ({ id, title: 'Motion and Time', gist: 'A pendulum swings.', subject: 'physics', kind: 'science', language: 'en', imageUrl: '/api/files/x/page.jpg', ...over });

/** A tiny check that tags open and close in order (enough for the sitemap's simple XML). */
function wellFormed(xml: string): boolean {
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) return false;
  const body = xml.replace(/^<\?xml[^>]*\?>/, '');
  if (/&(?!(amp|lt|gt|quot|apos);)/.test(body)) return false;
  const stack: string[] = [];
  for (const m of body.matchAll(/<(\/?)([a-zA-Z:]+)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) { if (stack.pop() !== m[2]) return false; } else stack.push(m[2]!);
  }
  return stack.length === 0 && !/<(?![/a-zA-Z?])/.test(body);
}

beforeEach(() => { resetPageCache(); resetSitemap(); delete process.env.INDEX_NCERT_PAGES; delete process.env.PUBLIC_ORIGIN; delete process.env.LISTED_BOOKS; });
afterEach(() => { delete process.env.INDEX_NCERT_PAGES; delete process.env.PUBLIC_ORIGIN; delete process.env.LISTED_BOOKS; });

group('escaping', () => {
  it('escapes HTML text and attributes', () => {
    const e = escHtml(EVIL);
    expect(e).not.toMatch(/[<>"'`]/);
    expect(e).toContain('&lt;script&gt;');
  });
  it('escapes XML', () => { expect(escXml('a&b<c>"d\'')).toBe('a&amp;b&lt;c&gt;&quot;d&apos;'); });
  it('keeps JSON-LD inside its script block', () => {
    const j = jsonForScript({ name: EVIL });
    expect(j).not.toMatch(/<|>|&|\u2028/);
    expect(JSON.parse(j).name).toBe(EVIL);
  });
  it('makes one plain line of a bounded length', () => {
    expect(plain('a <b>bold</b>\n\tline‮ reversed')).toBe('a bold line reversed');
    const long = plain('word '.repeat(100), 50);
    expect(long.length).toBeLessThanOrEqual(50);
    expect(long.endsWith('…')).toBe(true);
  });
});

group('addresses', () => {
  it('normalises paths and splits the query', () => {
    expect(splitPath('/books/?class=10').path).toBe('/books');
    expect(splitPath('/books?class=10').query.get('class')).toBe('10');
    expect(splitPath('//x//abc/').path).toBe('/x/abc');
    expect(splitPath('/%E0%A4').path).toBe('/%E0%A4');
  });
  it('uses PUBLIC_ORIGIN, and refuses a strange Host', () => {
    expect(canonicalOrigin('http://localhost:8107')).toBe('http://localhost:8107');
    expect(canonicalOrigin('https://evil.test/"><script>')).not.toContain('evil');
    process.env.PUBLIC_ORIGIN = 'https://living.example/';
    expect(canonicalOrigin('http://localhost:8107')).toBe('https://living.example');
  });
  it('versions card addresses by what they show', () => {
    expect(cardPath('b/jesc1', ['Science'])).not.toBe(cardPath('b/jesc1', ['Science 2']));
    expect(cardPath('b/jesc1', ['Science'])).toMatch(/^\/og\/b\/jesc1\.jpg\?v=[0-9a-f]{10}$/);
  });
});

group('tags for each kind of address', () => {
  const f = fakeFacts({
    lessons: { 'mine-1': lesson('mine-1', { ownerId: 'reader-uid' }), 'lib-1': lesson('lib-1', { ownerId: LIBRARY_OWNER }), '9aee2e9b-606b-4086-bb15-1f872b687149': lesson('9aee2e9b-606b-4086-bb15-1f872b687149') },
    stories: { 's-1': { id: 's-1', title: 'A fox', summary: 'A fox.', status: 'ready' }, '1c80f669-d6ff-470f-8a9d-8843b57ad02c': { id: '1c80f669-d6ff-470f-8a9d-8843b57ad02c', title: 'The Ashes', summary: 'Trees bloom.', status: 'ready' } },
  });
  const d = (p: string) => describe(p, ORIGIN, f);

  it('homepage: a WebSite with a search action', async () => {
    const m = await d('/');
    expect(m.index).toBe(true);
    expect(m.canonical).toBe(`${ORIGIN}/`);
    expect(m.jsonLd[0]!['@type']).toBe('WebSite');
    expect(JSON.stringify(m.jsonLd[0])).toContain('/search?q={search_term_string}');
  });
  it('homepage: says what it does (a phone on an engineering textbook) and names no publisher', async () => {
    const m = await d('/');
    expect(m.ogTitle).toMatch(/point your phone at your engineering textbook/i);
    expect(m.description).toMatch(/your book/);
    const card = STATIC_CARDS.home!;
    expect(`${m.title} ${m.ogTitle} ${m.description} ${m.imageAlt} ${card.title} ${card.sub} ${card.tag}`).not.toMatch(/NCERT|school book/i);
  });
  it('a book: a Book with its chapters', async () => {
    const m = await d('/books/jesc1');
    expect(m.title).toBe('Science, Class 10 | Unfold');
    expect(m.type).toBe('book');
    expect(m.index).toBe(true);
    expect(m.jsonLd[0]!['@type']).toBe('Book');
    expect((m.jsonLd[0] as any).hasPart).toHaveLength(2);
    expect(m.image).toMatch(/^https:\/\/example\.test\/og\/b\/jesc1\.jpg\?v=/);
  });
  it('a listed-only book is not found and not indexed, its chapters neither', async () => {
    for (const path of ['/books/rd-sharma-10', '/books/rd-sharma-10/1', '/books/rd-sharma-10/1/1']) {
      const m = await d(path);
      expect(m.status, path).toBe(404);
      expect(m.index, path).toBe(false);
      expect(JSON.stringify(m)).not.toContain('RD Sharma');
    }
  });
  it('with LISTED_BOOKS=1 a catalogue book says it is listed, not hosted', async () => {
    process.env.LISTED_BOOKS = '1';
    const m = await d('/books/rd-sharma-10');
    expect(m.title).toContain('RD Sharma Mathematics for Class 10');
    expect(m.description).toContain('your own copy');
  });
  it('a chapter: a LearningResource that is part of the book', async () => {
    const m = await d('/books/jesc1/1');
    expect(m.title).toMatch(/^Chapter 1: Light \| Science, Class 10/);
    expect(m.jsonLd[0]!['@type']).toBe('LearningResource');
    expect((m.jsonLd[0] as any).isPartOf['@type']).toBe('Book');
    expect((await d('/books/jesc1/ch01')).canonical).toBe(`${ORIGIN}/books/jesc1/1`);
  });
  it('a diagram: a LearningResource with NCERT as the copyright holder', async () => {
    const m = await d('/diagrams/jesc1-01-002-f1');
    expect(m.index).toBe(true);
    expect(m.ogTitle).toBe('Fig. 1.1 A mirror');
    expect((m.jsonLd[0] as any).copyrightHolder.name).toBe('NCERT');
  });
  it('class shelves get their own title', async () => {
    const m = await d('/books?class=10');
    expect(m.title).toBe('Class 10 books | Unfold');
    expect(m.canonical).toBe(`${ORIGIN}/books?class=10`);
    expect((await d('/books?class=99')).canonical).toBe(`${ORIGIN}/books`);
  });
  it('the search page shows the query safely and is not indexed', async () => {
    const m = await d(`/search?q=${encodeURIComponent(EVIL)}`);
    expect(m.index).toBe(false);
    expect(headTags(m)).not.toContain('<script>alert');
  });
  it('unknown books, chapters, figures, lessons are 404 and not indexed', async () => {
    for (const p of ['/books/nope', '/books/jesc1/9', '/books/jesc1/1/9', '/diagrams/jesc1-01-001-f9', '/diagrams/garbage', '/x/unknown', '/story/unknown']) {
      const m = await d(p);
      expect(m.index, p).toBe(false);
      expect(m.status, p).toBe(404);
    }
  });
});

group('what may be indexed', () => {
  const f = fakeFacts({
    lessons: { 'mine-1': lesson('mine-1', { ownerId: 'reader-uid' }), 'nobody-1': lesson('nobody-1'), 'lib-1': lesson('lib-1', { ownerId: LIBRARY_OWNER }), '9aee2e9b-606b-4086-bb15-1f872b687149': lesson('9aee2e9b-606b-4086-bb15-1f872b687149') },
    stories: { 's-1': { id: 's-1', title: 'A fox', summary: 'A fox.', status: 'ready' }, '1c80f669-d6ff-470f-8a9d-8843b57ad02c': { id: '1c80f669-d6ff-470f-8a9d-8843b57ad02c', title: 'The Ashes', summary: '', status: 'ready' } },
  });
  const cases: [string, boolean][] = [
    ['/', true], ['/books', true], ['/books?class=3', true], ['/books/jesc1', true], ['/books/jesc1/2', true], ['/diagrams', true], ['/diagrams/jesc1-02-001-f1', true],
    ['/developers', true], ['/developers/api', true], ['/privacy', true], ['/terms', true], ['/parents', true],
    ['/x/9aee2e9b-606b-4086-bb15-1f872b687149', true], ['/x/lib-1', true], ['/story/1c80f669-d6ff-470f-8a9d-8843b57ad02c', true],
    ['/x/mine-1', false], ['/x/nobody-1', false], ['/story/s-1', false], ['/search', false], ['/search?q=wind', false], ['/scan', false],
    ['/app', false], ['/app/library', false], ['/settings/accessibility', false], ['/books/jesc1/1/2', false], ['/something-else', false],
  ];
  for (const [p, want] of cases) {
    it(`${p} ${want ? 'is' : 'is not'} indexed`, async () => {
      const r = await pageHtml(p, HTML, ORIGIN, f);
      expect(r.html.includes('content="noindex, follow"'), p).toBe(!want);
      expect(r.headers?.['X-Robots-Tag'], p).toBe(want ? undefined : 'noindex, follow');
      // a share preview either way
      expect(r.html).toContain('property="og:image"');
    });
  }
  it('NCERT reader pages are indexed only with INDEX_NCERT_PAGES=1', async () => {
    process.env.INDEX_NCERT_PAGES = '1';
    const m = await describe('/books/jesc1/1/2', ORIGIN, f);
    expect(m.index).toBe(true);
    const cat = await describe('/books/rd-sharma-10/1/1', ORIGIN, f);
    expect(cat.index).toBe(false);
  });
});

group('pageHtml', () => {
  it('replaces the title once and keeps the rest of the page', async () => {
    const r = await pageHtml('/books/jesc1', HTML, ORIGIN, fakeFacts());
    expect(r.html.match(/<title>/g)).toHaveLength(1);
    expect(r.html).toContain('<title>Science, Class 10 | Unfold</title>');
    expect(r.html).toContain('<div id="root"></div>');
    expect(r.html).toContain('<meta charset="utf-8" />');
  });
  it('adds the tags before </head> when there is no title', () => {
    expect(inject('<head></head>', '<x>')).toBe('<head><x>\n</head>');
    expect(inject('<p>no head</p>', '<x>')).toBe('<p>no head</p>');
  });
  it('a "$&" in a title is written as it is', async () => {
    const f = fakeFacts({ books: [book({ title: 'Cost $& $1 $$' })] });
    const r = await pageHtml('/books/jesc1', HTML, ORIGIN, f);
    expect(r.html).toContain('<title>Cost $&amp; $1 $$, Class 10 | Unfold</title>');
  });
  it('hostile titles never become markup', async () => {
    const f = fakeFacts({
      books: [book({ title: EVIL, subjectLabel: EVIL, chapters: [{ n: 1, title: EVIL, pageCount: 2, topics: [EVIL] }] })],
      chapterTitle: EVIL,
      lessons: { 'lib-1': lesson('lib-1', { title: EVIL, gist: EVIL, subject: EVIL, ownerId: LIBRARY_OWNER }) },
      stories: { 's-1': { id: 's-1', title: EVIL, summary: EVIL, status: 'ready' } },
    });
    for (const p of ['/books/jesc1', '/books/jesc1/1', '/books/jesc1/1/1', '/diagrams/jesc1-01-001-f1', '/x/lib-1', '/story/s-1', `/search?q=${encodeURIComponent(EVIL)}`]) {
      resetPageCache();
      const r = await pageHtml(p, HTML, ORIGIN, f);
      const head = r.html.slice(r.html.indexOf('<!-- seo -->'), r.html.indexOf('<!-- /seo -->'));
      expect(head, p).not.toContain('<script>alert');
      expect(head, p).not.toContain('"><');
      // every <script opened in the block is one of ours, closed once
      expect((head.match(/<script/gi) ?? []).length, p).toBe((head.match(/<\/script>/gi) ?? []).length);
      expect((head.match(/<script/gi) ?? []).every(() => true)).toBe(true);
      expect(head.match(/<script(?! type="application\/ld\+json">)/gi), p).toBeNull();
      expect(head.match(/<!--/g), p).toHaveLength(1);
    }
  });
  it('survives strange paths', async () => {
    const f = fakeFacts();
    for (const p of ['', '/%', '/%E0%A4%A', '/books/%00', '/x/../../etc/passwd', '/books/' + 'a'.repeat(5000), '/diagrams/-f1', '/books/jesc1/999999999999/1', '/story/', '/x/', '\u0000', '/books/jesc1/1/abc', '/books/jesc1/1/1/1']) {
      const r = await pageHtml(p, HTML, ORIGIN, f);
      expect(r.html).toContain('<!-- seo -->');
    }
  });
  it('sends the page unchanged when the facts fail', async () => {
    const r = await pageHtml('/books/jesc1', HTML, ORIGIN, fakeFacts({ throws: true }));
    expect(r.html).toBe(HTML);
  });
  it('does not wait long for slow facts, and does not index meanwhile', async () => {
    const t0 = Date.now();
    const r = await pageHtml('/books/jesc1', HTML, ORIGIN, fakeFacts({ slow: 3000 }));
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(r.headers?.['X-Robots-Tag']).toBe('noindex, follow');
    expect(r.html).toContain('<!-- seo -->');
  });
  it('is fast when warm', async () => {
    const f = fakeFacts();
    await pageHtml('/books/jesc1/1', HTML, ORIGIN, f);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) await pageHtml('/books/jesc1/1', HTML, ORIGIN, f);
    expect((performance.now() - t0) / 200).toBeLessThan(2);
  });
});

group('robots.txt and the sitemap', () => {
  it('robots.txt keeps crawlers out of private places and names the sitemap', () => {
    const r = robotsTxt('http://localhost:8107');
    for (const p of ['/api/', '/app', '/embed/', '/settings', '/search']) expect(r).toContain(`Disallow: ${p}\n`);
    expect(r).toContain('Sitemap: http://localhost:8107/sitemap.xml');
    expect(r).toContain('Allow: /og/');
  });
  it('the index and its parts are well-formed XML with the right addresses', async () => {
    const f = fakeFacts();
    const index = (await sitemapXml('sitemap.xml', ORIGIN, f))!;
    expect(wellFormed(index)).toBe(true);
    const parts = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.replace(ORIGIN + '/', ''));
    expect(parts).toEqual(['sitemap-static.xml', 'sitemap-books.xml', 'sitemap-chapters-1.xml', 'sitemap-diagrams-1.xml']);
    for (const p of parts) expect(wellFormed((await sitemapXml(p, ORIGIN, f))!), p).toBe(true);
    const chapters = (await sitemapXml('sitemap-chapters-1.xml', ORIGIN, f))!;
    expect(chapters).toContain(`<loc>${ORIGIN}/books/jesc1/1</loc>`);
    expect(chapters).toContain('<lastmod>2026-11-18</lastmod>');
    const diagrams = (await sitemapXml('sitemap-diagrams-1.xml', ORIGIN, f))!;
    // only books that are hosted have figures
    expect(diagrams).toContain('/diagrams/jesc1-01-001-f1');
    expect(diagrams).not.toContain('rd-sharma');
    // listed-only books are not in the sitemap at all
    for (const p of parts) expect((await sitemapXml(p, ORIGIN, f))!, p).not.toContain('rd-sharma');
    const st = (await sitemapXml('sitemap-static.xml', ORIGIN, f))!;
    expect(st).toContain(`${ORIGIN}/books?class=10`);
    expect(st).not.toContain('/search');
    expect(await sitemapXml('sitemap-diagrams-9.xml', ORIGIN, f)).toBeNull();
    expect(await sitemapXml('sitemap-nope.xml', ORIGIN, f)).toBeNull();
  });
  it('reader pages appear only with INDEX_NCERT_PAGES=1', async () => {
    expect(await sitemapXml('sitemap.xml', ORIGIN, fakeFacts())).not.toContain('sitemap-pages');
    resetSitemap();
    process.env.INDEX_NCERT_PAGES = '1';
    expect(await sitemapXml('sitemap.xml', ORIGIN, fakeFacts())).toContain('sitemap-pages-1.xml');
    expect(await sitemapXml('sitemap-pages-1.xml', ORIGIN, fakeFacts())).toContain('/books/jesc1/1/2');
  });
  it('escapes ids and splits large lists', () => {
    expect(wellFormed(urlset([{ loc: 'https://x.test/a?b=1&c=<2>' }]))).toBe(true);
    expect(PER_FILE).toBeLessThanOrEqual(50_000);
  });
  it('120 books and 1,250 chapters build in a moment', async () => {
    const books = Array.from({ length: 120 }, (_, i) => book({ id: `bk${i}`, chapters: Array.from({ length: 11 }, (_, n) => ({ n: n + 1, title: `Ch ${n + 1}`, pageCount: 20 })) }));
    const t0 = Date.now();
    const index = (await sitemapXml('sitemap.xml', ORIGIN, fakeFacts({ books })))!;
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(index).toContain('sitemap-chapters-1.xml');
    const ch = (await sitemapXml('sitemap-chapters-1.xml', ORIGIN, fakeFacts({ books })))!;
    expect(ch.match(/<url>/g)).toHaveLength(1320);
  });
  it('the routes answer with the right types', async () => {
    const app = new Hono();
    mountSeo(app, fakeFacts());
    const robots = await app.request('/robots.txt');
    expect(robots.headers.get('content-type')).toContain('text/plain');
    const sm = await app.request('/sitemap.xml');
    expect(sm.status).toBe(200);
    expect(sm.headers.get('content-type')).toContain('application/xml');
    expect((await app.request('/sitemap-nope.xml')).status).toBe(404);
    expect((await app.request('/og/nope/../../etc.jpg')).status).toBe(404);
  });
});

group('share cards', () => {
  it('only our own card addresses are drawn', async () => {
    const f = fakeFacts();
    for (const bad of ['', 'x.jpg', 'b/../../etc.jpg', 'b/jesc1.png', `s/${'a'.repeat(40)}.jpg`, 'x/<script>.jpg', 's/nope.jpg']) expect(await cardSpecFor(bad, f), bad).toBeNull();
    expect((await cardSpecFor('b/jesc1.jpg', f))!.spec.title).toBe('Science');
    expect((await cardSpecFor('b/rd-sharma-10.jpg', f))!.fallback).toBe(true); // a listed-only book has no card
    process.env.LISTED_BOOKS = '1';
    expect((await cardSpecFor('b/rd-sharma-10.jpg', f))!.spec.title).toBe('RD Sharma Mathematics');
    expect((await cardSpecFor('x/unknown.jpg', f))!.fallback).toBe(true);
  });
  it('draws a 1200 x 630 JPEG, with Hindi and hostile text', async () => {
    const jpg = await renderCard({ tag: 'Class 6 Hindi', title: `वसंत भाग 1 ${EVIL}`, sub: EVIL, seed: 'test', drawnCover: { title: EVIL, colour: '#2d5da1' } });
    const meta = await sharp(jpg).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1200, 630]);
  }, 20_000);
});

group('cache', () => {
  it('forgets the oldest and the expired', () => {
    const c = new TtlCache<number>(2, 1000);
    c.set('a', 1); c.set('b', 2); c.get('a'); c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    c.set('d', 4, { ttlMs: -1 });
    expect(c.get('d')).toBeUndefined();
  });
  it('limits by size', () => {
    const c = new TtlCache<string>(100, 1000, 10);
    c.set('a', 'x', { size: 6 }); c.set('b', 'y', { size: 6 });
    expect(c.get('a')).toBeUndefined();
    expect(c.totalBytes).toBe(6);
  });
  it('within gives the fallback when slow', async () => {
    expect(await within(new Promise((r) => setTimeout(() => r(1), 200)), 10, 0)).toBe(0);
    expect(await within(Promise.reject(new Error('x')), 10, 0)).toBe(0);
  });
});

group('books that are not school books', () => {
  const open = book({
    id: 'openstax-physics', source: 'open', title: 'Physics', publisher: 'OpenStax', classLevel: 0, level: 'High school', subject: 'physics', subjectLabel: 'Physics',
    credit: 'Physics by OpenStax, © Texas Education Agency (TEA), CC BY 4.0', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', sourceUrl: 'https://openstax.org/details/books/physics',
  });
  const f = fakeFacts({ books: [open] });

  it('names the book, its level, its own rights holder, credit and licence, and never NCERT', async () => {
    const all = [await describe('/books/openstax-physics', ORIGIN, f), await describe('/books/openstax-physics/1', ORIGIN, f), await describe('/books/openstax-physics/1/2', ORIGIN, f), await describe('/diagrams/openstax-physics-01-001-f1', ORIGIN, f)];
    for (const m of all) {
      expect(m.status).toBe(200);
      expect(JSON.stringify(m)).not.toMatch(/NCERT/);
    }
    const [bookPage, , page, fig] = all;
    expect(bookPage!.description).toMatch(/from OpenStax/);
    const ld = bookPage!.jsonLd[0] as any;
    expect(ld).toMatchObject({ educationalLevel: 'High school', copyrightHolder: { name: 'OpenStax' }, creditText: open.credit, license: open.licenceUrl, isAccessibleForFree: true });
    // no "Class 0" crumb for a book without a class
    expect(JSON.stringify(bookPage!.jsonLd[1])).not.toMatch(/Class 0/);
    // an open book's pages may be indexed: its licence lets anyone share them
    expect(page!.index).toBe(true);
    expect((fig!.jsonLd[0] as any).license).toBe(open.licenceUrl);
  });

  it('puts the book\'s own credit under a picture on its share card', async () => {
    const r = await cardSpecFor('d/openstax-physics-01-001-f1.jpg', f);
    expect(r?.spec.pictureNote).toBe(open.credit);
    expect(r?.spec.tag).toMatch(/High school/);
  });
});

group('a diagram that has a 3D model', () => {
  afterEach(() => setDeskModels(null));

  it('says so in its description, and other diagrams do not', async () => {
    const f = fakeFacts();
    const plainOne = await describe('/diagrams/jesc1-01-001-f1', ORIGIN, f);
    expect(plainOne.status).toBe(200);
    expect(plainOne.description).not.toContain('3D');
    setDeskModels([{ id: 'seasons', title: 'Why we have seasons', blurb: 'The Earth goes round the Sun.', subject: 'Geography', level: 'Class 6', figureId: 'jesc1-01-001-f1', steps: [], controls: [] }]);
    const withModel = await describe('/diagrams/jesc1-01-001-f1', ORIGIN, f);
    expect(withModel.description).toContain('See it in 3D too');
    expect(withModel.canonical).toBe(`${ORIGIN}/diagrams/jesc1-01-001-f1`);
  });
});
