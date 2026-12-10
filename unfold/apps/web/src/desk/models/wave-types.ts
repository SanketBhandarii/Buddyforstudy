// Two rows of beads with a wave running along each, from left to right (+x). In the back row the beads move up and
// down: a transverse wave, y = A sin(kx - wt). In the front row they slide back and forth on a rail: a longitudinal
// wave, with the displacement along the row s = A cos(kx - wt), so that a compression (a bunch of beads) is level
// with a crest of the other row. One bead of each row is red: it only moves about its own place.
import type { Group, Mesh, Vector3 } from 'three';
import { TAU, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 5, PERIOD = 2.5;       // seconds: the loop is two swings of a bead
const N = 21;                       // beads in a row
const LEN = 0.4, WAVE = 0.2;        // the row's length, and one wavelength
const K = TAU / WAVE;
const YT = 0.168, ZT = -0.05, AT = 0.034;   // the transverse row: its height, how far back it is, how far a bead rises
const YL = 0.07, ZL = 0.065, AL = 0.0175;   // the longitudinal row: the same, and how far a bead slides
const RED_T = 6, RED_L = 14;        // the red bead of each row

const mod = (v: number, m: number) => ((v % m) + m) % m;

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.236));
  const grey = kit.mat('grey'), dark = kit.mat('dark'), red = kit.mat('red', { rough: 0.45 });

  // ---- each row hangs between two posts: a thin line marks where the beads rest
  ([[YT, ZT], [YL, ZL]] as [number, number][]).forEach(([y, z], row) => {
    for (const s of [-1, 1]) {
      const x = s * (LEN / 2 + 0.018);
      const post = kit.cyl(0.0035, y - 0.004, grey, 12); post.position.set(x, (y + 0.004) / 2, z);
      const top = kit.ball(0.0065, grey, 14); top.position.set(x, y, z);
      const foot = kit.cyl(0.015, 0.005, grey, 24); foot.position.set(x, 0.0065, z);
      root.add(post, top, foot);
    }
    const rail = kit.rod(kit.v(-LEN / 2 - 0.018, y, z), kit.v(LEN / 2 + 0.018, y, z), row ? 0.0016 : 0.001, row ? dark : grey); rail.castShadow = false;
    root.add(rail);
  });

  // ---- the beads
  const x0: number[] = [], top: Mesh[] = [], front: Mesh[] = [];
  const blue = kit.mat('blue', { rough: 0.45 }), teal = kit.mat('teal', { rough: 0.45 });
  for (let i = 0; i < N; i++) {
    const x = -LEN / 2 + (i * LEN) / (N - 1);
    x0.push(x);
    const a = kit.ball(0.0072, i === RED_T ? red : blue, 16); a.position.set(x, YT, ZT);
    const b = kit.ball(0.0064, i === RED_L ? red : teal, 16); b.position.set(x, YL, ZL);
    top.push(a); front.push(b);
    root.add(a, b);
  }

  // ---- the red beads' own places: a short track that each one keeps to
  const trackMat = kit.mat('orange', { rough: 0.6 });
  const track = (from: Vector3, to: Vector3): Group => {
    const g = kit.group(kit.rod(from, to, 0.0013, trackMat));
    for (const p of [from, to]) { const end = kit.ball(0.003, trackMat, 10); end.position.copy(p); g.add(end); }
    g.traverse((o) => { o.castShadow = false; });
    return g;
  };
  const xT = x0[RED_T]!, xL = x0[RED_L]!;
  const trackT = track(kit.v(xT, YT - AT - 0.012, ZT - 0.009), kit.v(xT, YT + AT + 0.012, ZT - 0.009));
  const trackL = track(kit.v(xL - AL - 0.008, YL + 0.014, ZL), kit.v(xL + AL + 0.008, YL + 0.014, ZL));
  root.add(trackT, trackL);

  // ---- hoops that ride on a crest and on a compression: the pattern that travels
  const hoopMat = kit.mat('yellow', { glow: 0.6 });
  const hoopT = kit.ring(0.017, 0.0018, hoopMat, 40); hoopT.rotation.x = 0; hoopT.castShadow = false;
  const hoopL = kit.ring(0.021, 0.0018, hoopMat, 40); hoopL.rotation.x = 0; hoopL.scale.x = 1.35; hoopL.castShadow = false;
  const way = kit.arrow(kit.v(-0.085, 0.012, 0.165), kit.v(0.085, 0.012, 0.165), 'orange', 0.0036);
  root.add(hoopT, hoopL, way);

  // ---- one wavelength: a bar from crest to crest, and one from compression to compression
  const bar = (): Group => {
    const g = kit.group(kit.rod(kit.v(0, 0, 0), kit.v(WAVE, 0, 0), 0.0014, dark));
    for (const x of [0, WAVE]) g.add(kit.rod(kit.v(x, -0.012, 0), kit.v(x, 0.006, 0), 0.0014, dark));
    g.traverse((o) => { o.castShadow = false; });
    return g;
  };
  const barT = bar(), barL = bar();
  root.add(barT, barL);

  const text = (t: string, o: Parameters<Kit['label']>[1] = {}) => { const l = kit.label(t, { height: 0.014, ...o }); root.add(l); return l; };
  const nameT = text('transverse wave', { color: 'blue' }); nameT.position.set(-LEN / 2 + 0.04, YT + AT + 0.04, ZT);
  const nameL = text('longitudinal wave', { color: 'teal' }); nameL.position.set(-LEN / 2 + 0.05, YL + 0.04, ZL);
  const lWay = text('the wave travels'); lWay.position.set(0, 0.04, 0.165);
  const lCrest = text('crest'), lTrough = text('trough'), lBunch = text('compression'), lGap = text('rarefaction');
  const lUp = text('up and down', { bg: 'yellow' }); lUp.position.set(xT - 0.005, YT - AT - 0.034, ZT);
  const lBack = text('back and forth', { bg: 'yellow' }); lBack.position.set(xL, YL + 0.04, ZL);
  const lWaveT = text('wavelength', { bg: 'yellow' }), lWaveL = text('wavelength', { bg: 'yellow' });

  let turns = 0, ampT = 1, ampL = 1;
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step;
      // how many swings the beads have made (the last step runs at half speed), and how strongly each row waves
      if (exporting) { turns = t / PERIOD; ampT = ampL = 1; }
      else {
        turns += (dt / PERIOD) * (s === 4 ? 0.5 : 1);
        const ease = Math.min(1, dt * 5);
        ampT += ((s === 2 ? 0 : 1) - ampT) * ease; ampL += ((s === 1 ? 0 : 1) - ampL) * ease;
      }
      const w = turns * TAU;
      for (let i = 0; i < N; i++) {
        const a = K * x0[i]! - w;
        top[i]!.position.y = YT + AT * ampT * Math.sin(a);
        front[i]!.position.x = x0[i]! + AL * ampL * Math.cos(a);
      }

      // a crest (and, level with it, a compression) is where kx - wt is a quarter turn
      const crest = WAVE * (0.25 + turns);
      const ride = -LEN / 2 + mod(crest + LEN / 2, LEN), low = -LEN / 2 + mod(crest + WAVE / 2 + LEN / 2, LEN), first = -LEN / 2 + mod(crest + LEN / 2, WAVE);
      const showT = s === 1, showL = s === 2, stay = s === 3 && !exporting, wave = s === 4;
      lCrest.visible = lTrough.visible = lUp.visible = showT;
      lCrest.position.set(ride, YT + AT + 0.026, ZT); lTrough.position.set(low, YT - AT - 0.026, ZT);
      lBunch.visible = lGap.visible = lBack.visible = showL;
      lBunch.position.set(ride, YL - 0.03, ZL); lGap.position.set(low, YL - 0.03, ZL);
      trackT.visible = showT || stay; trackL.visible = showL || stay;
      hoopT.visible = stay; hoopL.visible = stay;
      hoopT.position.set(ride, YT + AT, ZT); hoopL.position.set(ride, YL, ZL);
      way.visible = lWay.visible = s === 0 || stay;
      nameT.visible = s === 0 || stay; nameL.visible = s === 0 || stay;
      barT.visible = barL.visible = lWaveT.visible = lWaveL.visible = wave;
      barT.position.set(first, YT + AT + 0.024, ZT); lWaveT.position.set(first + WAVE / 2, YT + AT + 0.046, ZT);
      barL.position.set(first, YL + 0.026, ZL); lWaveL.position.set(first + WAVE / 2, YL + 0.048, ZL);
    },
  };
}
