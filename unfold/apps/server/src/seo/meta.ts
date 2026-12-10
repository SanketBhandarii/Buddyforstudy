// What one address is about: its title, description, share card, canonical address, whether search engines may index
// it, and its structured data. Facts come from the library files and the store (see data.ts); nothing here calls a
// model.
import { createHash } from 'node:crypto';
import { parsePageId } from '@living-book/scene';
import type { BookFacts, ChapterFacts, Facts, FigureFacts, PageFacts } from './data.js';
import { ID_RE, visibleCatalog } from './data.js';
import { plain } from './escape.js';
import { deskModels } from './desk.js';
import { LIBRARY_OWNER, SHOWCASE_LESSONS, showcaseStories } from './showcase-ids.js';

export const SITE = 'Unfold';
/** Bump when the cards' drawing changes, so every share card gets a new address and old caches let go. */
export const CARD_VERSION = '1';

export type PageMeta = {
  title: string;                 // the whole <title>, with the site name where it fits
  ogTitle: string;               // the title in a share preview (no site name: the preview shows it)
  description: string;
  canonical: string;             // absolute
  image: string;                 // absolute address of the share card
  imageAlt: string;
  type: 'website' | 'book' | 'article' | 'video.other';
  index: boolean;
  status: 200 | 404;
  locale?: string;
  jsonLd: Record<string, unknown>[];
};

export const indexNcertPages = () => process.env.INDEX_NCERT_PAGES === '1';
/** May search engines index a reader's page of this book? Open-licence books: yes, their licence lets anyone share
 *  them. School books: only when INDEX_NCERT_PAGES=1 (the permission request is pending). Listed books have no pages. */
export const pagesIndexable = (b: { source: string }) => b.source === 'open' || (b.source === 'ncert' && indexNcertPages());
export function canonicalOrigin(origin: string): string {
  const o = (process.env.PUBLIC_ORIGIN || origin || '').trim().replace(/\/+$/, '');
  // the origin comes from the Host header when PUBLIC_ORIGIN is not set: accept only a plain scheme://host[:port]
  return /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/.test(o) ? o : 'http://localhost:8080';
}

const short = (parts: unknown[]) => createHash('sha1').update([CARD_VERSION, ...parts.map((p) => String(p ?? ''))].join('\u0000')).digest('hex').slice(0, 10);
/** A share card's address. The `v` changes whenever what the card shows changes, so it can be cached for a year. */
export const cardPath = (path: string, parts: unknown[]) => `/og/${path}.jpg?v=${short(parts)}`;

const DEFAULT_DESC = 'Point your phone at a page of your book. Its picture comes alive on the paper, and a voice tutor explains it step by step and answers your questions.';

