import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import type { LibBook, LibChapter, LibFigure } from '@living-book/scene';
import { COLLECTIONS, Library, forShelves, isListedBook, listedBooksOn, Memory, bestFigures, bookFile, catalogueBook, collectionCatalogFile, collectionOf, hostedBook, relOfFileUrl, catalogueBooks, chapterFile, chapterNo, fileUrl, isBookId, pageFile, readFigureId, readPageId } from './catalog.js';
import type { LibFiles } from './files.js';

afterEach(() => { vi.useRealTimers(); });

/** The library's files, in memory. `reads` lists what was read, in order. */
function memFiles(files: Record<string, string>) {
  const reads: string[] = [];
  const lib: LibFiles = {
    home: 'memory',
    async read(rel) { reads.push(rel); return rel in files ? Buffer.from(files[rel]!) : null; },
    async readJson<T>(rel: string) { const b = await lib.read(rel); return b ? (JSON.parse(b.toString('utf8')) as T) : null; },
    async write(rel, bytes) { files[rel] = bytes.toString(); },
    async exists(rel) { return rel in files; },
    async list(prefix) { return Object.keys(files).filter((f) => f.startsWith(prefix)); },
  };
  return { lib, files, reads };
}

const ncert = (over: Partial<LibBook> = {}): LibBook => ({
  id: 'jesc1', source: 'ncert', title: 'Science', publisher: 'NCERT', classLevel: 10, subject: 'science', subjectLabel: 'Science', language: 'en',
  chapters: [{ n: 1, title: 'Light', pageCount: 2 }, { n: 2, title: 'Empty', pageCount: 0 }, { n: 3, title: 'Electricity', pageCount: 2 }],
  pageCount: 4, ready: true, coverUrl: 'books/jesc1/cover.jpg', sourceUrl: 'https://ncert.nic.in/textbook.php?jesc1=0-13', credit: '© NCERT', ...over,
});
const figure = (over: Partial<LibFigure>): any => ({ kind: 'graph', shows: 'a graph', concepts: ['speed'], box: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 }, imageUrl: 'books/jesc1/ch01/p001-f1.jpg', w: 400, h: 200, simScore: 4, ...over });
const chapter = (n: number, pages: any[]): any => ({ n, title: n === 1 ? 'Light' : 'Electricity', pageCount: pages.length, bookId: 'jesc1', pages });
const page = (n: number, over: any = {}): any => ({ n, printed: 100 + n, kind: 'content', concepts: ['light'], imageUrl: `/api/lib/files/books/jesc1/ch01/p00${n}.jpg`, thumbUrl: `/api/lib/files/books/jesc1/ch01/p00${n}.t.webp`, w: 1400, h: 1880, figures: [], ...over });

