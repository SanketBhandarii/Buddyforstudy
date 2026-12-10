// "On your desk": a 3D model of an idea from a textbook that stands on a real surface (a desk, the floor) and moves.
// This file describes a model. No three.js here, so the gallery and the links to a model stay small.

/** One step of the short lesson that goes with a model: a title, and one or two sentences that are shown and can be
 *  read aloud. Keep `say` under about 160 characters, in plain words. */
export type DeskStep = { id: string; title: string; say: string };

/** A value the reader can change with a slider. */
export type DeskControl = { id: string; label: string; min: number; max: number; step: number; init: number; unit?: string };

export type DeskSubject = 'Physics' | 'Chemistry' | 'Biology' | 'Geography' | 'Mathematics' | 'Astronomy';

export type DeskMeta = {
  id: string;
  title: string;
  subject: DeskSubject;
  /** who it is for, as the books say it: "Class 10" */
  level: string;
  /** one sentence: what the reader will see */
  blurb: string;
  /** where the idea is printed in the library, when it is (a link back to the book) */
  source?: { book: string; where: string; url?: string; figureId?: string };
  /** Words or short phrases (lower case, English and Hindi) that name this idea and nothing else: "ohm's law",
   *  "phases of the moon", "चंद्रमा की कलाएँ". A diagram, a search or a scanned page whose words hold one of them is
   *  about the same idea, and is offered this model. Whole words are matched, in order. No general words ("circuit",
   *  "light", "cell" alone): a wrong offer is worse than none. */
  match?: string[];
  /** metres: how wide the model is on the desk at its own size */
  size: number;
  steps: DeskStep[];
  controls?: DeskControl[];
  /** the step shown in the model's stored picture (the gallery card): the most telling one; the first when left out */
  posterStep?: number;
  /** the motion repeats after this many seconds (the file for Apple's AR viewer holds one such loop) */
  loopSeconds: number;
};

/** What a model is told on every frame. */
export type DeskState = {
  /** seconds since the model started; it stops while the reader has paused */
  t: number;
  /** seconds since the last frame (0 while paused) */
  dt: number;
  /** which step of the lesson is shown, from 0 */
  step: number;
  /** the sliders' values, by control id */
  values: Record<string, number>;
  /** true while the file for Apple's AR viewer is being written: no sliders there, keep to the loop */
  exporting: boolean;
};

/** A built model: `root` has its base on y = 0 (the desk), is centred on the origin and is `size` metres wide.
 *  +y is up. The reader first sees it from +z, a little from above. */
export type DeskModel = {
  root: import('three').Object3D;
  update(state: DeskState): void;
  dispose?(): void;
};
