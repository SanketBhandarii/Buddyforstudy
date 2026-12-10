// Two forms of carbon side by side, at the same scale. Diamond: a block of the diamond lattice, every atom inside it
// joined to four others. Graphite: three flat sheets of hexagons, far apart, that slide over each other.
// The kit makes one mesh for each ball and rod; the block of diamond has 30 atoms and 40 bonds and each sheet 24 and 30, so
// the atoms and the bonds of the block (and of a sheet) are joined into one shape each here, with three.js and the kit's materials.
import { CylinderGeometry, Matrix4, Mesh, Quaternion, SphereGeometry, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

// true proportions: a bond is 154 pm long in diamond and 142 pm in graphite; graphite's sheets are 335 pm apart
const BG = 0.04, BD = (BG * 154) / 142, GAP = (BG * 335) / 142;
const CELL = (BD * 4) / Math.sqrt(3);  // the side of one cube of the diamond lattice
const R = 0.011, ROD = 0.0032;         // an atom and a bond
const BASE = R + 0.008;                // the height of the lowest atoms' middles
const DX = 0.124, GX = 0.118;          // diamond stands at -DX, graphite at +GX
const LOOP = 16;
const UP = new Vector3(0, 1, 0);

type Bond = [number, number];
const bondsOf = (pts: Vector3[], len: number): Bond[] => {
  const out: Bond[] = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (Math.abs(pts[i]!.distanceTo(pts[j]!) - len) < len * 0.02) out.push([i, j]);
  return out;
};

/** The atoms of a block of diamond one and a half cubes wide each way, without the loose ones at its corners and edges. */
function diamond(): { pts: Vector3[]; bonds: Bond[] } {
  let pts: Vector3[] = [];
  for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) for (let k = 0; k <= 3; k++) {
    if ((i + j + k) % 2) continue;
    pts.push(new Vector3(i / 2, j / 2, k / 2));
    if (i < 3 && j < 3 && k < 3) pts.push(new Vector3(i / 2 + 0.25, j / 2 + 0.25, k / 2 + 0.25));
  }
  for (const p of pts) p.multiplyScalar(CELL);
  const count = pts.map(() => 0);
  for (const [a, b] of bondsOf(pts, BD)) { count[a]!++; count[b]!++; }
  pts = pts.filter((_, i) => count[i]! >= 2);
  const low = Math.min(...pts.map((p) => p.y));
  for (const p of pts) p.set(p.x - 0.75 * CELL, p.y - low + BASE, p.z - 0.75 * CELL);
  return { pts, bonds: bondsOf(pts, BD) };
}

/** One sheet of graphite: seven hexagons, like a flower. It lies flat, its middle at the origin. */
function sheet(): { pts: Vector3[]; bonds: Bond[] } {
  const pts: Vector3[] = [], centres: [number, number][] = [[0, 0]];
  for (let k = 0; k < 6; k++) { const a = ((30 + 60 * k) * Math.PI) / 180; centres.push([Math.sqrt(3) * BG * Math.cos(a), Math.sqrt(3) * BG * Math.sin(a)]); }
  for (const [cx, cz] of centres) for (let k = 0; k < 6; k++) {
    const p = new Vector3(cx + BG * Math.cos((k * Math.PI) / 3), 0, cz + BG * Math.sin((k * Math.PI) / 3));
    if (!pts.some((q) => q.distanceTo(p) < BG * 0.1)) pts.push(p);
  }
  return { pts, bonds: bondsOf(pts, BG) };
}

