import { describe, expect, it } from 'vitest';
import type { Catalog, ShelfBook } from '../../lib/books';
import { addressOf, caseInnerWidth, colsFor, describeBook, homeOf, nearestClass, packShelves, placeFromAddress, planOf } from './plan';

const book = (id: string, over: Partial<ShelfBook> = {}): ShelfBook => ({
  id, source: 'open', department: 'cse', collection: 'cse', title: `Book ${id}`, publisher: 'OpenText', classLevel: 0, level: 'Undergraduate', subject: 'computer-networks', subjectLabel: 'Computer Networks', language: 'en',
  chapters: [{ n: 1, title: 'One', pageCount: 10 }], pageCount: 120, ready: true, coverUrl: `/api/lib/files/books/${id}/cover.jpg`, ...over,
});
const school = (id: string, cls: number, over: Partial<ShelfBook> = {}): ShelfBook => book(id, {
  source: 'catalogue', department: undefined, collection: 'legacy', classLevel: cls, subject: 'maths', subjectLabel: 'Mathematics', ready: false, pageCount: 0, coverUrl: undefined, series: 'Legacy', ...over,
});

const catalog: Catalog = {
  version: '1', updatedAt: '',
  collections: [
    { id: 'cse', title: 'Computer Science & Engineering', short: 'CSE', blurb: '', kind: 'open', byClass: false },
    { id: 'me', title: 'Mechanical Engineering', short: 'ME', blurb: '', kind: 'open', byClass: false },
    { id: 'open-textbooks', title: 'Engineering Foundations', short: 'Core', blurb: '', kind: 'open', byClass: false },
    { id: 'legacy', title: 'By class', blurb: '', kind: 'listed', byClass: true },
  ],
  books: [
    book('cn1'), book('dbms1', { subject: 'dbms', subjectLabel: 'DBMS' }), book('ai-pending', { subject: 'artificial-intelligence', subjectLabel: 'Artificial Intelligence', ready: false }),
    book('thermo1', { department: 'me', collection: 'me', subject: 'thermodynamics', subjectLabel: 'Thermodynamics' }),
    book('phys-open', { department: undefined, collection: 'open-textbooks', subject: 'physics', subjectLabel: 'Engineering Physics' }),
    school('ref10', 10), school('ref11', 11, { classLevels: [11, 12], subject: 'physics', subjectLabel: 'Physics' }),
  ],
};

describe('the floor plan of the library', () => {
  const wings = planOf(catalog);
  it('has one wing per department or collection that has books, in shelf order', () => {
    expect(wings.map((w) => w.id)).toEqual(['cse', 'me', 'open-textbooks', 'legacy']);
  });
  it('gives a by-class wing one bookcase per class that has books', () => {
    expect(wings[3]!.places.map((p) => p.cls)).toEqual([10, 11, 12]); // a book used in two classes stands in both
  });
  it('puts each engineering department collection without classes in a bookcase', () => {
    expect(wings[0]!.places).toHaveLength(1);
    expect(wings[0]!.places[0]!.cls).toBeNull();
    expect(wings[2]!.places).toHaveLength(1);
    expect(wings[2]!.places[0]!.cls).toBeNull();
  });
  it('orders a bookcase by subject group, books that open first', () => {
    const p = wings[0]!.places[0]!;
    expect(p.groups.map((g) => g.key)).toEqual(['systems', 'software']);
    expect(p.books.map((b) => b.id)).toEqual(['cn1', 'dbms1', 'ai-pending']);
    expect(p.opens).toBe(2);
  });
  it('still finds wings when the catalogue does not list its collections', () => {
    const old = planOf({ ...catalog, collections: undefined, books: catalog.books.map(({ collection: _c, ...b }) => b) });
    expect(old.map((w) => w.id).sort()).toEqual(['cse', 'famous', 'me', 'open-textbooks']);
  });

  it('uses ?dept= for engineering departments and ?wing= for other wings', () => {
    const cse = wings[0]!.places[0]!, open = wings[2]!.places[0]!, leg10 = wings[3]!.places[0]!;
    expect(addressOf(wings, cse)).toBe('/books?dept=cse');
    expect(addressOf(wings, leg10)).toBe('/books?wing=legacy&class=10');
    expect(placeFromAddress(wings, '?dept=cse')?.key).toBe('cse:all');
    expect(placeFromAddress(wings, '?wing=legacy&class=10')?.key).toBe('legacy:10');
    expect(placeFromAddress(wings, addressOf(wings, open).split('?')[1] ? `?${addressOf(wings, open).split('?')[1]}` : '')?.key).toBe(open.key);
    expect(placeFromAddress(wings, '')).toBeUndefined();
  });
  it('sends a class the wing does not have to the nearest one it has', () => {
    expect(nearestClass(wings[3]!, 3)?.key).toBe('legacy:10');
    expect(placeFromAddress(wings, '?wing=legacy&class=6')?.key).toBe('legacy:10');
  });
  it('knows the bookcase a book lives in', () => {
    expect(homeOf(wings, { id: 'cn1', classLevel: 0, department: 'cse' })?.key).toBe('cse:all');
    expect(homeOf(wings, { id: 'ref11', classLevel: 11 })?.key).toBe('legacy:11');
    expect(homeOf(wings, { id: 'ref11', classLevel: 11 }, 'legacy:12')?.key).toBe('legacy:12');
    expect(homeOf(wings, { id: 'nope', classLevel: 1 })).toBeUndefined();
  });
});