describe('ids', () => {
  it('accepts NCERT codes and catalogue slugs as book ids, and nothing that could leave the library', () => {
    for (const ok of ['jesc1', 'rd-sharma-10', 'hc-verma-part-1', 'a']) expect(isBookId(ok), ok).toBe(true);
    for (const bad of ['', 'JESC1', 'jesc1/', '../etc', 'a..b', '-a', 'a-', 'a--b', 'a b', 'a.b', 'x'.repeat(65), 12, null, undefined]) expect(isBookId(bad), String(bad)).toBe(false);
  });
  it('reads a chapter number from a URL', () => {
    expect(chapterNo('1')).toBe(1);
    expect(chapterNo('09')).toBe(9);
    expect(chapterNo('27')).toBe(27);
    for (const bad of ['0', '00', '100', '-1', '1.5', 'abc', '1e1', ' 1', '', undefined]) expect(chapterNo(bad), String(bad)).toBeNull();
  });
  it('reads a page id', () => {
    expect(readPageId('jesc1-11-004')).toEqual({ bookId: 'jesc1', chapter: 11, n: 4 });
    expect(readPageId('gecu1-01-120')).toEqual({ bookId: 'gecu1', chapter: 1, n: 120 });
    for (const bad of ['jesc1', 'jesc1-11-4', 'jesc1-1-004', 'jesc1-00-004', 'jesc1-11-000', 'JESC1-11-004', '../../etc-01-001', 'jesc1-11-004-f1', '-11-004', '', undefined]) expect(readPageId(bad), String(bad)).toBeNull();
  });
  it('reads a figure id', () => {
    expect(readFigureId('jesc1-11-004-f2')).toEqual({ pageId: 'jesc1-11-004', k: 2 });
    for (const bad of ['jesc1-11-004', 'jesc1-11-004-f0', 'jesc1-11-004-f', 'jesc1-11-004-fx', 'jesc1-f1', undefined]) expect(readFigureId(bad), String(bad)).toBeNull();
  });
  it('names the files of a book the way the layout says', () => {
    expect(bookFile('jesc1')).toBe('books/jesc1/book.json');
    expect(chapterFile('jesc1', 3)).toBe('books/jesc1/ch03.json');
    expect(pageFile('jesc1', 11, 4, '.jpg')).toBe('books/jesc1/ch11/p004.jpg');
    expect(pageFile('jesc1', 11, 4, '.t.webp')).toBe('books/jesc1/ch11/p004.t.webp');
    expect(pageFile('jesc1', 2, 120, '.txt')).toBe('books/jesc1/ch02/p120.txt');
  });
  it('sends every file address through this server', () => {
    expect(fileUrl('books/jesc1/cover.jpg')).toBe('/api/lib/files/books/jesc1/cover.jpg');
    expect(fileUrl('/api/lib/files/books/jesc1/cover.jpg')).toBe('/api/lib/files/books/jesc1/cover.jpg');
    expect(fileUrl('http://localhost:8105/api/lib/files/books/jesc1/cover.jpg')).toBe('/api/lib/files/books/jesc1/cover.jpg');
    expect(fileUrl('books/jesc1/cover.jpg', 'https://example.org')).toBe('https://example.org/api/lib/files/books/jesc1/cover.jpg');
    expect(fileUrl('')).toBe('');
    expect(fileUrl(undefined)).toBe('');
  });
});

