// The book library, the search and the learner's profile: the types the server and the web app share.
//
// Books come from two kinds of source. 'ncert' books are hosted: their pages, figures and text are shown in the
// reader with credit. 'catalogue' books are famous commercial books that are only listed (title, chapters, topics):
// their pages are never downloaded, stored or shown.

// 'open' books are hosted like NCERT books, under an open licence (Creative Commons, public domain) from any source.
export type LibSource = 'ncert' | 'catalogue' | 'open';

/** A collection is one wing of the library: school books by class, famous books we only list, open textbooks, and
 *  whatever public knowledge is added later. The shelves, the search and the page credits are built from these, so
 *  nothing in the app may assume that every book is an NCERT book. */
export type LibDepartment = 'cse' | 'it' | 'me' | 'ee' | 'ece' | 'ce' | 'che';

export type LibCollection = {
  id: string;                // engineering department id ('cse', 'it', 'me', 'ee', 'ece', 'ce', 'che') or 'open-textbooks'
  title: string;             // e.g. 'Computer Science & Engineering'
  short?: string;            // e.g. 'CSE'
  blurb: string;             // one line for the shelves
  kind: 'school' | 'listed' | 'open';
  byClass: boolean;          // false for department-wise shelves
  credit?: string;           // default credit of its books
  licence?: string;          // default licence of its books ('CC BY 4.0')
  sourceUrl?: string;
};
export type LibSubject =
  | 'computer-networks' | 'operating-systems' | 'dbms' | 'data-structures' | 'computer-architecture' | 'artificial-intelligence'
  | 'software-engineering' | 'information-security' | 'computer-science'
  | 'mechanics' | 'thermodynamics' | 'fluid-mechanics' | 'strength-of-materials' | 'heat-transfer'
  | 'circuits' | 'electromagnetics' | 'signals-systems' | 'electronics' | 'control-systems' | 'power-systems'
  | 'structural-analysis' | 'geotechnical' | 'infrastructure'
  | 'process-control' | 'transport-phenomena' | 'reaction-engineering'
  | 'maths' | 'science' | 'physics' | 'chemistry' | 'biology' | 'evs'
  | 'social-science' | 'history' | 'geography' | 'civics' | 'economics'
  | 'english' | 'hindi';
export type LibLanguage = 'en' | 'hi';

/** A box on a page image, as fractions of the image's width and height (0..1), origin at the top left. */
export type FracBox = { x: number; y: number; w: number; h: number };

export type LibChapterRef = {
  n: number;                 // chapter number in the book, from 1
  title: string;
  publisherUrl?: string;     // direct reading link for editions hosted by the publisher
  pageCount: number;         // 0 for catalogue books
  summary?: string;          // one or two sentences in our own words
  topics?: string[];         // concept names
};

export type LibBook = {
  id: string;                // ncert: the NCERT code ('jesc1'); catalogue: a slug ('rd-sharma-10')
  source: LibSource;
  title: string;
  spineTitle?: string;       // short title that fits a book spine
  series?: string;           // 'RD Sharma'
  authors?: string[];
  publisher: string;
  classLevel: number;        // 1..12
  subject: LibSubject;
  subjectLabel: string;      // as printed on the book ('Science', 'Social Science')
  language: LibLanguage;
  board?: string;
  edition?: 'current' | 'previous';
  chapters: LibChapterRef[];
  pageCount: number;         // 0 for catalogue books
  ready: boolean;            // its pages can be read here (false: only listed, for catalogue books and books not processed yet)
  coverUrl?: string;         // ncert only: the book's own cover page
  sourceUrl?: string;        // the book's official page
  credit?: string;           // shown wherever a page of the book is shown ('© NCERT', '© OpenStax, CC BY 4.0')
  collection?: string;       // the id of its LibCollection (missing: 'ncert' or 'famous', by `source`)
  licence?: string;          // the licence its pages are shown under, when it is an open one ('CC BY 4.0')
  licenceUrl?: string;
  department?: LibDepartment;
  departments?: LibDepartment[];
  level?: string;            // e.g. 'Undergraduate', 'Core', 'General'; classLevel is then 0
  coverThumbUrl?: string;    // the cover, about 320 px wide: small enough to be a texture
  coverAspect?: number;      // published front cover width / height
  coverColors?: { main: string; dark: string; light: string };  // taken from the cover, for the spine and the edges
};

export type LibPageKind = 'content' | 'exercise' | 'activity' | 'cover' | 'contents' | 'answers' | 'blank' | 'other';

export type LibFigureKind =
  | 'diagram' | 'graph' | 'chart' | 'table' | 'map' | 'photo' | 'illustration'
  | 'circuit' | 'geometry' | 'apparatus' | 'flowchart' | 'timeline' | 'other';