describe('putting books on shelves', () => {
  const many = Array.from({ length: 11 }, (_, i) => book(`b${i}`));
  const groups = [{ key: 'science', label: 'Science', books: many }, { key: 'maths', label: 'Maths', books: [book('m1'), book('m2')] }];
  it('never lets anything stick out of the bookcase, and loses no book', () => {
    for (const cols of [3, 4, 6, 8]) {
      const inner = caseInnerWidth(cols), rows = packShelves(groups, inner);
      for (const row of rows) for (const s of row) expect(s.x + s.w).toBeLessThanOrEqual(inner + 1e-9);
      expect(rows.flat().filter((s) => s.kind === 'book')).toHaveLength(13);
      expect(rows.flat().filter((s) => s.kind === 'end')).toHaveLength(2);
    }
  });
  it('fits as many books in a row as the bookcase is wide, beside a bookend', () => {
    for (const cols of [3, 5, 8]) expect(packShelves(groups, caseInnerWidth(cols))[0]!.filter((s) => s.kind === 'book')).toHaveLength(cols);
  });
  it('never leaves a bookend alone at the end of a shelf', () => {
    for (const cols of [3, 4, 5, 6, 7, 8]) for (const row of packShelves(groups, caseInnerWidth(cols))) expect(row[row.length - 1]!.kind).toBe('book');
  });
  it('gives a small class a narrow bookcase with more than one shelf', () => {
    const few = [{ key: 'science', label: 'Science', books: many.slice(0, 3) }];
    expect(colsFor(few, 8)).toBe(3);
    expect(colsFor(groups, 8)).toBeGreaterThan(3);
  });
});

describe('what a book says about itself', () => {
  it('says its state in words, never by colour alone', () => {
    expect(describeBook(book('a'))).toBe('Book a, Computer Networks, Computer Science & Engineering.');
    expect(describeBook(book('a', { ready: false }))).toMatch(/Coming soon\.$/);
    expect(describeBook(book('ext', { ready: false, chapters: [{ n: 1, title: 'Ch 1', pageCount: 0, publisherUrl: 'https://example.com/ch1' }] }))).toBe('Book ext, Computer Networks, Computer Science & Engineering.');
    expect(describeBook(school('r', 10))).toBe('Book r, Legacy, Mathematics, class 10.');
    expect(describeBook(book('o', { department: undefined, classLevel: 0, level: 'College' }))).toBe('Book o, Computer Networks, College.');
  });
});