describe('the catalogue of commercial books', () => {
  const entry = (over: any = {}) => ({
    id: 'rd-sharma-10', source: 'catalogue', series: 'RD Sharma', title: 'Mathematics for Class 10', spineTitle: 'RD Sharma Maths 10', authors: ['R. D. Sharma'], publisher: 'Dhanpat Rai Publications',
    classLevel: 10, subject: 'maths', subjectLabel: 'Mathematics', language: 'en', board: 'CBSE', verified: true, notes: 'checked', sourceUrls: ['https://example.org/a', 'https://example.org/b'],
    coverUrl: 'https://publisher.example/cover.jpg', chapters: [{ n: 1, title: 'Real Numbers', topics: ['irrational numbers', 'HCF and LCM'] }, { n: 2, title: 'Polynomials', topics: ['zeroes'] }], ...over,
  });

  it('lists a book: no pages, not readable here, chapters with their topics', () => {
    const b = catalogueBook(entry())!;
    expect(b).toMatchObject({ id: 'rd-sharma-10', source: 'catalogue', ready: false, pageCount: 0, title: 'Mathematics for Class 10', spineTitle: 'RD Sharma Maths 10', series: 'RD Sharma', classLevel: 10, subject: 'maths', subjectLabel: 'Mathematics', publisher: 'Dhanpat Rai Publications', board: 'CBSE', authors: ['R. D. Sharma'] });
    expect(b.chapters).toEqual([{ n: 1, title: 'Real Numbers', pageCount: 0, topics: ['irrational numbers', 'HCF and LCM'] }, { n: 2, title: 'Polynomials', pageCount: 0, topics: ['zeroes'] }]);
    expect(b.classLevels).toBeUndefined();
  });
  it('never carries a cover, a link or a note from the file', () => {
    const b = catalogueBook(entry()) as any;
    for (const key of ['coverUrl', 'sourceUrl', 'sourceUrls', 'credit', 'notes', 'verified']) expect(b[key], key).toBeUndefined();
  });
  it('leaves out a book whose chapter list is not confirmed', () => {
    expect(catalogueBook(entry({ verified: false }))).toBeNull();
    expect(catalogueBook(entry({ verified: undefined }))).toBeNull();
    expect(catalogueBook(entry({ verified: 'true' }))).toBeNull();
  });
  it('leaves out an entry it cannot read', () => {
    for (const bad of [null, 'x', 7, {}, entry({ id: 'Bad Id' }), entry({ title: '' }), entry({ classLevel: 13 }), entry({ classLevel: '10' }), entry({ subject: 'astrology' }), entry({ chapters: [] }), entry({ chapters: [{ n: 1 }] })]) expect(catalogueBook(bad)).toBeNull();
  });
  it('puts both parts of HC Verma on the shelves of class 11 and class 12', () => {
    const one = catalogueBook(entry({ id: 'hc-verma-part-1', series: 'HC Verma', classLevel: 11, subject: 'physics' }))!;
    const two = catalogueBook(entry({ id: 'hc-verma-part-2', series: 'HC Verma', classLevel: 12, subject: 'physics' }))!;
    expect(one.classLevel).toBe(11); expect(one.classLevels).toEqual([11, 12]);
    expect(two.classLevel).toBe(12); expect(two.classLevels).toEqual([11, 12]);
  });
  it('honours a list of classes in the file', () => {
    expect(catalogueBook(entry({ classLevels: [9, 10, 99, 'x'] }))!.classLevels).toEqual([9, 10]);
  });
  it('numbers chapters that have no number', () => {
    expect(catalogueBook(entry({ chapters: [{ title: 'A' }, { title: 'B' }] }))!.chapters.map((c) => c.n)).toEqual([1, 2]);
  });
  it('reads an array, or an object with books; anything else gives no books', () => {
    expect(catalogueBooks([entry(), entry(), entry({ id: 'rs-aggarwal-10' }), entry({ id: 'x', verified: false })]).map((b) => b.id)).toEqual(['rd-sharma-10', 'rs-aggarwal-10']);
    expect(catalogueBooks({ books: [entry()] }).map((b) => b.id)).toEqual(['rd-sharma-10']);
    for (const none of [undefined, null, 'x', 3, {}, { books: 'x' }]) expect(catalogueBooks(none)).toEqual([]);
  });
  it('maps the real file: every verified book, listed only', () => {
    const raw = JSON.parse(readFileSync(new URL('./catalogue/books.json', import.meta.url), 'utf8')) as any[];
    const books = catalogueBooks(raw);
    expect(books.length).toBe(raw.filter((b) => b.verified === true).length);
    expect(books.length).toBeGreaterThan(10);
    for (const b of books) {
      expect(b.source).toBe('catalogue'); expect(b.ready).toBe(false); expect(b.pageCount).toBe(0); expect(b.coverUrl).toBeUndefined();
      expect(b.chapters.length).toBeGreaterThan(0);
      for (const c of b.chapters) expect(c.pageCount).toBe(0);
    }
    expect(books.some((b) => b.id === 'lakhmir-singh-8')).toBe(raw.some((b) => b.id === 'lakhmir-singh-8' && b.verified === true));
    for (const b of books.filter((x) => x.series === 'HC Verma')) expect(b.classLevels).toEqual([11, 12]);
  });
});

