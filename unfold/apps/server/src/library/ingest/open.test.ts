import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkManifest, rangeProblems } from './manifest.js';
import { chapterName, chaptersFromOutline, parseOutlineXml, type OutlineItem } from './outline.js';

// manifest.ts and outline.ts do not touch the library folder; paths.ts (imported by open.ts) needs LIBRARY_DIR, so
// these tests import only the two pure modules.
const here = path.dirname(fileURLToPath(import.meta.url));
const good = () => ({
  id: 'openstax-physics', title: 'Physics', publisher: 'OpenStax', collection: 'open-textbooks',
  licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', sourceUrl: 'https://openstax.org/details/books/physics',
  credit: 'Physics by OpenStax, CC BY 4.0', attribution: 'Physics by OpenStax, licensed under CC BY 4.0.',
  licenceEvidence: { url: 'https://openstax.org/books/physics/pages/preface', quote: 'is licensed under a Creative Commons Attribution 4.0 International (CC BY) license', readOn: '2026-11-19' },
  subject: 'physics', subjectLabel: 'Physics', language: 'en', classLevel: 0, level: 'High school',
  pdf: { url: 'https://assets.openstax.org/x.pdf' }, cover: null, chapters: 'auto',
});
const errorsOf = (over: Record<string, unknown>) => { const r = checkManifest({ ...good(), ...over }); return r.ok ? [] : r.errors.join(' | '); };

