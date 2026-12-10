// The DNA double helix, upright on a turntable: two sugar-phosphate backbones and fifteen base pairs as rungs.
// The backbones are beads (the sugars, where the bases hang) joined by rods, so that the top can unzip: every part
// is only moved, turned and stretched.
import { Vector3, type Mesh, type Object3D } from 'three';
import { TAU, clamp, smooth, type Col, type Kit } from '../kit';
import type { DeskModel } from '../types';

const N = 15;                 // base pairs: one and a half turns
const OPEN = 5;               // the top pairs that unzip
const R = 0.055;              // from the axis to a backbone
const RISE = 0.0187;          // from one pair up to the next: ten pairs to a turn, as in real DNA (2 nm wide, 3.4 nm a turn)
const Y0 = 0.024;
const TWIST = TAU / 10;
const SEQ = 'ATGCCATGATCGTAG'; // the bases of the first strand, from the bottom
const PARTNER: Record<string, string> = { A: 'T', T: 'A', G: 'C', C: 'G' };
const BASE_COL: Record<string, Col> = { A: 'green', T: 'red', G: 'yellow', C: 'blue' };
const big = (b: string) => b === 'A' || b === 'G'; // A and G are the larger bases; a large one always pairs with a small one

const UP = new Vector3(0, 1, 0), d = new Vector3();
/** stretch a rod (axis y, one unit long) from a to b; nothing is made */
function span(rod: Object3D, a: Vector3, b: Vector3) {
  d.subVectors(b, a);
  const len = d.length();
  rod.position.copy(a).addScaledVector(d, 0.5);
  rod.scale.y = Math.max(1e-6, len);
  if (len > 1e-9) rod.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / len));
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.15));
  const turn = kit.group();
  root.add(turn);
  const table = kit.cyl(0.075, 0.012, kit.mat('dark', { rough: 0.6 }), 40); table.position.y = 0.01;
  turn.add(table);

  const colA: Col = 'purple', colB: Col = 'orange';
  const beadA: Mesh[] = [], beadB: Mesh[] = [], rodA: Mesh[] = [], rodB: Mesh[] = [], baseA: Mesh[] = [], baseB: Mesh[] = [];
  const pa: Vector3[] = [], pb: Vector3[] = [];
  for (let i = 0; i < N; i++) {
    pa.push(kit.v()); pb.push(kit.v());
    const a = kit.ball(0.0088, kit.mat(colA, { rough: 0.5 }), 14), b = kit.ball(0.0088, kit.mat(colB, { rough: 0.5 }), 14);
    beadA.push(a); beadB.push(b);
    const la = SEQ[i]!, lb = PARTNER[la]!;
    const ba = kit.cyl(0.0048, 1, kit.mat(BASE_COL[la]!, { rough: 0.5 }), 12), bb = kit.cyl(0.0048, 1, kit.mat(BASE_COL[lb]!, { rough: 0.5 }), 12);
    baseA.push(ba); baseB.push(bb);
    turn.add(a, b, ba, bb);
    if (i < N - 1) {
      const ra = kit.cyl(0.0062, 1, kit.mat(colA, { rough: 0.5 }), 10), rb = kit.cyl(0.0062, 1, kit.mat(colB, { rough: 0.5 }), 10);
      rodA.push(ra); rodB.push(rb); turn.add(ra, rb);
    }
  }

  // where everything is, for an opening of `u` (0 closed, 1 the top pairs fully apart and untwisted)
  const tip = new Vector3();
  const layout = (u: number) => {
    const first = N - OPEN - 1; // the last pair that stays closed
    for (let i = 0; i < N; i++) {
      const k = Math.max(0, i - first);
      const ang = Math.min(i, first) * TWIST + k * TWIST * (1 - 0.85 * u);
      const sep = R + u * 0.052 * Math.pow(k / OPEN, 1.4);
      const ex = Math.cos(ang), ez = -Math.sin(ang), y = Y0 + i * RISE; // a right-handed helix: anticlockwise going up, seen from above
      pa[i]!.set(ex * sep, y, ez * sep); pb[i]!.set(-ex * sep, y, -ez * sep);
      beadA[i]!.position.copy(pa[i]!); beadB[i]!.position.copy(pb[i]!);
      const la = big(SEQ[i]!) ? 0.58 : 0.42, lenA = 2 * R * la, lenB = 2 * R * (1 - la);
      tip.set(pa[i]!.x - ex * lenA, y, pa[i]!.z - ez * lenA); span(baseA[i]!, pa[i]!, tip);
      tip.set(pb[i]!.x + ex * lenB, y, pb[i]!.z + ez * lenB); span(baseB[i]!, pb[i]!, tip);
    }
    for (let i = 0; i < N - 1; i++) { span(rodA[i]!, pa[i]!, pa[i + 1]!); span(rodB[i]!, pb[i]!, pb[i + 1]!); }
  };
  layout(0);

  // beads that run along the strands, to show which way each one runs (not in the file for Apple's viewer)
  const helix = (side: 1 | -1, up: boolean) => {
    const pts: Vector3[] = [];
    for (let j = 0; j <= 56; j++) { const s = ((up ? j : 56 - j) / 56) * (N - 1), ang = s * TWIST; pts.push(kit.v(side * Math.cos(ang) * (R + 0.013), Y0 + s * RISE, -side * Math.sin(ang) * (R + 0.013))); }
    return pts;
  };
  const glow = kit.mat('white', { glow: 0.9 });
  const flowA = kit.exporting ? null : kit.flow(helix(1, true), 9, 0.0052, glow, false);
  const flowB = kit.exporting ? null : kit.flow(helix(-1, false), 9, 0.0052, glow, false);
  if (flowA && flowB) { flowA.mesh.visible = flowB.mesh.visible = false; turn.add(flowA.mesh, flowB.mesh); }

  // the words (they stay beside the helix and do not turn with it)
  const top = Y0 + (N - 1) * RISE;
  const backbone = kit.label('sugar-phosphate\nbackbone', { height: 0.011 }); backbone.position.set(-0.118, 0.2, 0);
  const pair = kit.label('a base pair', { height: 0.012 }); pair.position.set(0.118, 0.17, 0);
  const chip = (t: string) => kit.label(t, { height: 0.015, bg: BASE_COL[t]!, color: t === 'G' ? 'ink' : 'white' });
  const rowAT = kit.group(), rowGC = kit.group();
  const cA = chip('A'), cT = chip('T'), cG = chip('G'), cC = chip('C');
  cA.position.x = -0.0125; cT.position.x = 0.0125; cG.position.x = -0.0125; cC.position.x = 0.0125;
  rowAT.add(cA, cT); rowGC.add(cG, cC);
  rowAT.position.set(0.122, 0.205, 0); rowGC.position.set(0.122, 0.145, 0);
  const upArrow = kit.arrow(kit.v(-0.105, 0.07, 0), kit.v(-0.105, 0.25, 0), colA, 0.0042);
  const downArrow = kit.arrow(kit.v(0.105, 0.25, 0), kit.v(0.105, 0.07, 0), colB, 0.0042);
  const ends = ['5′ end', '3′ end', '5′ end', '3′ end'].map((t) => kit.label(t, { height: 0.012 }));
  ends[0]!.position.set(-0.105, 0.05, 0); ends[1]!.position.set(-0.105, 0.272, 0);
  ends[2]!.position.set(0.105, 0.272, 0); ends[3]!.position.set(0.105, 0.05, 0);
  const zip = kit.label('the strands part', { height: 0.012 }); zip.position.set(0, top + 0.032, 0);
  root.add(backbone, pair, rowAT, rowGC, upArrow, downArrow, ...ends, zip);

  let shownU = 0, shownStep = -1, stepT = 0;
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step;
      if (s !== shownStep) { shownStep = s; stepT = 0; }
      stepT += dt;
      turn.rotation.y = (t / 16) * TAU;

      // the last step: the top unzips, waits, and closes again
      const c = stepT % 9;
      const u = s === 4 ? smooth(0.3, 2.8, c) * (1 - smooth(6, 8.2, c)) : 0;
      if (u !== shownU) { shownU = u; layout(u); }

      // the rungs: a swelling runs up the ladder (step 1); the A-T pairs and the G-C pairs swell in turn (step 2)
      const run = (t * 5) % (N + 2) - 1, which = Math.floor(t / 2.4) % 2, beat = Math.sin((((t / 2.4) % 1)) * Math.PI) ** 2;
      for (let i = 0; i < N; i++) {
        let k = 1;
        if (s === 1) k = 1 + 0.9 * clamp(1 - Math.abs(i - run) / 1.6);
        else if (s === 2) { const at = SEQ[i] === 'A' || SEQ[i] === 'T'; if (at === (which === 0)) k = 1 + 0.75 * beat; }
        baseA[i]!.scale.x = baseA[i]!.scale.z = k; baseB[i]!.scale.x = baseB[i]!.scale.z = k;
      }
      rowAT.visible = rowGC.visible = s === 2;
      rowAT.scale.setScalar(s === 2 && which === 0 ? 1 + 0.3 * beat : 1);
      rowGC.scale.setScalar(s === 2 && which === 1 ? 1 + 0.3 * beat : 1);

      backbone.visible = s === 0;
      pair.visible = s === 1;
      upArrow.visible = downArrow.visible = s === 3;
      for (const e of ends) e.visible = s === 3;
      zip.visible = s === 4 && u > 0.3;
      if (flowA && flowB) {
        flowA.mesh.visible = flowB.mesh.visible = s === 3;
        if (s === 3) { const p = (t / 5) % 1; flowA.set(p); flowB.set(p); }
      }
    },
  };
}
