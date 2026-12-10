// Four small molecules as balls and sticks, one at a time: methane (a tetrahedron), ammonia (a pyramid, with its lone
// pair as a see-through lobe), water (bent, two lone pairs) and carbon dioxide (a straight line). Every bond and every
// lobe is an "arm" that points from the middle atom; the arms start bunched together and spring apart, because
// electron pairs push each other away. All four molecules are built once and shown or hidden.
import { Vector3, type Group, type Mesh } from 'three';
import { TAU, clamp, seeded, smooth, type Col, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const Y = 0.128;           // the height of the middle atom above the desk
const L = 0.098;           // the length of a bond (middle of one atom to the middle of the next)
const LOOP = 16, EACH = 4; // the file for Apple's viewer shows each molecule for four seconds
const UP = new Vector3(0, 1, 0);

// directions from the middle atom. `real` is where the arm points; `even` is where it would point if all four pairs
// pushed equally (the corners of a tetrahedron): the arms of ammonia and water move between the two.
type ArmSpec = { kind: 'atom' | 'lone'; real: [number, number, number]; even?: [number, number, number] };
type MolSpec = { name: string; mid: Col; midR: number; end: Col; endR: number; len?: number; double?: boolean; arms: ArmSpec[]; arc: [number, number]; angle: string };

/** three arms below the middle, like the legs of a tripod; `between` is the angle from one leg to the next */
function legs(between: number): [number, number, number][] {
  const s = Math.sqrt((1 - Math.cos((between * Math.PI) / 180)) / 1.5), c = Math.sqrt(1 - s * s);
  return [30, 150, 270].map((az) => [s * Math.cos((az * Math.PI) / 180), -c, s * Math.sin((az * Math.PI) / 180)]);
}
const pair = (half: number): [number, number, number][] => { const a = (half * Math.PI) / 180; return [[-Math.sin(a), -Math.cos(a), 0], [Math.sin(a), -Math.cos(a), 0]]; };
const TET = 109.47;
const even3 = legs(TET), nh3 = legs(107), even2 = pair(TET / 2), h2o = pair(104.5 / 2);
const lobe2 = (half: number): [number, number, number][] => { const a = (half * Math.PI) / 180; return [[0, Math.cos(a), Math.sin(a)], [0, Math.cos(a), -Math.sin(a)]]; };
const lpEven = lobe2(TET / 2), lpReal = lobe2(57);

const LEAN = [Math.cos(0.3), Math.sin(0.3)] as const; // carbon dioxide leans a little, so its line is never seen end-on

const MOLS: MolSpec[] = [
  { name: 'Methane  CH₄\ntetrahedral  109.5°', mid: 'dark', midR: 0.037, end: 'white', endR: 0.025, arc: [1, 2], angle: '109.5°',
    arms: [{ kind: 'atom', real: [0, 1, 0] }, ...even3.map((d): ArmSpec => ({ kind: 'atom', real: d }))] },
  { name: 'Ammonia  NH₃\npyramid  107°', mid: 'blue', midR: 0.037, end: 'white', endR: 0.025, arc: [1, 2], angle: '107°',
    arms: [{ kind: 'lone', real: [0, 1, 0] }, ...nh3.map((d, i): ArmSpec => ({ kind: 'atom', real: d, even: even3[i] }))] },
  { name: 'Water  H₂O\nbent  104.5°', mid: 'red', midR: 0.038, end: 'white', endR: 0.025, arc: [0, 1], angle: '104.5°',
    arms: [...h2o.map((d, i): ArmSpec => ({ kind: 'atom', real: d, even: even2[i] })), ...lpReal.map((d, i): ArmSpec => ({ kind: 'lone', real: d, even: lpEven[i] }))] },
  { name: 'Carbon dioxide  CO₂\nlinear  180°', mid: 'dark', midR: 0.032, end: 'red', endR: 0.031, len: 0.114, double: true, arc: [0, 1], angle: '180°',
    arms: [{ kind: 'atom', real: [-LEAN[0], -LEAN[1], 0] }, { kind: 'atom', real: [LEAN[0], LEAN[1], 0] }] },
];
const STEP_MOL = [-1, 0, 1, 2, 3]; // the molecule a step is about (step 0: the one the slider picks)

/** 0, then quickly to 1 with a little swing past it: an arm let go */
const spring = (s: number) => (s <= 0 ? 0 : 1 - Math.exp(-4.2 * s) * Math.cos(10 * s));

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.14));
  const post = kit.cyl(0.0025, Y, kit.mat('grey')); post.position.y = Y / 2;
  root.add(post);
  const turner = kit.group(); turner.position.y = Y;
  root.add(turner);

  const bondMat = kit.mat('metal', { rough: 0.5 }), dotMat = kit.mat('yellow', { glow: 0.55, rough: 0.5 });
  const lobeMat = kit.mat('sky', { opacity: 0.42, rough: 0.3 }), arcMat = kit.mat('orange', { glow: 0.5 }), edgeMat = kit.mat('teal', { glow: 0.25 });
  const rnd = seeded(23);

  type Arm = { g: Group; spec: ArmSpec; len: number; real: Vector3; even: Vector3; shut: Vector3; rods: Mesh[]; dots: Mesh[]; end?: Mesh; lobe?: Group; f: number[]; p: number[] };
  type Mol = { g: Group; arms: Arm[]; edges: Mesh[]; lone: Label | null; pop: number };
  const mols: Mol[] = MOLS.map((spec) => {
    const g = kit.group(); g.visible = false;
    g.add(kit.ball(spec.midR, kit.mat(spec.mid, { rough: 0.45 }), 28));
    const endMat = kit.mat(spec.end, { rough: 0.4 });
    const arms = spec.arms.map((a): Arm => {
      const ag = kit.group();
      const real = new Vector3(...a.real).normalize(), even = new Vector3(...(a.even ?? a.real)).normalize();
      // bunched: every arm leans towards the top, as if the pairs did not push each other
      const shut = real.clone().lerp(UP, 0.42).normalize();
      const arm: Arm = { g: ag, spec: a, len: spec.len ?? L, real, even, shut, rods: [], dots: [], f: [0, 1, 2].map(() => ((30 + Math.floor(rnd() * 14)) / LOOP) * TAU), p: [0, 1, 2].map(() => rnd() * TAU) };
      if (a.kind === 'atom') {
        // one rod for a single bond, two for a double bond; two yellow dots beside each rod are its pair of electrons
        for (const off of spec.double ? [-0.0105, 0.0105] : [0]) {
          const rod = kit.cyl(spec.double ? 0.0054 : 0.0072, 1, bondMat, 12); rod.position.x = off; rod.castShadow = false;
          arm.rods.push(rod); ag.add(rod);
          for (const side of [-1, 1]) {
            const dot = kit.ball(0.0066, dotMat, 12); dot.castShadow = false;
            if (spec.double) dot.position.set(off * 2.2, arm.len * (0.56 + side * 0.09), 0); else dot.position.set(side * 0.0142, arm.len * 0.57, 0);
            arm.dots.push(dot); ag.add(dot);
          }
        }
        arm.end = kit.ball(spec.endR, endMat, 24); ag.add(arm.end);
      } else {
        // a lone pair: a see-through lobe with its two electrons inside
        const lobe = kit.group();
        const skin = kit.ball(1, lobeMat, 24); skin.scale.set(0.033, 0.05, 0.033); skin.position.y = 0.068; skin.castShadow = false;
        lobe.add(skin);
        for (const side of [-1, 1]) { const dot = kit.ball(0.0068, dotMat, 12); dot.position.set(side * 0.0115, 0.08, 0); dot.castShadow = false; lobe.add(dot); }
        arm.lobe = lobe; ag.add(lobe);
      }
      g.add(ag);
      return arm;
    });

    // the angle between two bonds: a thin arc near the middle atom, and its size in degrees
    const [i, j] = spec.arc, a = arms[i]!.real, b = arms[j]!.real, pts: Vector3[] = [], r = spec.midR + 0.022;
    const mid = new Vector3().addVectors(a, b);
    if (mid.length() < 0.01) mid.set(a.y, -a.x, 0); // opposite arms (carbon dioxide): the arc goes over the top
    mid.normalize();
    for (let k = 0; k <= 12; k++) {
      const u = k / 12, p = u < 0.5 ? a.clone().lerp(mid, u * 2) : mid.clone().lerp(b, u * 2 - 1);
      pts.push(p.normalize().multiplyScalar(r));
    }
    const arc = kit.tube(pts, 0.0017, arcMat, false, 36); arc.castShadow = false;
    const angle = kit.label(spec.angle, { height: 0.0125, color: 'orange' }); angle.position.copy(mid).multiplyScalar(r + 0.034);
    const name = kit.label(spec.name, { height: 0.015 }); name.position.set(0, 0.19, 0);
    g.add(arc, angle, name);

    // methane: the six edges of the tetrahedron that its four hydrogen atoms mark out
    const edges: Mesh[] = [];
    if (spec === MOLS[0]) for (let x = 0; x < 4; x++) for (let y = x + 1; y < 4; y++) {
      const e = kit.rod(arms[x]!.real.clone().multiplyScalar(L), arms[y]!.real.clone().multiplyScalar(L), 0.002, edgeMat); e.castShadow = false; e.visible = false;
      edges.push(e); g.add(e);
    }
    let lone: Label | null = null;
    const first = arms.find((x) => x.spec.kind === 'lone');
    if (first) { lone = kit.label('lone pair', { height: 0.011 }); lone.position.copy(first.real).multiplyScalar(0.14); g.add(lone); }
    turner.add(g);
    return { g, arms, edges, lone, pop: 0 };
  });

  const dir = new Vector3();
  let shown = 0, lastShown = -1, lastStep = -1, lastPick = -1, stepT = 0, molT = 0;

  const pose = (mol: Mol, t: number, open: number, squeeze: number, s: number) => {
    for (const arm of mol.arms) {
      // where the arm points: from bunched to its place; a lone pair that swells pushes the bonds from `even` to `real`
      dir.copy(arm.even).lerp(arm.real, squeeze);
      dir.lerp(arm.shut, 1 - open);
      dir.x += 0.022 * Math.sin(arm.f[1]! * t + arm.p[1]!); dir.z += 0.022 * Math.sin(arm.f[2]! * t + arm.p[2]!); // the atoms tremble
      arm.g.quaternion.setFromUnitVectors(UP, dir.normalize());
      if (arm.end) {
        const len = arm.len * (1 + 0.035 * Math.sin(arm.f[0]! * t + arm.p[0]!)); // and the bonds stretch a little
        arm.end.position.y = len;
        for (const rod of arm.rods) { rod.scale.y = len; rod.position.y = len / 2; }
        for (const dot of arm.dots) dot.visible = s === 0;
      }
      if (arm.lobe) { const k = 0.72 + 0.28 * squeeze; arm.lobe.scale.set(k, 0.9 + 0.1 * squeeze, k); }
    }
    for (const e of mol.edges) e.visible = s === 1 && open > 0.9;
    if (mol.lone) mol.lone.visible = s === 2 || s === 3;
  };

  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const s = exporting ? 0 : step;
      let open = 1, squeeze = 1;
      if (exporting) {
        // one after the other, each springing open as it comes
        const at = t + EACH / 2, u = at % EACH; // the loop starts in the middle of methane's turn, so the first picture shows a molecule
        shown = Math.floor((at % LOOP) / EACH);
        open = spring(u - 0.45);
        for (let i = 0; i < mols.length; i++) mols[i]!.pop = i === shown ? smooth(0, 0.3, u) * (1 - smooth(EACH - 0.3, EACH, u)) : 0;
      } else {
        const pick = clamp(Math.round(values.mol ?? 1), 1, MOLS.length) - 1;
        // a step shows its own molecule; after that the slider can pick another
        if (s !== lastStep) { lastStep = s; stepT = 0; shown = STEP_MOL[s]! < 0 ? pick : STEP_MOL[s]!; }
        if (pick !== lastPick) { if (lastPick >= 0) shown = pick; lastPick = pick; }
        if (shown !== lastShown) { lastShown = shown; molT = 0; }
        stepT += dt; molT += dt;
        for (let i = 0; i < mols.length; i++) { const m = mols[i]!; m.pop = clamp(m.pop + (i === shown ? dt : -dt) / 0.22); }
        if (s === 0) { const c = molT % 5; open = spring(c - 0.5) * (1 - smooth(4.3, 5, c)); } // bunched, let go, again
        else open = spring(molT - 0.2);
        // steps 2 and 3: now and then the lone pair shrinks to the size of a bond and the angles open to 109.5°;
        // when it swells again it pushes the bonds back together
        if (s === 2 || s === 3) { const c = stepT % 5; squeeze = 1 - (smooth(2.6, 3.2, c) - smooth(3.7, 4.3, c)); }
      }
      turner.rotation.y = 0.6 * Math.sin((t / LOOP) * TAU); // it swings slowly from side to side, so every side shows
      for (let i = 0; i < mols.length; i++) {
        const m = mols[i]!, k = smooth(0, 1, m.pop);
        m.g.visible = k > 0.01;
        m.g.scale.setScalar(Math.max(0.001, k));
        pose(m, t, open, squeeze, s);
      }
    },
  };
}
