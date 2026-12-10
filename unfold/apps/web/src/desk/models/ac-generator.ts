// An AC generator (NCERT Physics 12, Figure 6.13): a handle turns a rectangular coil about an axle (z) between the
// N pole (left) and the S pole (right) of a magnet, so the field runs along +x. Each end of the coil is joined to its
// own full slip ring; a brush on each ring leads the current out to a meter with its zero in the middle.
// The coil turns anticlockwise seen from the front. `turn` is its angle from upright. The arm on the right moves up:
// motion (+y) x field (+x) = -z, so the current in it runs to the back (Fleming's right-hand rule), and the current
// in the whole circuit goes as sin(turn): most when the coil lies flat (its arms cut straight across the field), none
// when it is upright (its arms move along the field), and the other way in the second half turn.
// The beads are pushed along by the current, so their place goes as -cos(turn): they run one way, stop and run back.
import { CurvePath, LineCurve3, Vector3, type Mesh } from 'three';
import { TAU, clamp, smooth, type Arrow, type Col, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 5;                    // seconds: one turn of the coil at the slider's "1"
const H = 0.15;                    // the height of the axle above the desk
const R = 0.074;                   // from the axle to each long arm of the coil
const ZB = -0.092, ZF = 0.012;     // the back and the front end of the arms
const ZC = (ZB + ZF) / 2;
const RING_R = 0.017, RING_L = 0.016;
const ZR = [0.064, 0.038];         // the slip ring of arm 0 (in front) and of arm 1
const POLE = 0.1;                  // the pole faces are this far from the axle
const WIRE = 0.0042;
const PUSH = 0.042;                // metres: how far the beads run each way
const SWING = 0.62;                // radians: the needle's swing at the slider's "1"
const SEG = 30;                    // pieces of the curve
const CW = 0.094, CH = 0.021;      // the curve on the board: its width (one turn) and its height at the slider's "1"
const UP = new Vector3(0, 1, 0);

const dir = new Vector3();
/** stretch a rod of height 1 from one point to another (nothing is made anew) */
function span(o: Mesh, a: Vector3, b: Vector3) {
  dir.subVectors(b, a);
  const len = dir.length();
  o.position.copy(a).addScaledVector(dir, 0.5); o.scale.set(1, Math.max(1e-5, len), 1);
  if (len > 1e-6) o.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.225));
  const dark = kit.mat('dark'), grey = kit.mat('grey'), ink = kit.mat('ink'), copper = kit.mat('copper', { metal: 0.4, rough: 0.5 });
  const ARM: Col[] = ['teal', 'purple'];

  // ---- the magnet: N on the left, S on the right
  const poleTop = H + 0.05;
  ([['red', -1, 'N'], ['blue', 1, 'S']] as [Col, number, string][]).forEach(([c, s, name]) => {
    const block = kit.box(0.056, poleTop - 0.004, 0.13, kit.mat(c, { rough: 0.5 })); block.position.set(s * (POLE + 0.028), (poleTop + 0.004) / 2, ZC);
    const tag = kit.label(name, { height: 0.02, color: 'white', bg: c }); tag.position.set(s * (POLE + 0.028), poleTop + 0.026, ZC);
    root.add(block, tag);
  });

  // ---- a stand behind the coil holds the axle
  const post = kit.box(0.014, H - 0.004, 0.022, grey); post.position.set(0, (H + 0.004) / 2, ZB - 0.028);
  const eye = kit.cyl(0.011, 0.024, grey, 20); eye.rotation.x = Math.PI / 2; eye.position.set(0, H, ZB - 0.028);
  const foot = kit.box(0.05, 0.006, 0.04, grey); foot.position.set(0, 0.007, ZB - 0.028);
  root.add(post, eye, foot);

  // ---- everything that turns: the axle, the handle, the coil and its two slip rings
  const coil = kit.group(); coil.position.y = H;
  const axle = kit.rod(kit.v(0, 0, ZB - 0.07), kit.v(0, 0, ZR[0]! + RING_L / 2 + 0.008), 0.0034, dark);
  const crank = kit.box(0.009, 0.054, 0.007, dark); crank.position.set(0, -0.023, ZB - 0.064);
  const knob = kit.cyl(0.008, 0.04, kit.mat('orange', { rough: 0.5 }), 18); knob.rotation.x = Math.PI / 2; knob.position.set(0, -0.046, ZB - 0.086);
  coil.add(axle, crank, knob);
  const coilPath = new CurvePath<Vector3>();
  // the wire from the front ring, along arm 0 to the back, across, along arm 1 to the front, to the other ring
  const wire = [kit.v(0.0085, 0, ZR[0]!), kit.v(0.0085, 0, ZF), kit.v(R, 0, ZF), kit.v(R, 0, ZB), kit.v(0, 0, ZB), kit.v(-R, 0, ZB), kit.v(-R, 0, ZF), kit.v(-0.0085, 0, ZF), kit.v(-0.0085, 0, ZR[1]!)];
  for (let k = 0; k < wire.length - 1; k++) {
    const m = kit.mat(ARM[k < 4 ? 0 : 1]!, { rough: 0.45 });
    coil.add(kit.rod(wire[k]!, wire[k + 1]!, k === 0 || k === 7 ? 0.003 : WIRE, m));
    if (k > 0 && k !== 4) { const corner = kit.ball(k === 1 || k === 7 ? 0.003 : WIRE, m, 12); corner.position.copy(wire[k]!); coil.add(corner); }
    coilPath.add(new LineCurve3(wire[k]!, wire[k + 1]!));
  }
  ZR.forEach((z, i) => {
    const ring = kit.cyl(RING_R, RING_L, kit.mat(ARM[i]!, { rough: 0.35, metal: 0.3 }), 32); ring.rotation.x = Math.PI / 2; ring.position.z = z;
    // a mark on the ring shows that it turns with the coil
    const mark = kit.box(0.004, 0.003, RING_L + 0.001, ink); mark.position.set(0, i ? -RING_R : RING_R, z);
    coil.add(ring, mark);
  });
  const between = kit.cyl(0.0115, ZR[0]! - ZR[1]! + RING_L + 0.008, ink, 20); between.rotation.x = Math.PI / 2; between.position.z = (ZR[0]! + ZR[1]!) / 2;
  coil.add(between);
  root.add(coil);

  // ---- the brushes on their posts, and the wires to the meter in front
  const BX = RING_R + 0.0095, PX = 0.046, FLOOR = 0.009, ZM = 0.128;
  const out = [kit.v(-BX, H, ZR[1]!), kit.v(-PX, H, ZR[1]!), kit.v(-PX, FLOOR, ZR[1]!), kit.v(-0.078, FLOOR, 0.096), kit.v(-0.06, FLOOR, ZM), kit.v(0.06, FLOOR, ZM), kit.v(0.078, FLOOR, 0.096), kit.v(PX, FLOOR, ZR[0]!), kit.v(PX, H, ZR[0]!), kit.v(BX, H, ZR[0]!)];
  const outPath = new CurvePath<Vector3>();
  for (let k = 0; k < out.length - 1; k++) {
    const upright = k === 1 || k === 7;
    root.add(kit.rod(out[k]!, out[k + 1]!, upright ? 0.003 : 0.0027, upright ? copper : ink));
    if (k > 0) { const corner = kit.ball(0.003, upright || k === 2 || k === 8 ? copper : ink, 10); corner.position.copy(out[k]!); root.add(corner); }
    outPath.add(new LineCurve3(out[k]!, out[k + 1]!));
  }
  for (const s of [-1, 1]) {
    const z = s < 0 ? ZR[1]! : ZR[0]!;
    const brush = kit.box(0.019, 0.014, 0.013, kit.mat('ink', { rough: 0.9 })); brush.position.set(s * BX, H, z);
    const base = kit.cyl(0.011, 0.005, dark, 20); base.position.set(s * PX, 0.0065, z);
    root.add(brush, base);
  }
  const beadMat = kit.mat('yellow', { glow: 0.85, rough: 0.6 });
  const outFlow = kit.flow(outPath, 20, 0.0052, beadMat, false), coilFlow = kit.flow(coilPath, 16, 0.0052, beadMat, false);
  const outLen = outPath.getLength(), coilLen = coilPath.getLength();
  root.add(outFlow.mesh); coil.add(coilFlow.mesh);

  // ---- the board in front: a meter with its zero in the middle, and the curve of the current over one turn
  const board = kit.group(); board.position.set(0, 0.046, 0.158); board.rotation.x = -0.86;
  const plate = kit.box(0.224, 0.094, 0.004, kit.mat('white', { rough: 0.9 }));
  const back = kit.box(0.2, 0.034, 0.03, dark); back.position.set(0, 0.021, ZM + 0.002);
  root.add(board, back);
  board.add(plate);
  const Z0 = 0.0035; // just above the board's face
  // the meter
  const PIV = kit.v(-0.062, -0.031, Z0), NEEDLE = 0.052;
  const dial = kit.box(0.092, 0.08, 0.002, kit.mat('sand', { rough: 0.9 })); dial.position.set(PIV.x, 0.001, 0.0025);
  const arcPts: Vector3[] = [];
  for (let i = 0; i <= 14; i++) { const a = (-0.95 + (1.9 * i) / 14); arcPts.push(kit.v(PIV.x + Math.sin(a) * (NEEDLE + 0.006), PIV.y + Math.cos(a) * (NEEDLE + 0.006), Z0)); }
  const scale = kit.tube(arcPts, 0.0012, ink, false, 28); scale.castShadow = false;
  board.add(dial, scale);
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) {
    const tick = kit.rod(kit.v(PIV.x + Math.sin(a) * (NEEDLE + 0.001), PIV.y + Math.cos(a) * (NEEDLE + 0.001), Z0), kit.v(PIV.x + Math.sin(a) * (NEEDLE + 0.011), PIV.y + Math.cos(a) * (NEEDLE + 0.011), Z0), a === 0 ? 0.0018 : 0.0012, ink);
    tick.castShadow = false; board.add(tick);
  }
  const needle = kit.group(); needle.position.copy(PIV);
  const hand = kit.box(0.0034, NEEDLE, 0.002, kit.mat('red', { rough: 0.5 })); hand.position.y = NEEDLE / 2; hand.castShadow = false;
  const hub = kit.cyl(0.006, 0.004, ink, 18); hub.rotation.x = Math.PI / 2;
  needle.add(hand, hub);
  board.add(needle);
  // the curve: it is drawn piece by piece as the coil turns, and starts again with every turn
  const X0 = 0.006, Y0 = 0;
  const axes = [kit.rod(kit.v(X0, Y0, Z0), kit.v(X0 + CW + 0.006, Y0, Z0), 0.0011, ink), kit.rod(kit.v(X0, Y0 - 0.04, Z0), kit.v(X0, Y0 + 0.04, Z0), 0.0011, ink), kit.rod(kit.v(X0 + CW / 2, Y0 - 0.004, Z0), kit.v(X0 + CW / 2, Y0 + 0.004, Z0), 0.0011, ink), kit.rod(kit.v(X0 + CW, Y0 - 0.004, Z0), kit.v(X0 + CW, Y0 + 0.004, Z0), 0.0011, ink)];
  for (const a of axes) { a.castShadow = false; board.add(a); }
  const curveMat = kit.mat('orange', { glow: 0.6, rough: 0.6 });
  const pieces: Mesh[] = [];
  for (let i = 0; i < SEG; i++) { const piece = kit.cyl(0.0017, 1, curveMat, 6); piece.castShadow = false; pieces.push(piece); board.add(piece); }
  const dot = kit.ball(0.0046, kit.mat('red', { glow: 0.7, rough: 0.5 }), 14); dot.castShadow = false;
  board.add(dot);
  let shapedFor = -1;
  const pa = new Vector3(), pb = new Vector3();
  /** set the pieces of the curve for a height (it changes only when the reader moves the slider) */
  const shape = (speed: number) => {
    if (speed === shapedFor) return;
    shapedFor = speed;
    for (let i = 0; i < SEG; i++) {
      pa.set(X0 + (i / SEG) * CW, Y0 + Math.sin((i / SEG) * TAU) * CH * speed, Z0);
      pb.set(X0 + ((i + 1) / SEG) * CW, Y0 + Math.sin(((i + 1) / SEG) * TAU) * CH * speed, Z0);
      span(pieces[i]!, pa, pb);
    }
  };
  shape(1);

  // ---- arrows (step 1): the field, how each arm moves, and the current in it
  const fieldMat = { opacity: 0.75, rough: 0.6 };
  const field = [-0.04, 0, 0.04].map((dy) => kit.arrow(kit.v(-POLE + 0.004, H + dy, ZC), kit.v(POLE - 0.006, H + dy, ZC), 'sky', 0.0022, fieldMat));
  const move: Arrow[] = [], cur: Arrow[] = [];
  for (let i = 0; i < 2; i++) { move.push(kit.arrow(kit.v(), kit.v(0, 0.01, 0), 'green', 0.0036)); cur.push(kit.arrow(kit.v(), kit.v(0, 0, 0.01), 'red', 0.0036)); }
  root.add(...field, ...move, ...cur);

  const text = (t: string, x: number, y: number, z: number, o: Parameters<Kit['label']>[1] = {}) => { const l = kit.label(t, { height: 0.014, ...o }); l.position.set(x, y, z); root.add(l); return l; };
  const lCoil = text('coil', 0, H + R + 0.028, ZC);
  const lHandle = text('handle', 0.04, H + 0.012, ZB - 0.09);
  const lRings = text('slip rings', 0.004, H + 0.046, ZR[0]! + 0.006);
  const lBrush = text('brush', 0.082, H - 0.03, ZR[0]! + 0.012);
  const lMeter = text('meter', -0.062, 0.1, 0.124);
  const lCurve = text('current in one turn', 0.056, 0.1, 0.124);
  const lField = text('magnetic field', -0.04, H + 0.062, ZC + 0.05, { color: 'blue' });
  const lMove = text('motion', 0, 0, 0, { color: 'green' });
  const lCur = text('current', 0, 0, 0, { color: 'red' });
  const lNow = text('no current', 0, H + R + 0.034, ZC, { bg: 'yellow' });
  // rings that beat round the slip rings while their step is shown
  const marks = ZR.map((z) => { const m = kit.ring(0.028, 0.0017, kit.mat('orange', { glow: 0.7 }), 40); m.rotation.x = 0; m.position.set(0, H, z); m.castShadow = false; root.add(m); return m; });

  let turn = 0, rate = 1, last = -1;
  const from = new Vector3(), to = new Vector3();
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const s = exporting ? -1 : step, speed = exporting ? 1 : clamp(values.speed ?? 1, 0.5, 1.5);
      // how far the coil has turned from upright, and how fast it turns now (1 is one turn in LOOP seconds)
      if (exporting) { turn = (t / LOOP) * TAU; rate = 1; }
      else if (s === 2) {
        // half a turn, then a rest
        const k = t / 4.4, n = Math.floor(k), f = k - n, e = 0.004;
        turn = Math.PI * (n + smooth(0.06, 0.7, f));
        rate = (Math.PI * (smooth(0.06, 0.7, f + e) - smooth(0.06, 0.7, f - e))) / (2 * e * 4.4) / (TAU / LOOP);
      } else {
        const want = s === 1 ? 0.5 * speed : speed;
        if (last === 2) turn = turn % TAU;
        turn += (dt * want * TAU) / LOOP; rate = want;
      }
      last = s;
      const a = turn - Math.PI / 2;           // arm 0 starts at the bottom
      const I = Math.sin(turn) * rate;        // the current: 1 is its most at the slider's "1"
      coil.rotation.z = a;

      // the beads: pushed along by the current
      const push = -Math.cos(turn) * PUSH;
      outFlow.set(push / outLen + 0.5 / outFlow.mesh.count); coilFlow.set(push / coilLen + 0.5 / coilFlow.mesh.count);

      // the meter and the curve
      needle.rotation.z = -clamp(I * SWING, -1.0, 1.0);
      shape(s === 2 ? 1 : rate);
      const part = (((turn / TAU) % 1) + 1) % 1, high = s === 2 ? 1 : rate;
      for (let i = 0; i < SEG; i++) pieces[i]!.visible = (i + 0.5) / SEG <= part;
      dot.position.set(X0 + part * CW, Y0 + Math.sin(turn) * CH * high, Z0 + 0.001);

      // step 1: the arrows on the two arms
      const arrows = s === 1;
      for (let i = 0; i < 2; i++) {
        const ai = a + i * Math.PI, c = Math.cos(ai), sn = Math.sin(ai), flow = Math.sin(turn) * (i ? -1 : 1); // > 0: to the back
        move[i]!.visible = cur[i]!.visible = arrows;
        if (!arrows) continue;
        from.set(c * R, H + sn * R, ZC); to.set(c * R - sn * 0.044, H + sn * R + c * 0.044, ZC);
        move[i]!.set(from, to);
        const top = sn >= 0; // the notes go with the arm that is higher now
        if (top) lMove.position.set(to.x - sn * 0.012, to.y + c * 0.012 + 0.02, ZC);
        const len = 0.042 * Math.abs(flow), ox = c * (R + 0.015), oy = H + sn * (R + 0.015);
        from.set(ox, oy, ZC + (flow > 0 ? len : -len)); to.set(ox, oy, ZC + (flow > 0 ? -len : len));
        cur[i]!.set(from, to); cur[i]!.visible = len > 0.008;
        if (top) lCur.position.set(ox, oy + 0.024, flow > 0 ? ZC - len : ZC + len);
      }
      // keep the notes clear of the magnet's poles
      lMove.position.x = clamp(lMove.position.x, -0.05, 0.05); lCur.position.x = clamp(lCur.position.x, -0.05, 0.05);
      for (const f of field) f.visible = arrows;
      lField.visible = lMove.visible = arrows;
      lCur.visible = arrows && Math.abs(Math.sin(turn)) > 0.4;

      const flat = Math.abs(Math.sin(turn));
      lNow.visible = (s === 2 || s === 3) && (flat < 0.2 || flat > 0.96);
      if (lNow.visible) lNow.set(flat < 0.2 ? 'upright: no current' : 'flat: most current');
      lCoil.visible = lHandle.visible = lBrush.visible = lMeter.visible = s === 0;
      lRings.visible = s === 0 || s === 4;
      lCurve.visible = s === 3;
      const beat = 1 + 0.1 * Math.sin(t * TAU * 0.8);
      for (const m of marks) { m.visible = s === 4; m.scale.setScalar(beat); }
    },
  };
}