describe('the library', () => {
  const catalogue = [{ id: 'rd-sharma-10', series: 'RD Sharma', title: 'Mathematics for Class 10', classLevel: 10, subject: 'maths', verified: true, chapters: [{ n: 1, title: 'Real Numbers', topics: ['HCF and LCM'] }] }];
  const stock = () => memFiles({
    'catalog.json': JSON.stringify({ version: 'v7', updatedAt: '2026-11-18T10:00:00.000Z', books: [ncert(), ncert({ id: 'kebo1', title: 'Biology', classLevel: 11, subject: 'biology', subjectLabel: 'Biology', chapters: [], pageCount: 0, ready: false, coverUrl: undefined }), { id: 'Bad Id', title: 'x' }, ncert()] }),
    'books/jesc1/ch01.json': JSON.stringify(chapter(1, [page(1, { figures: [figure({ id: 'jesc1-01-001-f1', lessonId: 'from-the-file' })], lessonId: 'from-the-file', text: 'words' }), page(2)])),
    'books/jesc1/ch03.json': JSON.stringify(chapter(3, [page(2, { figures: [figure({ box: { x: 0.9, y: 0.5, w: 0.4, h: 0.9 } }), figure({ box: null as any })] }), page(1)])),
    'books/jesc1/ch01/p001.txt': 'Light travels in straight lines.',
    'books/jesc1/ch01/p001.jpg': 'JPEG',
  });

  it('puts the NCERT books first and the listed books after them, each once', async () => {
    const { lib } = stock();
    const cat = await new Library(lib, { catalogue, listed: true }).catalog();
    expect(cat.books.map((b) => b.id)).toEqual(['jesc1', 'kebo1', 'rd-sharma-10']);
    expect(cat.updatedAt).toBe('2026-11-18T10:00:00.000Z');
    expect(cat.version.startsWith('v7.')).toBe(true);
    expect(cat.books[0]!.coverUrl).toBe('/api/lib/files/books/jesc1/cover.jpg');
    expect(cat.books[1]).toMatchObject({ ready: false, pageCount: 0, chapters: [] });
  });
  it('still lists the commercial books when the ingestion has written nothing yet', async () => {
    const { lib } = memFiles({});
    expect((await new Library(lib, { catalogue, listed: true }).catalog()).books.map((b) => b.id)).toEqual(['rd-sharma-10']);
    expect((await new Library(lib).catalog()).books).toEqual([]);
  });
  it('does not call a book ready when none of its chapters has pages', async () => {
    const { lib } = memFiles({ 'catalog.json': JSON.stringify({ books: [ncert({ chapters: [{ n: 1, title: 'Light', pageCount: 0 }] })] }) });
    expect((await new Library(lib).catalog()).books[0]!.ready).toBe(false);
  });
  it('gives a book from its own file when it has one', async () => {
    const { lib, files } = stock();
    files['books/jesc1/book.json'] = JSON.stringify(ncert({ title: 'Science (new)' }));
    const library = new Library(lib, { catalogue, listed: true });
    expect((await library.book('jesc1'))!.title).toBe('Science (new)');
    expect((await library.book('kebo1'))!.title).toBe('Biology');
    expect((await library.book('rd-sharma-10'))!.source).toBe('catalogue');
    expect(await library.book('nope')).toBeNull();
    expect(await library.book('../catalog')).toBeNull();
  });
  it('gives a chapter with clean pages: ids from the layout, boxes inside the page, no lesson ids and no text from the files', async () => {
    const { lib } = stock();
    const library = new Library(lib, { catalogue, listed: true });
    const one = (await library.chapter('jesc1', 1))!;
    expect(one.pages.map((p) => p.id)).toEqual(['jesc1-01-001', 'jesc1-01-002']);
    expect(one.pageCount).toBe(2);
    expect(one.pages[0]!.printed).toBe('101');
    expect((one.pages[0] as any).text).toBeUndefined();
    expect(one.pages[0]!.lessonId).toBeUndefined();
    expect(one.pages[0]!.figures[0]).toMatchObject({ id: 'jesc1-01-001-f1', pageId: 'jesc1-01-001', bookId: 'jesc1', chapter: 1, imageUrl: '/api/lib/files/books/jesc1/ch01/p001-f1.jpg' });
    expect(one.pages[0]!.figures[0]!.lessonId).toBeUndefined();
    const three = (await library.chapter('jesc1', 3))!;
    expect(three.pages.map((p) => p.n)).toEqual([1, 2]); // in page order, whatever the order in the file
    expect(three.pages[1]!.figures).toHaveLength(1);       // the figure with no box is dropped
    expect(three.pages[1]!.figures[0]!.id).toBe('jesc1-03-002-f1');
    const box = three.pages[1]!.figures[0]!.box;
    expect(box.x + box.w).toBeLessThanOrEqual(1); expect(box.y + box.h).toBeLessThanOrEqual(1);
  });
  it('has no chapters for a book that is only listed, is not ready, or does not have that chapter', async () => {
    const { lib, reads } = stock();
    const library = new Library(lib, { catalogue, listed: true });
    expect(await library.chapter('rd-sharma-10', 1)).toBeNull();
    expect(await library.chapter('kebo1', 1)).toBeNull();
    expect(await library.chapter('jesc1', 9)).toBeNull();
    expect(await library.chapter('jesc1', 2)).toBeNull(); // listed in the book, but its file is not there
    expect(reads.filter((r) => r.includes('rd-sharma') && r.endsWith('ch01.json'))).toEqual([]);
  });
  it('gives a page with its neighbours, stepping over a chapter with no pages', async () => {
    const { lib } = stock();
    const library = new Library(lib, { catalogue, listed: true });
    const first = (await library.page('jesc1-01-001'))!;
    expect(first.prev).toBeUndefined();
    expect(first.next).toEqual({ id: 'jesc1-01-002', chapter: 1, n: 2, printed: '102', thumbUrl: '/api/lib/files/books/jesc1/ch01/p002.t.webp' });
    expect(first.book).toMatchObject({ id: 'jesc1', title: 'Science', classLevel: 10, credit: '© NCERT', sourceUrl: 'https://ncert.nic.in/textbook.php?jesc1=0-13' });
    expect(first.chapterTitle).toBe('Light'); expect(first.chapterPages).toBe(2);
    const last = (await library.page('jesc1-01-002'))!;
    expect(last.prev!.id).toBe('jesc1-01-001');
    expect(last.next!.id).toBe('jesc1-03-001');           // chapter 2 has no pages
    expect((await library.page('jesc1-03-001'))!.prev!.id).toBe('jesc1-01-002');
    expect((await library.page('jesc1-03-002'))!.next).toBeUndefined();
    for (const none of ['jesc1-01-003', 'jesc1-02-001', 'kebo1-01-001', 'rd-sharma-10-01-001', 'nonsense']) expect(await library.page(none), none).toBeNull();
  });
  it('reads the text and the image of a page', async () => {
    const { lib } = stock();
    const library = new Library(lib);
    expect(await library.pageText('jesc1', 1, 1)).toBe('Light travels in straight lines.');
    expect(await library.pageText('jesc1', 1, 2)).toBe('');
    expect((await library.pageImage('jesc1', 1, 1))!.toString()).toBe('JPEG');
    expect(await library.pageImage('jesc1', 1, 2)).toBeNull();
  });
  it('finds a new book without a restart', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { lib, files } = memFiles({ 'catalog.json': JSON.stringify({ books: [ncert({ ready: false })] }) });
    const library = new Library(lib, { ttlMs: 1000 });
    expect((await library.catalog()).books.map((b) => [b.id, b.ready])).toEqual([['jesc1', false]]);
    expect(await library.chapter('jesc1', 1)).toBeNull();
    // the ingestion finishes the book and adds another
    files['catalog.json'] = JSON.stringify({ books: [ncert(), ncert({ id: 'gecu1', title: 'Curiosity', classLevel: 7 })] });
    files['books/jesc1/ch01.json'] = JSON.stringify(chapter(1, [page(1)]));
    expect((await library.catalog()).books).toHaveLength(1); // still the copy in memory
    vi.advanceTimersByTime(1500);
    await library.catalog();                                  // old copy once more, while the new one is read
    await vi.waitFor(async () => expect((await library.catalog()).books.map((b) => b.id)).toEqual(['jesc1', 'gecu1']));
    vi.advanceTimersByTime(1500);
    await vi.waitFor(async () => expect((await library.chapter('jesc1', 1))?.pages).toHaveLength(1));
  });
  it('picks the best figures from across the book', async () => {
    const { lib, files } = stock();
    files['books/jesc1/ch01.json'] = JSON.stringify(chapter(1, [page(1, { figures: [figure({ simScore: 4 }), figure({ simScore: 4, kind: 'photo' }), figure({ simScore: 1 })] })]));
    files['books/jesc1/ch03.json'] = JSON.stringify(chapter(3, [page(1, { figures: [figure({ simScore: 3 }), figure({ simScore: 0 })] })]));
    const view = (await new Library(lib).bookView('jesc1'))!;
    expect(view.bestFigures.map((f) => f.id)).toEqual(['jesc1-01-001-f1', 'jesc1-03-001-f1', 'jesc1-01-001-f2']);
    expect((await new Library(lib, { catalogue, listed: true }).bookView('rd-sharma-10'))!.bestFigures).toEqual([]);
    expect(await new Library(lib).bookView('nope')).toBeNull();
  });
});

