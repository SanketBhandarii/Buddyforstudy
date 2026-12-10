// Cheap, calibrated checks on each figure crop through the Decisions API (decide.ts): one call per crop answers
// all five questions for about a hundredth of a cent.
//   whole   is the crop the whole figure (nothing cut off at an edge)?
//   stray   does it hold body text from around the figure?
//   figure  is it a teaching figure at all (not body text, not decoration)?
//   kind    which kind of figure (compared with the chapter pass)
//   sim     0..4: how well it would work as an interactive simulation
import sharp from 'sharp';
import type { LibFigureKind } from '@living-book/scene';
import { decide } from '../../decide.js';
import { aiCall } from './ai.js';
import { FIGURE_KINDS } from './understand.js';

export type FigureTags = { whole: number; stray: number; figure: number; kind: LibFigureKind; kindP: number; sim: number; via: string; usd: number };

const KIND_TEXT: Record<LibFigureKind, string> = {
  diagram: 'a labelled or schematic drawing of a thing, a structure or a process (ray diagrams too)',
  graph: 'a plot on axes, or a number line',
  chart: 'a bar chart, pie chart, pictograph or histogram',
  table: 'a table of rows and columns with content',
  map: 'a map',
  photo: 'a photograph',
  illustration: "an artist's drawing of a scene, people or objects",
  circuit: 'an electric circuit diagram',
  geometry: 'a geometric figure or construction',
  apparatus: 'an experimental set-up or equipment',
  flowchart: 'boxes and arrows, a concept map, a tree or a food web',
  timeline: 'a timeline',
  other: 'something else',
};

const QUESTIONS = {
  whole: {
    type: 'yesno' as const,
    ask: 'Is this picture one complete figure from a textbook page, with nothing of the figure cut off at any edge?',
    yes: 'every part of the drawing, table or photo is inside the picture, with its labels',
    no: 'part of the figure is cut off at an edge, or the picture shows only a piece of it',
  },
  stray: {
    type: 'yesno' as const,
    ask: 'Does this picture also contain body text from the page around the figure: whole or cut lines of a paragraph, a heading, or a caption line, beside, above or below the figure?',
    yes: 'there are lines or pieces of ordinary paragraph text, a heading or a caption that are not part of the figure',
    no: 'only the figure itself, with its own labels, numbers, legend and sub-figure letters',
  },
  figure: {
    type: 'yesno' as const,
    ask: 'Is this mainly a figure that teaches something (a diagram, graph, chart, table, map, photo or illustration), rather than paragraphs of body text or a decoration?',
    yes: 'a figure, table, photo or picture that the lesson is about',
    no: 'mostly paragraphs of text, a heading, an ornament, an icon or an empty box',
  },
  kind: { type: 'choice' as const, ask: 'What kind of figure is this?', options: Object.fromEntries(FIGURE_KINDS.map((k) => [k, KIND_TEXT[k]])) },
  sim: {
    type: 'score' as const,
    ask: 'How well would this figure work as an interactive simulation that a student plays with?',
    levels: [
      'nothing could sensibly move or change (a photo of a place, a portrait, a plain list)',
      'only a little: parts could be highlighted or labelled one by one',
      'some motion could explain it: a process could be animated step by step',
      'a clear quantity could be varied and the result watched, but only roughly',
      'an ideal simulation: a quantity to vary (a distance, an angle, a value, a slider) and a result that changes by a rule',
    ],
  },
};

export async function tagFigure(cropJpeg: Buffer, shows: string, label: string): Promise<FigureTags> {
  const img = await sharp(cropJpeg).resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  const r = await aiCall(() => decide([{ image: img, resolution: 'medium' }, { text: `What the figure is said to show: ${shows}` }], QUESTIONS, { label: 'ingest-tags', timeoutMs: 30_000 }), { label });
  const a = r.answers;
  return {
    whole: a.whole.yes, stray: a.stray.yes, figure: a.figure.yes,
    kind: (FIGURE_KINDS.includes(a.kind.choice as LibFigureKind) ? a.kind.choice : 'other') as LibFigureKind,
    kindP: a.kind.probabilities[a.kind.choice] ?? a.kind.confidence,
    sim: Math.round(a.sim.score * 10) / 10, via: r.via, usd: r.usd,
  };
}
