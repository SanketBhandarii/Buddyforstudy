// A double cone (two cones tip to tip) and a flat sheet that cuts it. The sheet tilts about a level line; the edge of
// the cut is a circle (sheet straight across), an ellipse, a parabola (sheet parallel to the cone's side) or a
// hyperbola (sheet cuts both cones). The cut is drawn as a bright tube.
// The kit has no open cone and no tube whose shape can change, so both are made here with three.js and kit materials:
// the tube's points are worked out again on every frame and written into the same store (nothing new is made).
// The file for Apple's viewer cannot keep a shape that changes: there the four curves are made once, and each shows
// while the sheet rests at its angle.
import { BufferAttribute, BufferGeometry, ConeGeometry, Mesh, type Material } from 'three';
import { TAU, clamp, lerp, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const ALPHA = Math.PI / 6;            // half the angle at the tip of the cone: 30°, so the parabola comes at a tilt of exactly 60°
const TAN = Math.tan(ALPHA);
const HC = 0.14, RC = HC * TAN;       // the height and the base radius of each cone
const YC = HC + 0.004;                // the height of the tip, where the two cones meet
const DIST = 0.06, FRONT = 0.025;     // the sheet turns about a level line this far above the tip and this far in front of the axis
const N = 96, M = 6, TUBE = 0.0032;   // the tube: rings along the curve, corners of a ring, radius
const HOLD = [0, 30, 60, 90];         // circle, ellipse, parabola, hyperbola
const LOOP = 16;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** The tilt of the sheet through one loop: it rests at the four angles, moves between them, and comes back. */
function tour(c: number): { tilt: number; at: number } {
  if (c < 2.4) return { tilt: 0, at: 0 };
  if (c < 3.6) return { tilt: lerp(0, 30, smooth(2.4, 3.6, c)), at: -1 };
  if (c < 6) return { tilt: 30, at: 1 };
  if (c < 7.2) return { tilt: lerp(30, 60, smooth(6, 7.2, c)), at: -1 };
  if (c < 9.6) return { tilt: 60, at: 2 };
  if (c < 10.8) return { tilt: lerp(60, 90, smooth(9.6, 10.8, c)), at: -1 };
  if (c < 13.2) return { tilt: 90, at: 3 };
  return { tilt: lerp(90, 0, smooth(13.2, 16, c)), at: -1 };
}

function tubeGeometry(): BufferGeometry {
  const g = new BufferGeometry(), index: number[] = [];
  g.setAttribute('position', new BufferAttribute(new Float32Array((N + 1) * M * 3), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array((N + 1) * M * 3), 3));
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + ((j + 1) % M), c = a + M, d = b + M; index.push(a, b, c, b, d, c); }
  g.setIndex(index);
  return g;
}

const pts = new Float32Array((N + 1) * 3);
/** Write the curve along the cone's lines from angle `from` to `to` into a tube. `reach` is the distance of the sheet
 *  from the tip; `cs`, `sn` are the cosine and sine of its tilt. */
