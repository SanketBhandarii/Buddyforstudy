// The list of NCERT books in scope, as the lead fetched it from ncert.nic.in, plus three things the list does not
// hold: a clean title for the shelf, which edition a book is, and the order of the full run.
import fs from 'node:fs';
import type { LibBook, LibChapterRef, LibLanguage, LibSubject } from '@living-book/scene';
import type { CoverExtras } from '../covers.js';
import { scopeFile, urlOf, rel } from './paths.js';

export type ScopeBook = {
  id: string; classLevel: number; subject: LibSubject; subjectLabel: string; title: string; language: LibLanguage;
  chapters: number; zipUrl: string; pageUrl: string;
  /** Books from other sources (ingest-open): who published it, the level of a book without a class, the address
   *  of its PDF (each chapter links to it), and chapter titles a manifest gives. NCERT books have none of these. */
  publisher?: string; level?: string; pdfUrl?: string; chapterTitles?: Record<number, string>;
};

/** Only `books` is read. The file also has an `unavailable` list (books the site lists but no longer serves):
 *  those are left out of the library altogether, catalogue included. */
export function readScope(): ScopeBook[] {
  const j = JSON.parse(fs.readFileSync(scopeFile, 'utf8')) as { books: ScopeBook[] };
  return j.books;
}

/** The site's own list spells some titles loosely ("It So Happend", "Kaliedoscope"). These are the titles as
 *  printed on the covers. A book that is not here keeps the title from the list. */
const TITLES: Record<string, { title: string; spine?: string }> = {
  aejm1: { title: 'Joyful Mathematics' },
  bejm1: { title: 'Joyful Mathematics' },
  cemm1: { title: 'Maths Mela' },
  deap1: { title: 'Looking Around' },
  deev1: { title: 'Our Wondrous World' },
  demm1: { title: 'Maths Mela' },
  eeev1: { title: 'Our Wondrous World' },
  eemm1: { title: 'Maths Mela' },
  fees1: { title: 'Exploring Society: India and Beyond', spine: 'Exploring Society' },
  gegp1: { title: 'Ganita Prakash, Part I', spine: 'Ganita Prakash I' },
  gegp2: { title: 'Ganita Prakash, Part II', spine: 'Ganita Prakash II' },
  gees1: { title: 'Exploring Society: India and Beyond, Part I', spine: 'Exploring Society I' },
  gees2: { title: 'Exploring Society: India and Beyond, Part II', spine: 'Exploring Society II' },
  heih1: { title: 'It So Happened' },
  hhsb1: { title: 'Sankshipt Budhcharit' },
  hegp1: { title: 'Ganita Prakash, Part I', spine: 'Ganita Prakash I' },
  hegp2: { title: 'Ganita Prakash, Part II', spine: 'Ganita Prakash II' },
  hees1: { title: 'Exploring Society: India and Beyond, Part I', spine: 'Exploring Society I' },
  hees2: { title: 'Exploring Society: India and Beyond, Part II', spine: 'Exploring Society II' },
  hess2: { title: 'Our Pasts III' },
  hess3: { title: 'Social and Political Life III', spine: 'Social and Political Life' },
  hess4: { title: 'Resources and Development' },
  iemh1: { title: 'Ganita Manjari, Part I', spine: 'Ganita Manjari I' },
  iemh2: { title: 'Ganita Manjari, Part II', spine: 'Ganita Manjari II' },
  iest1: { title: 'Understanding Society: India and Beyond, Part I', spine: 'Understanding Society I' },
  iest2: { title: 'Understanding Society: India and Beyond, Part II', spine: 'Understanding Society II' },
  jefp1: { title: 'Footprints without Feet' },
  jewe2: { title: 'Words and Expressions 2' },
  jhks1: { title: 'Kshitij, Part 2', spine: 'Kshitij 2' },
  jhsy1: { title: 'Sanchayan, Part 2', spine: 'Sanchayan 2' },
  jess1: { title: 'Contemporary India II', spine: 'Contemporary India' },
  jess3: { title: 'India and the Contemporary World II', spine: 'India and the World II' },
  jess4: { title: 'Democratic Politics II', spine: 'Democratic Politics' },
  kech1: { title: 'Chemistry, Part I', spine: 'Chemistry I' },
  kech2: { title: 'Chemistry, Part II', spine: 'Chemistry II' },
  keps2: { title: 'Indian Constitution at Work', spine: 'Constitution at Work' },
  kesp1: { title: 'Snapshots' },
  kegy1: { title: 'India: Physical Environment', spine: 'India: Physical' },
  kegy2: { title: 'Fundamentals of Physical Geography', spine: 'Physical Geography' },
  kegy3: { title: 'Practical Work in Geography, Part I', spine: 'Practical Geography I' },
  keec1: { title: 'Indian Economic Development', spine: 'Economic Development' },
  kest1: { title: 'Statistics for Economics', spine: 'Statistics' },
  kehs1: { title: 'Themes in World History', spine: 'World History' },
  keph1: { title: 'Physics, Part I', spine: 'Physics I' },
  keph2: { title: 'Physics, Part II', spine: 'Physics II' },
  lech1: { title: 'Chemistry, Part I', spine: 'Chemistry I' },
  lech2: { title: 'Chemistry, Part II', spine: 'Chemistry II' },
  leps1: { title: 'Contemporary World Politics', spine: 'World Politics' },
  leps2: { title: 'Politics in India since Independence', spine: 'Politics in India' },
  leec1: { title: 'Introductory Macroeconomics', spine: 'Macroeconomics' },
  leec2: { title: 'Introductory Microeconomics', spine: 'Microeconomics' },
  lekl1: { title: 'Kaleidoscope' },
  legy1: { title: 'Fundamentals of Human Geography', spine: 'Human Geography' },
  legy2: { title: 'India: People and Economy', spine: 'People and Economy' },
  legy3: { title: 'Practical Work in Geography, Part II', spine: 'Practical Geography II' },
  lhan1: { title: 'Antral, Part 2', spine: 'Antral 2' },
  lehs1: { title: 'Themes in Indian History, Part I', spine: 'Indian History I' },
  lehs2: { title: 'Themes in Indian History, Part II', spine: 'Indian History II' },
  lehs3: { title: 'Themes in Indian History, Part III', spine: 'Indian History III' },
  lemh1: { title: 'Mathematics, Part I', spine: 'Mathematics I' },
  lemh2: { title: 'Mathematics, Part II', spine: 'Mathematics II' },
  leph1: { title: 'Physics, Part I', spine: 'Physics I' },
  leph2: { title: 'Physics, Part II', spine: 'Physics II' },
};

