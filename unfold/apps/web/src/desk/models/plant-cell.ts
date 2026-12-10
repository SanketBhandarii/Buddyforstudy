// A plant cell as a box with one corner cut away: the stiff wall, the thin membrane inside it, the jelly of the
// cytoplasm, the large vacuole, the nucleus with its nucleolus, chloroplasts and mitochondria. The small parts drift
// in the cytoplasm all the time; each step swells the part it is about. The cut takes away the wall, the membrane and
// the cytoplasm of one corner; the vacuole is left whole and stands out of the cut.
// The kit has no box with a corner missing, so that solid (hollow for the wall and the membrane) is made here.
import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3, type Group, type Material, type Object3D } from 'three';
import { TAU, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 24;
const XH = 0.135, ZH = 0.095, Y0 = 0.008, Y1 = 0.173;   // the cell: half its width, half its depth, its bottom and its top
const TW = 0.009, TM = 0.003;                           // how thick the wall and the membrane are drawn
const XI = XH - TW - TM, ZI = ZH - TW - TM, YA = Y0 + TW + TM, YB = Y1 - TW - TM; // the room inside the membrane
const CX = -0.055, CY = 0.066, CZ = -0.035;              // the corner x > CX, y > CY, z > CZ is cut away
const VAC = { at: [-0.032, 0.098, -0.022], r: [0.068, 0.045, 0.05] } as const;
const NUC = { at: [0.05, 0.056, 0.03], r: 0.025 } as const;
const RING = { x: 0.11, z: 0.069, y: 0.038 };          // the way round the floor of the cell that some small parts take

/** A solid made of the cells of a grid that `full` keeps: only the faces between a kept cell and an empty one. */
function blocks(xs: number[], ys: number[], zs: number[], full: (i: number, j: number, k: number) => boolean): BufferGeometry {
  const pos: number[] = [], nor: number[] = [];
  const at = (i: number, j: number, k: number) => i >= 0 && j >= 0 && k >= 0 && i < xs.length - 1 && j < ys.length - 1 && k < zs.length - 1 && full(i, j, k);
  const quad = (p: number[], n: [number, number, number]) => {
    for (const c of [0, 1, 2, 0, 2, 3]) { pos.push(p[c * 3]!, p[c * 3 + 1]!, p[c * 3 + 2]!); nor.push(...n); }
  };
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) for (let k = 0; k < zs.length - 1; k++) {
    if (!at(i, j, k)) continue;
    const x0 = xs[i]!, x1 = xs[i + 1]!, y0 = ys[j]!, y1 = ys[j + 1]!, z0 = zs[k]!, z1 = zs[k + 1]!;
    if (!at(i + 1, j, k)) quad([x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1], [1, 0, 0]);
    if (!at(i - 1, j, k)) quad([x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0], [-1, 0, 0]);
    if (!at(i, j + 1, k)) quad([x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0], [0, 1, 0]);
    if (!at(i, j - 1, k)) quad([x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1], [0, -1, 0]);
    if (!at(i, j, k + 1)) quad([x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], [0, 0, 1]);
    if (!at(i, j, k - 1)) quad([x0, y0, z0, x0, y1, z0, x1, y1, z0, x1, y0, z0], [0, 0, -1]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  return g;
}
/** a hollow box, `t` thick, that ends `inset` inside the cell's own size, with the corner cut away */
const shell = (inset: number, t: number) => {
  const a = inset, b = inset + t;
  return blocks([-XH + a, -XH + b, CX, XH - b, XH - a], [Y0 + a, Y0 + b, CY, Y1 - b, Y1 - a], [-ZH + a, -ZH + b, CZ, ZH - b, ZH - a],
    (i, j, k) => !(i >= 2 && j >= 2 && k >= 2) && !(i >= 1 && i <= 2 && j >= 1 && j <= 2 && k >= 1 && k <= 2));
};

const UP = new Vector3(0, 1, 0), d = new Vector3();
/** stretch a rod (axis y, one unit long) from a to b; nothing is made */
function span(rod: Object3D, a: Vector3, b: Vector3) {
  d.subVectors(b, a);
  const len = d.length();
  rod.position.copy(a).addScaledVector(d, 0.5);
  rod.scale.y = Math.max(1e-6, len);
  if (len > 1e-9) rod.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / len));
}
/** a place on the way round the floor of the cell (a rounded rectangle), for a share `u` of the round */
function ringAt(u: number, out: Vector3) {
  const a = u * TAU, c = Math.cos(a), s = Math.sin(a);
  return out.set(RING.x * Math.sign(c) * Math.pow(Math.abs(c), 0.6), RING.y, RING.z * Math.sign(s) * Math.pow(Math.abs(s), 0.6));
}