type Static = { title: string; ogTitle?: string; description: string; index: boolean; card: string; type?: PageMeta['type'] };
const STATIC: Record<string, Static> = {
  '/': { title: `${SITE}: point your phone at an engineering textbook, and it comes alive`, ogTitle: 'Point your phone at your engineering textbook. It comes alive.', description: DEFAULT_DESC, index: true, card: 'home' },
  '/scan': { title: `Scan a page | ${SITE}`, description: 'Point your camera at a page of any engineering textbook. In seconds it becomes an interactive lesson on the paper.', index: false, card: 's/scan' },
  '/books': { title: `Engineering library by department | ${SITE}`, ogTitle: 'Department-wise engineering textbooks that come alive', description: 'Open-license engineering textbooks across CSE, IT, Mechanical, Electrical, ECE, Civil, and Chemical Engineering.', index: true, card: 's/books' },
  '/diagrams': { title: `Engineering diagrams, graphs and schematics | ${SITE}`, ogTitle: 'Diagrams, graphs and schematics', description: 'Find a circuit, flowchart, thermodynamic cycle or diagram from engineering books and animate it on the page.', index: true, card: 's/diagrams' },
  '/search': { title: `Search | ${SITE}`, description: 'Find an engineering concept, equation, diagram or chapter.', index: false, card: 's/search' },
  '/developers': { title: `For developers | ${SITE}`, ogTitle: 'Unfold for developers', description: 'Add Unfold to your LMS or learning app with one script tag or a REST API.', index: true, card: 's/developers' },
  '/privacy': { title: `Privacy policy | ${SITE}`, description: 'What Unfold collects, why, where it goes, how long we keep it and how you can delete it.', index: true, card: 's/privacy' },
  '/terms': { title: `Terms of use | ${SITE}`, description: 'The rules for using Unfold, in plain English.', index: true, card: 's/terms' },
  '/parents': { title: `For faculty and learners | ${SITE}`, description: 'How Unfold works, how AI verification checks formulas and facts, and open-license attributions.', index: true, card: 's/parents' },
  '/app': { title: `Your lessons | ${SITE}`, description: DEFAULT_DESC, index: false, card: 'home' },
  '/settings': { title: `Settings | ${SITE}`, description: 'Make the app fit how you read, see, hear and move.', index: false, card: 'home' },
};
/** The text a static card shows, for the card renderer (title, line under it). */
export const STATIC_CARDS: Record<string, { title: string; sub: string; tag: string }> = {
  home: { title: 'Point your phone at your engineering textbook.', sub: 'Diagrams animate on paper, and an AI tutor explains the math and mechanics.', tag: 'AR on any page' },
  'books': { title: 'Department-wise engineering library', sub: 'Open-license textbooks for CSE, IT, ME, EE, ECE, CE, and ChE.', tag: 'The library' },
  'diagrams': { title: 'Diagrams, circuits and plots', sub: 'Find a figure from your textbook and see it move.', tag: 'Diagrams' },
  'scan': { title: 'Scan an engineering page', sub: 'In seconds it becomes an interactive lesson on the paper.', tag: 'Scan' },
  'search': { title: 'Find a concept, equation or diagram', sub: 'Search across engineering departments and subjects.', tag: 'Search' },
  'developers': { title: 'A page in, a lesson out', sub: 'One script tag or a REST API for your learning app.', tag: 'Developers' },
  'privacy': { title: 'Privacy policy', sub: 'What we collect, why, and how you delete it.', tag: 'Privacy' },
  'terms': { title: 'Terms of use', sub: 'The rules for using Unfold.', tag: 'Terms' },
  'parents': { title: 'For faculty and learners', sub: 'How we verify engineering formulas and open-license textbooks.', tag: 'Faculty' },
};
for (let n = 1; n <= 12; n++) STATIC_CARDS[`class-${n}`] = { title: `Class ${n} books`, sub: 'Take a book from the shelf. Any page becomes a lesson.', tag: `Class ${n}` };

/** "Science, Class 10" or the book's own title when it already says the class. */
export function bookName(b: BookFacts): string {
  const title = b.series && !b.title.includes(b.series) ? `${b.series} ${b.title}` : b.title;
  return /class\s*\d|कक्षा/i.test(title) || !b.classLevel ? title : `${title}, Class ${b.classLevel}`;
}
const bookShort = (b: BookFacts) => (b.classLevel ? `${b.series ? `${b.series} ` : ''}${b.subjectLabel || b.title}, Class ${b.classLevel}` : b.title);
/** The book's own publisher; never a guess. */
const publisherOf = (b: BookFacts) => b.publisher || '';
/** schema.org educationalLevel: 'Class 10', or a book's level ('College') when it has no class. */
const levelOf = (b: BookFacts) => (b.classLevel ? `Class ${b.classLevel}` : b.level || '');
/** Who holds the copyright, the credit line and the licence, as the book itself says. */
const rightsOf = (b: BookFacts) => ({
  ...(publisherOf(b) ? { copyrightHolder: { '@type': 'Organization', name: publisherOf(b) } } : {}),
  ...(b.credit ? { creditText: b.credit } : {}),
  ...(b.licenceUrl ? { license: b.licenceUrl } : {}),
});
const lang = (b: BookFacts) => (b.language === 'hi' ? 'hi' : 'en');

