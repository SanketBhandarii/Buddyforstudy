// From the library's files to the documents of the search index: concepts (one per idea, however many books teach
// it), figures, pages, chapters and books, and for each document the texts or pictures to embed. No model is called
// here, so the same library always gives the same documents.
import type { LibBook, LibChapter, LibChapterRef, LibFigureKind, LibSubject } from '@living-book/scene';
import { ROW, gradeRank, subjectAndGrade, type IxBook, type IxChapter, type IxConcept, type IxDoc, type IxFigure, type IxPage, type Occ } from './ixfile.js';
import { nameTokens, sentenceCase } from './text.js';

/** A commercial book as apps/server/src/library/catalogue/books.json lists it: titles and topics only, never pages. */
export type CatalogueBook = {
  id: string; series: string; title: string; spineTitle?: string; authors?: string[]; publisher: string; classLevel: number;
  subject: LibSubject; subjectLabel: string; language: 'en' | 'hi'; chapters: { n: number; title: string; topics?: string[] }[]; verified: boolean;
};

export type LibrarySnapshot = {
  books: LibBook[];             // hosted books on the shelves (every collection), processed or not
  chapters: LibChapter[];       // every chapter that has been processed
  text: Map<string, string>;    // page id -> the page's text
  catalogue: CatalogueBook[];   // commercial books (only the verified ones are used)
};

export type BuildOptions = {
  /** what a figure is embedded from: its words, its picture, or both (two rows) */
  figures: 'text' | 'image' | 'both';
  /** what a page is embedded from: its summary and concepts, its full text, or both (two rows) */
  pages: 'gist' | 'text' | 'both';
  /** other names for a concept (Hindi, Hinglish), by concept key */
  aliases?: Map<string, string[]>;
};

/** One vector to make: a text, or a picture (a path inside the library) with optional words. */
export type EmbedJob = { doc: number; kind: number; text?: string; image?: string };
export type Built = { books: IxBook[]; docs: IxDoc[]; jobs: EmbedJob[]; paths: Record<string, string[]>; counts: Record<string, number> };