/** All the balls as one shape, and all the rods as another. */
function lump(pts: Vector3[], bonds: Bond[], detail: number): { balls: BufferGeometry; rods: BufferGeometry } {
  const ball = new SphereGeometry(R, detail, Math.round(detail * 0.66)), rod = new CylinderGeometry(ROD, ROD, 1, 8, 1, true);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), mid = new Vector3(), d = new Vector3();
  const bs = pts.map((p) => ball.clone().translate(p.x, p.y, p.z));
  const rs = bonds.map(([i, j]) => {
    d.subVectors(pts[j]!, pts[i]!);
    const len = d.length();
    q.setFromUnitVectors(UP, d.normalize()); mid.addVectors(pts[i]!, pts[j]!).multiplyScalar(0.5);
    return rod.clone().applyMatrix4(m.compose(mid, q, s.set(1, len, 1)));
  });
  const out = { balls: mergeGeometries(bs), rods: mergeGeometries(rs) };
  for (const g of [...bs, ...rs, ball, rod]) g.dispose();
  return out;
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.25));
  const own: BufferGeometry[] = [];
  const part = (g: BufferGeometry, m: Material, shadow = true) => { const x = new Mesh(g, m); x.castShadow = shadow; return x; };
  const carbon = kit.mat('dark', { rough: 0.45 }), bond = kit.mat('metal', { rough: 0.6 }), hot = kit.mat('orange', { glow: 0.5 });
  const ghost = kit.mat('dark', { opacity: 0.3, rough: 0.6 }), ghostBond = kit.mat('metal', { opacity: 0.4, rough: 0.6 });

  // ---------------------------------------------------------------------------------------------------- diamond
  const dTurn = kit.group(); dTurn.position.x = -DX;
  root.add(dTurn);
  const D = diamond();
  const dGeo = lump(D.pts, D.bonds, 18), dLow = lump(D.pts, D.bonds, 10);
  own.push(dGeo.balls, dGeo.rods, dLow.balls, dLow.rods);
  const solid = kit.group(part(dGeo.balls, carbon), part(dGeo.rods, bond, false));
  const faint = kit.group(part(dLow.balls, ghost, false), part(dLow.rods, ghostBond, false)); faint.visible = false;
  dTurn.add(solid, faint);
  const dTop = Math.max(...D.pts.map((p) => p.y));

  // one atom in the middle of the block and the four it is joined to
  const degree = D.pts.map(() => 0);
  for (const [a, b] of D.bonds) { degree[a]!++; degree[b]!++; }
  const middle = new Vector3(0, BASE + 0.75 * CELL, 0);
  let mid = 0;
  D.pts.forEach((p, i) => { if (degree[i] === 4 && p.distanceTo(middle) < D.pts[mid]!.distanceTo(middle) - 1e-6) mid = i; });
  const four = kit.group(); four.visible = false;
  const midBall = kit.ball(R * 1.3, carbon, 20); midBall.position.copy(D.pts[mid]!);
  four.add(midBall);
  const near4 = D.bonds.filter(([a, b]) => a === mid || b === mid).map(([a, b]) => {
    const at = D.pts[a === mid ? b : a]!, ball = kit.ball(R * 1.12, carbon, 18), rod = kit.rod(D.pts[mid]!, at, 0.006, hot);
    rod.castShadow = false; four.add(ball, rod);
    return { ball, at };
  });
  dTurn.add(four);

  // a push from above: diamond does not give way
  const press = kit.arrow(kit.v(0, dTop + 0.09, 0), kit.v(0, dTop + 0.02, 0), 'teal', 0.0048); press.visible = false;
  dTurn.add(press);

  // --------------------------------------------------------------------------------------------------- graphite
  const gTurn = kit.group(); gTurn.position.x = GX;
  root.add(gTurn);
  const S = sheet();
  const sGeo = lump(S.pts, S.bonds, 14);
  own.push(sGeo.balls, sGeo.rods);
  const reach = Math.max(...S.pts.map((p) => Math.abs(p.x)));
  const dotMat = kit.mat('yellow', { glow: 0.6, rough: 0.5 });
  const sheets = [0, 1, 2].map((k) => {
    const g = kit.group(part(sGeo.balls, carbon), part(sGeo.rods, bond, false));
    // the middle sheet is shifted by one bond: half of its atoms lie over the middles of the hexagons below
    const home = (k === 1 ? 0.5 : -0.5) * BG;
    g.position.set(home, BASE + k * GAP, 0);
    // electrons that are free to move along the sheet: beads that cross it, just above the atoms
    const flows = [-1, 1].map((side) => {
      const path = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((u, i) => kit.v(u * (reach + 0.004), R + 0.006, side * BG * (0.87 + (i % 2 ? 0.28 : -0.28))));
      const f = kit.flow(path, 5, 0.0052, dotMat, false); f.mesh.visible = false;
      g.add(f.mesh);
      return f;
    });
    gTurn.add(g);
    return { g, home, flows };
  });
  const topY = BASE + 2 * GAP;

  // one atom of the top sheet and the three it is joined to
  const sDegree = S.pts.map(() => 0);
  for (const [a, b] of S.bonds) { sDegree[a]!++; sDegree[b]!++; }
  let mid3 = S.pts.findIndex((p, i) => sDegree[i] === 3 && p.z > 0 && p.x > 0);
  if (mid3 < 0) mid3 = 0;
  const three = kit.group(); three.visible = false;
  const midBall3 = kit.ball(R * 1.3, carbon, 20); midBall3.position.copy(S.pts[mid3]!);
  three.add(midBall3);
  const near3 = S.bonds.filter(([a, b]) => a === mid3 || b === mid3).map(([a, b]) => {
    const at = S.pts[a === mid3 ? b : a]!, ball = kit.ball(R * 1.12, carbon, 18), rod = kit.rod(S.pts[mid3]!, at, 0.006, hot);
    rod.castShadow = false; three.add(ball, rod);
    return { ball, at };
  });
  sheets[2]!.g.add(three);

  // a push along the top sheet: it slides
  const shove = kit.arrow(kit.v(0.05, topY + 0.03, 0), kit.v(-0.05, topY + 0.03, 0), 'teal', 0.0048); shove.visible = false;
  gTurn.add(shove);

  // ------------------------------------------------------------------------------------------------------ words
  const dName = kit.label('diamond', { height: 0.017 }); dName.position.set(-DX, dTop + 0.05, 0);
  const gName = kit.label('graphite', { height: 0.017 }); gName.position.set(GX, topY + 0.066, 0);
  const dNote = kit.label('each atom: 4 bonds', { height: 0.014, bg: 'yellow' }); dNote.position.set(-DX, 0.022, 0.135);
  const gNote = kit.label('each atom: 3 bonds', { height: 0.014, bg: 'yellow' }); gNote.position.set(GX, 0.022, 0.135);
  root.add(dName, gName, dNote, gNote);

  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let shownStep = -2, stepT = 0, lift = 0;
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? -1 : step; // the file for Apple's viewer: both whole, the sheets sliding, the electrons moving
      if (s !== shownStep) {
        shownStep = s; stepT = 0;
        dNote.set(s === 1 ? 'a rigid network' : 'each atom: 4 bonds');
        gNote.set(s === 3 ? 'the sheets slide' : s === 4 ? 'electrons move freely' : 'each atom: 3 bonds');
      }
      stepT += dt;
      const turn = (t / LOOP) * TAU, beat = 0.5 + 0.5 * Math.sin(t * 3.2);
      dTurn.rotation.y = turn; gTurn.rotation.y = 0.5 * Math.sin(turn); // graphite only swings: its sheets slide across the view

      // diamond
      solid.visible = s !== 0; faint.visible = four.visible = s === 0;
      if (s === 0) for (const n of near4) { n.ball.position.copy(n.at); n.ball.scale.setScalar(1 + 0.14 * beat); }
      press.visible = s === 1;
      if (s === 1) {
        // the arrow comes down on the block again and again; the block stays as it is
        const hit = Math.abs(Math.cos(stepT * 2.6)), tip = dTop + R + 0.004 + 0.03 * hit;
        press.set(a.set(0, tip + 0.05, 0), b.set(0, tip, 0));
      }
      lift = exporting ? 0 : Math.min(1, Math.max(0, lift + (s === 1 ? dt : -dt) / 0.4)); // the name makes room for the arrow
      dName.position.y = dTop + 0.05 + 0.068 * smooth(0, 1, lift);

      // graphite: the sheets drift a little all the time; in the "slippery" step a push slides the top one far
      const k3 = stepT % 5, push = s === 3 ? -0.075 * (smooth(0.5, 1.9, k3) - smooth(3.3, 4.4, k3)) : 0;
      for (let k = 0; k < 3; k++) {
        const sh = sheets[k]!, drift = 0.012 * Math.sin((t / 8) * TAU + k * 2.2);
        sh.g.position.x = sh.home + (s === 3 && k < 2 ? drift * 0.25 : drift) * (s === 3 && k === 2 ? 0 : 1) + (k === 2 ? push : 0);
        const flowing = s === 4 || s === -1;
        for (let f = 0; f < 2; f++) { const fl = sh.flows[f]!; fl.mesh.visible = flowing; if (flowing) fl.set((t / 4 + f * 0.37 + k * 0.21) % 1); }
      }
      three.visible = s === 2;
      if (s === 2) for (const n of near3) { n.ball.position.copy(n.at); n.ball.scale.setScalar(1 + 0.14 * beat); }
      shove.visible = s === 3;
      if (s === 3) {
        const x = sheets[2]!.g.position.x; // the arrow rides on the sheet it pushes
        shove.set(a.set(x + 0.055, topY + 0.03, 0), c.set(x - 0.045, topY + 0.03, 0));
      }

      dNote.visible = s === 0 || s === 1;
      gNote.visible = s === 2 || s === 3 || s === 4;
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
