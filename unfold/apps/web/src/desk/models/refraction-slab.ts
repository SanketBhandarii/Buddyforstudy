// Refraction through a rectangular glass slab (NCERT Science 10, Figure 9.10). The slab lies on a sheet of paper on
// a sloping drawing board, as in the book's activity, so the reader looks down on the path of the ray.
// Everything is set out on the board: x to the right, y up the slope, z out of the paper. The ray comes from the
// upper left, meets the slab's upper face at O, bends towards the normal (sin i = N sin r, N = 1.5), crosses the
// glass, bends away from the normal at the lower face and leaves at the angle it came in at: parallel to its first
// path, shifted sideways by D sin(i - r) / cos r. The beads are spaced by time, so in the glass, where light is
// 1.5 times slower, they move slower and sit closer together.
import { Curve, Vector3, type Group, type Mesh, type Object3D } from 'three';
import { TAU, clamp, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 10;                  // seconds: the ray swings out and back once
const N = 1.5;                    // the glass's refractive index
const TILT = (33 * Math.PI) / 180; // the slope of the drawing board
const BW = 0.34, BH = 0.3;        // the board
const W = 0.2, D = 0.09, TALL = 0.026; // the slab: along x, along y, out of the paper
const XO = -0.045;                // where the ray meets the slab
const LIN = 0.075, LOUT = 0.085;  // the lengths of the ray before and after the slab
const ZR = 0.007;                 // the ray runs this far above the paper
const ARC = 0.03, PIECES = 7;
const UP = new Vector3(0, 1, 0);

/** A path of three straight parts. A bead's place along it goes by time: the middle part (in the glass) takes N times
 *  longer for its length. Its four points are moved on every frame. */
class Through extends Curve<Vector3> {
  p = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  private t1 = 0; private t2 = 0; private t3 = 0;
  constructor() { super(); }
  fit() { this.t1 = this.p[0]!.distanceTo(this.p[1]!); this.t2 = this.p[1]!.distanceTo(this.p[2]!) * N; this.t3 = this.p[2]!.distanceTo(this.p[3]!); }
  override getPointAt(u: number, target = new Vector3()): Vector3 {
    const d = u * (this.t1 + this.t2 + this.t3);
    if (d <= this.t1) return target.lerpVectors(this.p[0]!, this.p[1]!, d / this.t1);
    if (d <= this.t1 + this.t2) return target.lerpVectors(this.p[1]!, this.p[2]!, (d - this.t1) / this.t2);
    return target.lerpVectors(this.p[2]!, this.p[3]!, (d - this.t1 - this.t2) / this.t3);
  }
  override getPoint(u: number, target = new Vector3()): Vector3 { return this.getPointAt(u, target); }
}

const dir = new Vector3();
/** stretch a rod of height 1 (its middle at its origin) from one point to another */
function span(o: Object3D, a: Vector3, b: Vector3) {
  dir.subVectors(b, a);
  const len = Math.max(1e-5, dir.length());
  o.position.copy(a).addScaledVector(dir, 0.5); o.scale.set(1, len, 1);
  o.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
}
/** the same for a row of dashes that starts at its origin and is 1 long */
function spanFrom(o: Object3D, a: Vector3, b: Vector3) {
  dir.subVectors(b, a);
  const len = Math.max(1e-5, dir.length());
  o.position.copy(a); o.scale.set(1, len, 1);
  o.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.225));
  const dark = kit.mat('dark'), ink = kit.mat('ink');

  // ---- the sloping drawing board with its sheet of paper; `board` is the paper's own space
  const board = kit.group();
  const rise = (BH / 2) * Math.sin(TILT), run = (BH / 2) * Math.cos(TILT);
  board.position.set(0, 0.018 + rise, 0.012); board.rotation.x = -(Math.PI / 2 - TILT);
  const wood = kit.box(BW + 0.014, BH + 0.014, 0.01, kit.mat('brown', { rough: 0.85 })); wood.position.z = -0.0062;
  const paper = kit.box(BW, BH, 0.0012, kit.mat('white', { rough: 0.95 })); paper.position.z = -0.0006; paper.castShadow = false;
  board.add(wood, paper);
  // what holds it up: a prop under its upper edge, and a rail under its lower edge
  const prop = kit.box(BW - 0.04, 2 * rise - 0.014, 0.012, dark); prop.position.set(0, (2 * rise - 0.014) / 2 + 0.004, 0.012 - run + 0.016);
  const rail = kit.box(BW - 0.04, 0.012, 0.014, dark); rail.position.set(0, 0.01, 0.012 + run - 0.012);
  root.add(board, prop, rail);

  // ---- the slab: clear glass, its edges marked, two pins below it so that it does not slide
  const slab = kit.box(W, D, TALL, kit.mat('glass', { opacity: 0.4, rough: 0.08 })); slab.position.z = TALL / 2 + 0.0004; slab.castShadow = false;
  board.add(slab);
  const edgeMat = kit.mat('sky', { rough: 0.3 });
  for (const z of [0.0012, TALL + 0.0004]) {
    for (const s of [-1, 1]) {
      const along = kit.rod(kit.v(-W / 2, (s * D) / 2, z), kit.v(W / 2, (s * D) / 2, z), 0.0012, edgeMat), across = kit.rod(kit.v((s * W) / 2, -D / 2, z), kit.v((s * W) / 2, D / 2, z), 0.0012, edgeMat);
      along.castShadow = across.castShadow = false;
      board.add(along, across);
    }
  }
  for (const s of [-1, 1]) {
    const up = kit.rod(kit.v((s * W) / 2, -D / 2, 0.001), kit.v((s * W) / 2, -D / 2, TALL), 0.0012, edgeMat), up2 = kit.rod(kit.v((s * W) / 2, D / 2, 0.001), kit.v((s * W) / 2, D / 2, TALL), 0.0012, edgeMat);
    const pin = kit.cyl(0.003, 0.022, kit.mat('metal', { metal: 0.6, rough: 0.3 }), 10); pin.rotation.x = Math.PI / 2; pin.position.set(s * (W / 2 - 0.012), -D / 2 - 0.0032, 0.011);
    const head = kit.ball(0.0046, kit.mat('red', { rough: 0.4 }), 10); head.position.set(s * (W / 2 - 0.012), -D / 2 - 0.0032, 0.023);
    up.castShadow = up2.castShadow = false;
    board.add(up, up2, pin, head);
  }

  // ---- the ray: three glowing rods, the beads of light on them, and the lamp it comes from
  const rayMat = kit.mat('#ff5a3c', { glow: 0.95, rough: 1 });
  const parts = [0, 1, 2].map(() => { const r = kit.cyl(0.0021, 1, rayMat, 8); r.castShadow = false; board.add(r); return r; });
  const path = new Through();
  const flow = kit.flow(path, 18, 0.0047, rayMat, false);
  board.add(flow.mesh);
  const lamp = kit.group();
  const tube = kit.cyl(0.0068, 0.034, dark, 16); tube.position.y = -0.017;
  const lens = kit.cyl(0.0052, 0.003, kit.mat('yellow', { glow: 0.8, rough: 0.5 }), 14); lens.position.y = 0.0012;
  lamp.add(tube, lens);
  board.add(lamp);

  // ---- the normals at the two faces (dashes), and the dashes of the path the ray would have taken
  const dashes = (m: ReturnType<Kit['mat']>, n: number, r = 0.0012): Group => {
    const g = kit.group();
    for (let i = 0; i < n; i++) { const d = kit.cyl(r, 0.55 / n, m, 6); d.position.y = (i + 0.5) / n; d.castShadow = false; g.add(d); }
    return g;
  };
  const normal1 = dashes(ink, 9), normal2 = dashes(ink, 9);
  spanFrom(normal1, kit.v(XO, D / 2 - 0.045, ZR), kit.v(XO, D / 2 + 0.06, ZR));
  board.add(normal1, normal2);
  const would = dashes(kit.mat('#ff9d8a', { glow: 0.35, rough: 1, opacity: 0.85 }), 12, 0.0015);
  const gap = kit.cyl(0.0019, 1, kit.mat('purple', { rough: 0.5 }), 8); gap.castShadow = false; // the sideways shift
  board.add(would, gap);

  // ---- the angles: arcs made of short pieces (they are set anew when the angle changes), and their letters
  const arcOf = (color: 'blue' | 'green'): Mesh[] => { const m = kit.mat(color, { rough: 0.5 }); return Array.from({ length: PIECES }, () => { const p = kit.cyl(0.0015, 1, m, 6); p.castShadow = false; board.add(p); return p; }); };
  const arcI = arcOf('blue'), arcR = arcOf('green'), arcE = arcOf('blue');
  const letter = (t: string, color: 'blue' | 'green'): Label => { const l = kit.label(t, { height: 0.017, color }); board.add(l); return l; };
  const lI = letter('i', 'blue'), lR = letter('r', 'green'), lE = letter('e', 'blue');
  const text = (t: string, x: number, y: number, z: number, o: Parameters<Kit['label']>[1] = {}) => { const l = kit.label(t, { height: 0.014, ...o }); l.position.set(x, y, z); board.add(l); return l; };
  const lSlab = text('glass slab', W / 2 - 0.04, 0, TALL + 0.02);
  const lNormal = text('normal', XO + 0.034, D / 2 + 0.055, 0.02);
  const lShift = text('shift', 0, 0, 0.02, { color: 'purple' });
  const lAir = text('air', W / 2 - 0.03, D / 2 + 0.03, 0.016);
  const lNumbers = text('i = 45°\nr = 28.1°', 0.11, D / 2 + 0.07, 0.03, { bg: 'yellow' });

  const A = new Vector3(), O = new Vector3(XO, D / 2, ZR), O2 = new Vector3(), E = new Vector3(), S = new Vector3(), pa = new Vector3(), pb = new Vector3();
  /** the pieces of an arc about a point: from the normal (up or down the board) round to the ray */
  const setArc = (pieces: Mesh[], at: Vector3, angle: number, sx: number, sy: number, show: boolean) => {
    for (let j = 0; j < PIECES; j++) {
      const p = pieces[j]!;
      p.visible = show;
      if (!show) continue;
      const a0 = (angle * j) / PIECES, a1 = (angle * (j + 1)) / PIECES;
      pa.set(at.x + sx * Math.sin(a0) * ARC, at.y + sy * Math.cos(a0) * ARC, ZR); pb.set(at.x + sx * Math.sin(a1) * ARC, at.y + sy * Math.cos(a1) * ARC, ZR);
      span(p, pa, pb);
    }
  };
  let lastStep = -2, base = 0, shown = -1;
  return {
    root,
    update({ t, step, values, exporting }) {
      const s = exporting ? 3 : step, slider = clamp(values.i ?? 45, 0, 70);
      // the angle of incidence: each step swings the ray a little by itself, until the reader takes the slider
      if (s !== lastStep) { lastStep = s; base = slider; }
      const manual = !exporting && (s === 5 || slider !== base), swing = Math.sin((t / LOOP) * TAU);
      const deg = exporting ? 42 + 22 * swing : manual ? slider : s === 4 ? 45 : s === 3 ? 42 + 20 * swing : 44 + 12 * swing;
      const i = (deg * Math.PI) / 180, r = Math.asin(Math.sin(i) / N);
      const si = Math.sin(i), ci = Math.cos(i);

      // the ray: from the lamp to O, through the glass to O2, and on
      A.set(XO - si * LIN, D / 2 + ci * LIN, ZR);
      O2.set(XO + D * Math.tan(r), -D / 2, ZR);
      E.set(O2.x + si * LOUT, O2.y - ci * LOUT, ZR);
      span(parts[0]!, A, O); span(parts[1]!, O, O2); span(parts[2]!, O2, E);
      path.p[0]!.copy(A); path.p[1]!.copy(O); path.p[2]!.copy(O2); path.p[3]!.copy(E); path.fit();
      flow.set(exporting ? (t / LOOP) * 4 : t / 2.6);
      lamp.position.copy(A); lamp.rotation.z = -i + Math.PI; // its mouth looks along the ray

      // the normals and the angles
      const marks = s >= 1, bends = deg > 7;
      normal1.visible = marks; lNormal.visible = s === 1;
      normal2.visible = s >= 2;
      pa.set(O2.x, -D / 2 - 0.06, ZR); pb.set(O2.x, -D / 2 + 0.045, ZR); spanFrom(normal2, pa, pb);
      setArc(arcI, O, i, -1, 1, marks && bends); setArc(arcR, O, r, 1, -1, marks && bends); setArc(arcE, O2, i, 1, -1, s >= 2 && bends);
      lI.visible = lR.visible = marks && bends; lE.visible = s >= 2 && bends;
      lI.position.set(O.x - Math.sin(i / 2) * (ARC + 0.016), O.y + Math.cos(i / 2) * (ARC + 0.016), 0.012);
      lR.position.set(O.x + Math.sin(r / 2) * (ARC + 0.016), O.y - Math.cos(r / 2) * (ARC + 0.016), 0.012); // the clear glass does not hide it; higher up, it would seem to stand on the wrong side of the ray
      lE.position.set(O2.x + Math.sin(i / 2) * (ARC + 0.016), O2.y - Math.cos(i / 2) * (ARC + 0.016), 0.012);

      // where the ray would have gone, and how far the real ray is shifted from it
      const far = (E.x - O.x) * si - (E.y - O.y) * ci; // the length along the old path that is level with the ray's end
      S.set(O.x + si * far, O.y - ci * far, ZR);
      const shift = s >= 3 && deg > 1;
      would.visible = shift; if (shift) spanFrom(would, O, S);
      gap.visible = lShift.visible = shift && deg > 12;
      if (gap.visible) { span(gap, E, S); lShift.position.set((E.x + S.x) / 2 + si * 0.026, (E.y + S.y) / 2 - ci * 0.026, 0.02); }

      lSlab.visible = lAir.visible = s === 0 && !exporting;
      lNumbers.visible = (manual || s === 4) && !exporting;
      if (lNumbers.visible && deg !== shown) { shown = deg; lNumbers.set(deg < 0.5 ? 'i = 0°\nr = 0°' : `i = ${deg.toFixed(0)}°\nr = ${((r * 180) / Math.PI).toFixed(1)}°`); }
    },
  };
}