type Small = { mesh: Mesh; size: readonly [number, number, number]; green: boolean; home?: readonly [number, number, number]; ring?: number; phase: number; turns: number };

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.2));
  const own: BufferGeometry[] = [];
  const solid = (g: BufferGeometry, m: Material, shadow = true) => { own.push(g); const x = new Mesh(g, m); x.castShadow = shadow; return x; };

  // the wall (it swells about the middle of its floor), the membrane just inside it, and the cytoplasm that fills the rest
  const wall = kit.group(); wall.position.y = Y0;
  const wallMesh = solid(shell(0, TW), kit.mat('#7fae48', { rough: 0.85 })); wallMesh.position.y = -Y0;
  wall.add(wallMesh);
  const membrane = solid(shell(TW, TM), kit.mat('#ef8f2f', { rough: 0.6 }), false);
  const jelly = solid(blocks([-XI, CX, XI], [YA, CY, YB], [-ZI, CZ, ZI], (i, j, k) => !(i === 1 && j === 1 && k === 1)), kit.mat('#dcefae', { opacity: 0.42, rough: 0.5 }), false);
  root.add(wall, membrane, jelly);

  // the large vacuole and the nucleus
  const vacuole = kit.ball(1, kit.mat('#6fbdf0', { opacity: 0.7, rough: 0.25 }), 36); vacuole.position.set(...VAC.at); vacuole.scale.set(...VAC.r); vacuole.castShadow = false;
  const nucleus = kit.group(); nucleus.position.set(...NUC.at);
  const nucBall = kit.ball(NUC.r, kit.mat('purple', { opacity: 0.58, rough: 0.5 }), 28); nucBall.castShadow = false;
  const nucleolus = kit.ball(0.0095, kit.mat('#3f2470', { rough: 0.6 }), 16); nucleolus.position.set(0.004, 0.003, 0.003); nucleolus.castShadow = false;
  nucleus.add(nucleolus, nucBall);
  root.add(vacuole, nucleus);

  // the small parts: chloroplasts (green, flat ovals) and mitochondria (orange-red, small rods)
  const greenM = kit.mat('#2f9e52', { rough: 0.6 }), mitoM = kit.mat('#e23d54', { rough: 0.6 });
  const GREEN = [0.019, 0.0085, 0.012] as const, MITO = [0.0145, 0.0065, 0.0065] as const;
  const smalls: Small[] = [];
  const small = (green: boolean, where: readonly [number, number, number] | number, phase: number, turns = 1) => {
    const mesh = kit.ball(1, green ? greenM : mitoM, 16); mesh.castShadow = false;
    const s: Small = { mesh, size: green ? GREEN : MITO, green, phase, turns };
    if (typeof where === 'number') s.ring = where; else s.home = where;
    smalls.push(s); root.add(mesh);
    return s;
  };
  // round the floor of the cell
  small(true, 0.03, 0.4); small(false, 0.16, 2.2); small(true, 0.29, 4.0); small(true, 0.52, 1.1); small(false, 0.66, 5.3); small(true, 0.8, 3.1);
  // under the cut, beside the nucleus
  small(true, [-0.02, 0.05, 0.05], 0.9); const mitoShown = small(false, [0.082, 0.054, -0.012], 2.6, 2);
  // behind the two upright faces of the cut
  const greenShown = small(true, [0.082, 0.124, -0.058], 1.7); small(true, [0.1, 0.095, -0.066], 4.4, 2); small(false, [0.044, 0.149, -0.062], 3.3);
  small(true, [-0.085, 0.126, 0.058], 5.6); small(false, [-0.075, 0.095, 0.056], 0.2, 2); small(true, [-0.098, 0.142, 0.045], 2.9);

  // names: a card, and a thin line to the part (the line follows a part that drifts)
  const ink = kit.mat('ink');
  type Note = { g: Group; label: Label; line: Mesh; from: Vector3; to: Vector3 };
  const note = (text: string, at: [number, number, number], to: [number, number, number]): Note => {
    const label = kit.label(text, { height: 0.0135 }); label.position.set(...at);
    const from = kit.v(...at), end = kit.v(...to);
    const line = kit.rod(from, end, 0.001, ink); line.castShadow = false;
    const g = kit.group(line, label); root.add(g);
    return { g, label, line, from, to: end };
  };
  const nWall = note('Cell wall', [-0.2, 0.18, 0.02], [-XH, 0.13, 0.02]);
  const nMembrane = note('Cell membrane', [0.2, 0.228, -0.03], [XH - TW - TM / 2, 0.132, CZ]);
  const nJelly = note('Cytoplasm', [-0.12, 0.235, 0.06], [CX, 0.12, 0.06]);
  const nVacuole = note('Vacuole', [-0.02, 0.25, -0.03], [VAC.at[0] + 0.012, VAC.at[1] + VAC.r[1] * 0.95, VAC.at[2] + 0.008]);
  const nGreen = note('Chloroplast', [0.12, 0.24, -0.07], [0.082, 0.124, -0.058]);
  const nNucleus = note('Nucleus', [0.225, 0.1, 0.08], [NUC.at[0] + 0.012, NUC.at[1] + NUC.r * 0.9, NUC.at[2] + 0.004]);
  const nNucleolus = note('Nucleolus', [0.19, 0.19, 0.08], [NUC.at[0] + 0.004, NUC.at[1] + 0.003, NUC.at[2] + 0.003]);
  const nMito = note('Mitochondrion', [0.235, 0.165, -0.06], [0.082, 0.054, -0.012]);
  const only = kit.label('Only in plant cells', { height: 0.014, bg: 'yellow' }); only.position.set(0.215, 0.13, 0.03); root.add(only);
  const notes = [nWall, nMembrane, nJelly, nVacuole, nGreen, nNucleus, nNucleolus, nMito];
  // which names show in which step (the file for Apple's viewer shows the first set)
  const SHOW: Note[][] = [
    [nWall, nMembrane, nJelly, nVacuole, nGreen, nNucleus, nMito],
    [nWall, nMembrane],
    [nNucleus, nNucleolus],
    [nVacuole, nJelly],
    [nGreen, nMito],
    [nWall, nVacuole, nGreen],
  ];

  const on = [0, 0, 0, 0, 0, 0], ahead = new Vector3();
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step;
      for (let i = 0; i < on.length; i++) on[i] = exporting ? 0 : on[i]! + ((s === i ? 1 : 0) - on[i]!) * Math.min(1, dt * 5);
      const beat = Math.sin(((t / 1.6) % 1) * Math.PI) ** 2, turn = Math.floor(t / 1.6);
      // the last step: the three parts an animal cell does not have swell one after the other
      const lastWall = on[5]! * (turn % 3 === 0 ? beat : 0), lastGreen = on[5]! * (turn % 3 === 1 ? beat : 0), lastVac = on[5]! * (turn % 3 === 2 ? beat : 0);

      // the wall comes a little away from the membrane and goes back, so the two read as two layers
      wall.scale.setScalar(1 + 0.075 * on[1]! * (0.5 - 0.5 * Math.cos((t * TAU) / 4)) + 0.05 * lastWall);
      nucleus.scale.setScalar(1 + 0.14 * on[2]! * beat);
      const v = 1 + 0.07 * on[3]! * beat + 0.09 * lastVac;
      vacuole.scale.set(VAC.r[0] * v, VAC.r[1] * v, VAC.r[2] * v);

      // the small parts drift: some go round the floor of the cell, the others keep near their place
      const greens = 1 + 0.4 * on[4]! * (turn % 2 === 0 ? beat : 0) + 0.45 * lastGreen, mitos = 1 + 0.55 * on[4]! * (turn % 2 === 1 ? beat : 0);
      for (const o of smalls) {
        const p = o.mesh.position;
        if (o.ring !== undefined) {
          const u = o.ring + t / LOOP;
          ringAt(u, p); ringAt(u + 0.004, ahead);
          o.mesh.rotation.y = Math.atan2(p.z - ahead.z, ahead.x - p.x);
          p.y += 0.005 * Math.sin((t * TAU * 2) / LOOP + o.phase);
        } else {
          const a = (t * TAU * o.turns) / LOOP + o.phase, h = o.home!;
          p.set(h[0] + 0.009 * Math.cos(a), h[1] + 0.005 * Math.sin(2 * a), h[2] + 0.007 * Math.sin(a));
          o.mesh.rotation.y = o.phase + 0.6 * Math.sin(a);
          o.mesh.rotation.z = 0.35 * Math.cos(a + o.phase);
        }
        const k = o.green ? greens : mitos;
        o.mesh.scale.set(o.size[0] * k, o.size[1] * k, o.size[2] * k);
      }

      // the names, and the lines to the two parts that drift
      const show = SHOW[s] ?? SHOW[0]!;
      for (const n of notes) n.g.visible = show.includes(n);
      if (nGreen.g.visible) span(nGreen.line, nGreen.from, greenShown.mesh.position);
      if (nMito.g.visible) span(nMito.line, nMito.from, mitoShown.mesh.position);
      nVacuole.label.set(s === 5 ? 'Large vacuole' : 'Vacuole');
      nGreen.label.set(s === 5 ? 'Chloroplasts' : 'Chloroplast');
      only.visible = s === 5;
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
