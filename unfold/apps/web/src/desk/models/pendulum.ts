// A simple pendulum (NCERT Curiosity 7, Fig. 8.7; Science 9, the pendulum's energy): a bob on a thread swings from a
// stand, in the plane that faces the reader. The angle goes as a0 cos(phase), the swing of small angles, and the
// time period is the book's T = 2 pi sqrt(L / g) for the thread's real length, shown SLOW times slower.
// The bars: potential energy goes as the height of the bob above its lowest place, L (1 - cos angle); kinetic energy
// is what is left of the total, so the two always add up to the same pile. The air takes nothing here.
import { Vector3 } from 'three';
import { TAU, clamp, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 2.69;                 // seconds: one oscillation of the 20 cm pendulum in slow motion
const G = 9.8;
const SLOW = LOOP / (TAU * Math.sqrt(0.2 / G)); // 3 times slower than real
const PX = -0.06, YP = 0.335;      // the point the thread hangs from
const BOB = 0.022;
const BAR = 4.4;                   // a bar's height for each metre the bob is lifted
const BW = 0.034;                  // a bar's width
const BX = [0.106, 0.149, 0.192];  // potential, kinetic, the two stacked
const VREF = 0.61 * Math.sqrt(G * 0.24); // the fastest the bob ever goes, metres a second

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.236));
  const metal = kit.mat('metal', { metal: 0.55, rough: 0.35 }), dark = kit.mat('dark');

  // ---- the stand: a heavy base behind, an upright rod and an arm that reaches forward
  const base = kit.box(0.14, 0.014, 0.085, kit.mat('brown', { rough: 0.8 })); base.position.set(PX, 0.011, -0.085);
  const rod = kit.cyl(0.0055, YP + 0.012, metal, 16); rod.position.set(PX, 0.018 + (YP + 0.012) / 2, -0.095);
  const arm = kit.rod(kit.v(PX, YP + 0.014, -0.106), kit.v(PX, YP + 0.014, 0.008), 0.0045, metal);
  const boss = kit.box(0.02, 0.02, 0.02, dark); boss.position.set(PX, YP + 0.014, -0.095);
  const clamp1 = kit.box(0.014, 0.018, 0.012, dark); clamp1.position.set(PX, YP + 0.008, 0);
  root.add(base, rod, arm, boss, clamp1);

  // ---- the pendulum: it turns about the point it hangs from
  const swing = kit.group(); swing.position.set(PX, YP, 0);
  const thread = kit.cyl(0.0015, 1, kit.mat('ink'), 8);
  const bob = kit.ball(BOB, kit.mat('red', { rough: 0.35, metal: 0.2 }), 28);
  swing.add(thread, bob);
  root.add(swing);

  // ---- step 0: the two ends of the swing as pale bobs, the middle as a dashed line
  const pale = kit.mat('red', { opacity: 0.28, rough: 0.6 });
  const ends = [-1, 1].map(() => { const g = kit.ball(BOB, pale, 20); g.castShadow = false; root.add(g); return g; });
  const mid = kit.group(); mid.position.set(PX, YP, 0);
  for (let i = 0; i < 9; i++) { const d = kit.cyl(0.0011, 0.5 / 9, dark, 6); d.position.y = -(i + 0.5) / 9; d.castShadow = false; mid.add(d); }
  root.add(mid);
  const names = ['A', 'O', 'B'].map((n) => { const l = kit.label(n, { height: 0.017 }); root.add(l); return l; });
  const lCount = kit.label('oscillations: 0', { height: 0.014, bg: 'yellow' }); lCount.position.set(PX, YP + 0.05, 0);
  const lPeriod = kit.label('time period 0.90 s', { height: 0.014, bg: 'yellow' }); lPeriod.position.set(PX, YP + 0.05, 0);
  root.add(lCount, lPeriod);

  // ---- the energy: a level line at the bob's lowest place, an arrow for its speed, and the bars
  const level = kit.rod(kit.v(PX - 0.16, 0, 0), kit.v(PX + 0.15, 0, 0), 0.001, kit.mat('grey')); level.castShadow = false;
  const speed = kit.arrow(kit.v(), kit.v(0.01, 0, 0), 'green', 0.0034);
  root.add(level, speed);
  const BZ = -0.075; // the bars stand behind the plane of the swing, so that a phone's lesson card does not hide them
  const bars = kit.group(); bars.position.z = BZ;
  root.add(bars);
  const blue = kit.mat('blue', { rough: 0.5 }), orange = kit.mat('orange', { rough: 0.5 }), glass = kit.mat('glass', { opacity: 0.28, rough: 0.2 });
  const pe = kit.box(BW, 1, BW, blue), ke = kit.box(BW, 1, BW, orange), pe2 = kit.box(BW, 1, BW, blue), ke2 = kit.box(BW, 1, BW, orange);
  const frames = BX.map((x) => { const f = kit.box(BW + 0.004, 1, BW + 0.004, glass); f.castShadow = false; f.position.x = x; return f; });
  const plates = BX.map((x) => { const plate = kit.box(BW + 0.012, 0.005, BW + 0.012, dark); plate.position.set(x, 0.0065, 0); bars.add(plate); return plate; });
  pe.position.x = BX[0]!; ke.position.x = BX[1]!; pe2.position.x = ke2.position.x = BX[2]!;
  bars.add(pe, ke, pe2, ke2, ...frames);
  const tags = ([['potential', 'blue'], ['kinetic', 'orange'], ['total', 'ink']] as const).map(([name, color], i) => { const l = kit.label(name, { height: 0.0125, color }); l.position.set(BX[i]!, 0.1, BZ); root.add(l); return l; });

  const from = new Vector3(), to = new Vector3();
  const Y0 = 0.009; // the bars stand on their plates
  let phase = 0, shownL = -1, shownN = -1, step0 = -1, phase0 = 0;
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const s = exporting ? 3 : step;
      const L = exporting ? 0.2 : clamp(values.len ?? 20, 6, 24) / 100;
      const a0 = ((exporting ? 30 : clamp(values.angle ?? 30, 10, 35)) * Math.PI) / 180;
      const T = TAU * Math.sqrt(L / G); // the real time period, in seconds
      if (exporting) phase = (t / LOOP) * TAU; else phase += (dt * TAU) / (T * SLOW);
      if (s !== step0) { step0 = s; phase0 = phase; shownN = -1; }
      const th = -a0 * Math.cos(phase); // it starts at A, on the left
      swing.rotation.z = th;
      thread.scale.y = L - BOB * 0.5; thread.position.y = -(L - BOB * 0.5) / 2;
      bob.position.y = -L;

      // step 0 and 1: the ends, the middle, the count and the time
      const marks = s <= 1 && !exporting, sx = Math.sin(a0) * L, cy = YP - Math.cos(a0) * L;
      ends[0]!.visible = ends[1]!.visible = mid.visible = marks;
      ends[0]!.position.set(PX - sx, cy, 0); ends[1]!.position.set(PX + sx, cy, 0);
      mid.scale.y = L + 0.03;
      for (const n of names) n.visible = !exporting;
      names[0]!.position.set(PX - sx - 0.012, cy - 0.046, 0); names[1]!.position.set(PX, YP - L - 0.05, 0); names[2]!.position.set(PX + sx + 0.012, cy - 0.046, 0);
      lCount.visible = s === 0 && !exporting;
      if (lCount.visible) { const n = Math.floor((phase - phase0) / TAU + 0.02); if (n !== shownN) { shownN = n; lCount.set(`oscillations: ${n}`); } }
      lPeriod.visible = (s === 1 || s === 4) && !exporting;
      if (lPeriod.visible && L !== shownL) { shownL = L; lPeriod.set(`time period ${T.toFixed(2)} s`); }

      // the energy: how high the bob is above its lowest place, and what is left for its motion
      const energy = s >= 2, top = L * (1 - Math.cos(a0)), h = L * (1 - Math.cos(th));
      const P = Math.max(1e-4, BAR * h), K = Math.max(1e-4, BAR * (top - h)), E = BAR * top;
      level.visible = energy; level.position.y = YP - L;
      const v = a0 * Math.sqrt(G * L) * Math.sin(phase), len = (0.075 * Math.abs(v)) / VREF, way = v >= 0 ? 1 : -1;
      const bx = PX + Math.sin(th) * L, by = YP - Math.cos(th) * L, tx = Math.cos(th) * way, ty = Math.sin(th) * way;
      from.set(bx + tx * (BOB + 0.003), by + ty * (BOB + 0.003), 0); to.set(bx + tx * (BOB + 0.003 + len), by + ty * (BOB + 0.003 + len), 0);
      speed.set(from, to); speed.visible = energy && len > 0.007;
      bars.visible = energy;
      pe.scale.y = P; pe.position.y = Y0 + P / 2;
      ke.scale.y = K; ke.position.y = Y0 + K / 2;
      const stack = s >= 3;
      ke2.visible = pe2.visible = frames[2]!.visible = plates[2]!.visible = stack;
      ke2.scale.y = K; ke2.position.y = Y0 + K / 2;
      pe2.scale.y = P; pe2.position.y = Y0 + K + P / 2;
      for (const f of frames) { f.scale.y = E + 0.003; f.position.y = Y0 + (E + 0.003) / 2; }
      tags[0]!.visible = tags[1]!.visible = energy; tags[2]!.visible = stack;
      for (let i = 0; i < 3; i++) tags[i]!.position.y = Y0 + E + 0.022 + (i === 1 ? 0.026 : 0); // the middle name stands higher, clear of its neighbours
    },
  };
}
