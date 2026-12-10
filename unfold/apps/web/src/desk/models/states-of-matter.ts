// Three see-through boxes with the same kind of particles: a solid (packed in rows, trembling), a liquid (close, sliding
// past each other, lying in the bottom of its box) and a gas (far apart, flying, bouncing off the walls).
// The solid trembles by a formula and the gas flies by a formula (straight lines between the walls). The liquid is
// worked out once, when the model is built: a small run of balls that push each other apart under gravity, kept as a
// table of places; the table is played forwards and then backwards, so the motion has no jump and repeats exactly.
import { Vector3, type Mesh } from 'three';
import { TAU, clamp, lerp, seeded, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const W = 0.104, H = 0.112;       // the inside of a box
const R = 0.0085;                 // a particle
const FLOOR = 0.006;              // the top of a box's floor plate
const DX = 0.128;                 // from the middle of one box to the middle of the next
const HALF = W / 2 - R;           // how far a particle's middle can go from the middle of its box
const A = 2 * R * 1.12;           // from one particle of the solid to the next
const LOOP = 16, FRAMES = 240;    // the liquid's table: 8 seconds at 30 pictures a second, played there and back

/** The liquid: `n` balls in the bottom of a box, pushed about gently. One place for each ball in each frame. */
function liquidTable(n: number): Float32Array {
  const rnd = seeded(31), d = 2 * R * 1.06, dt = 1 / 120;
  const p = new Float32Array(n * 3), v = new Float32Array(n * 3), out = new Float32Array(FRAMES * n * 3);
  const side = Math.floor((2 * HALF) / d) + 1;
  for (let i = 0; i < n; i++) {
    const layer = Math.floor(i / (side * side)), k = i % (side * side);
    p[i * 3] = -HALF + (k % side) * ((2 * HALF) / (side - 1)) * 0.98 + (rnd() - 0.5) * 0.002;
    p[i * 3 + 1] = layer * d + rnd() * 0.002;
    p[i * 3 + 2] = -HALF + Math.floor(k / side) * ((2 * HALF) / (side - 1)) * 0.98 + (rnd() - 0.5) * 0.002;
  }
  const PUSH = 900, DRAG = 1.6, FALL = 0.2, KICK = Math.sqrt(2 * DRAG * dt) * 0.03 * Math.sqrt(12);
  const step = () => {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = p[j * 3]! - p[i * 3]!, dy = p[j * 3 + 1]! - p[i * 3 + 1]!, dz = p[j * 3 + 2]! - p[i * 3 + 2]!;
      const q = dx * dx + dy * dy + dz * dz;
      if (q >= d * d) continue;
      const dist = Math.sqrt(q) || 1e-6, f = ((PUSH * (d - dist)) / dist) * dt;
      v[i * 3] = v[i * 3]! - dx * f; v[i * 3 + 1] = v[i * 3 + 1]! - dy * f; v[i * 3 + 2] = v[i * 3 + 2]! - dz * f;
      v[j * 3] = v[j * 3]! + dx * f; v[j * 3 + 1] = v[j * 3 + 1]! + dy * f; v[j * 3 + 2] = v[j * 3 + 2]! + dz * f;
    }
    for (let i = 0; i < n * 3; i++) {
      const up = i % 3 === 1;
      let vel = v[i]! * (1 - DRAG * dt) + (rnd() - 0.5) * KICK - (up ? FALL * dt : 0), at = p[i]! + vel * dt;
      const lo = up ? 0 : -HALF, hi = up ? H - 2 * R : HALF;
      if (at < lo) { at = lo; vel = Math.abs(vel) * 0.5; } else if (at > hi) { at = hi; vel = -Math.abs(vel) * 0.5; }
      v[i] = vel; p[i] = at;
    }
  };
  for (let k = 0; k < 1800; k++) step(); // let it settle first
  for (let f = 0; f < FRAMES; f++) { for (let k = 0; k < 4; k++) step(); out.set(p, f * n * 3); }
  return out;
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.215));
  const few = kit.exporting; // fewer particles in the file for Apple's viewer
  const NZ = few ? 3 : 4, NS = 4 * 3 * NZ, NL = NS, NG = few ? 8 : 12;

  const glass = kit.mat('glass', { opacity: 0.2, rough: 0.15 }), plate = kit.mat('dark', { rough: 0.8 }), post = kit.mat('metal', { rough: 0.5 });
  const ballMat = kit.mat('blue', { rough: 0.4 });
  const boxes = [-DX, 0, DX].map((x) => {
    const g = kit.group(); g.position.x = x;
    const floor = kit.box(W + 0.012, FLOOR, W + 0.012, plate); floor.position.y = FLOOR / 2;
    const pane = kit.box(W + 0.004, H, W + 0.004, glass); pane.position.y = FLOOR + H / 2; pane.castShadow = false;
    g.add(floor, pane);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = kit.cyl(0.0016, H, post, 8); p.position.set(sx * (W / 2 + 0.002), FLOOR + H / 2, sz * (W / 2 + 0.002)); p.castShadow = false; g.add(p); }
    const inside = kit.group(); inside.position.y = FLOOR; // the particles' own floor is the top of the plate
    g.add(inside); root.add(g);
    return inside;
  });
  const balls = (n: number, box: number) => Array.from({ length: n }, () => { const b = kit.ball(R, ballMat, 14); boxes[box]!.add(b); return b; });
  const solid: Mesh[] = balls(NS, 0), liquid: Mesh[] = balls(NL, 1), gas: Mesh[] = balls(NG, 2);

  // the solid: rows of 4, three layers; each particle has its own beat (whole numbers of beats in a loop)
  const rnd = seeded(77);
  const home = new Float32Array(NS * 3), beat = new Float32Array(NS * 6), order = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    const x = i % 4, y = Math.floor(i / (4 * NZ)), z = Math.floor(i / 4) % NZ;
    home.set([(x - 1.5) * A, R + y * A, (z - (NZ - 1) / 2) * A], i * 3);
    for (let k = 0; k < 3; k++) { beat[i * 6 + k] = ((40 + Math.floor(rnd() * 24)) / LOOP) * TAU; beat[i * 6 + 3 + k] = rnd() * TAU; }
    order[i] = (2 - y) * 0.3 + rnd() * 0.25; // the top layer breaks up first when the solid melts
  }
  // the gas: straight flights between the walls, a whole number of there-and-backs in a loop along each direction
  const NF = NL + NG, trips = new Float32Array(NF * 3), start = new Float32Array(NF * 3), leave = new Float32Array(NL);
  for (let i = 0; i < NF * 3; i++) { trips[i] = 6 + Math.floor(rnd() * 8); start[i] = rnd(); }
  for (let i = 0; i < NL; i++) leave[i] = rnd() * 0.55;
  const table = liquidTable(NL);

  const solidAt = (i: number, ph: number, amp: number, out: Vector3) => out.set(
    home[i * 3]! + amp * Math.sin(beat[i * 6]! * ph + beat[i * 6 + 3]!),
    home[i * 3 + 1]! + amp * Math.sin(beat[i * 6 + 1]! * ph + beat[i * 6 + 4]!),
    home[i * 3 + 2]! + amp * Math.sin(beat[i * 6 + 2]! * ph + beat[i * 6 + 5]!),
  );
  const liquidAt = (i: number, ph: number, out: Vector3) => {
    const u = (ph / LOOP) % 1, k = (1 - Math.abs(2 * u - 1)) * (FRAMES - 1), f = Math.min(FRAMES - 2, Math.floor(k)), w = k - f, a = (f * NL + i) * 3, b = a + NL * 3;
    return out.set(lerp(table[a]!, table[b]!, w), R + lerp(table[a + 1]!, table[b + 1]!, w), lerp(table[a + 2]!, table[b + 2]!, w));
  };
  const wave = (i: number, ph: number) => { const u = (trips[i]! * (ph / LOOP) + start[i]!) % 1; return 1 - Math.abs(2 * u - 1); };
  const gasAt = (i: number, ph: number, out: Vector3) => out.set(-HALF + 2 * HALF * wave(i * 3, ph), R + (H - 2 * R) * wave(i * 3 + 1, ph), -HALF + 2 * HALF * wave(i * 3 + 2, ph));

  // words: a name over each box, one note that goes to the box a step is about, and a frame round that box
  const names: Label[] = ['solid', 'liquid', 'gas'].map((text, i) => { const l = kit.label(text, { height: 0.017 }); l.position.set((i - 1) * DX, FLOOR + H + 0.03, 0); root.add(l); return l; });
  const note = kit.label('packed in rows', { height: 0.013, bg: 'yellow' }); note.position.set(0, 0.024, W / 2 + 0.04);
  root.add(note);
  const mark = kit.group(), hot = kit.mat('orange', { glow: 0.5 }), m = W / 2 + 0.01;
  for (const [x1, z1, x2, z2] of [[-m, -m, m, -m], [m, -m, m, m], [m, m, -m, m], [-m, m, -m, -m]] as const) { const r = kit.rod(kit.v(x1, FLOOR + 0.003, z1), kit.v(x2, FLOOR + 0.003, z2), 0.0026, hot); r.castShadow = false; mark.add(r); }
  root.add(mark);
  const NOTES = ['packed in rows', 'close, but sliding', 'far apart, flying'];

  const a = new Vector3(), b = new Vector3();
  let shownStep = -2, stepT = 0, phS = 0, phL = 0, phG = 0, phase = '';
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const s = exporting ? -1 : step;
      if (s !== shownStep) { shownStep = s; stepT = 0; if (s >= 0 && s <= 2) note.set(NOTES[s]!); }
      stepT += dt;
      // how lively: the slider, a slow wave of heat in the "hotter means faster" step, a strong heating in the last step
      let live = exporting ? 1 : clamp(values.heat ?? 2, 1, 5) / 2, heat = 0, rising = true;
      if (s === 3) { const w = 0.5 - 0.5 * Math.cos((stepT / 8) * TAU); live *= 0.45 + 1.5 * w; note.set(w > 0.5 ? 'hotter: faster' : 'cooler: slower'); }
      if (s === 4) { const c = stepT % 14; heat = smooth(1.5, 6, c) - smooth(10, 13, c); rising = c < 8; live *= 1 + 0.8 * heat; }
      if (exporting) phS = phL = phG = t; else { phS += dt * (0.6 + 0.4 * live); phL += dt * live; phG += dt * live; }
      const amp = Math.min(0.0034, 0.0007 + 0.0008 * live);

      for (let i = 0; i < NS; i++) {
        solidAt(i, phS, amp, a);
        if (heat > 0) { const k = smooth(0, 1, heat * 1.6 - order[i]!); if (k > 0) a.lerp(liquidAt(i, phL, b), k); } // melting: out of the rows, down into a pool
        solid[i]!.position.copy(a);
      }
      for (let i = 0; i < NL; i++) {
        liquidAt(i, phL, a);
        if (heat > 0) { const k = smooth(0, 1, heat * 1.6 - leave[i]!); if (k > 0) a.lerp(gasAt(i, phG, b), k); } // boiling: one by one they fly off
        liquid[i]!.position.copy(a);
      }
      for (let i = 0; i < NG; i++) gas[i]!.position.copy(gasAt(NL + i, phG, a));

      if (s === 4) {
        const now = heat < 0.03 ? 'cold' : heat > 0.97 ? 'hot' : rising ? 'up' : 'down';
        if (now !== phase) {
          phase = now;
          names[0]!.set(now === 'cold' ? 'solid' : now === 'hot' ? 'liquid' : now === 'up' ? 'melting' : 'freezing');
          names[1]!.set(now === 'cold' ? 'liquid' : now === 'hot' ? 'gas' : now === 'up' ? 'boiling' : 'condensing');
        }
      } else if (phase !== '') { phase = ''; names[0]!.set('solid'); names[1]!.set('liquid'); }

      mark.visible = s >= 0 && s <= 2;
      if (mark.visible) mark.position.x = (s - 1) * DX;
      note.visible = s >= 0 && s <= 3;
      note.position.x = s === 3 ? 0 : (s - 1) * DX;
    },
  };
}
