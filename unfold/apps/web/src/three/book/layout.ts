// How a book is described, and where each of its faces lives on its one picture (its "skin"): the front cover, the
// spine, the page edges and a few flat colours share one small canvas, so a book on a shelf is one draw call.
// No three.js in this file.

/** Everything needed to draw a book. Nothing here knows about the library: any screen can make one. */
export type BookLook = {
  /** the same id always gives the same small irregularities */
  id: string;
  title: string;
  /** a shorter title for the spine */
  spineTitle?: string;
  /** small line above the title on a cover we draw ('RD Sharma') */
  series?: string;
  /** small letters at the foot of the spine ('NCERT') */
  imprint?: string;
  /** a round mark on the spine and on a cover we draw: the class ('10'), with a word above it ('Class') */
  badge?: string;
  badgeLabel?: string;
  /** small line at the foot of a cover we draw ('Mathematics') */
  subjectLabel?: string;
  /** the paper and pattern of a cover we draw and of its spine */
  pattern?: BookPattern;
  /** one of the app's line icons (a path on a 24-unit grid) */
  glyph?: string;
  /** colours taken from the real cover; without them the pattern's own colours are used */
  colors?: { main: string; dark: string; light: string };
  /** 'ready': wears its real cover (or a drawn one when it has none). 'soon': a pencilled ghost of a book that is
   *  not here yet. */
  state: 'ready' | 'soon';
  /** words on the mark of a ghost ('Coming soon') */
  stateLabel?: string;
};
export type BookPattern = 'bands' | 'bubbles' | 'grid' | 'stripes' | 'dots' | 'waves' | 'leaf';

/** A book's size in metres: width (spine to fore-edge), height, thickness. */
export type BookSize = { w: number; h: number; t: number };

/** The skin, in units (a canvas is these numbers times a scale). Regions keep a gap so they do not bleed into each
 *  other when the picture is drawn small. */
export const SKIN = {
  W: 272, H: 256,
  front: { x: 2, y: 2, w: 188, h: 252 },
  spine: { x: 196, y: 2, w: 44, h: 252 },
  edge: { x: 246, y: 2, w: 22, h: 60 },    // page edges: stripes across the thickness
  board: { x: 246, y: 68, w: 22, h: 22 },  // the cut edge of the cover boards
  back: { x: 246, y: 96, w: 22, h: 22 },   // the back cover
} as const;
export type SkinRegion = keyof Omit<typeof SKIN, 'W' | 'H'>;

/** Texture coordinates [u0, v0, u1, v1] of a region (v runs up, the canvas runs down). `inset` in units keeps
 *  samples away from the region's border. */
export function skinUv(region: SkinRegion, inset = 0.75): [number, number, number, number] {
  const r = SKIN[region];
  return [(r.x + inset) / SKIN.W, 1 - (r.y + r.h - inset) / SKIN.H, (r.x + r.w - inset) / SKIN.W, 1 - (r.y + inset) / SKIN.H];
}

/** The inside of an open book has its own picture: the inside of the cover on the left, a page on the right. */
export const INSIDE = {
  W: 512, H: 344,
  endpaper: { x: 2, y: 2, w: 252, h: 340 },
  page: { x: 258, y: 2, w: 252, h: 340 },
} as const;
export function insideUv(region: 'endpaper' | 'page', inset = 1): [number, number, number, number] {
  const r = INSIDE[region];
  return [(r.x + inset) / INSIDE.W, 1 - (r.y + r.h - inset) / INSIDE.H, (r.x + r.w - inset) / INSIDE.W, 1 - (r.y + inset) / INSIDE.H];
}

/** Thickness of a cover board, and how far the boards stand out beyond the pages (metres). */
export const BOARD = 0.0032, OVERHANG = 0.004;