function writeTube(g: BufferGeometry, from: number, to: number, closed: boolean, reach: number, cs: number, sn: number) {
  for (let i = 0; i <= N; i++) {
    const phi = lerp(from, to, i / N), s = reach / (cs + TAN * sn * Math.sin(phi)); // how far up the cone's line the sheet meets it
    pts[i * 3] = s * TAN * Math.cos(phi); pts[i * 3 + 1] = s; pts[i * 3 + 2] = s * TAN * Math.sin(phi);
  }
  const pos = g.getAttribute('position') as BufferAttribute, nor = g.getAttribute('normal') as BufferAttribute;
  const P = pos.array as Float32Array, Q = nor.array as Float32Array;
  for (let i = 0; i <= N; i++) {
    const a = closed ? (i + N - 1) % N : Math.max(0, i - 1), b = closed ? (i + 1) % N : Math.min(N, i + 1);
    const tx = pts[b * 3]! - pts[a * 3]!, ty = pts[b * 3 + 1]! - pts[a * 3 + 1]!, tz = pts[b * 3 + 2]! - pts[a * 3 + 2]!;
    // the curve lies in the sheet, so the sheet's own "up" (0, cs, sn) and (the curve's direction × up) span each ring
    let bx = ty * sn - tz * cs, by = -tx * sn, bz = tx * cs;
    const len = Math.hypot(bx, by, bz) || 1; bx /= len; by /= len; bz /= len;
    for (let j = 0; j < M; j++) {
      const w = (j / M) * TAU, ca = Math.cos(w), sa = Math.sin(w), o = (i * M + j) * 3;
      const nx = sa * bx, ny = ca * cs + sa * by, nz = ca * sn + sa * bz;
      Q[o] = nx; Q[o + 1] = ny; Q[o + 2] = nz;
      P[o] = pts[i * 3]! + TUBE * nx; P[o + 1] = pts[i * 3 + 1]! + TUBE * ny; P[o + 2] = pts[i * 3 + 2]! + TUBE * nz;
    }
  }
  pos.needsUpdate = true; nor.needsUpdate = true;
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.14));
  const own: BufferGeometry[] = [];
  const part = (g: BufferGeometry, m: Material) => { own.push(g); const x = new Mesh(g, m); x.castShadow = false; x.frustumCulled = false; return x; };

  // the two cones, see-through, with a rim each and the axis through both
  const glass = kit.mat('sky', { opacity: 0.3, rough: 0.25, both: true }), edge = kit.mat('blue', { rough: 0.5 });
  const lower = part(new ConeGeometry(RC, HC, 56, 1, true), glass); lower.position.y = YC - HC / 2;
  const upper = part(new ConeGeometry(RC, HC, 56, 1, true), glass); upper.rotation.x = Math.PI; upper.position.y = YC + HC / 2;
  const rimLow = kit.ring(RC, 0.0018, edge, 80); rimLow.position.y = YC - HC + 0.001; rimLow.castShadow = false;
  const rimTop = kit.ring(RC, 0.0018, edge, 80); rimTop.position.y = YC + HC; rimTop.castShadow = false; // its shadow would lie on the desk like a second curve
  const axis = kit.cyl(0.0012, 2 * HC + 0.03, kit.mat('ink'), 8); axis.position.y = YC + 0.012; axis.castShadow = false;
  root.add(lower, upper, rimLow, rimTop, axis);
  // the line on the cone that the sheet is parallel to when the cut is a parabola
  const side = kit.rod(kit.v(0, YC + HC, -RC), kit.v(0, YC - HC, RC), 0.0024, kit.mat('teal', { glow: 0.3 })); side.castShadow = false; side.visible = false;
  root.add(side);

  // the sheet
  const sheet = kit.box(1, 0.0016, 1, kit.mat('yellow', { opacity: 0.42, rough: 0.5 })); sheet.castShadow = false;
  root.add(sheet);

  // the cut: one curve on the upper cone, and for a hyperbola a second one on the lower cone. One pair that changes
  // shape while the model runs; four fixed pairs for the file
  const curveMat = kit.mat('red', { glow: 0.65, rough: 0.5 });
  const pairs = (kit.exporting ? HOLD : [0]).map(() => {
    const g = kit.group(); g.position.y = YC;
    const up = part(tubeGeometry(), curveMat), down = part(tubeGeometry(), curveMat);
    g.add(up, down); root.add(g);
    return { g, up, down };
  });

  let clipped = false; // an ellipse too long for this cone: it closes above the rim
  const pose = (tilt: number, slide: number, pair: (typeof pairs)[number] | null) => {
    const th = rad(tilt), cs = Math.cos(th), sn = Math.sin(th);
    const reach = (DIST * cs + FRONT * sn) * slide; // the distance of the sheet from the tip
    if (pair) {
      // upper cone: the part of the curve below the rim
      const m1 = sn < 1e-6 ? -2 : (reach / HC - cs) / (TAN * sn);
      clipped = m1 > -1;
      pair.up.visible = m1 < 1;
      if (m1 <= -1) writeTube(pair.up.geometry, -Math.PI / 2, 1.5 * Math.PI, true, reach, cs, sn);
      else if (m1 < 1) { const a = Math.asin(m1) + 1e-4; writeTube(pair.up.geometry, a, Math.PI - a, false, reach, cs, sn); }
      // lower cone: only when the sheet reaches it above the desk
      const m2 = sn < 1e-6 ? -2 : -(reach / HC + cs) / (TAN * sn);
      pair.down.visible = m2 > -1;
      if (pair.down.visible) { const a = Math.asin(Math.max(-1, m2)) - 1e-4; writeTube(pair.down.geometry, Math.PI - a, TAU + a, false, reach, cs, sn); }
    }
    // the sheet: the piece of the plane that lies inside the box round the cones
    const oy = YC + reach * cs, oz = reach * sn, R = RC + 0.014, lowY = 0.006, highY = YC + HC + 0.008;
    let from = -1e9, to = 1e9;
    if (cs > 1e-6) { from = Math.max(from, (-R - oz) / cs); to = Math.min(to, (R - oz) / cs); }
    if (sn > 1e-6) { from = Math.max(from, (oy - highY) / sn); to = Math.min(to, (oy - lowY) / sn); }
    const mid = (from + to) / 2;
    sheet.scale.set(2 * R, 1, Math.max(0.001, to - from));
    sheet.position.set(0, oy - mid * sn, oz + mid * cs);
    sheet.rotation.x = th;
  };
  if (kit.exporting) pairs.forEach((p, i) => pose(HOLD[i]!, 1, p));

  // words
  const top = YC + HC;
  const names = ['circle', 'ellipse', 'parabola', 'hyperbola'].map((text) => { const l = kit.label(text, { height: 0.018 }); l.position.set(0, top + 0.062, 0); l.visible = false; root.add(l); return l; });
  const far = kit.label('it closes above this cone', { height: 0.0105 }); far.position.set(0, top + 0.032, 0); far.visible = false;
  const note = kit.label('straight across the cone', { height: 0.0125, bg: 'yellow' }); note.position.set(0, 0.02, RC + 0.04); note.visible = false;
  root.add(far, note);
  const NOTES = ['', 'straight across the cone', 'at a slant', 'parallel to the side', 'it cuts both cones'];
  const SLIDE = [0, 0.42, 0, 0.3, 0.4];

  let shownStep = -1, stepT = 0, tilt = 0, manual = false, lastSlider = -1;
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      let kind: number;
      if (exporting) {
        const now = tour(t % LOOP);
        pose(now.tilt, 1, null);
        pairs.forEach((p, i) => { p.g.visible = now.at === i; });
        kind = now.at;
        side.visible = false; note.visible = false; far.visible = false;
      } else {
        const slider = clamp(values.tilt ?? 30, 0, 90);
        if (step !== shownStep) { shownStep = step; stepT = 0; manual = false; if (NOTES[step]) note.set(NOTES[step]!); }
        if (slider !== lastSlider) { if (lastSlider >= 0) manual = true; lastSlider = slider; } // the reader's own tilt, until the next step
        stepT += dt;
        // where the sheet should be: the reader's tilt, the tour of all four, or this step's own curve (rocking a little)
        const want = manual ? slider : step === 0 ? tour(stepT % LOOP).tilt : step === 2 ? 30 + 7 * Math.sin((stepT / 5) * TAU) : HOLD[step - 1]!;
        tilt += clamp(want - tilt, -dt * 80, dt * 80);
        const there = Math.abs(want - tilt) < 0.01;
        if (there) tilt = want;
        // the sheet also slides along the cone: the curve grows and shrinks but keeps its kind
        const slide = manual || !there ? 1 : 1 + (SLIDE[step] ?? 0) * Math.sin((stepT / 5) * TAU);
        pose(tilt, slide, pairs[0]!);
        kind = tilt < 0.5 ? 0 : tilt < 59.5 ? 1 : tilt <= 60.5 ? 2 : 3;
        side.visible = step === 3 && !manual;
        note.visible = step >= 1 && !manual;
        far.visible = kind === 1 && clipped;
      }
      for (let i = 0; i < names.length; i++) names[i]!.visible = kind === i;
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
