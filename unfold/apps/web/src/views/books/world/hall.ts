// The hall, measured. The library is one round room: its walls are the sides of a many-sided ring, and against each
// wall stands a bookcase (a class of a wing) or hangs the banner of a wing. This file turns the floor plan (plan.ts)
// into metres and angles; nothing here draws.
import { caseInnerWidth, colsFor, packShelves, type Place, type Row, type Wing } from '../plan';

/** The parts of a bookcase, in metres. */
/** A reader who has not chosen a bookcase arrives at the first bookcase. */
export const HALL_FIRST = 0;
/** The bookcase a reader arrives at: theirs, or HALL_FIRST in shelf order (every place of every wing has one). */
export const arrivalCaseOf = <T,>(places: T[], mine: T | null | undefined): T | undefined => mine ?? places[Math.min(places.length - 1, HALL_FIRST)];

export const DIM = {
  side: 0.025,     // a side panel
  board: 0.024,    // a shelf
  pitch: 0.334,    // from one shelf to the next
  plinth: 0.09,    // the foot
  crown: 0.045,    // the top board
  depth: 0.15,     // front to back: a shallow case, the books stand face out
  back: 0.01,      // the back panel
  lean: 0.115,     // how far back a book leans (radians)
  signH: 0.115, signGap: 0.06,
} as const;

export type CasePlan = {
  place: Place; wing: Wing;
  cols: number;
  inner: number; outer: number;      // width between the sides, and with them
  rows: Row[];
  height: number;                    // floor to the top of the crown
  /** the height of the board each row stands on (row 0 is the top row) */
  standY: number[];
};
export type Segment = {
  index: number;
  kind: 'case' | 'banner' | 'wall';
  wing: Wing | null;
  cas: CasePlan | null;
  width: number;
  /** the direction of the middle of this wall as an angle round the room, and half of the angle it takes */
  angle: number; half: number;
};
export type HallPlan = { segments: Segment[]; cases: Segment[]; R: number; wallH: number; maxCaseW: number; maxCaseH: number };

export function planCase(place: Place, wing: Wing, maxCols: number): CasePlan {
  const minCols = place.books.length === 2 ? 1 : place.books.length <= 4 ? 2 : 3;
  const cols = colsFor(place.groups, maxCols, minCols);
  const inner = caseInnerWidth(cols);
  const rows = packShelves(place.groups, inner);
  const n = rows.length;
  const standY = rows.map((_, r) => DIM.plinth + (n - 1 - r) * DIM.pitch + DIM.board);
  return { place, wing, cols, inner, outer: inner + 2 * DIM.side, rows, height: DIM.plinth + n * DIM.pitch + DIM.board + DIM.crown, standY };
}

/** Lay the walls round the room. Each wall touches the same circle (radius R) at its middle, so every bookcase is
 *  the same distance from the centre whatever its width. `minR`: the room is never smaller than this (the reader
 *  stands inside it); plain walls are added between the wings until it is. */
export function planHall(wings: Wing[], maxCols: number, opts: { gap: number; bannerW: number; minR: number }): HallPlan {
  type Draft = Pick<Segment, 'kind' | 'wing' | 'cas' | 'width'>;
  const drafts: Draft[] = [];
  for (const wing of wings) {
    drafts.push({ kind: 'banner', wing, cas: null, width: opts.bannerW });
    for (const place of wing.places) { const cas = planCase(place, wing, maxCols); drafts.push({ kind: 'case', wing, cas, width: cas.outer + opts.gap }); }
  }
  const solve = (list: Draft[]) => {
    // the angles of all walls add up to a full turn: find the radius where they do
    let lo = 0.2, hi = 400;
    for (let i = 0; i < 60; i++) {
      const R = (lo + hi) / 2;
      const total = list.reduce((a, s) => a + 2 * Math.atan(s.width / (2 * R)), 0);
      if (total > Math.PI * 2) lo = R; else hi = R;
    }
    return (lo + hi) / 2;
  };
  let R = solve(drafts);
  // too small a room: a stretch of plain wall after each wing, as often as needed
  for (let guard = 0; R < opts.minR && guard < 40; guard++) {
    let at = 0;
    for (const wing of wings) { at += 1 + wing.places.length; drafts.splice(at, 0, { kind: 'wall', wing: null, cas: null, width: opts.bannerW }); at++; }
    R = solve(drafts);
  }
  // class 1 of the first wing faces angle 0; the walls go round clockwise as seen from above
  const segments: Segment[] = [];
  let a = 0;
  drafts.forEach((d, index) => {
    const half = Math.atan(d.width / (2 * R));
    a += half;
    segments.push({ ...d, index, angle: a, half });
    a += half;
  });
  const first = segments.find((s) => s.kind === 'case');
  const shift = first ? first.angle : 0;
  for (const s of segments) s.angle -= shift;
  const cases = segments.filter((s) => s.kind === 'case');
  const maxCaseW = Math.max(0.6, ...cases.map((s) => s.cas!.outer)), maxCaseH = Math.max(0.8, ...cases.map((s) => s.cas!.height));
  return { segments, cases, R, wallH: Math.max(2.3, maxCaseH + 0.85), maxCaseW, maxCaseH };
}

/** The point on the floor `dist` in front of the middle of a wall at `angle` (dist 0 is at the wall). */
export const onFloor = (R: number, angle: number, dist: number): [number, number] => [Math.sin(angle) * (R - dist), -Math.cos(angle) * (R - dist)];
/** The smallest turn from angle `a` to angle `b`. */
export function turn(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
/** The bookcase whose wall is nearest to an angle. */
export function nearestCase(hall: HallPlan, angle: number): Segment | undefined {
  let best: Segment | undefined, gap = Infinity;
  for (const s of hall.cases) { const g = Math.abs(turn(angle, s.angle)); if (g < gap) { gap = g; best = s; } }
  return best;
}
