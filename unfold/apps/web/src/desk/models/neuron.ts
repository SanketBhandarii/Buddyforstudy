// A nerve cell lying over the desk on three small posts: dendrites, the cell body with its nucleus, the axon in its
// myelin sheath (four pieces with gaps between them), the nerve endings. A glowing impulse runs from the dendrites
// through the cell body and along the axon to the endings; beads of chemical cross the gap (the synapse); a new impulse
// starts in the next cell. In the last step the next cell is a muscle fibre, which shortens when the chemicals arrive.
// Everything is a function of the time alone, so the loop repeats exactly.
// The kit has no rod with round ends (the pieces of myelin, the muscle fibre): those are made here.
import { CapsuleGeometry, CatmullRomCurve3, Mesh, Vector3, type BufferGeometry, type Group, type Material } from 'three';
import { clamp, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 6;
const Y = 0.052;                                   // the height of the axon above the desk
type P3 = readonly [number, number, number];
const BODY: P3 = [-0.15, Y, 0], BODY_R = 0.034;
const NEXT: P3 = [0.2, Y, 0], NEXT_R = 0.028;
const MUSCLE: P3 = [0.192, 0.006, 0], MUSCLE_R = 0.025, MUSCLE_H = 0.165; // the muscle fibre stands on the desk: where its foot is
const GAP = 0.03;                                  // the synapse: from a nerve ending to the next cell
// the dendrites: where each ends, how it bends on the way, and where its side twig goes (the first three carry the impulse)
const DENDRITES: { tip: P3; bend: P3; twig: P3 }[] = [
  { tip: [-0.238, 0.108, 0.015], bend: [0.004, 0.012, -0.008], twig: [-0.028, -0.014, 0.022] },
  { tip: [-0.242, 0.044, 0.05], bend: [0, -0.008, 0.01], twig: [-0.026, 0.02, -0.016] },
  { tip: [-0.232, 0.062, -0.058], bend: [-0.004, 0.01, 0.006], twig: [-0.012, -0.022, -0.02] },
  { tip: [-0.17, 0.128, -0.04], bend: [0.008, 0.004, -0.008], twig: [0.022, 0.014, -0.018] },
  { tip: [-0.128, 0.12, 0.046], bend: [-0.006, 0.006, 0.008], twig: [0.02, 0.004, 0.022] },
  { tip: [-0.178, 0.018, 0.062], bend: [0.004, -0.004, 0.01], twig: [0.024, -0.002, 0.016] },
];
const AXON: P3[] = [[-0.118, Y, 0], [-0.07, Y - 0.004, 0.012], [-0.02, Y, 0.016], [0.035, Y + 0.004, 0.004], [0.074, Y, 0]];
const ENDS: P3[] = [[0.116, 0.084, 0.012], [0.121, 0.058, 0.04], [0.121, 0.05, -0.036], [0.116, 0.024, 0.004]];
// the parts of one round, in seconds: [from, to]
const T = { dendrites: [0, 0.9], axon: [1.0, 2.8], ends: [2.8, 3.2], cross: [3.2, 4.1], next: [4.1, 4.8] } as const;
const share = (c: number, span: readonly [number, number]) => (c - span[0]) / (span[1] - span[0]);
/** the steps about the gap play the end of the round slowly: seconds of that slow round -> seconds of the full one */
const SLOW = 5.4, WARP: [number, number, number, number][] = [[0, 1.2, 2.0, 2.8], [1.2, 1.7, 2.8, 3.2], [1.7, 3.5, 3.2, 4.1], [3.5, 4.6, 4.1, 5.2], [4.6, 5.4, 5.2, 5.6]];
function warp(c: number): number {
  for (const [a, b, x, y] of WARP) if (c < b) return x + ((c - a) / (b - a)) * (y - x);
  return 5.6;
}

export function build(kit: Kit): DeskModel {
  const base = kit.group();
  base.add(kit.stand(0.25));
  const root = kit.group(); root.position.x = 0.007; // the cell is a little longer to the left of its middle
  base.add(root);
  const own: BufferGeometry[] = [];
  const pill = (radius: number, length: number, m: Material) => { const g = new CapsuleGeometry(radius, length, 6, 16); own.push(g); const x = new Mesh(g, m); x.castShadow = true; return x; };
  const v = (p: P3) => kit.v(p[0], p[1], p[2]);

  // three small posts hold the cell above the desk
  const postM = kit.mat('grey');
  const posts = ([[BODY[0], Y - BODY_R + 0.004, 0], [-0.02, Y - 0.004, 0.016], [0.198, Y - NEXT_R + 0.004, 0]] as P3[]).map(([x, top, z]) => {
    const post = kit.cyl(0.0028, top - 0.004, postM, 10); post.position.set(x, 0.004 + (top - 0.004) / 2, z);
    const foot = kit.cyl(0.011, 0.003, postM, 20); foot.position.set(x, 0.0055, z);
    return kit.group(post, foot);
  });
  root.add(posts[0]!, posts[1]!);

  // one cell: a see-through body with its nucleus, and dendrites that reach out from it
  const cell = (at: P3, r: number, col: string, dark: string) => {
    const g = kit.group();
    const body = kit.ball(r, kit.mat(col, { opacity: 0.6, rough: 0.5 }), 28); body.position.set(...at); body.castShadow = true;
    const nucleus = kit.ball(r * 0.42, kit.mat(dark, { rough: 0.6 }), 18); nucleus.position.set(...at); nucleus.castShadow = false;
    g.add(nucleus, body);
    return { g, body, m: kit.mat(col, { rough: 0.6 }) };
  };
  const dendrite = (g: Group, m: Material, centre: P3, r: number, d: { tip: P3; bend: P3; twig?: P3 }, radius: number) => {
    const c = v(centre), tip = v(d.tip), dir = tip.clone().sub(c).normalize();
    const start = c.clone().addScaledVector(dir, r * 0.8), mid = start.clone().lerp(tip, 0.55).add(v(d.bend));
    const cap = kit.ball(radius, m, 10); cap.position.copy(tip);
    g.add(kit.tube([start, mid, tip], radius, m, false, 18), cap);
    if (d.twig) {
      const end = mid.clone().add(v(d.twig)), from = mid.clone().lerp(start, 0.12);
      const twigCap = kit.ball(radius * 0.75, m, 8); twigCap.position.copy(end);
      g.add(kit.tube([from, mid.clone().lerp(end, 0.5).addScaledVector(dir, 0.004), end], radius * 0.75, m, false, 12), twigCap);
    }
    return new CatmullRomCurve3([tip, mid, c], false, 'catmullrom', 0.5); // the way of the impulse: from the tip in to the cell body
  };

  // the first cell
  const first = cell(BODY, BODY_R, 'purple', '#3f2470');
  const inWays = DENDRITES.map((d) => dendrite(first.g, first.m, BODY, BODY_R, d, 0.0058)).slice(0, 3);
  const axon = new CatmullRomCurve3(AXON.map(v), false, 'catmullrom', 0.5);
  first.g.add(kit.tube(AXON.map(v), 0.006, first.m, false, 48));
  // the myelin sheath: four pieces along the axon, with a bare gap between one piece and the next
  const myelinM = kit.mat('#f0d596', { rough: 0.55 }), a = new Vector3(), b = new Vector3(), up = new Vector3(0, 1, 0);
  const total = axon.getLength(), PIECE = 0.04, BARE = 0.0075, LEAD = 0.011;
  for (let i = 0; i < 4; i++) {
    const from = (LEAD + i * (PIECE + BARE)) / total, to = from + PIECE / total;
    axon.getPointAt(from, a); axon.getPointAt(Math.min(1, to), b);
    const piece = pill(0.0115, PIECE - 0.023, myelinM);
    piece.position.copy(a).add(b).multiplyScalar(0.5);
    piece.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    first.g.add(piece);
  }
  // the nerve endings: thin branches, each with a knob at its end
  const end0 = v(AXON[AXON.length - 1]!);
  const knobs: Mesh[] = [];
  const endWays = ENDS.map((k) => {
    const tip = v(k), mid = end0.clone().lerp(tip, 0.5); mid.x -= 0.004; mid.y = (mid.y + tip.y) / 2;
    first.g.add(kit.tube([end0, mid, tip], 0.0042, first.m, false, 14));
    const knob = kit.ball(0.0088, first.m, 14); knob.position.copy(tip); knobs.push(knob); first.g.add(knob);
    return new CatmullRomCurve3([end0, mid, tip], false, 'catmullrom', 0.5);
  });
  root.add(first.g);

  // the next cell: another neuron, whose dendrites end just across the gap from the nerve endings
  const next = cell(NEXT, NEXT_R, 'teal', '#0e5f5b');
  next.g.add(posts[2]!);
  const nextTips = ENDS.map((k) => [k[0] + GAP, k[1], k[2]] as P3);
  const nextWays = nextTips.map((tip, i) => dendrite(next.g, next.m, NEXT, NEXT_R, { tip, bend: [0, i === 0 ? 0.006 : i === 3 ? -0.006 : 0, 0] }, 0.0058));
  root.add(next.g);

  // or a muscle fibre across the gap: a striped rod that stands on the desk, so that it shortens from the top
  const muscle = kit.group(); muscle.position.set(...MUSCLE);
  const fibre = pill(MUSCLE_R, MUSCLE_H - 2 * MUSCLE_R, kit.mat('#ea7a86', { rough: 0.7 })); fibre.position.y = MUSCLE_H / 2;
  muscle.add(fibre);
  for (let i = -3; i <= 3; i++) { const band = kit.ring(MUSCLE_R + 0.0004, 0.0018, kit.mat('#b5434f', { rough: 0.7 }), 40); band.position.y = MUSCLE_H / 2 + i * 0.018; band.castShadow = false; muscle.add(band); }
  muscle.visible = false;
  root.add(muscle);
  // where the chemicals land: on the next neuron's dendrites, or on the side of the muscle fibre that faces each ending
  const landNext = nextTips.map((p) => kit.v(p[0] - 0.006, p[1], p[2]));
  const landMuscle = ENDS.map((k) => { const dx = k[0] - MUSCLE[0], dz = k[2] - MUSCLE[2], len = Math.hypot(dx, dz); return kit.v(MUSCLE[0] + (dx / len) * MUSCLE_R, Math.max(k[1], 0.04), MUSCLE[2] + (dz / len) * MUSCLE_R); });

  // the impulse: one large glow on the axon, small ones on the thin branches; and the beads of chemical
  const glow = kit.mat('yellow', { glow: 1, rough: 0.4 });
  const pulse = kit.ball(0.0165, glow, 20); pulse.castShadow = false; pulse.visible = false;
  const sparks = [0, 1, 2, 3].map(() => { const s = kit.ball(0.0098, glow, 14); s.castShadow = false; s.visible = false; return s; });
  const PER = kit.exporting ? 2 : 3;
  const chem = kit.mat('orange', { glow: 0.55, rough: 0.5 });
  const beads = ENDS.flatMap((_, i) => Array.from({ length: PER }, (_x, j) => { const m = kit.ball(0.0056, chem, 10); m.castShadow = false; m.visible = false; return { m, i, j }; }));
  root.add(pulse, ...sparks, ...beads.map((x) => x.m));

  // names: a card, and a thin line to the part
  const ink = kit.mat('ink');
  const note = (text: string, at: P3, to?: P3) => {
    const l = kit.label(text, { height: 0.0135 }); l.position.set(...at);
    const g = kit.group(l);
    if (to) { const line = kit.rod(v(at), v(to), 0.001, ink); line.castShadow = false; g.add(line); }
    root.add(g);
    return g;
  };
  const piece2 = (LEAD + 1 * (PIECE + BARE) + PIECE / 2) / total; axon.getPointAt(piece2, a);
  const bare = (LEAD + 3 * PIECE + 2.5 * BARE) / total; axon.getPointAt(bare, b);
  const nDend = note('Dendrites', [-0.2, 0.185, 0], [-0.222, 0.103, 0.013]);
  const nBody = note('Cell body', [-0.09, 0.172, -0.03], [BODY[0] + 0.014, Y + BODY_R * 0.86, -0.008]);
  const nNucleus = note('Nucleus', [-0.115, 0.024, 0.115], [BODY[0], Y - 0.004, 0.008]);
  const nMyelin = note('Myelin sheath', [-0.012, 0.142, 0], [a.x, a.y + 0.011, a.z]);
  const nAxon = note('Axon', [0.045, 0.024, 0.1], [b.x, b.y - 0.003, b.z + 0.004]);
  const nEnds = note('Nerve endings', [0.1, 0.168, 0], [ENDS[0]![0], ENDS[0]![1] + 0.008, ENDS[0]![2]]);
  const nWay = note('one way only', [-0.03, 0.19, 0]);
  const nGap = note('Synapse (a gap)', [0.105, 0.185, 0], [ENDS[0]![0] + GAP / 2, ENDS[0]![1] + 0.004, ENDS[0]![2]]);
  const nChem = note('Chemicals', [0.11, 0.024, 0.11], [ENDS[3]![0] + GAP / 2, ENDS[3]![1], ENDS[3]![2] + 0.004]);
  const nNext = note('Next neuron', [0.212, 0.132, -0.02], [NEXT[0], Y + NEXT_R * 0.9, 0]);
  const nMuscle = note('Muscle fibre', [0.2, 0.215, 0], [MUSCLE[0], MUSCLE[1] + MUSCLE_H - 0.004, 0]);
  const arrows = kit.group(
    kit.arrow(kit.v(-0.225, 0.152, 0), kit.v(-0.125, 0.152, 0), 'orange', 0.0038),
    kit.arrow(kit.v(-0.095, 0.152, 0), kit.v(0.045, 0.152, 0), 'orange', 0.0038),
    kit.arrow(kit.v(0.072, 0.152, 0), kit.v(0.135, 0.152, 0), 'orange', 0.0038),
  );
  root.add(arrows);
  const notes = [nDend, nBody, nNucleus, nMyelin, nAxon, nEnds, nWay, nGap, nChem, nNext, nMuscle];
  // which names show in which step (the file for Apple's viewer shows the first set)
  const SHOW: Group[][] = [
    [nDend, nBody, nNucleus, nMyelin, nAxon, nEnds],
    [nWay],
    [nGap, nChem, nNext],
    [nGap, nChem, nMuscle],
  ];

  const from = new Vector3(), to = new Vector3();
  return {
    root: base,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step;
      const c = s >= 2 ? warp(t % SLOW) : t % LOOP; // where the round is, in seconds of the full round
      const toMuscle = s === 3;
      next.g.visible = !toMuscle; muscle.visible = toMuscle;

      // the impulse comes in along three dendrites, and the cell body swells as it passes
      const inK = share(c, T.dendrites), endK = share(c, T.ends), nextK = share(c, T.next);
      for (let i = 0; i < 4; i++) {
        const sp = sparks[i]!;
        // (a glow that is out of sight waits where it will next appear, so that it never slides into view)
        if (i < 3 && (inK < 1 || c > 5.4)) { sp.visible = inK < 1; inWays[i]!.getPointAt(inK < 1 ? clamp(inK * 0.86, 0, 0.999) : 0, sp.position); }
        else if (endK < 1) { sp.visible = endK >= 0; endWays[i]!.getPointAt(clamp(endK, 0, 0.999), sp.position); }
        else { sp.visible = nextK >= 0 && nextK < 1 && !toMuscle; nextWays[i]!.getPointAt(clamp(nextK * 0.8, 0, 0.8), sp.position); }
      }
      first.body.scale.setScalar(1 + 0.1 * smooth(0.7, 0.95, c) * (1 - smooth(1.0, 1.4, c)));
      // along the axon
      const axK = share(c, T.axon);
      pulse.visible = axK >= 0 && axK < 1;
      axon.getPointAt(clamp(axK, 0, 0.999), pulse.position);
      // the endings swell as they let the chemicals go
      const puff = 1 + 0.35 * smooth(3.05, 3.25, c) * (1 - smooth(3.3, 3.8, c));
      for (const k of knobs) k.scale.setScalar(puff);
      // the chemicals cross the gap, one bead a little after the other
      const crossK = share(c, T.cross);
      for (const bead of beads) {
        const at = crossK * 1.3 - bead.j * 0.15, k = clamp(at);
        bead.m.visible = at > 0 && at < 1;
        const e = ENDS[bead.i]!;
        from.set(e[0] + 0.008, e[1], e[2]); to.copy((toMuscle ? landMuscle : landNext)[bead.i]!);
        const side = Math.sin(k * Math.PI) * 0.006 * (bead.j - (PER - 1) / 2);
        bead.m.position.lerpVectors(from, to, k); bead.m.position.y += side; bead.m.position.z += side * (bead.i % 2 ? 1 : -1);
      }
      // the next cell answers: a new impulse in a neuron, or a muscle fibre that shortens and thickens
      next.body.scale.setScalar(1 + 0.1 * smooth(4.6, 4.85, c) * (1 - smooth(4.9, 5.3, c)));
      const pull = toMuscle ? smooth(4.0, 4.5, c) * (1 - smooth(5.0, 5.6, c)) : 0;
      muscle.scale.set(1 + 0.15 * pull, 1 - 0.22 * pull, 1 + 0.15 * pull);

      const show = SHOW[s] ?? SHOW[0]!;
      for (const n of notes) n.visible = show.includes(n);
      arrows.visible = s === 1;
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
