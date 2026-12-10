// The chapter pass: one model call reads a whole chapter (its page images, in order, each with a page mark) and
// describes it for the library: the title as printed, a summary and topics in our own words, and for every page its
// kind, heading, summary, concepts, printed page number and the figures on it.
// Where the figures are on the page is NOT asked here: a model finds boxes well on one page image, badly across a
// whole chapter (see boxes.ts).
import type { Part } from '@google/genai';
import type { LibFigureKind, LibLanguage, LibPageKind } from '@living-book/scene';
import sharp from 'sharp';
import { generateJson, imagePart, type Thinking, type Usage } from '../../gemini.js';
import type { ModelKey } from '../../config.js';
import { aiCall } from './ai.js';

export const PAGE_KINDS: LibPageKind[] = ['content', 'exercise', 'activity', 'cover', 'contents', 'answers', 'blank', 'other'];
export const FIGURE_KINDS: LibFigureKind[] = ['diagram', 'graph', 'chart', 'table', 'map', 'photo', 'illustration', 'circuit', 'geometry', 'apparatus', 'flowchart', 'timeline', 'other'];

export type RawFigure = { label: string; caption: string; kind: LibFigureKind; shows: string; concepts: string[]; simIdea: string; where: string };
export type RawPage = { n: number; printed: string; kind: LibPageKind; heading: string; summary: string; concepts: string[]; figures: RawFigure[] };
export type RawChapter = { title: string; summary: string; topics: string[]; pages: RawPage[] };

const figureSchema = {
  type: 'object',
  properties: {
    label: { type: 'string' }, caption: { type: 'string' }, kind: { type: 'string', enum: FIGURE_KINDS },
    shows: { type: 'string' }, concepts: { type: 'array', items: { type: 'string' } }, simIdea: { type: 'string' }, where: { type: 'string' },
  },
  required: ['label', 'caption', 'kind', 'shows', 'concepts', 'simIdea', 'where'],
};
const pageSchema = {
  type: 'object',
  properties: {
    n: { type: 'integer' }, printed: { type: 'string' }, kind: { type: 'string', enum: PAGE_KINDS }, heading: { type: 'string' },
    summary: { type: 'string' }, concepts: { type: 'array', items: { type: 'string' } }, figures: { type: 'array', items: figureSchema },
  },
  required: ['n', 'printed', 'kind', 'heading', 'summary', 'concepts', 'figures'],
};
const chapterSchema = {
  type: 'object',
  properties: { title: { type: 'string' }, summary: { type: 'string' }, topics: { type: 'array', items: { type: 'string' } }, pages: { type: 'array', items: pageSchema } },
  required: ['title', 'summary', 'topics', 'pages'],
};

const SYSTEM = `You index one chapter of an open engineering textbook for a university library. Engineering students will search this index for a concept, an equation, a circuit, an algorithm, or a diagram, and open a lesson on the page they find. Read the pages you are given and describe them.

You get the pages in order. Each page comes as a line "PAGE n" followed by the picture of that page (and sometimes the page's text as extracted from the file, which can contain mistakes; the picture is the truth).

LANGUAGE
- Everything you write yourself (summaries, "shows", concepts, topics, simIdea, where) is in plain English, in your own words, also when the book is in Hindi. Never copy sentences from the book.
- Everything you report as printed (title, heading, label, caption, printed page number) stays exactly as printed, in its own language and script. Do not translate or transliterate it.

THE CHAPTER
- title: the chapter's title as printed on its first page, without "Chapter 4" or a number in front.
- summary: one or two sentences: what a student learns in this chapter.
- topics: 4 to 10 concept names, the most important first (short noun phrases such as "magnetic poles", "refraction of light").

EVERY PAGE (one entry for every PAGE n you were given, in order, with the same n)
- printed: the page number printed on the page (as printed: "61", "xii"); "" when none is printed.
- kind: content = explains ideas (text, worked examples, figures); exercise = mostly questions or problems for the student; activity = mostly a hands-on activity, experiment, project, game or worksheet; cover = only a title or cover picture with no teaching text; contents = a table of contents; answers = answers or solutions; blank = empty; other = anything else (foreword, credits, notes, index).
- heading: the main heading printed on this page, as printed; "" when the page has no heading of its own.
- summary: one or two sentences on what this page teaches, asks or shows. "" for a blank page.
- concepts: 2 to 6 concept names a student would search for to reach this page (lower case unless a proper name). [] for a blank page.
- figures: see below. [] when the page has none.

FIGURES
A figure is a picture that teaches: a diagram, a graph, a chart, a data table, a map, a photograph, a drawing of an experiment or apparatus, an electric circuit, a geometric figure, a flow chart, a timeline, or an illustration that the text or the activity is about.
- List every such figure on the page, from top to bottom, at most 8 on one page.
- Parts (a), (b), (c) under one printed label are ONE figure.
- On a page for young children that is one big picture scene, the scene is one figure.
- A table counts when it holds content worth finding (it usually has a printed label such as "Table 4.1").
- Do NOT list: decoration, borders, ornaments, icons, mascots and small cartoon characters that only decorate, logos, QR codes, chapter-number art, empty tables, grids or lines for the student to fill in, text boxes, and equations or formulas set as text.
For each figure:
- label: the printed label ("Fig. 4.3", "Figure 9.2", "Table 4.1"); "" when it has none.
- caption: the printed caption without the label; "" when it has none.
- kind: diagram (a labelled or schematic drawing of a thing, a structure or a process, ray diagrams included), graph (a plot on axes, a number line), chart (bar, pie, pictograph, histogram), table, map, photo, illustration (an artist's drawing of a scene, people or objects), circuit, geometry (a geometric figure or construction), apparatus (an experimental set-up or equipment), flowchart (boxes and arrows, a concept map, a tree, a food web), timeline, other.
- shows: one sentence that says exactly what the figure shows. Name the objects, the quantities and the axes. Someone who cannot see it should know what it is.
- concepts: 1 to 4 concept names.
- simIdea: one sentence on what could move or be varied if this figure became an interactive simulation ("drag the object along the principal axis and watch the image move and change size"); "" when nothing sensible could.
- where: where it is on the page in a few words ("top right", "middle, full width", "bottom left").`;