describe('best figures', () => {
  it('takes the best of every chapter before the second best of any, and only figures worth a simulation', () => {
    const fig = (id: string, ch: number, simScore: number, kind = 'graph'): LibFigure => ({ id, pageId: 'p', bookId: 'b', chapter: ch, kind: kind as any, shows: '', concepts: [], box: { x: 0, y: 0, w: 1, h: 1 }, imageUrl: '/x.jpg', w: 1, h: 1, simScore });
    const chap = (n: number, figures: LibFigure[]): LibChapter => ({ n, title: '', pageCount: 1, bookId: 'b', pages: [{ id: 'p', bookId: 'b', chapter: n, n: 1, kind: 'content', concepts: [], imageUrl: '', thumbUrl: '', w: 1, h: 1, figures }] });
    const got = bestFigures([chap(1, [fig('a1', 1, 4), fig('a2', 1, 4), fig('a3', 1, 4)]), chap(2, [fig('b1', 2, 3), fig('b2', 2, 1)]), chap(3, [fig('c1', 3, 4, 'photo'), fig('c2', 3, 2)])], 5);
    expect(got.map((f) => f.id)).toEqual(['a1', 'c1', 'b1', 'a2', 'c2']);
    expect(bestFigures([], 5)).toEqual([]);
  });
});

