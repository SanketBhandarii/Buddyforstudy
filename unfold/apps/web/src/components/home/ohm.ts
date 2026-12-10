// The first page of the homepage's story (Ohm's law, Science class 10, page 175) and the words of its lesson, as plain
// data: the light homepage (phones) shows them without loading the lesson's code or its renderer. lesson.ts re-exports
// all of it.
/** A library page with its stored lesson, as the homepage shows it. Boxes are in the lesson's page units. */
export type LessonPage = {
  lesson: string;
  pageId: string;
  /** the page as printed (the lesson's own page picture) */
  image: string;
  w: number; h: number;
  /** the printed figure the camera finds, and where the tutor's words are shown on a small screen */
  figure: readonly [number, number, number, number];
  /** what the tag on the page says (the book, its class, the printed page number) */
  tag: string;
  /** the same, short enough for the phone's screen */
  short?: string;
  /** what the page is about, for words beside the picture and for screen readers */
  about: string;
  /** a short recording of this page's real lesson (the real renderer, over the whole printed page), for phones */
  clip?: { src: string };
};

/** Science, class 10, chapter 11, page 175: "11.4 Ohm's law". The library page jesc1-11-005 and its lesson. */
export const OHM = {
  lesson: '3a05e32b-86b0-4c1b-8de3-23ff38a7aa1c',
  pageId: 'jesc1-11-005',
  /** the page image of the lesson, kept with the site so the first picture does not wait for the API (the same
   *  pixels as /api/files/<lesson>/page.jpg, 1000 x 1363) */
  image: '/home/ohm-page-1000.webp',
  w: 1000, h: 1363,
  /** where the circuit and the table of readings are on the page (the lesson's own figure boxes) */
  figure: [513, 587, 903, 836] as const,
  table: [137, 1002, 866, 1197] as const,
  /** the circuit with the lesson's two notes above it (the number of cells, the voltage) */
  ask: [513, 380, 903, 836] as const,
  tag: 'Science, class 10, page 175',
  about: "Section 11.4, Ohm's law: a circuit of cells, a key, an ammeter, a voltmeter and a wire XY, and a table of readings.",
};

export type Step = { title: string; say: string };
/** The lesson's steps as stored (scene.steps: title and narration). The record replaces these when it comes; they are
 *  here so the words are on the page at once, and for a visitor whose device draws no lesson. */
export const STEPS: Step[] = [
  { title: 'One cell in the circuit', say: 'Start with one 1.5 V cell connected to the nichrome wire XY.' },
  { title: 'Measure the current', say: 'Close key K and note the current I in the ammeter.' },
  { title: 'Measure potential difference', say: 'Read the voltmeter V connected across the nichrome wire XY.' },
  { title: 'Add more cells', say: 'Connect two, three, or four cells. Higher voltage drives faster current.' },
  { title: 'Record and compare', say: 'Tabulate V and I for each trial, then find the ratio V/I.' },
];
/** The step during which the question is asked: three cells are in the circuit then. */
export const ASK_STEP = 3;
export const QUESTION = 'What if I use four cells?';
/** The tutor's answer, written from what the tool reports (the voltage it worked out for four cells). */
export const answerFor = (volts: number) =>
  `With four cells the voltage is ${volts.toFixed(1)} V, four times one cell. The current grows just as much, so V divided by I stays the same. That is Ohm's law.`;

