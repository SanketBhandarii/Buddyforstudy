// How a flower is pollinated: a large flower cut open (its two front petals are taken away and the front half of its
// ovary is cut off, so the ovules show), and a second, smaller flower of the same kind beside it. A bee picks up
// pollen on the anthers of the small flower, flies to the large one and leaves pollen on its stigma. A pollen tube
// grows down through the see-through style into the ovary and reaches an ovule; the male gamete goes down the tube;
// the ovule becomes a seed and the ovary swells into a fruit. Then it all begins again.
// Everything is a function of the time alone: one round takes the whole loop, and each step plays its own part of it.
import { CatmullRomCurve3, Vector3, type Mesh, type Object3D } from 'three';
import { TAU, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 20;
type P3 = readonly [number, number, number];
/** the part of the round each step plays, in seconds of the whole round */
const WINDOW: (readonly [number, number])[] = [[0, LOOP], [0.1, 2.3], [0.4, 8.6], [5.6, 13.2], [12.2, 19.4]];
const MAIN_X = 0.08, MAIN_SIZE = 1.3;               // where the large flower stands, and how much larger than the pattern it is
const OTHER: P3 = [-0.15, 0, 0.005], OTHER_SIZE = 0.74; // the small flower: its place and its size beside the large one
const BASE = 0.103;                                 // the height at which petals, sepals and stamens grow from the stalk
const OVARY = { y: 0.146, r: [0.037, 0.046, 0.037] } as const;
const STYLE = [0.188, 0.3] as const, STIGMA = 0.306;
const ANTHER = { r: 0.07, y: 0.262 };
const OVULES: P3[] = [[-0.013, 0.12, 0.005], [0.013, 0.12, 0.005], [-0.0155, 0.146, 0.005], [0.0155, 0.146, 0.005], [-0.012, 0.172, 0.005], [0.012, 0.172, 0.005]];
const OVULE = [0.0095, 0.011, 0.0095] as const;
const CUT_STAMENS = [64, 180, 296];                 // round the cut flower, where its stamens stand
const TARGET = 2;                                   // the ovule the pollen tube grows to
const T = { pick: 1.0, off: 2.0, land: 4.5, away: 6.2, home: 10, grow: [7, 11], reach: [11, 12.3], gamete: [12.6, 14.4], seed: [15.4, 18.6], reset: [19.2, 19.8] } as const;

const UP = new Vector3(0, 1, 0), dd = new Vector3();
/** stretch a rod (axis y, one unit long) from a to b; nothing is made */
function span(rod: Object3D, a: Vector3, b: Vector3) {
  dd.subVectors(b, a);
  const len = dd.length();
  rod.position.copy(a).addScaledVector(dd, 0.5);
  rod.scale.y = Math.max(1e-6, len);
  if (len > 1e-9) rod.quaternion.setFromUnitVectors(UP, dd.multiplyScalar(1 / len));
}
const round = (deg: number, r: number, y: number): P3 => [r * Math.sin((deg * Math.PI) / 180), y, r * Math.cos((deg * Math.PI) / 180)];

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.24));
  const v = (p: P3) => kit.v(p[0], p[1], p[2]);
  const green = kit.mat('#5aa646', { rough: 0.7 }), petalM = kit.mat('#ee5d8f', { rough: 0.6, both: true }), antherM = kit.mat('#f2a51f', { rough: 0.6 });
  const pollenM = kit.mat('yellow', { rough: 0.5, glow: 0.45 });

  /** A flower. `cut`: the two front petals are left out, the front half of the ovary is cut off and the style is see-through. */
  const flower = (cut: boolean) => {
    const g = kit.group();
    const stalk = kit.cyl(0.0075, BASE - 0.004, green, 14); stalk.position.y = 0.004 + (BASE - 0.004) / 2;
    const cup = kit.ball(0.034, green, 18); cup.position.y = BASE - 0.004; cup.scale.y = 0.4;
    g.add(stalk, cup);
    // a leaf-like part that grows from the top of the stalk: how far round it is, how far from the middle it begins,
    // how far it leans out, its size
    const blade = (deg: number, out: number, lean: number, w: number, len: number, m: Mesh['material']) => {
      const b = kit.ball(1, m as never, 18); b.scale.set(w, len, 0.0055); b.position.y = len * 0.94;
      const tilt = kit.group(b); tilt.rotation.x = lean; tilt.position.z = out;
      const spin = kit.group(tilt); spin.rotation.y = (deg * Math.PI) / 180; spin.position.y = BASE;
      g.add(spin);
    };
    for (let k = 0; k < 5; k++) blade(k * 72 + 36, 0.01, 1.85, 0.016, 0.034, green);                      // sepals
    for (const deg of cut ? [90, 150, 210, 270] : [30, 90, 150, 210, 270, 330]) blade(deg, 0.03, 0.5, 0.054, 0.086, petalM); // petals (they grow from round the ovary)
    // the stamens: a thin filament with an anther on top
    const filamentM = kit.mat('#b9d86a', { rough: 0.6 });
    const anthers: Mesh[] = [];
    // the cut flower keeps no stamen in front of its ovary, so the ovules show
    const degs = cut ? CUT_STAMENS : [36, 108, 180, 252, 324];
    for (const deg of degs) {
      const f = kit.tube([v(round(deg, 0.026, BASE)), v(round(deg, 0.05, 0.165)), v(round(deg, 0.065, 0.222)), v(round(deg, ANTHER.r, ANTHER.y - 0.008))], 0.003, filamentM, false, 14);
      const a = kit.ball(1, antherM, 14); a.scale.set(0.0095, 0.0165, 0.0095); a.position.set(...round(deg, ANTHER.r, ANTHER.y)); a.rotation.y = (deg * Math.PI) / 180; a.rotation.x = 0.5;
      g.add(f, a); anthers.push(a);
    }
    // the pistil: ovary, style, stigma
    const ovaryM = kit.mat('#86c152', { rough: 0.6, both: true });
    const ovary = cut ? kit.dome(1, ovaryM, 28) : kit.ball(1, ovaryM, 24);
    ovary.position.y = OVARY.y;
    if (cut) { ovary.rotation.x = -Math.PI / 2; ovary.scale.set(OVARY.r[0], OVARY.r[2], OVARY.r[1]); } else ovary.scale.set(...OVARY.r);
    // the inside of the cut ovary is paler than its wall
    let lining: Mesh | undefined;
    if (cut) { lining = kit.dome(1, kit.mat('#dff0b4', { rough: 0.7, both: true }), 24); lining.position.y = OVARY.y; lining.rotation.x = -Math.PI / 2; lining.scale.set(OVARY.r[0] * 0.86, OVARY.r[2] * 0.86, OVARY.r[1] * 0.9); lining.castShadow = false; g.add(lining); }
    const style = kit.cyl(0.0078, STYLE[1] - STYLE[0], cut ? kit.mat('#a8d977', { opacity: 0.45, rough: 0.4 }) : kit.mat('#a8d977', { rough: 0.6 }), 16); style.position.y = (STYLE[0] + STYLE[1]) / 2; style.castShadow = !cut;
    const stigma = kit.ball(0.0155, kit.mat('#d9e86a', { rough: 0.5 }), 18); stigma.position.y = STIGMA; stigma.scale.y = 0.7;
    g.add(ovary, style, stigma);
    return { g, ovary, lining, anthers, degs };
  };

  const main = flower(true); main.g.position.x = MAIN_X; main.g.scale.setScalar(MAIN_SIZE); root.add(main.g);
  /** a place on the large flower (in the pattern's own measure) as a place on the desk */
  const M = (q: P3): P3 => [MAIN_X + q[0] * MAIN_SIZE, q[1] * MAIN_SIZE, q[2] * MAIN_SIZE];
  const other = flower(false); other.g.position.set(...OTHER); other.g.scale.setScalar(OTHER_SIZE); other.g.rotation.y = 0.5; root.add(other.g);

  // inside the cut ovary: the ovules, and the seed that one of them becomes
  const ovules = OVULES.map((p) => { const o = kit.ball(1, kit.mat('#fbf4c4', { rough: 0.5 }), 14); o.position.set(...p); o.scale.set(...OVULE); o.castShadow = false; main.g.add(o); return o; });
  const seed = kit.ball(1, kit.mat('#8a5a2c', { rough: 0.6 }), 16); seed.position.set(...OVULES[TARGET]!); seed.castShadow = false; main.g.add(seed);

  // pollen on the stigma, the pollen tube (a straight piece down the style, a second piece to the ovule), the male gamete
  const grains = [[0, 0.012, 0.003], [-0.009, 0.009, 0.004], [0.009, 0.0085, -0.002]].map(([x, y, z]) => { const m = kit.ball(0.0052, pollenM, 10); m.position.set(x!, STIGMA + y!, z!); m.castShadow = false; main.g.add(m); return m; });
  const tubeM = kit.mat('#f08c2e', { rough: 0.5, glow: 0.35 });
  const tubeTop = kit.v(0, STIGMA + 0.008, 0.003), tubeBend = kit.v(0, STYLE[0] - 0.002, 0.003), tubeEnd = kit.v(OVULES[TARGET]![0] + 0.004, OVULES[TARGET]![1] + 0.008, 0.006);
  const piece = (from: Vector3, to: Vector3) => {
    const rod = kit.cyl(0.0032, 1, tubeM, 10); rod.position.y = 0.5; rod.castShadow = false;
    const g = kit.group(rod); g.position.copy(from); g.quaternion.setFromUnitVectors(UP, to.clone().sub(from).normalize());
    main.g.add(g);
    return { g, len: from.distanceTo(to) };
  };
  const down = piece(tubeTop, tubeBend), across = piece(tubeBend, tubeEnd);
  const gamete = kit.ball(0.0052, kit.mat('red', { rough: 0.4, glow: 0.6 }), 12); gamete.castShadow = false; main.g.add(gamete);

  // pollen that the anthers of the large flower let go (the step about pollen)
  const dust = main.anthers.map((a, i) => { const m = kit.ball(0.005, pollenM, 10); m.castShadow = false; main.g.add(m); return { m, from: a.position, deg: main.degs[i]! }; });

  // the bee: it flies round a closed path, and waits where it lands
  const bee = kit.group();
  const beeBody = kit.ball(1, kit.mat('yellow', { rough: 0.6 }), 18); beeBody.scale.set(0.0125, 0.0125, 0.02);
  const dark = kit.mat('ink', { rough: 0.6 });
  const head = kit.ball(0.0082, dark, 14); head.position.z = 0.022;
  bee.add(beeBody, head);
  for (const z of [-0.007, 0.004]) { const band = kit.ring(0.0125 * Math.sqrt(1 - (z / 0.02) ** 2) + 0.0004, 0.0021, dark, 24); band.rotation.x = 0; band.position.z = z; band.castShadow = false; bee.add(band); }
  const wingM = kit.mat('white', { opacity: 0.6, rough: 0.3, both: true });
  const wings = [-1, 1].map((side) => { const w = kit.ball(1, wingM, 12); w.scale.set(0.0145, 0.0008, 0.008); w.position.x = side * 0.0145; w.castShadow = false; const hinge = kit.group(w); hinge.position.set(side * 0.004, 0.011, 0.002); bee.add(hinge); return { hinge, side }; });
  const carried = [[-0.006, -0.011, 0.003], [0.006, -0.011, -0.002], [0, -0.012, -0.009]].map(([x, y, z]) => { const m = kit.ball(0.0045, pollenM, 10); m.position.set(x!, y!, z!); m.castShadow = false; bee.add(m); return m; });
  root.add(bee);
  const a0 = round(36, ANTHER.r, ANTHER.y), c5 = Math.cos(0.5), s5 = Math.sin(0.5);
  const A = kit.v(OTHER[0] + OTHER_SIZE * (a0[0] * c5 + a0[2] * s5), OTHER_SIZE * a0[1] + 0.024, OTHER[2] + OTHER_SIZE * (-a0[0] * s5 + a0[2] * c5)); // on an anther of the small flower
  const B = v(M([0, STIGMA + 0.011 + 0.0125, 0.002]));                                                // on the stigma of the large one
  const flight = new CatmullRomCurve3([A, kit.v(-0.08, 0.33, 0.1), kit.v(0.01, 0.46, 0.08), B, kit.v(0.16, 0.47, -0.05), kit.v(0.07, 0.5, -0.14), kit.v(-0.11, 0.43, -0.12), kit.v(-0.2, 0.3, -0.02)], true, 'catmullrom', 0.5);
  let uB = 0; { const p = new Vector3(); let best = 1e9; for (let i = 0; i <= 800; i++) { flight.getPointAt(i / 800, p); const x = p.distanceTo(B); if (x < best) { best = x; uB = i / 800; } } }

  // names: a card, and a thin line to the part
  const ink = kit.mat('ink');
  const note = (text: string, at: P3, to?: P3) => {
    const label = kit.label(text, { height: 0.016 }); label.position.set(...at);
    const g = kit.group(label), from = v(at);
    // the line leaves from the lower or upper edge of the card, so it never runs across the words
    if (to) from.y += to[1] < at[1] ? -0.011 : 0.011;
    let line: Mesh | undefined;
    if (to) { line = kit.rod(from, v(to), 0.001, ink); line.castShadow = false; g.add(line); }
    root.add(g);
    return { g, label, line, from };
  };
  const an = round(296, ANTHER.r, ANTHER.y), fi = round(296, 0.058, 0.195), se = round(36, 0.06, 0.086);
  const nStigma = note('Stigma', [0.2, 0.475, 0.04], M([0.012, STIGMA + 0.004, 0.006]));
  const nPetal = note('Petal', [0.255, 0.39, 0.02], M([0.098, 0.215, 0]));
  const nStyle = note('Style', [0.245, 0.315, 0.08], M([0.008, 0.235, 0.004]));
  const nOvary = note('Ovary', [0.24, 0.23, 0.12], M([0.03, 0.152, 0.01]));
  const nOvule = note('Ovule', [0.215, 0.145, 0.14], M([OVULES[1]![0], OVULES[1]![1], 0.012]));
  const nSepal = note('Sepal', [0.185, 0.055, 0.12], M([se[0], se[1], se[2]]));
  const nAnther = note('Anther', [-0.05, 0.475, 0.08], M([an[0], an[1] + 0.012, an[2]]));
  const nFilament = note('Filament', [-0.13, 0.405, 0.1], M([fi[0], fi[1], fi[2]]));
  const nPollen = note('Pollen grains', [-0.11, 0.42, 0.1], M([an[0] - 0.01, an[1] - 0.02, an[2] + 0.01]));
  const nTube = note('Pollen tube', [-0.1, 0.345, 0.13], M([-0.004, 0.24, 0.006]));
  const nSeed = note('Fertilisation', [-0.03, 0.075, 0.17], M([OVULES[TARGET]![0] - 0.006, OVULES[TARGET]![1], 0.012]));
  const notes = [nStigma, nPetal, nStyle, nOvary, nOvule, nSepal, nAnther, nFilament, nPollen, nTube, nSeed];
  const SHOW = [
    [nStigma, nPetal, nStyle, nOvary, nOvule, nSepal, nAnther, nFilament],
    [nAnther, nPollen, nOvule],
    [nStigma, nPollen],
    [nStigma, nStyle, nOvary, nOvule, nTube],
    [nTube, nSeed, nOvary],
  ];
  const setText = (l: Label, text: string) => l.set(text);

  const p = new Vector3(), ahead = new Vector3(), beeAt = new Vector3();
  const size = (m: Object3D, k: number) => { m.visible = k > 0.02; m.scale.setScalar(Math.max(0.02, k)); };
  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step, win = WINDOW[s] ?? WINDOW[0]!;
      const c = win[0] + (t % (win[1] - win[0])); // where the round is, in seconds of the whole round

      // the bee: on the small flower, across to the stigma, a short stay, and the long way back
      const u = c < T.off ? 0 : c < T.land ? uB * smooth(T.off, T.land, c) : c < T.away ? uB : uB + (1 - uB) * smooth(T.away, T.home, c);
      flight.getPointAt(u % 1, beeAt); flight.getPointAt((u + 0.012) % 1, ahead);
      const landed = (1 - smooth(T.off, T.off + 0.5, c)) + smooth(T.land - 0.4, T.land, c) * (1 - smooth(T.away, T.away + 0.4, c)) + smooth(T.home - 0.5, T.home, c);
      bee.position.copy(beeAt); bee.position.y += 0.004 * Math.sin(t * TAU * 1.5) * (1 - 0.6 * landed);
      bee.rotation.y = Math.atan2(ahead.x - beeAt.x, ahead.z - beeAt.z);
      bee.rotation.x = -0.25 * (1 - landed) * Math.sign(ahead.y - beeAt.y) * Math.min(1, Math.abs(ahead.y - beeAt.y) * 120);
      const flap = Math.sin(t * TAU * 9);
      for (const w of wings) w.hinge.rotation.z = w.side * (0.25 + (0.55 - 0.3 * landed) * flap);
      // it carries pollen from the small flower to the stigma
      const has = smooth(T.pick - 0.5, T.pick + 0.2, c) * (1 - smooth(T.land + 0.5, T.land + 1.1, c));
      for (const m of carried) size(m, has);

      // pollen on the stigma; the tube grows down the style, then across to the ovule; all goes away before the next round
      const gone = 1 - smooth(T.reset[0], T.reset[1], c);
      const landedPollen = smooth(T.land + 0.5, T.land + 1.1, c) * gone;
      for (const m of grains) size(m, landedPollen);
      const g1 = smooth(T.grow[0], T.grow[1], c) * gone, g2 = smooth(T.reach[0], T.reach[1], c) * gone;
      down.g.visible = g1 > 0.004; down.g.scale.set(1, Math.max(0.004, g1) * down.len, 1);
      across.g.visible = g2 > 0.01; across.g.scale.set(1, Math.max(0.01, g2) * across.len, 1);
      // the male gamete goes down the tube to the egg cell in the ovule
      const k = (c - T.gamete[0]) / (T.gamete[1] - T.gamete[0]), share = down.len / (down.len + across.len);
      if (k < share) gamete.position.lerpVectors(tubeTop, tubeBend, Math.max(0, k) / share);
      else gamete.position.lerpVectors(tubeBend, tubeEnd, Math.min(1, (k - share) / (1 - share)));
      size(gamete, smooth(0, 0.08, k) * (1 - smooth(0.96, 1.08, k)));
      // fertilisation: the ovule swells for a moment, then it becomes a seed and the ovary grows into a fruit
      const met = smooth(T.gamete[1], T.gamete[1] + 0.3, c) * (1 - smooth(T.gamete[1] + 0.5, T.seed[0], c)) * gone;
      const ripe = smooth(T.seed[0], T.seed[1], c) * gone;
      const o = ovules[TARGET]!; o.scale.set(OVULE[0] * (1 + 0.4 * met), OVULE[1] * (1 + 0.4 * met), OVULE[2] * (1 + 0.4 * met));
      seed.visible = ripe > 0.02; seed.scale.set(0.013 * Math.max(0.02, ripe), 0.0155 * Math.max(0.02, ripe), 0.013 * Math.max(0.02, ripe));
      const fruit = 1 + 0.2 * ripe;
      main.ovary.scale.set(OVARY.r[0] * fruit, OVARY.r[2] * fruit, OVARY.r[1] * (1 + 0.08 * ripe));
      main.lining?.scale.set(OVARY.r[0] * 0.86 * fruit, OVARY.r[2] * 0.86 * fruit, OVARY.r[1] * 0.9 * (1 + 0.08 * ripe));

      // the step about pollen: grains leave the anthers and drift down
      for (let i = 0; i < dust.length; i++) {
        const d = dust[i]!, f = (t / 2 + i * 0.37) % 1, out = 0.012 + 0.02 * f, a = (d.deg * Math.PI) / 180;
        d.m.position.set(d.from.x + Math.sin(a) * out, d.from.y - 0.012 - 0.05 * f * f, d.from.z + Math.cos(a) * out);
        size(d.m, s === 1 ? smooth(0, 0.15, f) * (1 - smooth(0.7, 1, f)) : 0);
      }

      // the names
      const set = SHOW[s] ?? SHOW[0]!;
      for (const n of notes) n.g.visible = set.includes(n);
      setText(nAnther.label, s === 1 ? 'Anther: makes pollen' : 'Anther');
      setText(nOvule.label, s === 1 ? 'Ovule: has an egg cell' : 'Ovule');
      setText(nOvary.label, s === 4 ? (ripe > 0.3 ? 'Ovary: becomes a fruit' : 'Ovary') : 'Ovary');
      setText(nSeed.label, ripe > 0.3 ? 'Seed' : 'Fertilisation');
      nSeed.g.visible = s === 4 && c > T.gamete[1] - 0.2 && gone > 0.5;
      nTube.g.visible = (s === 3 || s === 4) && g1 > 0.35;
      if (s === 2) {
        // the name follows the pollen: on the bee, then on the stigma
        const onBee = has > 0.5;
        setText(nPollen.label, onBee ? 'Pollen on the bee' : 'Pollen on the stigma');
        nPollen.g.visible = onBee || landedPollen > 0.5;
        if (onBee) p.set(bee.position.x, bee.position.y - 0.012, bee.position.z); else p.set(MAIN_X, (STIGMA + 0.014) * MAIN_SIZE, 0.005);
        span(nPollen.line!, nPollen.from, p);
      } else if (s === 1) {
        setText(nPollen.label, 'Pollen grains');
        p.copy(dust[dust.length - 1]!.m.position).multiplyScalar(MAIN_SIZE); p.x += MAIN_X; span(nPollen.line!, nPollen.from, p);
      }
    },
  };
}