describe('the memory', () => {
  it('shares one load between callers that arrive together', async () => {
    const mem = new Memory<number>(1000, 10);
    let loads = 0;
    const load = async () => { loads++; await new Promise((r) => setTimeout(r, 5)); return 7; };
    expect(await Promise.all([mem.get('k', load), mem.get('k', load), mem.get('k', load)])).toEqual([7, 7, 7]);
    expect(loads).toBe(1);
    expect(await mem.get('k', load)).toBe(7);
    expect(loads).toBe(1);
  });
  it('gives the old value at once while the new one loads', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const mem = new Memory<string>(1000, 10);
    expect(await mem.get('k', async () => 'old')).toBe('old');
    vi.advanceTimersByTime(2000);
    let finish!: (v: string) => void;
    const slow = () => new Promise<string>((r) => { finish = r; });
    expect(await mem.get('k', slow)).toBe('old');
    expect(await mem.get('k', async () => 'never asked')).toBe('old');
    finish('new');
    await vi.waitFor(async () => expect(await mem.get('k', async () => 'unused')).toBe('new'));
  });
  it('asks again soon after a miss, and again after an error', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const mem = new Memory<string | null>(60_000, 10, 100);
    expect(await mem.get('k', async () => null)).toBeNull();
    expect(await mem.get('k', async () => 'too soon')).toBeNull();
    vi.advanceTimersByTime(150);
    expect(await mem.get('k', async () => 'there now')).toBe('there now');
    await expect(mem.get('e', async () => { throw new Error('disk'); })).rejects.toThrow('disk');
    expect(await mem.get('e', async () => 'fine')).toBe('fine');
  });
  it('forgets the value read longest ago when it is full', async () => {
    const mem = new Memory<string>(60_000, 2);
    let loads = 0;
    const load = (v: string) => async () => { loads++; return v; };
    await mem.get('a', load('a')); await mem.get('b', load('b')); await mem.get('c', load('c'));
    await mem.get('b', load('b')); await mem.get('c', load('c'));
    expect(loads).toBe(3);
    await mem.get('a', load('a'));
    expect(loads).toBe(4);
  });
});