export type LibFigure = {
  id: string;                // `${pageId}-f${k}`, k from 1
  pageId: string;
  bookId: string;
  chapter: number;
  label?: string;            // as printed: 'Fig. 11.2'
  caption?: string;          // as printed
  kind: LibFigureKind;
  shows: string;             // one sentence in our own words: what the figure shows
  concepts: string[];
  box: FracBox;              // where the figure is on its page
  imageUrl: string;          // the cropped figure
  thumbUrl?: string;
  w: number;                 // pixel size of the crop
  h: number;
  simScore: number;          // 0..4: how well it works as an interactive simulation (4: a quantity to vary and watch)
  simIdea?: string;          // one sentence: what could move or be varied
  lessonId?: string;         // a lesson that already exists for this figure's page
};

export type LibPage = {
  id: string;                // `${bookId}-${cc}-${ppp}`: chapter and page in the chapter, zero padded ('jesc1-11-004')
  bookId: string;
  chapter: number;
  n: number;                 // page number inside the chapter, from 1
  printed?: string;          // the page number printed on the page
  kind: LibPageKind;
  title?: string;            // the heading on the page, if it has one
  summary?: string;          // one or two sentences in our own words
  concepts: string[];
  imageUrl: string;
  thumbUrl: string;
  w: number;                 // pixel size of the page image
  h: number;
  figures: LibFigure[];
  lessonId?: string;         // a lesson that already exists for this page (shared by every reader)
  text?: string;             // the page's text in reading order; only sent when one page is asked for
};

export type LibChapter = LibChapterRef & { bookId: string; pages: LibPage[]; pdfUrl?: string };

/** Every book on the shelves, with chapter titles but without pages. Small enough to send whole. */
export type LibCatalog = { version: string; updatedAt: string; books: LibBook[]; collections?: LibCollection[] };

export const pageIdOf = (bookId: string, chapter: number, n: number) => `${bookId}-${String(chapter).padStart(2, '0')}-${String(n).padStart(3, '0')}`;
export function parsePageId(id: string): { bookId: string; chapter: number; n: number } | null {
  const m = /^(.+)-(\d{2})-(\d{3})$/.exec(id);
  return m ? { bookId: m[1]!, chapter: Number(m[2]), n: Number(m[3]) } : null;
}

// ---- search

export type SearchDocType = 'concept' | 'figure' | 'page' | 'chapter' | 'book' | 'lesson';

export type SearchHit = {
  type: SearchDocType;
  id: string;
  score: number;             // 0..1, relevance to the query after ranking
  title: string;
  snippet?: string;
  url: string;               // where the hit opens in the app
  thumbUrl?: string;
  bookId?: string;
  bookTitle?: string;
  classLevel?: number;
  department?: LibDepartment;
  subject?: LibSubject;
  chapter?: number;
  chapterTitle?: string;
  pageId?: string;
  figureKind?: LibFigureKind;
  simScore?: number;
  lessonId?: string;         // opens at once: the lesson is already made
};

export type SearchSuggestion = { text: string; type: 'concept' | 'figure' | 'chapter' | 'book' | 'query'; url?: string; hint?: string };

export type SearchResponse = {
  query: string;
  /** how the query was read: its language, a clean English form, what the reader seems to want */
  understood?: { text: string; language: string; intent: 'concept' | 'figure' | 'book' | 'question' };
  hits: SearchHit[];         // best first, all types mixed
  groups: Partial<Record<SearchDocType, SearchHit[]>>;
  learnNext: SearchSuggestion[];   // what to learn before or after this
  didYouMean?: string;
  canMake: boolean;          // nothing in the books fits well: offer to make a lesson for the query
  ms: number;
};

// ---- the learner: who they are and how they need the app to behave

export type ColourVision = 'default' | 'protanopia' | 'deuteranopia' | 'tritanopia' | 'achromatopsia';

/** Accessibility settings. They change how things are drawn and spoken on this device; lessons themselves are made
 *  once and shared, so nothing here may be baked into a lesson. */
export type A11yProfile = {
  colourVision: ColourVision;
  patterns: boolean;                 // add patterns, shapes and labels so that colour is never the only cue
  contrast: 'default' | 'high';
  textScale: number;                 // 1, 1.15, 1.3, 1.5
  font: 'default' | 'dyslexia' | 'legible';
  spacing: 'default' | 'wide';
  readingRuler: boolean;
  wordHighlight: boolean;            // highlight each word as it is spoken
  motion: 'default' | 'reduced';
  captions: boolean;                 // always show what is said
  describeVisuals: boolean;          // the tutor describes pictures and motion in words
  tutorPace: 'default' | 'slow';
  simpleLanguage: boolean;
};

export const DEFAULT_A11Y: A11yProfile = {
  colourVision: 'default', patterns: false, contrast: 'default', textScale: 1, font: 'default', spacing: 'default',
  readingRuler: false, wordHighlight: false, motion: 'default', captions: true, describeVisuals: false,
  tutorPace: 'default', simpleLanguage: false,
};