/** Two spellings of one idea get one key: "Ohm's Law", "ohm’s law" and "Ohms law" are all "ohm law". */
export const conceptKey = (name: string) => nameTokens(name).join(' ');
export const chapterId = (bookId: string, n: number) => `${bookId}-${String(n).padStart(2, '0')}`;
const pad = (n: number, w: number) => String(n).padStart(w, '0');
const clip = (s: string, max: number) => { const t = s.replace(/\s+/g, ' ').trim(); if (t.length <= max) return t; const cut = t.slice(0, max); return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 24))}…`; };
const SKIP_PAGES = new Set(['cover', 'contents', 'blank', 'answers']);
const KIND_WORD: Record<LibFigureKind, string> = { diagram: 'Diagram', graph: 'Graph', chart: 'Chart', table: 'Table', map: 'Map', photo: 'Photo', illustration: 'Illustration', circuit: 'Circuit diagram', geometry: 'Geometry figure', apparatus: 'Apparatus', flowchart: 'Flowchart', timeline: 'Timeline', other: 'Figure' };
/** A concept name worth keeping: a few words, not a sentence and not a number. */
const usable = (name: string) => { const t = name.trim(); return t.length >= 2 && t.length <= 64 && t.split(/\s+/).length <= 7 && /\p{L}/u.test(t); };

export function buildDocs(lib: LibrarySnapshot, opts: BuildOptions): Built {
  const books: IxBook[] = [];
  const docs: IxDoc[] = [];
  const jobs: EmbedJob[] = [];
  const paths: Record<string, string[]> = {};
  const chapterOf = new Map<string, LibChapter>();
  for (const c of lib.chapters) chapterOf.set(chapterId(c.bookId, c.n), c);

  // ---- the books table: hosted books from the catalogs, then the verified commercial books
  const seen = new Set<string>();
  for (const b of lib.books) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    books.push({
      id: b.id, source: b.source, title: b.title, series: b.series, classLevel: b.classLevel, subject: b.subject, subjectLabel: b.subjectLabel, language: b.language, publisher: b.publisher,
      ready: b.ready, credit: b.credit, sourceUrl: b.sourceUrl, coverUrl: b.coverUrl,
      ...(b.department ? { department: b.department } : {}), ...(b.departments?.length ? { departments: b.departments } : {}),
      ...(b.level ? { level: b.level } : {}), ...(b.collection ? { collection: b.collection } : {}), ...(b.licence ? { licence: b.licence } : {}), ...(b.licenceUrl ? { licenceUrl: b.licenceUrl } : {}),
      chapters: b.chapters.map((c) => ({ n: c.n, title: chapterOf.get(chapterId(b.id, c.n))?.title ?? c.title, pageCount: chapterOf.get(chapterId(b.id, c.n))?.pages.length ?? c.pageCount })),
    });
  }
  for (const b of lib.catalogue) {
    if (!b.verified || seen.has(b.id)) continue;
    seen.add(b.id);
    books.push({ id: b.id, source: 'catalogue', title: b.title, series: b.series, classLevel: b.classLevel, subject: b.subject, subjectLabel: b.subjectLabel, language: b.language, publisher: b.publisher, ready: false, chapters: b.chapters.map((c) => ({ n: c.n, title: c.title, pageCount: 0 })) });
  }
  const bookOf = new Map(books.map((b) => [b.id, b]));
  const where = (b: IxBook, chapterTitle?: string) => `${subjectAndGrade(b)}${chapterTitle ? `, chapter "${chapterTitle}"` : ''}`;
  const forWhom = (b: IxBook) => (b.classLevel ? `for class ${b.classLevel}` : b.level ? `(${b.level})` : '');
  const fullTitle = (b: IxBook) => (b.series ? `${b.series} ${b.title}` : b.title);

  // ---- concepts: gather every place a name is used
  type Seen = { names: Map<string, number>; occ: Map<string, Occ>; pages: Map<string, number>; figs: number; with: Map<string, number> };
  const concepts = new Map<string, Seen>();
  const note = (name: string, bookId: string, chapter: number, page: number): string | null => {
    if (!usable(name)) return null;
    const key = conceptKey(name);
    if (!key) return null;
    let c = concepts.get(key);
    if (!c) concepts.set(key, (c = { names: new Map(), occ: new Map(), pages: new Map(), figs: 0, with: new Map() }));
    const shown = name.trim().replace(/\s+/g, ' ');
    c.names.set(shown, (c.names.get(shown) ?? 0) + 1);
    c.occ.set(`${bookId}|${chapter}|${page}`, [bookId, chapter, page]);
    if (page > 0) { const ch = `${bookId}|${chapter}`; c.pages.set(ch, (c.pages.get(ch) ?? 0) + 1); }
    return key;
  };
  const together = (keys: string[]) => { for (const a of keys) for (const b of keys) if (a !== b) { const c = concepts.get(a)!; c.with.set(b, (c.with.get(b) ?? 0) + 1); } };

  // ---- pages and figures of the processed chapters
  for (const ch of lib.chapters) {
    const book = bookOf.get(ch.bookId);
    if (!book) continue;
    const path: string[] = [];
    for (const p of [...ch.pages].sort((a, b) => a.n - b.n)) {
      if (SKIP_PAGES.has(p.kind)) continue; // covers, contents, answer keys and blank pages teach nothing to search for
      const pageKeys = [...new Set(p.concepts.map((c) => note(c, ch.bookId, ch.n, p.n)).filter((k): k is string => !!k))];
      for (const k of pageKeys) if (!path.includes(k)) path.push(k);
      const figureKeys: string[] = [];
      for (const f of p.figures) {
        const tags = [...new Set(f.concepts.map((c) => note(c, ch.bookId, ch.n, p.n)).filter((k): k is string => !!k))];
        for (const k of tags) { concepts.get(k)!.figs++; if (!figureKeys.includes(k)) figureKeys.push(k); }
        const title = clip(f.caption?.trim() || f.shows?.trim() || `${KIND_WORD[f.kind]} from ${ch.title}`, 110);
        const doc: IxFigure = {
          t: 'figure', id: f.id, title, b: ch.bookId, ch: ch.n, pg: p.id, kind: f.kind, label: f.label, caption: f.caption, shows: f.shows, tags, sim: Math.max(0, Math.min(4, Math.round(f.simScore ?? 0))),
          idea: f.simIdea, img: f.imageUrl, th: f.thumbUrl, w: f.w, h: f.h, les: f.lessonId ?? p.lessonId,
        };
        const at = docs.push(doc) - 1;
        const words = `${KIND_WORD[f.kind]}: ${[f.label, f.caption].filter(Boolean).join(' ')} ${f.shows ?? ''} Concepts: ${f.concepts.join(', ')}. ${where(book, ch.title)}.`;
        const rel = `books/${ch.bookId}/ch${pad(ch.n, 2)}/p${pad(p.n, 3)}-f${f.id.slice(f.id.lastIndexOf('-f') + 2)}.jpg`;
        if (opts.figures !== 'image') jobs.push({ doc: at, kind: ROW.gist, text: clip(words, 1200) });
        if (opts.figures !== 'text') jobs.push({ doc: at, kind: ROW.image, image: rel });
      }
      together([...new Set([...pageKeys, ...figureKeys])]);
      const tags = [...new Set([...pageKeys, ...figureKeys])];
      const title = clip(p.title?.trim() || sentenceCase(p.concepts.find(usable) ?? '') || `${ch.title}, page ${p.n}`, 90);
      const doc: IxPage = { t: 'page', id: p.id, title, snip: p.summary ? clip(p.summary, 260) : undefined, b: ch.bookId, ch: ch.n, n: p.n, printed: p.printed, tags, img: p.imageUrl, th: p.thumbUrl, les: p.lessonId, figs: p.figures.length };
      const at = docs.push(doc) - 1;
      const text = lib.text.get(p.id)?.trim() ?? '';
      const gist = `${title}. ${p.summary ?? ''} Concepts: ${p.concepts.join(', ')}. ${where(book, ch.title)}.`;
      if (opts.pages !== 'text' || text.length < 200) jobs.push({ doc: at, kind: ROW.gist, text: clip(gist, 1200) });
      if (opts.pages !== 'gist' && text.length >= 200) jobs.push({ doc: at, kind: ROW.text, text: `${ch.title} (${where(book)}). ${text}`.slice(0, 6000) });
    }
    if (path.length) paths[chapterId(ch.bookId, ch.n)] = path;
  }

  // ---- chapters and books, of every book on the shelves
  const topicsOf = new Map<string, string[]>();
  for (const b of lib.books) for (const c of b.chapters) topicsOf.set(chapterId(b.id, c.n), chapterOf.get(chapterId(b.id, c.n))?.topics ?? c.topics ?? []);
  for (const b of lib.catalogue) if (b.verified) for (const c of b.chapters) topicsOf.set(chapterId(b.id, c.n), c.topics ?? []);
  const summaryOf = new Map<string, string>();
  for (const b of lib.books) for (const c of b.chapters as LibChapterRef[]) { const s = chapterOf.get(chapterId(b.id, c.n))?.summary ?? c.summary; if (s) summaryOf.set(chapterId(b.id, c.n), s); }

  for (const book of books) {
    for (const c of book.chapters) {
      const id = chapterId(book.id, c.n);
      const topics = (topicsOf.get(id) ?? []).filter(usable);
      const tags = [...new Set(topics.map((t) => note(t, book.id, c.n, 0)).filter((k): k is string => !!k))];
      if (!paths[id] && tags.length) paths[id] = tags;
      const summary = summaryOf.get(id);
      const doc: IxChapter = { t: 'chapter', id, title: clip(c.title, 110), snip: summary ? clip(summary, 240) : topics.length ? clip(topics.map(sentenceCase).join(', '), 200) : undefined, b: book.id, ch: c.n, tags, pages: c.pageCount };
      const at = docs.push(doc) - 1;
      jobs.push({ doc: at, kind: ROW.gist, text: clip(`Chapter ${c.n}: ${c.title}. ${fullTitle(book)}, ${book.subjectLabel} ${forWhom(book)} (${book.publisher}). ${summary ?? ''} ${topics.length ? `Topics: ${topics.join(', ')}.` : ''}`, 1200) });
    }
    const at = docs.push({ t: 'book', id: book.id, title: book.series ? `${book.series}: ${book.title}` : book.title, snip: subjectAndGrade(book, true), b: book.id }) - 1;
    jobs.push({ doc: at, kind: ROW.gist, text: clip(`${fullTitle(book)}: ${book.subjectLabel} textbook ${forWhom(book)} (${book.publisher}). Chapters: ${book.chapters.slice(0, 40).map((c) => c.title).join('; ')}.`, 1500) });
  }

  // ---- one document per concept
  const classOf = (bookId: string) => { const b = bookOf.get(bookId); return b ? gradeRank(b) : 99; };
  for (const [key, c] of concepts) {
    const title = sentenceCase([...c.names].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]![0]);
    // the place it is taught most (a processed chapter with the most pages on it, the lowest class first) leads
    const main = [...c.pages].sort((a, b) => b[1] - a[1] || classOf(a[0].split('|')[0]!) - classOf(b[0].split('|')[0]!))[0]?.[0];
    const occ = [...c.occ.values()].sort((a, b) => {
      const am = `${a[0]}|${a[1]}` === main ? 0 : 1, bm = `${b[0]}|${b[1]}` === main ? 0 : 1;
      const ap = a[2] > 0 ? 0 : 1, bp = b[2] > 0 ? 0 : 1;
      return am - bm || ap - bp || classOf(a[0]) - classOf(b[0]) || a[0].localeCompare(b[0]) || a[1] - b[1] || a[2] - b[2];
    });
    // one line per chapter in what is kept: a concept on ten pages of one chapter is still one place
    const places: Occ[] = [];
    for (const o of occ) if (!places.some((p) => p[0] === o[0] && p[1] === o[1])) places.push(o);
    const alt = opts.aliases?.get(key);
    const doc: IxConcept = { t: 'concept', id: `c-${key.replace(/ /g, '-')}`, title, key, alt: alt?.length ? alt : undefined, occ: places.slice(0, 12), n: c.occ.size, figs: c.figs };
    const at = docs.push(doc) - 1;
    const taught = places.slice(0, 3).map((o) => { const b = bookOf.get(o[0]); return b ? where(b, b.chapters.find((x) => x.n === o[1])?.title) : ''; }).filter(Boolean).join('; ');
    const near = [...c.with].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => concepts.get(k) && [...concepts.get(k)!.names.keys()][0]).filter(Boolean).join(', ');
    jobs.push({ doc: at, kind: ROW.name, text: title });
    // other names (Hindi, Hinglish) go into the gist row too, so a query typed that way lands near it without a rewrite
    const also = alt?.length ? ` Also called: ${alt.slice(0, 6).join(', ')}.` : '';
    jobs.push({ doc: at, kind: ROW.gist, text: clip(`${title}: a school concept.${also} Taught in ${taught}.${near ? ` Goes with: ${near}.` : ''}`, 600) });
  }

  // rows of one document must be next to each other: order the work by document
  jobs.sort((a, b) => a.doc - b.doc || a.kind - b.kind);
  const counts: Record<string, number> = { books: books.length, rows: jobs.length };
  for (const d of docs) counts[d.t] = (counts[d.t] ?? 0) + 1;
  return { books, docs, jobs, paths, counts };
}
