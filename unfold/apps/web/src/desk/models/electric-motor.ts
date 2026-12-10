// A simple electric motor: one rectangular coil on an axle between the N and S poles of a magnet, a split ring
// (commutator) with two brushes, and a battery. The field runs from N (left) to S (right), along +x. The arm on the
// N side carries current to the back (-z) and is pushed down; the arm on the S side carries current to the front (+z)
// and is pushed up (F = I L x B, Fleming's left-hand rule). So the coil turns anticlockwise, seen from the front.
// The kit has no part of a cylinder, so the two halves of the split ring are made here with three.js.
import { CylinderGeometry, Mesh, Vector3 } from 'three';
import { TAU, smooth, type Arrow, type Col, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 4;                    // seconds: the coil turns once
const H = 0.15;                    // the height of the axle above the desk
const R = 0.078;                   // from the axle to each long arm of the coil
const ZB = -0.09, ZF = 0.02;       // the back and the front end of the arms
const ZC = (ZB + ZF) / 2;
const RING_Z = 0.056, RING_R = 0.018, RING_L = 0.03;  // the split ring, at the front of the axle
const POLE = 0.106;                // the pole faces are this far from the axle
const FORCE = 0.052;               // the length of a force arrow
const WIRE = 0.0045;

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.205));
  const metal = kit.mat('metal', { metal: 0.5, rough: 0.4 }), dark = kit.mat('dark'), copper = kit.mat('copper', { metal: 0.4, rough: 0.5 });

  // ---- the magnet: N on the left, S on the right
  const poleTop = H + 0.05, poleDepth = 0.13;
  ([['red', -1, 'N'], ['blue', 1, 'S']] as [Col, number, string][]).forEach(([c, s, name]) => {
    const block = kit.box(0.056, poleTop - 0.004, poleDepth, kit.mat(c, { rough: 0.5 })); block.position.set(s * (POLE + 0.028), (poleTop + 0.004) / 2, ZC);
    const tag = kit.label(name, { height: 0.02, color: 'white', bg: c }); tag.position.set(s * (POLE + 0.028), poleTop + 0.026, ZC);
    root.add(block, tag);
  });

  // ---- the axle: a stand behind the coil holds it, so nothing hides the split ring at its front end
  const axle = kit.rod(kit.v(0, H, ZB - 0.034), kit.v(0, H, RING_Z + RING_L / 2 + 0.008), 0.0034, dark);
  const post = kit.box(0.014, H - 0.004, 0.024, kit.mat('grey')); post.position.set(0, (H + 0.004) / 2, ZB - 0.024);
  const eye = kit.cyl(0.011, 0.026, kit.mat('grey'), 20); eye.rotation.x = Math.PI / 2; eye.position.set(0, H, ZB - 0.024);
  const foot = kit.box(0.05, 0.006, 0.04, kit.mat('grey')); foot.position.set(0, 0.007, ZB - 0.024);
  root.add(axle, post, eye, foot);

  // ---- the coil: it turns about the axle (z). Arm 0 (yellow) starts on the right, arm 1 (purple) on the left
  const coil = kit.group(); coil.position.y = H;
  const halves: CylinderGeometry[] = [];
  ([['yellow', 1], ['purple', -1]] as [Col, number][]).forEach(([c, s], i) => {
    const m = kit.mat(c, { rough: 0.45 });
    const pts = [kit.v(0, 0, ZB), kit.v(s * R, 0, ZB), kit.v(s * R, 0, ZF), kit.v(s * 0.012, 0, ZF), kit.v(s * 0.012, 0, RING_Z - RING_L / 2 + 0.002)];
    for (let k = 0; k < pts.length - 1; k++) coil.add(kit.rod(pts[k]!, pts[k + 1]!, WIRE, m));
    for (const k of [1, 2, 3]) { const corner = kit.ball(WIRE, m, 12); corner.position.copy(pts[k]!); coil.add(corner); }
    // its half of the split ring: the part of a cylinder that faces its own arm
    const geo = new CylinderGeometry(RING_R, RING_R, RING_L, 20, 1, false, ((10 + i * 180) * Math.PI) / 180, (160 * Math.PI) / 180);
    halves.push(geo);
    const half = new Mesh(geo, kit.mat(c, { rough: 0.4, both: true })); half.rotation.x = Math.PI / 2; half.position.z = RING_Z; half.castShadow = true;
    coil.add(half);
  });
  // between the halves: a dark strip that carries no current (it shows on the end of the ring and on its sides)
  const core = kit.cyl(RING_R - 0.002, RING_L - 0.002, kit.mat('ink'), 24); core.rotation.x = Math.PI / 2; core.position.z = RING_Z;
  const strip = kit.box(0.0048, RING_R * 2 + 0.0016, RING_L + 0.002, kit.mat('ink')); strip.position.z = RING_Z;
  coil.add(core, strip);
  root.add(coil);

  // ---- the two brushes on their posts, and the battery in front: its + end is on the left
  for (const s of [-1, 1]) {
    const brush = kit.box(0.019, 0.015, 0.016, kit.mat('ink', { rough: 0.9 })); brush.position.set(s * (RING_R + 0.0095), H, RING_Z);
    const post = kit.rod(kit.v(s * 0.04, 0.004, RING_Z), kit.v(s * 0.04, H + 0.004, RING_Z), 0.003, copper);
    const foot = kit.cyl(0.012, 0.005, dark, 20); foot.position.set(s * 0.04, 0.0065, RING_Z);
    const lead = kit.tube([kit.v(s * 0.04, 0.009, RING_Z), kit.v(s * 0.062, 0.008, RING_Z + 0.03), kit.v(s * 0.066, 0.008, 0.13), kit.v(s * 0.042, 0.02, 0.148)], 0.0026, kit.mat(s < 0 ? 'red' : 'ink'));
    root.add(brush, post, foot, lead);
  }
  const battery = kit.group();
  const body = kit.cyl(0.015, 0.052, kit.mat('orange', { rough: 0.5 }), 24); body.position.y = 0.004;
  const end = kit.cyl(0.015, 0.014, dark, 24); end.position.y = -0.029;
  const nub = kit.cyl(0.0055, 0.006, metal, 14); nub.position.y = 0.033;
  battery.add(body, end, nub);
  battery.rotation.z = Math.PI / 2; battery.position.set(0, 0.021, 0.148);
  const tray = kit.box(0.08, 0.004, 0.034, dark); tray.position.set(0, 0.006, 0.148);
  root.add(battery, tray);
  const plus = kit.label('+', { height: 0.016, color: 'red' }); plus.position.set(-0.052, 0.05, 0.152);
  const minus = kit.label('−', { height: 0.016 }); minus.position.set(0.052, 0.05, 0.152);
  root.add(plus, minus);

  // ---- arrows: the field, the current in each arm and in the leads, the force on each arm
  const fieldMat = { opacity: 0.75, rough: 0.6 };
  const field = [-0.036, 0.036].map((dy) => kit.arrow(kit.v(-POLE + 0.004, H + dy, ZC), kit.v(POLE - 0.006, H + dy, ZC), 'sky', 0.0022, fieldMat));
  const cur: Arrow[] = [], force: Arrow[] = [], tags: Label[] = [];
  for (let i = 0; i < 2; i++) {
    cur.push(kit.arrow(kit.v(), kit.v(0, 0, 0.01), 'red', 0.0034));
    force.push(kit.arrow(kit.v(), kit.v(0, 0.01, 0), 'green', 0.0042));
    tags.push(kit.label('force', { height: 0.014, color: 'green' }));
  }
  const leadIn = kit.arrow(kit.v(-0.054, 0.04, RING_Z), kit.v(-0.054, 0.11, RING_Z), 'red', 0.003);
  const leadOut = kit.arrow(kit.v(0.054, 0.11, RING_Z), kit.v(0.054, 0.04, RING_Z), 'red', 0.003);
  root.add(...field, ...cur, ...force, ...tags, leadIn, leadOut);

  const text = (t: string, x: number, y: number, z: number, o: Parameters<Kit['label']>[1] = {}) => { const l = kit.label(t, { height: 0.014, ...o }); l.position.set(x, y, z); root.add(l); return l; };
  const lCoil = text('coil', 0, H + R + 0.03, ZB);
  const lRing = text('split ring', 0.012, H + 0.05, RING_Z + 0.03);
  const lBrush = text('brush', 0.082, H - 0.006, RING_Z + 0.012);
  const lBattery = text('battery', 0, 0.062, 0.152);
  const lField = text('magnetic field', 0, H + 0.066, ZC, { color: 'blue' });
  const lCurrent = text('current', -0.094, 0.08, RING_Z + 0.01, { color: 'red' });
  // a ring that beats round the split ring while its step is shown
  const mark = kit.ring(0.031, 0.0018, kit.mat('orange', { glow: 0.7 }), 48); mark.rotation.x = 0; mark.position.set(0, H, RING_Z); mark.castShadow = false;
  root.add(mark);

  const from = new Vector3(), to = new Vector3();
  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 4 : step;
      // how far the coil has turned
      let th: number;
      if (exporting || s === 0) th = (t / LOOP) * TAU;
      else if (s === 1) th = (t / 9) * TAU;
      else if (s === 2) { const k = t / 3.2, n = Math.floor(k); th = Math.PI * (n + smooth(0.08, 0.62, k - n)); }   // half a turn, then a rest
      else if (s === 3) { const a = (t / 9) * TAU; th = a + 0.38 * Math.sin(2 * a); }                               // slow while the brushes cross the gaps
      else th = (t / 2.4) * TAU;
      coil.rotation.z = th;

      const showCur = s >= 1, showForce = s === 1 || s === 2 || s === 4;
      let flowing = 1;
      for (let i = 0; i < 2; i++) {
        const a = th + i * Math.PI, c = Math.cos(a), sn = Math.sin(a), right = c > 0;
        const on = smooth(0.1, 0.3, Math.abs(c)); // while a brush is on a gap of the ring, no current flows
        flowing = on;
        const cx = c * (R + 0.014), cy = H + sn * (R + 0.014), half = 0.034;
        from.set(cx, cy, ZC + (right ? -half : half)); to.set(cx, cy, ZC + (right ? half : -half));
        cur[i]!.set(from, to); cur[i]!.visible = showCur && on > 0.5;
        const up = right ? 1 : -1, len = FORCE * on;
        from.set(c * R, H + sn * R, ZC); to.set(c * R, H + sn * R + up * len, ZC);
        force[i]!.set(from, to); force[i]!.visible = showForce && on > 0.05;
        tags[i]!.position.set(c * R, H + sn * R + up * (len + 0.018), ZC);
        tags[i]!.visible = showForce && on > 0.6 && (exporting || s !== 4) && tags[i]!.position.y > 0.024; // not through the mat
      }
      leadIn.visible = leadOut.visible = showCur && flowing > 0.5;
      lCurrent.visible = (s === 1 || s === 3) && !exporting;
      field[0]!.visible = field[1]!.visible = lField.visible = s === 1 && !exporting;
      lCoil.visible = lBattery.visible = s === 0 && !exporting;
      lRing.visible = lBrush.visible = (s === 0 || s === 3) && !exporting;
      mark.visible = s === 3 && !exporting;
      mark.scale.setScalar(1 + 0.1 * Math.sin(t * TAU * 0.8));
    },
    dispose() { for (const g of halves) g.dispose(); },
  };
}