export type ChapterInput = {
  bookTitle: string; classLevel: number; subjectLabel: string; language: LibLanguage;
  /** who published the book ('NCERT', 'OpenStax'); the level of a book without a class ('College') */
  publisher?: string; level?: string;
  /** the chapter number in the book */
  chapter: number;
  /** total pages of the chapter, and which part of it this call covers */
  totalPages: number;
  pages: { n: number; jpeg: Buffer; text?: string }[];
};

export type UnderstandOptions = { model?: ModelKey; thinking?: Thinking; mediaResolution?: 'low' | 'medium' | 'high'; withText?: boolean; imageWidth?: number };

/** Shrinks a page image for the model. 1024 px wide is enough to read body text at the model's high resolution and
 *  keeps a 24-page request small. */
export async function modelImage(jpeg: Buffer, width: number): Promise<Buffer> {
  return sharp(jpeg).resize({ width, withoutEnlargement: true }).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
}

export async function understandPages(input: ChapterInput, opts: UnderstandOptions = {}): Promise<{ raw: RawChapter; usage: Usage }> {
  const first = input.pages[0]!.n, last = input.pages[input.pages.length - 1]!.n;
  const whole = first === 1 && last === input.totalPages;
  const parts: Part[] = [{
    text: `Book: ${input.bookTitle} (${[input.publisher ?? 'NCERT', input.classLevel ? `class ${input.classLevel}` : input.level].filter(Boolean).join(', ')}, ${input.subjectLabel}, written in ${input.language === 'hi' ? 'Hindi' : 'English'}). Chapter ${input.chapter}. `
      + (whole ? `These are all ${input.totalPages} pages of the chapter.` : `The chapter has ${input.totalPages} pages; these are pages ${first} to ${last}. Give the title, summary and topics for what you can see of the chapter.`),
  }];
  for (const p of input.pages) {
    parts.push({ text: `PAGE ${p.n}` });
    parts.push(imagePart(await modelImage(p.jpeg, opts.imageWidth ?? 1024)));
    if (opts.withText !== false && p.text && p.text.length > 30) parts.push({ text: `Extracted text of PAGE ${p.n}:\n${p.text.slice(0, 6000)}` });
  }
  parts.push({ text: `Describe pages ${first} to ${last}: one entry in "pages" for each of them, n from ${first} to ${last}.` });
  const r = await aiCall(() => generateJson<RawChapter>({
    model: opts.model ?? 'understand', label: 'ingest-understand', system: SYSTEM, parts, schema: chapterSchema,
    thinking: opts.thinking ?? 'low', temperature: 0.2, maxTokens: 2500 + 900 * input.pages.length,
    ...(opts.mediaResolution ? { mediaResolution: opts.mediaResolution } : {}),
  }).then((res) => {
    // a cut-off answer still parses when the repair in extractJson closes it badly: check the shape here
    const pages = res.json?.pages;
    if (!Array.isArray(pages) || !pages.length) throw new Error('bad answer: no pages in the chapter description');
    return res;
  }), { label: `understand ch${input.chapter} p${first}-${last}` });
  return { raw: r.json, usage: r.usage };
}
