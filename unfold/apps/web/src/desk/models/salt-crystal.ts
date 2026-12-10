// The crystal lattice of common salt: sodium ions and chloride ions in turn on a cube grid, joined by thin rods.
// It starts as a block of 3 by 3 by 3 (one sodium ion in the very middle, its six chloride neighbours around it) and
// can grow by one layer each way to 4 by 4 by 4. All 64 ions and 48 rods are built once.
import { Vector3, type Mesh, type Object3D } from 'three';
import { TAU, clamp, seeded, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const A = 0.064;               // from one ion to the next
const R_NA = 0.0116, R_CL = 0.0205; // in the true proportion of the two ions (102 to 181), both made smaller so the inside shows
const BASE = R_CL + 0.005;     // the height of the lowest layer's middle
const SHAKE = 0.0017;

const UP = new Vector3(0, 1, 0), d = new Vector3();
function span(rod: Object3D, a: Vector3, b: Vector3) {
  d.subVectors(b, a);
  const len = d.length();
  rod.position.copy(a).addScaledVector(d, 0.5);
  rod.scale.y = Math.max(1e-6, len);
  if (len > 1e-9) rod.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / len));
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.2));
  const turn = kit.group(), block = kit.group();
  turn.add(block); root.add(turn);

  const naMat = kit.mat('purple', { rough: 0.45 }), clMat = kit.mat('green', { rough: 0.45 }), rodMat = kit.mat('grey', { rough: 0.8 });
  type Ion = { ball: Mesh; x: number; y: number; z: number; na: boolean; near: boolean; mid: boolean; f: number[]; p: number[] };
  const ions: Ion[] = [];
  const rnd = seeded(11);
  for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) {
    const na = (x + y + z) % 2 === 1; // the ion in the middle of the first block, at (1, 1, 1), is sodium
    const ball = kit.ball(na ? R_NA : R_CL, na ? naMat : clMat, 18);
    const mid = x === 1 && y === 1 && z === 1, near = Math.abs(x - 1) + Math.abs(y - 1) + Math.abs(z - 1) === 1;
    // each ion trembles in its place: whole numbers of beats in 16 seconds, so the motion repeats exactly
    const f = [0, 1, 2].map(() => ((30 + Math.floor(rnd() * 16)) / 16) * TAU), p = [0, 1, 2].map(() => rnd() * TAU);
    ions.push({ ball, x, y, z, na, near, mid, f, p });
    block.add(ball);
  }
  // rods: one long rod along every row of the grid, in the three directions
  type Rod = { rod: Mesh; axis: 0 | 1 | 2; u: number; v: number };
  const rods: Rod[] = [];
  for (const axis of [0, 1, 2] as const) for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) {
    const rod = kit.cyl(0.0023, 1, rodMat, 8); rod.castShadow = false;
    if (axis === 0) rod.rotation.z = Math.PI / 2; else if (axis === 2) rod.rotation.x = Math.PI / 2;
    rods.push({ rod, axis, u, v });
    block.add(rod);
  }
  // the six bonds of the middle ion, shown thick in the "six neighbours" step
  const hotMat = kit.mat('orange', { glow: 0.45 });
  const bonds = ions.filter((i) => i.near).map((ion) => { const rod = kit.cyl(0.0042, 1, hotMat, 10); rod.castShadow = false; rod.visible = false; block.add(rod); return { rod, ion }; });
  const middle = ions.find((i) => i.mid)!;

  // the cube of the whole crystal (last step)
  const side = 3 * A + 2 * R_CL + 0.012;
  const glass = kit.box(side, side, side, kit.mat('glass', { opacity: 0.2, rough: 0.2 })); glass.castShadow = false; glass.visible = false;
  glass.position.set(1.5 * A, BASE + 1.5 * A, 1.5 * A);
  block.add(glass);

  const naLabel = kit.label('sodium ion  Na+', { height: 0.0125, color: 'purple' }); naLabel.position.set(-0.115, 0.2, 0.02);
  const clLabel = kit.label('chloride ion  Cl−', { height: 0.0125, color: 'green' }); clLabel.position.set(0.115, 0.185, 0.02);
  const sixLabel = kit.label('six chloride ions\nround one sodium ion', { height: 0.0115 }); sixLabel.position.set(0, 0.225, 0);
  const cubeLabel = kit.label('a crystal of salt', { height: 0.0125 }); cubeLabel.position.set(0, 0.272, 0);
  root.add(naLabel, clLabel, sixLabel, cubeLabel);

  let grown = 0, hot = 0, shownStep = -1, stepT = 0;
  const a = new Vector3(), b = new Vector3();
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step;
      if (s !== shownStep) { shownStep = s; stepT = 0; }
      stepT += dt;
      // how far the block has grown: 0 is 3 by 3 by 3; then a layer on the side, a layer on top, a layer in front
      const want = s === 3 ? 3 : s === 2 ? ((stepT % 17) < 12 ? 3 : 0) : 0, speed = s === 2 ? 0.62 : 2.4;
      grown = exporting ? 0 : grown + clamp(want - grown, -dt * speed, dt * speed);
      const gx = smooth(0, 1, grown), gy = smooth(1, 2, grown), gz = smooth(2, 3, grown);
      hot = exporting ? 0 : clamp(hot + (s === 1 ? dt : -dt) / 0.7);
      const h = smooth(0, 1, hot), pulse = 0.5 + 0.5 * Math.sin(t * 3.2);

      turn.rotation.y = (t / 16) * TAU;
      block.position.set(-((2 + gx) * A) / 2, 0, -((2 + gz) * A) / 2);

      for (const ion of ions) {
        const pop = Math.min(ion.x === 3 ? gx : 1, ion.y === 3 ? gy : 1, ion.z === 3 ? gz : 1);
        ion.ball.visible = pop > 0.01;
        if (!ion.ball.visible) continue;
        // the six neighbours of the middle ion swell and move out and in a little; the others step back
        const out = ion.near ? 1 + (0.13 * pulse * h) : 1;
        const k = ion.mid ? 1 + 0.35 * h : ion.near ? 1 + 0.2 * pulse * h : 1 - 0.62 * h;
        ion.ball.position.set(
          (1 + (ion.x - 1) * out) * A + SHAKE * Math.sin(ion.f[0]! * t + ion.p[0]!),
          BASE + (1 + (ion.y - 1) * out) * A + SHAKE * Math.sin(ion.f[1]! * t + ion.p[1]!),
          (1 + (ion.z - 1) * out) * A + SHAKE * Math.sin(ion.f[2]! * t + ion.p[2]!),
        );
        ion.ball.scale.setScalar(pop * k);
      }
      const thick = 1 - 0.55 * h;
      for (const r of rods) {
        // a row is there when both of its cross places are; it is as long as the block is in its own direction
        const gu = r.axis === 0 ? gy : gx, gv = r.axis === 2 ? gy : gz, gl = r.axis === 0 ? gx : r.axis === 1 ? gy : gz;
        const there = Math.min(r.u === 3 ? gu : 1, r.v === 3 ? gv : 1), len = (2 + gl) * A;
        r.rod.visible = there > 0.15;
        if (!r.rod.visible) continue;
        r.rod.scale.set(thick * there, len, thick * there);
        if (r.axis === 0) r.rod.position.set(len / 2, BASE + r.u * A, r.v * A);
        else if (r.axis === 1) r.rod.position.set(r.u * A, BASE + len / 2, r.v * A);
        else r.rod.position.set(r.u * A, BASE + r.v * A, len / 2);
      }
      for (const bond of bonds) {
        bond.rod.visible = h > 0.02;
        if (!bond.rod.visible) continue;
        a.copy(middle.ball.position); b.copy(bond.ion.ball.position);
        span(bond.rod, a, b);
        bond.rod.scale.x = bond.rod.scale.z = h;
      }
      glass.visible = s === 3 && grown > 2.6;
      if (glass.visible) glass.scale.setScalar(0.9 + 0.1 * smooth(2.6, 3, grown));

      naLabel.visible = clLabel.visible = s === 0;
      sixLabel.visible = s === 1;
      cubeLabel.visible = s === 3;
    },
  };
}