describe('the open-book manifest', () => {
  it('accepts a complete manifest with an open licence', () => {
    const r = checkManifest(good());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.manifest.authors).toEqual([]);
  });

  it('accepts every manifest kept in the repository', () => {
    const dir = path.resolve(here, '../open');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const f of files) {
      const r = checkManifest(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
      expect(r.ok ? [] : r.errors, f).toEqual([]);
      if (r.ok) expect(`${r.manifest.id}.json`).toBe(f);
    }
  });

  it('never takes a non-commercial or no-derivatives licence', () => {
    expect(errorsOf({ licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', credit: 'x, CC BY-NC-SA 4.0' })).toMatch(/does not allow/);
    expect(errorsOf({ licence: 'CC BY-ND 3.0', licenceUrl: 'https://creativecommons.org/licenses/by-nd/3.0/', credit: 'x, CC BY-ND 3.0' })).toMatch(/does not allow/);
    expect(errorsOf({ licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc/4.0/' })).toMatch(/does not allow/);
    expect(errorsOf({ licence: 'All rights reserved', credit: 'x All rights reserved' })).toMatch(/not one we host under/);
  });

  it('needs the licence text that matches the licence, and the licence named in the credit', () => {
    expect(errorsOf({ licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' })).toMatch(/licenceUrl/);
    expect(errorsOf({ credit: 'Physics by OpenStax' })).toMatch(/name the licence/);
    expect(errorsOf({ licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', credit: 'Wiki book, CC BY-SA 4.0' })).toEqual([]);
  });

  it('needs proof of the licence, a source, a PDF and a level for a book without a class', () => {
    const { licenceEvidence: _e, ...noEvidence } = good();
    expect(checkManifest(noEvidence).ok).toBe(false);
    expect(errorsOf({ licenceEvidence: { url: 'https://x.org/a', quote: 'short', readOn: '2026-11-19' } })).toMatch(/quote/);
    expect(errorsOf({ sourceUrl: 'http://insecure.example/book' })).toMatch(/sourceUrl/);
    expect(errorsOf({ pdf: {} })).toMatch(/url or as path/);
    expect(errorsOf({ pdf: { url: 'https://a.org/x.pdf', path: 'x.pdf' } })).toMatch(/url or as path/);
    expect(errorsOf({ level: undefined })).toMatch(/level/);
    expect(errorsOf({ level: undefined, classLevel: 10 })).toEqual([]);
    expect(errorsOf({ classLevel: 13 })).toMatch(/classLevel/);
    expect(errorsOf({ id: 'Bad Id' })).toMatch(/id/);
    expect(errorsOf({ subject: 'astrology' })).toMatch(/subject/);
    expect(errorsOf({ surprise: 1 })).toMatch(/surprise|Unrecognized/i);
  });

  it('checks chapter ranges: in order, not overlapping, inside the PDF', () => {
    expect(errorsOf({ chapters: [{ from: 10, to: 20 }, { from: 21, to: 30 }] })).toEqual([]);
    expect(errorsOf({ chapters: [{ from: 10, to: 20 }, { from: 20, to: 30 }] })).toMatch(/inside chapter 1/);
    expect(errorsOf({ chapters: [{ from: 30, to: 20 }] })).toMatch(/from comes after to/);
    expect(rangeProblems([{ n: 1, from: 1, to: 900 }], 875)).toEqual(['chapter 1: page 900 is past the end of the PDF (875 pages)']);
  });
});

// a cut-down outline in the shape pdftohtml -xml writes for OpenStax's Physics
const PHYSICS_XML = `<pdf2xml><outline>
<item page="7">Contents</item>
<item page="13">Preface</item>
<outline><item page="13">About OpenStax</item></outline>
<item page="17">Chapter 1 What is Physics?</item>
<outline><item page="17">Chapter Outline</item><item page="17">1.1 Physics: Definitions &amp; Applications</item><item page="55">Chapter Review</item></outline>
<item page="67">Chapter 2 Motion in One Dimension</item>
<outline><item page="68">2.1 Relative Motion</item></outline>
<item page="109">Chapter 3 Acceleration</item>
<item page="845">Appendix A Reference Tables</item>
<item page="871">Index</item>
</outline><page number="1"></page></pdf2xml>`;

describe('finding chapters in a PDF outline', () => {
  it('reads the nested outline with pages, depths and entities', () => {
    const items = parseOutlineXml(PHYSICS_XML);
    expect(items[0]).toEqual({ title: 'Contents', page: 7, depth: 0 });
    expect(items.find((i) => i.title.startsWith('1.1'))).toEqual({ title: '1.1 Physics: Definitions & Applications', page: 17, depth: 1 });
    expect(items.filter((i) => i.depth === 0).map((i) => i.page)).toEqual([7, 13, 17, 67, 109, 845, 871]);
  });

  it('takes the numbered chapters and ends the last one before the back matter', () => {
    expect(chaptersFromOutline(parseOutlineXml(PHYSICS_XML), 875)).toEqual([
      { n: 1, title: 'What is Physics?', from: 17, to: 66 },
      { n: 2, title: 'Motion in One Dimension', from: 67, to: 108 },
      { n: 3, title: 'Acceleration', from: 109, to: 844 },
    ]);
  });

  it('finds chapters one level down when the top level is units', () => {
    const items: OutlineItem[] = [
      { title: 'Unit 1: Mechanics', page: 5, depth: 0 }, { title: '1. Motion', page: 5, depth: 1 }, { title: '2. Force', page: 20, depth: 1 },
      { title: 'Unit 2: Waves', page: 40, depth: 0 }, { title: '3. Sound', page: 40, depth: 1 }, { title: '4. Light', page: 60, depth: 1 },
    ];
    expect(chaptersFromOutline(items, 80).map((c) => [c.title, c.from, c.to])).toEqual([['Motion', 5, 19], ['Force', 20, 39], ['Sound', 40, 59], ['Light', 60, 80]]);
  });

  it('uses plain top-level entries without numbers, leaving out front and back matter', () => {
    const items: OutlineItem[] = ['Cover', 'Contents', 'Plants', 'Animals', 'Rocks', 'Index'].map((title, i) => ({ title, page: 1 + i * 10, depth: 0 }));
    expect(chaptersFromOutline(items, 60).map((c) => [c.title, c.from, c.to])).toEqual([['Plants', 21, 30], ['Animals', 31, 40], ['Rocks', 41, 50]]);
  });

  it('gives nothing for an outline that does not name chapters (the model is asked then)', () => {
    expect(chaptersFromOutline([], 100)).toEqual([]);
    expect(chaptersFromOutline([{ title: 'Contents', page: 2, depth: 0 }, { title: 'Index', page: 99, depth: 0 }], 100)).toEqual([]);
    // entries past the end of the PDF are not believed
    expect(chaptersFromOutline([{ title: 'Chapter 1 A', page: 200, depth: 0 }, { title: 'Chapter 2 B', page: 300, depth: 0 }], 100)).toEqual([]);
  });

  it('takes the number off a chapter title', () => {
    expect(chapterName('Chapter 4 Carbon and its Compounds')).toBe('Carbon and its Compounds');
    expect(chapterName('Unit IV: Waves')).toBe('Waves');
    expect(chapterName('12. Linear Regression')).toBe('Linear Regression');
    expect(chapterName('Chapter 7')).toBe('Chapter 7');
  });
});
