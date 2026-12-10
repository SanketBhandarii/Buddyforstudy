// The journey of food: the food canal as a clear schematic on a board in the shape of the upper body. A ball of
// food is chewed in the mouth, squeezed down the food pipe (a bulge with a tight ring behind it), churned in the
// stomach where it breaks into small beads, and carried along the folded small intestine. There bile from the liver
// and juice from the pancreas join it, and four of the beads pass through the wall into a blood vessel that leads to
// the liver. What is left goes round the large intestine, which takes water from it, and leaves through the anus.
// The pipes are see-through so that the food shows inside them. Everything is a function of the time alone: one
// journey takes the whole loop, and each step plays its own part of the journey again and again.
// The kit has no flat shape with a free outline (the board): that solid is made here.
import { CatmullRomCurve3, ExtrudeGeometry, Mesh, Shape, Vector2, Vector3, type BufferGeometry, type Group, type Object3D } from 'three';
import { TAU, lerp, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 24;
type P3 = readonly [number, number, number];
/** the part of the journey each step plays, in seconds of the whole journey */
const WINDOW: (readonly [number, number])[] = [[0, LOOP], [0, 5.6], [4.8, 9.3], [8.6, 18], [17.2, LOOP]];
const LIFT = 0.012;                        // the body stands on a thin foot
const MOUTH: P3 = [0, 0.425, 0.004];
const PIPE: P3[] = [[0, 0.408, -0.004], [0.003, 0.365, -0.006], [0.008, 0.325, -0.006], [0.022, 0.293, -0.002]];
const STOMACH = { at: [0.052, 0.262, 0.004], r: [0.056, 0.038, 0.026], turn: 0.45 } as const;
// the small intestine: from the stomach, behind the large intestine, then four rows from side to side
const SMALL: P3[] = [
  [0.006, 0.238, 0], [-0.02, 0.221, -0.002], [-0.033, 0.204, -0.006], [-0.035, 0.184, -0.011], [-0.04, 0.164, -0.009], [-0.03, 0.149, 0.002],
  [-0.004, 0.145, 0.004], [0.03, 0.147, 0.004], [0.06, 0.145, 0.004], [0.072, 0.134, 0.004],
  [0.06, 0.122, 0.004], [0.02, 0.1235, 0.004], [-0.02, 0.121, 0.004], [-0.06, 0.122, 0.004], [-0.072, 0.11, 0.004],
  [-0.06, 0.098, 0.004], [-0.02, 0.0995, 0.004], [0.02, 0.097, 0.004], [0.06, 0.098, 0.004], [0.072, 0.086, 0.004],
  [0.06, 0.074, 0.004], [0.02, 0.0755, 0.004], [-0.02, 0.073, 0.004], [-0.055, 0.075, 0.003], [-0.082, 0.08, 0], [-0.1, 0.084, -0.003],
];
// the large intestine: up the left, across (in front of the small intestine's first bend), down the right, to the anus
const LARGE: P3[] = [
  [-0.108, 0.06, -0.003], [-0.11, 0.09, -0.003], [-0.11, 0.13, -0.003], [-0.107, 0.162, -0.003], [-0.088, 0.18, 0], [-0.04, 0.183, 0.008], [0, 0.18, 0.011],
  [0.04, 0.183, 0.008], [0.088, 0.18, 0], [0.107, 0.162, -0.003], [0.11, 0.12, -0.003], [0.108, 0.08, -0.003], [0.092, 0.05, -0.003], [0.055, 0.037, -0.003],
  [0.02, 0.037, -0.003], [0.004, 0.031, -0.003], [0, 0.02, -0.003],
];
// the blood vessel that takes the digested food to the liver, and where on the rows of the small intestine its twigs begin
const VESSEL: P3[] = [[-0.004, 0.088, 0.027], [-0.01, 0.112, 0.03], [-0.022, 0.135, 0.032], [-0.036, 0.158, 0.035], [-0.05, 0.19, 0.037], [-0.06, 0.225, 0.036], [-0.064, 0.246, 0.03]];
const TAKEN: { at: P3; joins: number }[] = [{ at: [0.012, 0.0755, 0.004], joins: 0 }, { at: [0.03, 0.0975, 0.004], joins: 1 }, { at: [-0.04, 0.1215, 0.004], joins: 2 }, { at: [0.03, 0.147, 0.004], joins: 3 }];
const DUCT_END: P3 = [-0.033, 0.204, -0.006]; // where bile and the juice of the pancreas enter the small intestine
const BITS = 6;
const T = { chew: 2.0, pipe: [2.4, 5.0], orbit: 5.6, leave: 8.7, each: 0.35, small: 7.0, large: 5.0 } as const;

const UP = new Vector3(0, 1, 0), dd = new Vector3();
/** stretch a rod (axis y, one unit long) from a to b; nothing is made */
function span(rod: Object3D, a: Vector3, b: Vector3) {
  dd.subVectors(b, a);
  const len = dd.length();
  rod.position.copy(a).addScaledVector(dd, 0.5);
  rod.scale.y = Math.max(1e-6, len);
  if (len > 1e-9) rod.quaternion.setFromUnitVectors(UP, dd.multiplyScalar(1 / len));
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.2));
  const own: BufferGeometry[] = [];
  const v = (p: P3) => kit.v(p[0], p[1], p[2]);
  const way = (pts: P3[]) => new CatmullRomCurve3(pts.map(v), false, 'catmullrom', 0.5);
  const foot = kit.cyl(1, 0.012, kit.mat('sand', { rough: 0.9 }), 40); foot.scale.set(0.15, 1, 0.045); foot.position.set(0, 0.004 + 0.006, -0.02);
  root.add(foot);
  const body = kit.group(); body.position.y = LIFT; root.add(body);

  // the board: the outline of a head and the upper body, seen from the front
  const half: [number, number][] = [[0.05, 0.004], [0.112, 0.004], [0.134, 0.018], [0.141, 0.06], [0.143, 0.16], [0.141, 0.27], [0.131, 0.31], [0.096, 0.34], [0.046, 0.355], [0.031, 0.368], [0.031, 0.384], [0.046, 0.4], [0.058, 0.425], [0.06, 0.45], [0.05, 0.478], [0.03, 0.495]];
  const ringPts = [kit.v(0, 0.004, 0), ...half.map(([x, y]) => kit.v(x, y, 0)), kit.v(0, 0.502, 0), ...half.slice().reverse().map(([x, y]) => kit.v(-x, y, 0))];
  const outline = new CatmullRomCurve3(ringPts, true, 'catmullrom', 0.5).getPoints(200).map((p) => new Vector2(p.x, p.y));
  const boardG = new ExtrudeGeometry(new Shape(outline), { depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 });
  boardG.translate(0, 0, -0.031); own.push(boardG);
  const board = new Mesh(boardG, kit.mat('#fff3e2', { rough: 0.95, glow: 0.22 })); board.castShadow = true;
  body.add(board);
  const inkM = kit.mat('ink');
  for (const side of [-1, 1]) { const eye = kit.ball(0.0055, inkM, 12); eye.position.set(side * 0.022, 0.462, -0.021); eye.scale.z = 0.5; eye.castShadow = false; body.add(eye); }

  // the mouth (it opens and shuts as it chews), the food pipe and the stomach
  const mouth = kit.ball(1, kit.mat('#b03a52', { rough: 0.7 }), 20); mouth.position.set(0, 0.425, -0.02); mouth.castShadow = false;
  const pinkM = kit.mat('#f08a9a', { opacity: 0.46, rough: 0.45 });
  const pipeWay = way(PIPE);
  const pipe = kit.tube(PIPE.map(v), 0.011, pinkM, false, 40); pipe.castShadow = false;
  const stomach = kit.ball(1, kit.mat('#ee7f93', { opacity: 0.46, rough: 0.45 }), 32); stomach.position.set(...STOMACH.at); stomach.rotation.z = STOMACH.turn; stomach.castShadow = false;
  // the wave in the food pipe: a bulge round the food, and a tight ring just behind it
  const bulge = kit.ball(1, pinkM, 20); bulge.castShadow = false;
  const tight = kit.ring(0.0105, 0.0042, kit.mat('#c2405c', { rough: 0.6 }), 28); tight.castShadow = false;
  body.add(mouth, pipe, stomach, bulge, tight);

  // the liver and the pancreas, beside the canal, and the thin duct that brings bile down from the liver
  const liver = kit.ball(1, kit.mat('#a9302b', { rough: 0.6 }), 28); liver.position.set(-0.07, 0.264, 0.004); liver.scale.set(0.06, 0.036, 0.026); liver.rotation.z = -0.16;
  const pancreas = kit.ball(1, kit.mat('#f1c14a', { rough: 0.6 }), 20); pancreas.position.set(0.036, 0.2135, -0.009); pancreas.scale.set(0.043, 0.0115, 0.011); pancreas.rotation.z = 0.12; pancreas.castShadow = false;
  const bileWay = way([[-0.052, 0.238, 0.012], [-0.044, 0.222, 0.008], DUCT_END]);
  const juiceWay = way([[0, 0.2115, -0.006], [-0.016, 0.209, -0.006], DUCT_END]);
  const duct = kit.tube([kit.v(-0.052, 0.238, 0.012), kit.v(-0.044, 0.222, 0.008), v(DUCT_END)], 0.0028, kit.mat('#3f9a4a', { rough: 0.6 }), false, 12); duct.castShadow = false;
  body.add(liver, pancreas, duct);

  // the two intestines
  const smallWay = way(SMALL), largeWay = way(LARGE);
  const small = kit.tube(SMALL.map(v), 0.0105, kit.mat('#f6ad6c', { opacity: 0.48, rough: 0.45 }), false, 260); small.castShadow = false;
  const large = kit.tube(LARGE.map(v), 0.017, kit.mat('#b58fd6', { opacity: 0.5, rough: 0.45 }), false, 150); large.castShadow = false;
  body.add(small, large);

  // the blood vessel to the liver, with a twig from each place where food is taken in
  const bloodM = kit.mat('red', { rough: 0.5 });
  const vessel = kit.tube(VESSEL.map(v), 0.0042, bloodM, false, 40); vessel.castShadow = false;
  body.add(vessel);
  const nearest = (curve: CatmullRomCurve3, to: Vector3) => { let best = 0, d = 1e9; const p = new Vector3(); for (let i = 0; i <= 600; i++) { curve.getPointAt(i / 600, p); const x = p.distanceTo(to); if (x < d) { d = x; best = i / 600; } } return best; };
  const taken = TAKEN.map(({ at, joins }) => {
    const u = nearest(smallWay, v(at)), from = kit.v(at[0], at[1], at[2] + 0.0105), join = v(VESSEL[joins]!);
    const mid = from.clone().lerp(join, 0.5); mid.z = join.z;
    const twig = kit.tube([from, mid, join], 0.003, bloodM, false, 10); twig.castShadow = false; body.add(twig);
    return { u, way: new CatmullRomCurve3([from, mid, ...VESSEL.slice(joins).map(v)], false, 'catmullrom', 0.5) };
  });

  // the food: one ball, the small beads it breaks into, the digested food that goes into the blood, and the waste
  const foodM = kit.mat('#6b3f1a', { rough: 0.6 });
  const bead = (r: number, m: Mesh['material'], detail = 12) => { const x = kit.ball(r, m as never, detail); x.castShadow = false; x.visible = false; body.add(x); return x; };
  const ball = bead(0.0125, foodM, 18);
  const bits = Array.from({ length: BITS }, () => bead(0.0062, foodM));
  const goodM = kit.mat('yellow', { glow: 0.7, rough: 0.4 });
  const goods = taken.map(() => bead(0.0058, goodM));
  const waste = [0, 1].map(() => bead(0.0078, kit.mat('#3d2812', { rough: 0.7 })));
  const waterM = kit.mat('blue', { glow: 0.25, rough: 0.35 });
  const WET = [0.16, 0.45, 0.7];                        // where along the large intestine water is taken in
  const waters = WET.map(() => bead(0.0062, waterM));
  const biles = [0, 1, 2].map(() => bead(0.0062, kit.mat('#3f9a4a', { glow: 0.3, rough: 0.5 })));
  const juices = [0, 1, 2].map(() => bead(0.0062, kit.mat('white', { glow: 0.35, rough: 0.5 })));

  // names: a card, and a thin line to the part
  const note = (text: string, at: P3, to?: P3) => {
    const label = kit.label(text, { height: 0.0155 }); label.position.set(...at);
    const g = kit.group(label), from = v(at);
    // the line leaves from the lower or upper edge of the card, so it never runs across the words
    if (to) from.y += to[1] < at[1] ? -0.0105 : 0.0105;
    let line: Mesh | undefined;
    if (to) { line = kit.rod(from, v(to), 0.001, inkM); line.castShadow = false; g.add(line); }
    body.add(g);
    return { g, label, line, from };
  };
  const nMouth = note('Mouth', [0.13, 0.46, 0.03], [0.028, 0.427, -0.01]);
  const nPipe = note('Food pipe', [-0.135, 0.39, 0.03], [-0.006, 0.36, 0.004]);
  const nLiver = note('Liver', [-0.175, 0.335, 0.04], [-0.095, 0.278, 0.024]);
  const nStomach = note('Stomach', [0.175, 0.335, 0.04], [0.085, 0.285, 0.022]);
  const nPancreas = note('Pancreas', [0.19, 0.245, 0.04], [0.07, 0.218, 0]);
  const nSmall = note('Small intestine', [-0.19, 0.215, 0.05], [-0.062, 0.122, 0.014]);
  const nLarge = note('Large intestine', [0.195, 0.16, 0.05], [0.118, 0.125, 0.008]);
  const nAnus = note('Anus', [0.13, 0.03, 0.06], [0.006, 0.02, 0.01]);
  const nTight = note('The wall squeezes\nbehind the food', [0.15, 0.385, 0.04], [0.02, 0.35, 0]);
  const nChurn = note('Food is churned', [0.17, 0.2, 0.05]);
  const nBlood = note('Into the blood', [0.17, 0.085, 0.07], [-0.008, 0.1, 0.03]);
  const nWater = note('Water is taken in', [-0.17, 0.055, 0.07]);
  const notes = [nMouth, nPipe, nLiver, nStomach, nPancreas, nSmall, nLarge, nAnus, nTight, nChurn, nBlood, nWater];
  const SHOW = [
    [nMouth, nPipe, nLiver, nStomach, nPancreas, nSmall, nLarge, nAnus],
    [nMouth, nPipe, nTight],
    [nStomach, nChurn],
    [nLiver, nPancreas, nSmall, nBlood],
    [nLarge, nAnus, nWater],
  ];
  const setText = (l: Label, text: string) => l.set(text);

  const p = new Vector3(), q = new Vector3(), mouthAt = v(MOUTH), smallStart = v(SMALL[0]!);
  const cosT = Math.cos(STOMACH.turn), sinT = Math.sin(STOMACH.turn);
  /** a place inside the stomach: round its middle by the angle `a`, `r` of the way out to the wall */
  const inStomach = (a: number, r: number, out: Vector3) => {
    const x = 0.034 * r * Math.cos(a), y = 0.02 * r * Math.sin(a);
    return out.set(STOMACH.at[0] + x * cosT - y * sinT, STOMACH.at[1] + x * sinT + y * cosT, STOMACH.at[2] + 0.006 * Math.sin(2 * a));
  };
  const show = (m: Mesh, size: number) => { m.visible = size > 0.02; m.scale.setScalar(Math.max(0.02, size)); };

  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step, win = WINDOW[s] ?? WINDOW[0]!;
      const c = win[0] + (t % (win[1] - win[0])); // where the journey is, in seconds of the whole journey

      // the mouth chews, then rests shut until the next ball of food
      const chewing = 1 - smooth(2.0, 2.5, c) + smooth(LOOP - 0.7, LOOP - 0.1, c), bite = Math.abs(Math.cos(TAU * c));
      mouth.scale.set(0.03, 0.016 * lerp(0.3, 0.55 + 0.45 * bite, chewing), 0.006);

      // the ball of food: in the mouth, down the food pipe, round and round in the stomach while it breaks up
      const turn = 2.3 + 2.4 * (c - T.orbit);
      if (c < T.chew) ball.position.copy(mouthAt);
      else if (c < T.pipe[0]) { pipeWay.getPointAt(0, q); ball.position.lerpVectors(mouthAt, q, (c - T.chew) / (T.pipe[0] - T.chew)); }
      else if (c < T.pipe[1]) pipeWay.getPointAt((c - T.pipe[0]) / (T.pipe[1] - T.pipe[0]), ball.position);
      else { pipeWay.getPointAt(1, q); inStomach(turn, 0.8, p); ball.position.lerpVectors(q, p, smooth(T.pipe[1], T.orbit, c)); }
      const whole = smooth(0, 0.35, c) * (1 - smooth(6.2, 8.0, c));
      show(ball, whole);
      if (c < T.chew) ball.scale.y *= 0.75 + 0.25 * bite;
      // the wave that pushes it down the pipe
      const inPipe = smooth(T.pipe[0] - 0.15, T.pipe[0] + 0.15, c) * (1 - smooth(T.pipe[1] - 0.25, T.pipe[1], c));
      const along = Math.min(1, Math.max(0, (c - T.pipe[0]) / (T.pipe[1] - T.pipe[0])));
      pipeWay.getPointAt(along, bulge.position); bulge.visible = inPipe > 0.02; bulge.scale.set(0.0175 * inPipe, 0.023 * inPipe, 0.0175 * inPipe);
      pipeWay.getPointAt(Math.max(0, along - 0.17), tight.position); tight.visible = inPipe > 0.5 && along > 0.17;
      // the stomach churns while food is in it
      const busy = smooth(5.0, 5.6, c) * (1 - smooth(8.9, 9.6, c)), churn = 0.07 * busy * Math.sin((c - 5) * TAU / 1.15);
      stomach.scale.set(STOMACH.r[0] * (1 + churn), STOMACH.r[1] * (1 - churn), STOMACH.r[2]);

      // the small beads: they appear in the stomach, leave it one after another, and go along the small intestine
      for (let i = 0; i < BITS; i++) {
        const m = bits[i]!, born = 6.0 + 0.22 * i, leaves = T.leave + T.each * i, u = (c - leaves - 0.6) / T.small;
        let size = smooth(born, born + 0.6, c);
        if (u <= 0) { inStomach(turn - 0.8 - i * 0.97, 0.55 + 0.4 * ((i * 3) % 4) / 3, p); m.position.lerpVectors(p, smallStart, smooth(leaves, leaves + 0.6, c)); }
        else {
          const stop = i < taken.length ? taken[i]!.u : 1;
          smallWay.getPointAt(Math.min(u, stop, 0.9999), m.position);
          size *= i < taken.length ? 1 - smooth(stop - 0.012, stop, u) : 1 - smooth(0.975, 1, u);
        }
        show(m, size);
      }
      // the digested food goes through the wall into the blood, and with the blood to the liver
      for (let i = 0; i < goods.length; i++) {
        const k = (c - (T.leave + T.each * i + 0.6 + T.small * taken[i]!.u)) / 2.6, inside = Math.min(0.9999, Math.max(0, k));
        taken[i]!.way.getPointAt(inside, goods[i]!.position);
        show(goods[i]!, k > 0 && k < 1 ? smooth(0, 0.06, k) * (1 - smooth(0.85, 1, k)) : 0);
      }
      // bile from the liver and juice from the pancreas enter the small intestine, three times
      for (let n = 0; n < 3; n++) {
        const kb = (c - 9.2 - 1.6 * n) / 1.3, kj = (c - 9.8 - 1.6 * n) / 1.1;
        bileWay.getPointAt(Math.min(0.9999, Math.max(0, kb)), biles[n]!.position); show(biles[n]!, kb > 0 && kb < 1 ? smooth(0, 0.1, kb) * (1 - smooth(0.85, 1, kb)) : 0);
        juiceWay.getPointAt(Math.min(0.9999, Math.max(0, kj)), juices[n]!.position); show(juices[n]!, kj > 0 && kj < 1 ? smooth(0, 0.1, kj) * (1 - smooth(0.85, 1, kj)) : 0);
      }
      // what is left goes round the large intestine, which takes water from it, and out through the anus
      const end = T.leave + T.each * (BITS - 2) + 0.6 + T.small; // when the first of the waste enters the large intestine
      for (let j = 0; j < 2; j++) {
        const w = (c - end - T.each * j) / T.large;
        largeWay.getPointAt(Math.min(0.9999, Math.max(0, w)), waste[j]!.position);
        show(waste[j]!, smooth(-0.02, 0.02, w) * (1 - smooth(1.0, 1.1, w)));
      }
      for (let n = 0; n < waters.length; n++) {
        const k = (c - end - T.large * WET[n]!) / 1.3, m = waters[n]!;
        largeWay.getPointAt(WET[n]!, m.position);
        const out = Math.min(1, Math.max(0, k)); m.position.z += 0.017 + 0.035 * out; m.position.y += 0.012 * out;
        show(m, k > 0 && k < 1 ? smooth(0, 0.15, k) * (1 - smooth(0.7, 1, k)) : 0);
      }

      // the names
      const set = SHOW[s] ?? SHOW[0]!;
      for (const n of notes) n.g.visible = set.includes(n);
      nTight.g.visible = s === 1 && tight.visible;
      if (nTight.g.visible) span(nTight.line!, nTight.from, tight.position);
      nChurn.g.visible = s === 2 && busy > 0.5;
      setText(nLiver.label, s === 3 ? 'Liver: bile' : 'Liver');
      setText(nPancreas.label, s === 3 ? 'Pancreas: juice' : 'Pancreas');
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
