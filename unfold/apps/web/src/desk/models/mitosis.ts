// Mitosis in one see-through cell with four chromosomes (two long, two short; red and blue). One round of 20 seconds:
// the chromosomes appear (each an X of two chromatids), the nuclear envelope goes, they line up in the middle, spindle
// fibres pull the chromatids apart to the two poles, a new envelope forms round each group and the cell pinches in two.
// Then one daughter cell grows into the next parent cell (the other leaves), so the round can start again.
// The cell is two see-through balls that begin as one and move apart: where they overlap, the cell is pinched.
// Every place is a function of the time alone. The kit has no rod with round ends (the arms of a chromatid): made here.
import { CapsuleGeometry, Mesh, Vector3, type BufferGeometry, type Group, type Object3D } from 'three';
import { lerp, smooth, type Col, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 20;
const R = 0.122, R2 = 0.097;          // the parent cell and a daughter cell (about half the volume)
const APART = 0.103;                  // how far the middle of each daughter cell ends from the middle
const X_LEAN = 0.38, TRAIL = -0.8, REST = -0.16; // how the two arms of a chromatid lean: as half of an X, trailing behind the centromere, at rest
const POLE = 0.092;                   // from the middle to a pole of the spindle, before the cell gets longer
type P3 = readonly [number, number, number];
// the four chromosomes: where each lies when it appears (and how it is turned), its place in the row at the middle,
// and its place in a daughter cell at the end (the same in both cells, so that they can be compared)
const CHROMOSOMES: { col: Col; long: boolean; first: P3; turn: P3; row: P3; group: P3 }[] = [
  { col: 'red', long: true, first: [0.036, 0.03, 0.02], turn: [0.3, 0.5, 0.9], row: [0, 0.073, 0.01], group: [-0.033, 0, 0.008] },
  { col: 'blue', long: false, first: [-0.038, 0.022, -0.02], turn: [-0.4, -0.8, -0.6], row: [0, 0.022, -0.012], group: [-0.011, 0, -0.012] },
  { col: 'red', long: false, first: [0.018, -0.038, 0.028], turn: [0.2, 1.1, 2.0], row: [0, -0.022, 0.012], group: [0.011, 0, 0.012] },
  { col: 'blue', long: true, first: [-0.022, -0.028, -0.035], turn: [-0.3, 0.3, -1.4], row: [0, -0.073, -0.01], group: [0.033, 0, -0.008] },
];
// what each step plays: from and to (seconds of the round), and how long one showing takes
const PLAY: [number, number, number][] = [[0, LOOP, LOOP], [0.6, 4.3, 6], [4.0, 7.6, 6], [7.6, 11.2, 6.5], [11.0, 15.6, 7.5], [13.6, 16.9, 6]];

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
  root.add(kit.stand(0.215));
  const own: BufferGeometry[] = [];
  const armGeo = (len: number) => { const g = new CapsuleGeometry(0.0066, len - 0.0132, 5, 12); g.translate(0, len / 2 - 0.0033, 0); own.push(g); return g; };
  const longArm = armGeo(0.028), shortArm = armGeo(0.0205);

  // everything of the cell hangs on its middle, which comes down a little as the two smaller cells form
  const inner = kit.group(); root.add(inner);
  const cellM = kit.mat('#f4dd8c', { opacity: 0.3, rough: 0.35 });
  const cellA = kit.ball(1, cellM, 40), cellB = kit.ball(1, cellM, 40); cellA.castShadow = cellB.castShadow = false;
  const nucM = kit.mat('purple', { opacity: 0.3, rough: 0.5 });
  const nucA = kit.ball(1, nucM, 28), nucB = kit.ball(1, nucM, 28); nucA.castShadow = nucB.castShadow = false;
  inner.add(cellA, cellB, nucA, nucB);

  // the chromosomes: each is two chromatids, a chromatid is a centromere with two arms
  const beadM = kit.mat('ink', { rough: 0.5 });
  type Chromatid = { g: Group; up: Mesh; down: Mesh; side: 1 | -1 };
  const chromosomes = CHROMOSOMES.map((c) => {
    const holder = kit.group(); inner.add(holder);
    const m = kit.mat(c.col, { rough: 0.5 });
    const halves = ([-1, 1] as const).map((side): Chromatid => {
      const up = new Mesh(c.long ? longArm : shortArm, m), down = new Mesh(c.long ? longArm : shortArm, m); up.castShadow = down.castShadow = true;
      const bead = kit.ball(0.0076, beadM, 12);
      const g = kit.group(up, down, bead); holder.add(g);
      return { g, up, down, side };
    });
    return { c, holder, halves };
  });

  // the spindle: two poles, a fibre from each pole to each chromatid, and four fibres from pole to pole
  const fibreM = kit.mat('teal', { rough: 0.6 }), poleM = kit.mat('orange', { rough: 0.5 });
  const poles = ([-1, 1] as const).map(() => { const p = kit.ball(0.0075, poleM, 14); inner.add(p); return p; });
  const fibres = chromosomes.flatMap((ch) => ch.halves.map((h) => { const rod = kit.cyl(0.0015, 1, fibreM, 8); rod.castShadow = false; inner.add(rod); return { rod, h }; }));
  const arcs = kit.group(); inner.add(arcs);
  for (const [y, z] of [[0.034, 0.07], [-0.034, 0.07], [0.034, -0.07], [-0.034, -0.07]] as const) {
    const arc = kit.tube([kit.v(-POLE, 0, 0), kit.v(-POLE * 0.5, y * 0.8, z * 0.8), kit.v(0, y, z), kit.v(POLE * 0.5, y * 0.8, z * 0.8), kit.v(POLE, 0, 0)], 0.0015, fibreM, false, 28);
    arc.castShadow = false; arcs.add(arc);
  }

  // names: a card for the stage, and cards with a thin line to a part that moves
  const ink = kit.mat('ink');
  const stage = kit.label('Prophase', { height: 0.017, bg: 'yellow' }); stage.position.set(0, 0.3, 0); root.add(stage);
  const note = (text: string, at: P3) => {
    const label = kit.label(text, { height: 0.014 }); label.position.set(...at);
    const line = kit.cyl(0.001, 1, ink, 6); line.castShadow = false;
    const g = kit.group(label, line); root.add(g);
    return { g, line, from: kit.v(...at) };
  };
  const nChromosome = note('Chromosome', [0.16, 0.275, 0.02]);
  const nEnvelope = note('Nuclear envelope', [-0.16, 0.275, 0.02]);
  const nSpindle = note('Spindle fibres', [0.175, 0.265, 0.03]);
  const nEquator = note('Equator', [-0.13, 0.285, 0]);
  const nChromatid = note('Chromatids', [0.0, 0.3, 0.02]);
  const nNucleus = note('New nucleus', [0.19, 0.24, 0.02]);
  const nSame = kit.label('the same chromosomes', { height: 0.014 }); nSame.position.set(0, 0.245, 0); root.add(nSame);

  const a = new Vector3();
  /** where a part is, in the frame the names and their lines are in */
  const where = (o: Object3D, out: Vector3) => root.worldToLocal(o.getWorldPosition(out));
  const local = new Vector3();
  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step;
      const [from, to, takes] = PLAY[s] ?? PLAY[0]!;
      // where the round is, in seconds: a step plays its stage, waits a moment at its end and plays it again
      const c = s === 0 ? t % LOOP : from + (to - from) * Math.min(1, ((t % takes) / takes) / 0.8);

      const lined = smooth(4, 6, c), pulled = smooth(8, 11, c), parted = smooth(11.5, 14.5, c), again = smooth(17, 19.6, c), leaves = smooth(17, 18.5, c);
      // the two balls of the cell: one ball at first, then apart and smaller; at the end the left one becomes the next parent cell
      // (in anaphase the one cell gets longer; in telophase the two balls part and each becomes round again)
      const sep = APART * parted, long = lerp(R * (1 + 0.3 * pulled), R2, parted), rad = lerp(R * (1 - 0.05 * pulled), R2, parted);
      const ax = -sep * (1 - again), ra = lerp(rad, R, again), rb = 1 - leaves;
      inner.position.y = ra + 0.006;
      cellA.position.x = ax; cellA.scale.set(lerp(long, R, again), ra, ra);
      cellB.position.x = sep; cellB.scale.set(Math.max(1e-4, long * rb), Math.max(1e-4, rad * rb), Math.max(1e-4, rad * rb)); cellB.visible = sep > 0.0005 && rb > 0.03;
      // the nuclear envelope: there at first, gone by the end of prophase, new round each group in telophase
      const formed = smooth(12.6, 14.6, c), na = c < 8 ? 0.07 * (1 - smooth(3.2, 4.2, c)) : lerp(0.056 * formed, 0.07, again), nb = 0.056 * formed * (1 - leaves);
      nucA.position.x = ax; nucA.scale.setScalar(Math.max(1e-4, na)); nucA.visible = na > 0.003;
      nucB.position.x = sep; nucB.scale.setScalar(Math.max(1e-4, nb)); nucB.visible = nb > 0.003;

      // the chromosomes
      const shown = smooth(1, 3, c) * (1 - leaves), lean = lerp(lerp(X_LEAN, TRAIL, smooth(8, 9.2, c)), REST, smooth(12, 14.5, c)), out = 0.004 + 0.066 * pulled + (APART - 0.07) * parted;
      for (const ch of chromosomes) {
        const { first, turn, row, group } = ch.c;
        ch.holder.position.set(lerp(first[0], row[0], lined), lerp(first[1], row[1], lined), lerp(first[2], row[2], lined));
        ch.holder.rotation.set(turn[0] * (1 - lined), turn[1] * (1 - lined), turn[2] * (1 - lined));
        for (const h of ch.halves) {
          // pulled to its pole, the chromatids come closer together; in the new cell they lie side by side
          h.g.position.set(h.side * out * (h.side < 0 ? 1 - again : 1) + group[0] * parted, -0.45 * row[1] * pulled + (group[1] - 0.55 * row[1]) * parted, (group[2] - row[2]) * parted);
          h.g.scale.setScalar(Math.max(1e-4, shown)); h.g.visible = shown > 0.02;
          // a chromatid on the left leans to the left while it is half of an X, and trails to the right when it is pulled
          h.up.rotation.z = -h.side * lean; h.down.rotation.z = Math.PI + h.side * lean;
        }
      }

      // the spindle
      const spindle = smooth(2.6, 3.6, c) * (1 - smooth(11.8, 12.8, c)), reach = POLE + 0.036 * pulled;
      for (let i = 0; i < 2; i++) { const p = poles[i]!; p.position.set((i ? 1 : -1) * reach, 0, 0); p.scale.setScalar(Math.max(1e-4, spindle)); p.visible = spindle > 0.02; }
      arcs.scale.set(reach / POLE, 1, 1); arcs.visible = spindle > 0.6;
      const held = smooth(4.3, 5.2, c) * (1 - smooth(11.8, 12.6, c));
      for (const f of fibres) {
        f.rod.visible = held > 0.02; // (a fibre out of sight keeps to its place all the same, so the round is the same every time)
        inner.worldToLocal(f.h.g.getWorldPosition(local));
        span(f.rod, poles[f.h.side < 0 ? 0 : 1]!.position, local);
        f.rod.scale.x = f.rod.scale.z = Math.max(1e-4, held);
      }

      // the names
      const live = !exporting;
      stage.visible = live && s === 0;
      if (stage.visible) stage.set(c < 1 ? 'Before it divides' : c < 4.6 ? 'Prophase' : c < 8 ? 'Metaphase' : c < 11.2 ? 'Anaphase' : c < 15 ? 'Telophase' : c < 17.2 ? 'Two daughter cells' : 'One cell grows');
      const point = (n: { g: Group; line: Mesh; from: Vector3 }, on: boolean, target: Object3D, lift = 0) => {
        n.g.visible = on;
        if (!on) return;
        where(target, a); a.y += lift; span(n.line, n.from, a);
      };
      point(nChromosome, live && s === 1 && c > 2.2, chromosomes[0]!.holder, 0.008);
      point(nEnvelope, live && s === 1 && c < 3.4, nucA, 0.064);
      point(nSpindle, live && s === 2, poles[1]!, 0.004);
      point(nEquator, live && s === 2 && c > 5.6, chromosomes[0]!.holder, 0.028);
      nChromatid.g.visible = live && s === 3 && c > 8.6;
      if (nChromatid.g.visible) { where(chromosomes[0]!.halves[0]!.g, a); a.y += 0.012; span(nChromatid.line, nChromatid.from, a); }
      point(nNucleus, live && s === 4 && c > 13.4, nucB, 0.054);
      nSame.visible = live && s === 5;
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