export const titleOf = (b: ScopeBook) => TITLES[b.id]?.title ?? b.title.replace(/\s+/g, ' ').trim();
export const spineOf = (b: ScopeBook) => TITLES[b.id]?.spine;

/** Books of the older curriculum that share a class and a subject with a book of the new curriculum (2023 onward).
 *  The new book is the current edition, the older one the previous edition. Checked against the class and subject
 *  lists on ncert.nic.in/textbook.php on 2026-11-18; a class where only one generation is published has no
 *  previous edition. */
export const PREVIOUS_EDITION = new Set([
  // class 3: the four older books (Marigold, Looking Around, Rimjhim, Math-Magic) are no longer on NCERT's server;
  // the lead took them out of the scope file, so class 3 has only the new books and no previous edition here
  // class 4: Looking Around  (new: Our Wondrous World)
  'deap1',
  // class 5: Marigold, Looking Around, Rimjhim, Math-Magic  (new: Santoor, Our Wondrous World, Veena, Maths Mela)
  'eeen1', 'eeap1', 'ehhn1', 'eemh1',
  // class 8: Honeydew, It So Happened; Vasant, Durva, Bharat Ki Khoj, Sankshipt Budhcharit; Mathematics; Science;
  // Our Pasts III, Social and Political Life III, Resources and Development
  // (new: Poorvi, Malhar, Ganita Prakash, Curiosity, Exploring Society)
  'hehd1', 'heih1', 'hhvs1', 'hhdv1', 'hhbk1', 'hhsb1', 'hemh1', 'hesc1', 'hess2', 'hess3', 'hess4',
]);
export const editionOf = (b: ScopeBook): 'current' | 'previous' => (PREVIOUS_EDITION.has(b.id) ? 'previous' : 'current');

/** The official address of one chapter's PDF. */
export const chapterPdfUrl = (bookId: string, n: number) => `https://ncert.nic.in/textbook/pdf/${bookId}${String(n).padStart(2, '0')}.pdf`;

/** The order of the full run: what students reach for first comes first. */
export function runOrder(books: ScopeBook[]): ScopeBook[] {
  const group = (b: ScopeBook): number => {
    const c = b.classLevel, s = b.subject;
    if (c >= 6 && c <= 10 && (s === 'science' || s === 'maths')) return 0;
    if (c >= 11 && (s === 'physics' || s === 'chemistry' || s === 'biology' || s === 'maths')) return 1;
    if (c >= 6 && (s === 'social-science' || s === 'history' || s === 'geography' || s === 'civics' || s === 'economics')) return 2;
    if (c <= 5 && s !== 'english' && s !== 'hindi') return 3;
    return 4; // the English and Hindi readers
  };
  // inside a group: the current edition before the previous one, then class 10 down to 6 (board classes first)
  const classRank = (b: ScopeBook) => (group(b) === 0 ? -b.classLevel : b.classLevel);
  return [...books].sort((a, b) => group(a) - group(b) || Number(PREVIOUS_EDITION.has(a.id)) - Number(PREVIOUS_EDITION.has(b.id)) || classRank(a) - classRank(b) || a.id.localeCompare(b.id));
}

/** What the shelves show for a book before its pages are processed: real facts, placeholder chapters. */
export function placeholderBook(b: ScopeBook): LibBook {
  const chapters: LibChapterRef[] = Array.from({ length: b.chapters }, (_, i) => ({ n: i + 1, title: `Chapter ${i + 1}`, pageCount: 0 }));
  return baseBook(b, chapters, 0, false, false);
}

export function baseBook(b: ScopeBook, chapters: LibChapterRef[], pageCount: number, ready: boolean, hasCover: boolean, cover?: CoverExtras | null): LibBook {
  const spine = spineOf(b);
  return {
    id: b.id, source: 'ncert', collection: 'ncert', title: titleOf(b), ...(spine ? { spineTitle: spine } : {}), publisher: 'NCERT',
    classLevel: b.classLevel, subject: b.subject, subjectLabel: b.subjectLabel, language: b.language,
    edition: editionOf(b), chapters, pageCount, ready,
    ...(hasCover ? { coverUrl: urlOf(rel.cover(b.id)) } : {}),
    ...(hasCover && cover?.thumbRel ? { coverThumbUrl: urlOf(cover.thumbRel), coverColors: cover.colors } : {}),
    sourceUrl: b.pageUrl, credit: '© NCERT',
  };
}
