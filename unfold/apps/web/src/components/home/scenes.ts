// The light homepage's small scenes (phones): a real printed page on the desk, the drawn phone held over its figure,
// and inside the phone's screen a recording of the page's real lesson, cut to exactly the part of the page the screen
// covers. Everything is in the page's own units, so the recording lines up with the paper under it at any width.
// scripts/home-clips/record-phone.mjs reads these same boxes when it records the clips (from our own renderer).
//
// No three.js, no PixiJS and no lesson code here: this file is only numbers.

export type Box = readonly [number, number, number, number];

/** The phone's screen is twice as tall as it is wide; every clip is 360 x 720. */
export const SCREEN_ASPECT = 0.5;
export const CLIP_W = 360, CLIP_H = 720;

/** Where the phone's screen lies on a page so that it covers the figure (a little wider than it), never taller than
 *  most of the page, and inside the page. */
export function screenFor(figure: Box, w: number, h: number): Box {
  const fw = figure[2] - figure[0];
  let sw = Math.round(fw * 1.12), sh = sw / SCREEN_ASPECT;
  if (sh > h * 0.86) { sh = h * 0.86; sw = sh * SCREEN_ASPECT; }
  sw = Math.round(sw / 2) * 2; sh = sw / SCREEN_ASPECT;
  const cx = (figure[0] + figure[2]) / 2, cy = (figure[1] + figure[3]) / 2;
  const x0 = Math.round(Math.min(w - sw, Math.max(0, cx - sw / 2)));
  const y0 = Math.round(Math.min(h - sh, Math.max(0, cy - sh / 2)));
  return [x0, y0, x0 + sw, y0 + sh];
}

export type ScenePage = {
  name: string;
  lesson: string;
  /** the printed page: a phone-sized copy and a larger one (the same pixels as the lesson's page.jpg) */
  image: string; image2x: string;
  w: number; h: number;
  figure: Box;
  tag: string;
  about: string;
};

const page = (name: string, lesson: string, w: number, h: number, figure: Box, tag: string, about: string): ScenePage => ({
  name, lesson, w, h, figure, tag, about, image: `/home/pages/${name}-640.webp`, image2x: `/home/pages/${name}-1000.webp`,
});

export const OHM_PAGE: ScenePage = {
  ...page('ohm', '3a05e32b-86b0-4c1b-8de3-23ff38a7aa1c', 1000, 1363, [513, 587, 903, 836], 'Science, class 10, page 175',
    "Section 11.4, Ohm's law: a circuit of cells, a key, an ammeter, a voltmeter and a wire XY, and a table of readings."),
  // (the first page is the one index.html asks for at once)
  image2x: '/home/ohm-page-1000.webp',
};

export const SCENE_PAGES: Record<'physics' | 'timezones' | 'eclipse' | 'parabola', ScenePage> = {
  physics: page('physics', '5136aac3-6822-4eae-9cf9-5bf970541dc9', 1000, 1294, [235, 97, 775, 433], 'Physics, an open college book, page 178',
    'Projectiles: a ball flies along its curve, and its height, time and range are counted as it goes.'),
  timezones: page('timezones', 'a3e22b0d-815a-4112-bbff-44a4fb266400', 1000, 1319, [138, 508, 862, 1082], 'Social science, class 6, page 20',
    'Time zones: the sun moves across the map of longitudes, and the clock changes one hour for every 15 degrees.'),
  eclipse: page('eclipse', '954284b0-52a2-425d-9e0d-453b4a51b2a1', 1000, 1322, [114, 139, 735, 427], 'Science, class 7, page 181',
    'A solar eclipse: the Moon moves between the Sun and the Earth, and its shadow travels across the Earth.'),
  parabola: page('parabola', 'e54b9d55-4668-4591-8bb9-223c7ede4657', 1000, 1462, [412, 399, 903, 1104], 'Mathematics, class 10, page 13',
    'A parabola: each pair from the table becomes a point, and a dot runs along the curve to where it crosses the x-axis.'),
};

/** The clips the light homepage plays, and what each one is a recording of. `steps`: the lesson's step at each moment
 *  (one step every `stepSeconds`); `asked`: the visitor's question answered by the tutor's tool (four cells). */
export type ClipSpec = { name: string; page: ScenePage; step: number; steps?: number; stepSeconds?: number; asked?: boolean; seconds: number };
export const STEP_SECONDS = 2.6;
export const CLIPS: ClipSpec[] = [
  { name: 'ohm-hero', page: OHM_PAGE, step: 0, seconds: 6 },
  { name: 'ohm-steps', page: OHM_PAGE, step: 0, steps: 5, stepSeconds: STEP_SECONDS, seconds: 5 * STEP_SECONDS },
  { name: 'ohm-ask', page: OHM_PAGE, step: 3, asked: true, seconds: 7 },
  { name: 'physics', page: SCENE_PAGES.physics, step: 0, seconds: 8.7 },
  { name: 'timezones', page: SCENE_PAGES.timezones, step: 0, seconds: 7.2 },
  { name: 'eclipse', page: SCENE_PAGES.eclipse, step: 0, seconds: 9 },
  { name: 'parabola', page: SCENE_PAGES.parabola, step: 0, seconds: 8.2 },
];
export const clipSrc = (name: string) => `/home/phone/${name}.mp4`;
/** the 3D circuit, one slow turn on the desk (recorded from desk3d with the real model) */
export const DESK_TURN = { name: 'circuit-turn', seconds: 10, poster: '/home/phone/circuit-turn.webp' };
/** the other desk models, as small copies of their stored pictures (/models/<id>.jpg) */
export const modelPicture = (id: string) => `/home/phone/model-${id}.webp`;