describe('collections', () => {
  const open = (over: any = {}) => ({
    id: 'openstax-biology-2e', source: 'open', collection: 'open-textbooks', title: 'Biology 2e', publisher: 'OpenStax', classLevel: 0, level: 'College', subject: 'biology', subjectLabel: 'Biology', language: 'en',
    chapters: [{ n: 1, title: 'The Study of Life', pageCount: 3 }], pageCount: 3, ready: true, coverUrl: '/api/lib/files/books/openstax-biology-2e/cover.jpg',
    credit: '© Rice University, OpenStax, CC BY 4.0', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', sourceUrl: 'https://openstax.org/details/books/biology-2e', ...over,
  });
  const catalogue = [{ id: 'rd-sharma-10', series: 'RD Sharma', title: 'Mathematics for Class 10', classLevel: 10, subject: 'maths', verified: true, chapters: [{ n: 1, title: 'Real Numbers' }] }];

  it('maps every book to its collection: its department or collection when known, else the fallback', () => {
    expect(collectionOf({ source: 'ncert' })).toBe('open-textbooks');
    expect(collectionOf({ source: 'catalogue' })).toBe('famous');
    expect(collectionOf({ source: 'open' })).toBe('open-textbooks');
    expect(collectionOf({ source: 'open', department: 'cse' })).toBe('cse');
    expect(collectionOf({ source: 'open', collection: 'me' })).toBe('me');
    expect(collectionOf({ source: 'open', collection: 'no-such-wing' })).toBe('open-textbooks');
    expect(COLLECTIONS.map((c) => c.id)).toEqual(['cse', 'it', 'me', 'ee', 'ece', 'ce', 'che', 'open-textbooks']);
  });

  it('sends the collections that have books and puts every book in one, with its own credit and licence', async () => {
    const { lib } = memFiles({
      'catalog.json': JSON.stringify({ updatedAt: '2026-11-18T10:00:00.000Z', books: [ncert({ credit: undefined, coverUrl: undefined })] }),
      [collectionCatalogFile('cse')]: JSON.stringify({ updatedAt: '2026-11-19T10:00:00.000Z', books: [open({ department: 'cse', collection: 'cse', coverUrl: undefined }), open({ id: 'no-class', classLevel: 0, level: '' })] }),
    });
    const cat = await new Library(lib, { catalogue, listed: true }).catalog();
    expect(cat.collections!.map((c) => c.id)).toEqual(['cse', 'open-textbooks']);
    expect(cat.books.map((b) => [b.id, b.collection])).toEqual([['jesc1', 'open-textbooks'], ['openstax-biology-2e', 'cse'], ['rd-sharma-10', 'famous']]);
    expect(cat.books[0]).toMatchObject({ publisher: 'NCERT' });
    expect(cat.books[1]).toMatchObject({ source: 'open', classLevel: 0, level: 'College', credit: '© Rice University, OpenStax, CC BY 4.0', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/' });
    expect(cat.updatedAt).toBe('2026-11-19T10:00:00.000Z');
  });

  it('drops a book with no class and no level, and links that are not web addresses', () => {
    expect(hostedBook(open({ classLevel: 0, level: undefined }), '')).toBeNull();
    expect(hostedBook(open({ classLevel: 13 }), '')).toBeNull();
    const b = hostedBook(open({ sourceUrl: 'javascript:alert(1)', licenceUrl: 'ftp://x' }), '')!;
    expect(b.sourceUrl).toBeUndefined();
    expect(b.licenceUrl).toBeUndefined();
  });

  it('sends only the collections in use, so a single department catalog shows one wing', async () => {
    const { lib } = memFiles({ [collectionCatalogFile('cse')]: JSON.stringify({ books: [open({ department: 'cse', collection: 'cse', coverUrl: undefined })] }) });
    expect((await new Library(lib).catalog()).collections!.map((c) => c.id)).toEqual(['cse']);
  });

  it('keeps the cover fields an ingestion wrote, and never gives a listed book a cover', async () => {
    const b = hostedBook(open({ coverThumbUrl: '/api/lib/files/books/openstax-biology-2e/cover.t.webp', coverColors: { main: '#1E5AC8', dark: '#0c2350', light: '#e3ecfa' } }), '')!;
    expect(b.coverThumbUrl).toBe('/api/lib/files/books/openstax-biology-2e/cover.t.webp');
    expect(b.coverColors).toEqual({ main: '#1e5ac8', dark: '#0c2350', light: '#e3ecfa' });
    expect(hostedBook(open({ coverColors: { main: 'red', dark: '#000000', light: '#ffffff' } }), '')!.coverColors).toBeUndefined();
    expect(relOfFileUrl('/api/lib/files/books/x/cover.jpg')).toBe('books/x/cover.jpg');
    expect(relOfFileUrl('https://elsewhere.example/cover.jpg')).toBeNull();
    const cat = await new Library(memFiles({}).lib, { catalogue, listed: true }).catalog();
    expect(cat.books[0]!.coverThumbUrl).toBeUndefined();
  });
});

describe('the switch for listed-only books', () => {
  const catalogue = [{ id: 'rd-sharma-10', series: 'RD Sharma', title: 'Mathematics for Class 10', classLevel: 10, subject: 'maths', verified: true, chapters: [{ n: 1, title: 'Real Numbers', topics: ['HCF and LCM'] }] }];
  const files = () => memFiles({
    'catalog.json': JSON.stringify({ books: [ncert({ coverUrl: undefined }), { ...ncert({ id: 'hosted-listed', coverUrl: undefined }), source: 'catalogue' }] }),
    'books/rd-sharma-10/book.json': JSON.stringify({ ...catalogue[0], source: 'catalogue', subjectLabel: 'Mathematics', language: 'en' }),
  });

  it('is off unless LISTED_BOOKS is 1', () => {
    expect(listedBooksOn({})).toBe(false);
    expect(listedBooksOn({ LISTED_BOOKS: '0' })).toBe(false);
    expect(listedBooksOn({ LISTED_BOOKS: 'yes' })).toBe(false);
    expect(listedBooksOn({ LISTED_BOOKS: '1' })).toBe(true);
    expect(isListedBook({ source: 'catalogue' })).toBe(true);
    expect(isListedBook({ source: 'ncert', collection: 'famous' })).toBe(true);
    expect(isListedBook({ source: 'open', collection: 'open-textbooks' })).toBe(false);
  });

  it('off: no listed book is on the shelves, and a listed book is not found', async () => {
    const library = new Library(files().lib, { catalogue, listed: false });
    const cat = await library.catalog();
    expect(cat.books.map((b) => b.id)).toEqual(['jesc1']);
    expect(cat.collections!.map((c) => c.id)).toEqual(['open-textbooks']);
    expect(await library.book('rd-sharma-10')).toBeNull();
    expect(await library.book('hosted-listed')).toBeNull();
    expect(await library.bookView('rd-sharma-10')).toBeNull();
  });

  it('off by default when the environment does not ask for them', async () => {
    const before = process.env.LISTED_BOOKS;
    delete process.env.LISTED_BOOKS;
    try { expect((await new Library(files().lib, { catalogue }).catalog()).books.some((b) => b.source === 'catalogue')).toBe(false); }
    finally { if (before !== undefined) process.env.LISTED_BOOKS = before; }
  });

  it('on: listed books come back alongside hosted collections', async () => {
    const cat = await new Library(files().lib, { catalogue, listed: true }).catalog();
    expect(cat.books.map((b) => b.id)).toEqual(['jesc1', 'hosted-listed', 'rd-sharma-10']);
    expect(cat.collections!.map((c) => c.id)).toEqual(['open-textbooks']);
  });
});

describe('the catalogue for the shelves', () => {
  it('keeps each chapter\'s number, title and pages, and leaves out summaries and topics', async () => {
    const { lib } = memFiles({ 'catalog.json': JSON.stringify({ books: [ncert({ coverUrl: undefined, chapters: [{ n: 1, title: 'Light', pageCount: 2, summary: 'How light bends.', topics: ['refraction'] } as any] })] }) });
    const cat = await new Library(lib).catalog();
    const lean = forShelves(cat);
    expect(lean.books[0]!.chapters).toEqual([{ n: 1, title: 'Light', pageCount: 2 }]);
    expect(cat.books[0]!.chapters[0]!.summary).toBe('How light bends.'); // the library itself keeps them
    expect(forShelves(cat)).toBe(lean);
  });
});