export function splitPath(raw: string): { path: string; query: URLSearchParams } {
  let s = String(raw ?? '');
  const q = s.indexOf('?');
  const query = new URLSearchParams(q >= 0 ? s.slice(q + 1) : '');
  s = q >= 0 ? s.slice(0, q) : s;
  s = s.split('#')[0]!;
  let path = s;
  try { path = decodeURIComponent(s); } catch { /* keep it encoded */ }
  path = `/${path.replace(/^\/+/, '')}`.replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return { path: path.slice(0, 300), query };
}

/** The tags for an address. Never throws on a strange address or missing data: it falls back to the site's own. */
export async function describe(rawPath: string, originArg: string, facts: Facts): Promise<PageMeta> {
  const origin = canonicalOrigin(originArg);
  const abs = (p: string) => `${origin}${p}`;
  const { path, query } = splitPath(rawPath);
  const seg = path.split('/').filter(Boolean);
  const top = `/${seg[0] ?? ''}`;

  const fromStatic = (key: string, canonicalPath = key, extra: Partial<PageMeta> = {}): PageMeta => {
    const s = STATIC[key]!;
    return {
      title: s.title, ogTitle: s.ogTitle ?? s.title.replace(` | ${SITE}`, ''), description: s.description, canonical: abs(canonicalPath),
      image: abs(cardPath(s.card, [s.title, s.description])), imageAlt: s.ogTitle ?? s.title.replace(` | ${SITE}`, ''), type: 'website', index: s.index, status: 200, jsonLd: [], ...extra,
    };
  };
  const safePath = `/${seg.map((x) => encodeURIComponent(x)).join('/')}`;
  const notFound = (what: string): PageMeta => ({ ...fromStatic('/', safePath), title: `${what} not found | ${SITE}`, ogTitle: SITE, index: false, status: 404 });
  const crumbs = (items: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(p) })) });

  if (path === '/') {
    return fromStatic('/', '/', {
      jsonLd: [{
        '@context': 'https://schema.org', '@type': 'WebSite', name: SITE, url: abs('/'), description: DEFAULT_DESC, inLanguage: 'en-IN',
        potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: abs('/search?q={search_term_string}') }, 'query-input': 'required name=search_term_string' },
      }],
    });
  }
  if (path === '/scan' || path === '/privacy' || path === '/terms' || path === '/parents') return fromStatic(path);
  if (top === '/developers') return fromStatic('/developers', path);
  if (top === '/app') return { ...fromStatic('/app'), canonical: abs(path) };
  if (top === '/settings') return { ...fromStatic('/settings'), canonical: abs(path) };
  if (path === '/search') {
    const q = plain(query.get('q') ?? '', 80);
    const m = fromStatic('/search');
    return q ? { ...m, title: `${q}: search | ${SITE}`, ogTitle: `Search: ${q}` } : m;
  }

  if (top === '/books') {
    const cat = await visibleCatalog(facts);
    if (seg.length === 1) {
      const cls = Number(query.get('class'));
      if (Number.isInteger(cls) && cls >= 1 && cls <= 12) {
        const subjects = [...new Set([...cat.books.values()].filter((b) => b.classLevel === cls).map((b) => b.subjectLabel || b.title))];
        const description = subjects.length
          ? plain(`Class ${cls} books on the shelf: ${subjects.join(', ')}. Open any page and learn it as a lesson that moves.`, 200)
          : `Class ${cls} books on the shelf. Open any page and learn it as a lesson that moves.`;
        return fromStatic('/books', `/books?class=${cls}`, { title: `Class ${cls} books | ${SITE}`, ogTitle: `Class ${cls} books`, description, image: abs(cardPath(`s/class-${cls}`, [cls])), imageAlt: `Class ${cls} books` });
      }
      return fromStatic('/books');
    }
    const book = cat.books.get(seg[1]!);
    if (!book) return notFound('Book');
    const name = bookName(book);
    const bookPath = `/books/${encodeURIComponent(book.id)}`;
    const bookLd = { '@type': 'Book', name, url: abs(bookPath), inLanguage: lang(book) };
    const base = { locale: book.language === 'hi' ? 'hi_IN' : 'en_IN' };

    if (seg.length === 2) {
      const k = book.chapters.length;
      const description = book.source === 'catalogue'
        ? `The ${k} chapters of ${name}, with the topics in each. Point your phone at a page of your own copy and it comes alive.`
        : book.ready
          ? `Read ${name}${publisherOf(book) ? ` from ${publisherOf(book)}` : ''} page by page. Open any page and it becomes a lesson that moves, with a tutor who explains it.${k ? ` ${k} chapters.` : ''}`
          : `${name}${publisherOf(book) ? ` from ${publisherOf(book)}` : ''}${k ? `, with its ${k} chapters` : ''}. Its pages are being added to the library.`;
      const image = abs(cardPath(`b/${book.id}`, [name, book.classLevel, book.subjectLabel, book.source, publisherOf(book)]));
      return {
        title: `${name} | ${SITE}`, ogTitle: name, description: plain(description, 200), canonical: abs(bookPath), image, imageAlt: `The cover of ${name}`,
        type: 'book', index: true, status: 200, ...base,
        jsonLd: [{
          '@context': 'https://schema.org', ...bookLd, image,
          ...(book.authors?.length ? { author: book.authors.map((a) => ({ '@type': 'Person', name: a })) } : publisherOf(book) ? { author: { '@type': 'Organization', name: publisherOf(book) } } : {}),
          ...(publisherOf(book) ? { publisher: { '@type': 'Organization', name: publisherOf(book) } } : {}),
          ...(levelOf(book) ? { educationalLevel: levelOf(book) } : {}),
          ...(book.subjectLabel ? { about: book.subjectLabel } : {}),
          ...(book.pageCount ? { numberOfPages: book.pageCount } : {}),
          ...(book.source !== 'catalogue' ? { isAccessibleForFree: true, ...rightsOf(book) } : {}),
          ...(book.sourceUrl && /^https?:\/\//.test(book.sourceUrl) ? { sameAs: book.sourceUrl } : {}),
          hasPart: book.chapters.slice(0, 50).map((c) => ({ '@type': 'Chapter', name: c.title, position: c.n, url: abs(`${bookPath}/${c.n}`) })),
        }, crumbs([['Books', '/books'], ...(book.classLevel ? [[`Class ${book.classLevel}`, `/books?class=${book.classLevel}`] as [string, string]] : []), [name, bookPath]])],
      };
    }

    const n = Number(/^(?:ch)?0*(\d{1,2})$/i.exec(seg[2]!)?.[1]);
    const ch = Number.isInteger(n) && n > 0 ? await facts.chapter(book.id, n) : null;
    if (!ch) return notFound('Chapter');
    const chPath = `${bookPath}/${ch.n}`;
    const chName = `Chapter ${ch.n}: ${ch.title}`;

    if (seg.length === 3) {
      const topics = ch.topics.slice(0, 6).join(', ');
      const description = plain(`${ch.summary ? ch.summary : `Chapter ${ch.n} of ${name}${topics ? `: ${topics}` : ''}.`} ${book.source === 'catalogue' ? 'Scan a page of your own copy to bring it alive.' : 'Open any page as a lesson that moves, with a tutor who explains it.'}`, 200);
      const image = abs(cardPath(`c/${book.id}/${ch.n}`, [ch.title, name, topics]));
      return {
        title: `${chName} | ${bookShort(book)} | ${SITE}`, ogTitle: chName, description, canonical: abs(chPath), image, imageAlt: `${chName}, from ${name}`,
        type: 'article', index: true, status: 200, ...base,
        jsonLd: [{
          '@context': 'https://schema.org', '@type': 'LearningResource', name: chName, description, url: abs(chPath), image, inLanguage: lang(book),
          learningResourceType: 'Chapter', position: ch.n, ...(levelOf(book) ? { educationalLevel: levelOf(book) } : {}),
          ...(ch.topics.length ? { teaches: ch.topics.slice(0, 20) } : {}), isPartOf: bookLd, ...(book.source !== 'catalogue' ? { isAccessibleForFree: true, ...rightsOf(book) } : {}),
        }, crumbs([['Books', '/books'], [name, bookPath], [chName, chPath]])],
      };
    }

    // a reader's page: the book's own page itself
    const pageSeg = seg[3]!;
    const pn = /^\d{1,3}$/.test(pageSeg) ? Number(pageSeg) : parsePageId(pageSeg)?.n;
    const page: PageFacts | undefined = pn ? ch.pages.find((p) => p.n === pn) : undefined;
    if (!page || seg.length > 4) return notFound('Page');
    const pPath = `${chPath}/${page.n}`;
    const pageName = `Page ${page.printed || page.n}${page.title ? `: ${page.title}` : ''}`;
    const description = plain(`${page.summary || `A page of ${chName}, from ${name}.`} Open it as a lesson that moves, with a tutor who explains it.`, 200);
    const image = abs(cardPath(`p/${page.id}`, [pageName, ch.title, name]));
    const index = pagesIndexable(book);
    return {
      title: `${pageName} | ${chName} | ${bookShort(book)}`, ogTitle: `${pageName}, ${chName}`, description, canonical: abs(pPath), image, imageAlt: `${pageName} of ${chName}, from ${name}`,
      type: 'article', index, status: 200, ...base,
      jsonLd: index ? [{ '@context': 'https://schema.org', '@type': 'LearningResource', name: `${pageName}, ${chName}`, description, url: abs(pPath), image, inLanguage: lang(book), learningResourceType: 'Textbook page', isPartOf: { '@type': 'LearningResource', name: chName, url: abs(chPath) }, ...rightsOf(book) }] : [],
    };
  }

  if (path === '/diagrams') return fromStatic('/diagrams');
  if (top === '/diagrams' && seg.length === 2) {
    const fid = seg[1]!;
    const m = /^(.+)-f(\d{1,3})$/.exec(fid);
    const pid = m ? parsePageId(m[1]!) : null;
    if (!m || !pid || !ID_RE.test(pid.bookId)) return notFound('Diagram');
    const [cat, ch] = await Promise.all([visibleCatalog(facts), facts.chapter(pid.bookId, pid.chapter)]);
    const book = cat.books.get(pid.bookId);
    let fig: FigureFacts | undefined;
    for (const p of ch?.pages ?? []) { fig = p.figures.find((f) => f.id === fid); if (fig) break; }
    if (!book || !ch || !fig) return notFound('Diagram');
    const name = bookName(book);
    const figTitle = plain(fig.caption ? `${fig.label ? `${fig.label} ` : ''}${fig.caption}` : fig.label ? `${fig.label}: ${fig.shows}` : fig.shows, 110) || 'A diagram';
    // a diagram that has a 3D model (it opens in this page) says so where people find the page
    const in3d = deskModels().some((x) => x.figureId === fig!.id);
    const description = plain(`${fig.shows}${in3d ? ' See it in 3D too: it can stand on your desk and move.' : ''} From ${name}, chapter ${ch.n}: ${ch.title}.`, 240);
    const fPath = `/diagrams/${encodeURIComponent(fig.id)}`;
    const image = abs(cardPath(`d/${fig.id}`, [figTitle, fig.imageUrl, name]));
    const figImage = /^https?:\/\//.test(fig.imageUrl) ? fig.imageUrl : abs(fig.imageUrl.startsWith('/') ? fig.imageUrl : `/${fig.imageUrl}`);
    const kindWord = fig.kind === 'graph' || fig.kind === 'chart' || fig.kind === 'map' || fig.kind === 'table' ? fig.kind : 'diagram';
    return {
      title: `${figTitle} | ${kindWord[0]!.toUpperCase()}${kindWord.slice(1)}, ${bookShort(book)}`, ogTitle: figTitle, description, canonical: abs(fPath), image, imageAlt: plain(fig.shows, 200) || figTitle,
      type: 'article', index: true, status: 200, locale: book.language === 'hi' ? 'hi_IN' : 'en_IN',
      jsonLd: [{
        '@context': 'https://schema.org', '@type': 'LearningResource', name: figTitle, description, url: abs(fPath), image: figImage, inLanguage: lang(book),
        learningResourceType: kindWord[0]!.toUpperCase() + kindWord.slice(1), ...(levelOf(book) ? { educationalLevel: levelOf(book) } : {}),
        ...(fig.concepts.length ? { teaches: fig.concepts.slice(0, 12) } : {}),
        isPartOf: { '@type': 'LearningResource', name: `Chapter ${ch.n}: ${ch.title}`, url: abs(`/books/${encodeURIComponent(book.id)}/${ch.n}`) },
        ...rightsOf(book),
      }],
    };
  }

  if (top === '/x' && seg.length >= 2) {
    const id = seg[1]!;
    const rec = ID_RE.test(id) ? await facts.lesson(id) : null;
    if (!rec) return { ...notFound('Lesson'), canonical: abs(`/x/${encodeURIComponent(id)}`) };
    const title = plain(rec.title, 90) || 'A lesson';
    const xPath = `/x/${encodeURIComponent(rec.id)}`;
    const index = SHOWCASE_LESSONS.has(rec.id) || rec.ownerId === LIBRARY_OWNER;
    const story = rec.kind === 'story' || rec.kind === 'picture-book';
    const description = plain(`${plain(rec.gist, 130)} ${story ? 'The story comes alive on the paper.' : 'See it move on the page, with a tutor who explains it.'}`, 200);
    const image = abs(cardPath(`x/${rec.id}`, [title, rec.subject, rec.imageUrl]));
    return {
      title: `${title} | ${SITE}`, ogTitle: title, description, canonical: abs(xPath), image, imageAlt: `The page "${title}", with the lesson drawn on it`,
      type: 'article', index, status: 200,
      jsonLd: index ? [{
        '@context': 'https://schema.org', '@type': 'LearningResource', name: title, description, url: abs(xPath), image,
        learningResourceType: 'Interactive lesson', isAccessibleForFree: true, ...(rec.subject ? { about: rec.subject } : {}),
        ...(/^[a-z]{2}(-[A-Za-z]{2})?$/.test(rec.language) ? { inLanguage: rec.language } : {}),
      }] : [],
    };
  }

  if (top === '/story' && seg.length >= 2) {
    const id = seg[1]!;
    const s = ID_RE.test(id) ? await facts.story(id) : null;
    if (!s) return { ...notFound('Story'), canonical: abs(`/story/${encodeURIComponent(id)}`) };
    const title = plain(s.title, 90) || 'A story';
    const sPath = `/story/${encodeURIComponent(s.id)}`;
    const index = showcaseStories().has(s.id) && s.status === 'ready';
    const description = plain(`${plain(s.summary, 130)} Watch the film and choose what happens next.`, 200);
    const image = abs(cardPath(`st/${s.id}`, [title, s.book, s.poster]));
    return {
      title: `${title}: a story that comes alive | ${SITE}`, ogTitle: title, description, canonical: abs(sPath), image, imageAlt: `A picture from the film of "${title}"`,
      type: 'video.other', index, status: 200, jsonLd: [],
    };
  }

  // an address the app does not know: it draws the homepage there, so keep it out of the index
  return { ...fromStatic('/', safePath), index: false };
}
