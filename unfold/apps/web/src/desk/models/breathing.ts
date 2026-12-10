// How we breathe: the chest as a see-through bell with two lungs (balloons), the windpipe that branches into them,
// five ribs hinged on the backbone, and the diaphragm as a dome of muscle underneath. Breathing in: the ribs swing up
// and outwards, the diaphragm flattens and moves down, the lungs grow and beads of air run down the windpipe.
// Breathing out is the reverse. Everything follows one number, how far the chest is filled, which is a function of the
// time alone.
import type { Group, Object3D } from 'three';
import { lerp, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 6;                       // one quiet breath: in, a short wait, out, a short wait
const ONE = 5.6;                      // the steps that show one half of the breath: that half slowly, a wait, a quick return
const Y0 = 0.066;                     // the rim of the chest, where the diaphragm is fixed
const RX = 0.115, RZ = 0.082, H = 0.2; // the bell: half its width, half its depth, its height
const ZK = RZ / RX;
const RIBS = [0.118, 0.146, 0.174, 0.202, 0.23]; // the height of each rib at the backbone
const LUNG_TOP = 0.243, LUNG = { x: 0.052, r: [0.04, 0.065, 0.042] } as const;
const WIDER = 0.05;                   // how much wider the chest is when it is full

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.165));

  // the belly, as a low block the chest stands on
  const belly = kit.cyl(1, Y0 - 0.008, kit.mat('#e6bd92', { rough: 0.9 }), 48); belly.scale.set(RX + 0.004, 1, RZ + 0.004); belly.position.y = 0.004 + (Y0 - 0.008) / 2;
  root.add(belly);

  // the backbone, and the ribs: each is a hoop hinged on the backbone that slopes down to the front
  const bone = kit.mat('#ecd9ad', { rough: 0.7 });
  const spine = kit.cyl(0.0075, 0.182, bone, 14); spine.position.set(0, Y0 + 0.182 / 2 - 0.004, -(RZ + 0.006));
  root.add(spine);
  const ribs = RIBS.map((y) => {
    const r = RX * Math.sqrt(1 - ((y - 0.022 - Y0) / H) ** 2) * 1.035;
    const hoop = kit.ring(r, 0.0043, bone, 56);
    const oval = kit.group(hoop); oval.scale.z = ZK; oval.position.z = r * ZK;
    const hinge = kit.group(oval); hinge.position.set(0, y, -r * ZK);
    root.add(hinge);
    return hinge;
  });

  // the wall of the chest: a see-through bell
  const bell = kit.dome(1, kit.mat('glass', { opacity: 0.3, rough: 0.2 }), 40); bell.position.y = Y0; bell.castShadow = false;
  root.add(bell);

  // the diaphragm: a dome of muscle across the bottom of the chest
  const diaphragm = kit.dome(1, kit.mat('#c9505a', { rough: 0.7, both: true }), 36); diaphragm.position.y = Y0 - 0.001;
  root.add(diaphragm);

  // the windpipe and its two branches
  const pipeM = kit.mat('#7fb6de', { rough: 0.5 });
  const way = (side: 1 | -1) => [kit.v(0, 0.335, 0), kit.v(0, 0.29, 0), kit.v(0, 0.252, 0), kit.v(side * 0.02, 0.23, 0), kit.v(side * 0.043, 0.212, 0)];
  root.add(kit.tube(way(-1), 0.0085, pipeM, false, 40), kit.tube(way(1), 0.0085, pipeM, false, 40));
  const rim = kit.ring(0.0085, 0.0022, pipeM, 24); rim.position.y = 0.335; root.add(rim);

  // the lungs: two balloons that hang from the branches (they grow downwards and sideways)
  const lungM = kit.mat('#f08aa6', { opacity: 0.6, rough: 0.6 });
  const lungs = ([-1, 1] as const).map((side) => {
    const ball = kit.ball(1, lungM, 32); ball.position.y = -1; ball.castShadow = false;
    const g = kit.group(ball); g.position.set(side * LUNG.x, LUNG_TOP, 0);
    root.add(g);
    return g;
  });

  // the air: beads that run down the windpipe into each lung, and back
  const airM = kit.mat('blue', { rough: 0.4, glow: 0.25 });
  const air = ([-1, 1] as const).map((side) => kit.flow([kit.v(side * 0.004, 0.4, 0), ...way(side), kit.v(side * 0.056, 0.185, 0.004), kit.v(side * 0.056, 0.15, 0.006)], 9, 0.0052, airM, false));
  for (const f of air) root.add(f.mesh);

  // arrows that show which way things move: one set for breathing in, one for breathing out
  const arrowsIn = kit.group(), arrowsOut = kit.group();
  const pair = (a: [number, number, number], b: [number, number, number], col: string) => {
    arrowsIn.add(kit.arrow(kit.v(...a), kit.v(...b), col, 0.0036)); arrowsOut.add(kit.arrow(kit.v(...b), kit.v(...a), col, 0.0036));
  };
  pair([0.034, 0.4, 0], [0.034, 0.345, 0], 'blue');                // the air
  pair([0.128, 0.15, 0.03], [0.155, 0.19, 0.03], 'orange');        // the ribs: up and outwards
  pair([-0.128, 0.15, 0.03], [-0.155, 0.19, 0.03], 'orange');
  pair([0, 0.112, RZ + 0.03], [0, 0.07, RZ + 0.03], 'red');        // the diaphragm: down
  root.add(arrowsIn, arrowsOut);

  // names: a card, and a thin line to the part
  const ink = kit.mat('ink');
  const note = (text: string, at: [number, number, number], to?: [number, number, number]) => {
    const label = kit.label(text, { height: 0.015 }); label.position.set(...at);
    const g = kit.group(label);
    if (to) { const line = kit.rod(kit.v(...at), kit.v(...to), 0.001, ink); line.castShadow = false; g.add(line); }
    root.add(g);
    return { g, label };
  };
  const nPipe = note('Windpipe', [-0.1, 0.34, 0], [-0.009, 0.31, 0]);
  const nLung = note('Lung', [-0.19, 0.24, 0.03], [-0.082, 0.19, 0.02]);
  const nRibs = note('Ribs', [0.19, 0.25, 0.02], [0.098, 0.2, 0.03]);
  const nDia = note('Diaphragm', [0.19, 0.06, 0.07], [0.06, 0.082, 0.05]);
  const nAir = note('Air is drawn in', [0.125, 0.385, 0]);
  const nRibMove = note('Ribs move up\nand outwards', [0.215, 0.245, 0.03]);
  const nDiaMove = note('Diaphragm\nmoves down', [0.14, 0.05, RZ + 0.05]);
  const nRoom = note('more room,\nless pressure', [-0.215, 0.215, 0.03]);
  const parts: Group[] = [nPipe.g, nLung.g, nRibs.g, nDia.g], moves: Group[] = [nAir.g, nRibMove.g, nDiaMove.g];
  const setText = (l: Label, text: string) => l.set(text);

  const fit = (o: Object3D, x: number, y: number, z: number) => o.scale.set(x, y, z);
  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step;
      // how full the chest is (0 breathed out, 1 breathed in), and whether it is filling now
      let k: number, filling: boolean, telling = true;
      if (s === 1 || s === 2) {
        const c = t % ONE, half = smooth(0.3, 3.2, c) - smooth(4.5, 5.4, c);
        k = s === 1 ? half : 1 - half;
        filling = s === 1; telling = c < 4.4; // the quick return is not what this step is about
      } else {
        const c = t % LOOP;
        k = smooth(0, 2.5, c) - smooth(3.0, 5.5, c);
        filling = c < 2.75;
      }

      // the ribs swing up about the backbone and the chest gets wider; the diaphragm flattens and its top moves down
      const wide = 1 + WIDER * k;
      for (const rib of ribs) { rib.rotation.x = lerp(0.36, 0.1, k); rib.scale.x = wide; }
      fit(bell, RX * wide, H, RZ * lerp(1, 1.09, k));
      fit(diaphragm, (RX - 0.002) * wide, lerp(0.046, 0.014, k), (RZ - 0.002) * lerp(1, 1.09, k));
      // the lungs fill the room they are given
      for (let i = 0; i < 2; i++) {
        const lung = lungs[i]!;
        lung.position.x = (i ? 1 : -1) * LUNG.x * lerp(1, 1.06, k);
        fit(lung, LUNG.r[0] * lerp(1, 1.17, k), LUNG.r[1] * lerp(1, 1.2, k), LUNG.r[2] * lerp(1, 1.2, k));
      }
      // the air goes in while the chest fills and comes out while it empties
      air[0]!.set(1.15 * k); air[1]!.set(1.15 * k + 0.5 / 9); // the beads of the two sides take turns in the windpipe

      const moving = !exporting && (s === 1 || s === 2) && telling;
      arrowsIn.visible = (moving && filling) || (s === 3 && filling);
      arrowsOut.visible = (moving && !filling) || (s === 3 && !filling);
      for (const g of parts) g.visible = s === 0;
      for (const g of moves) g.visible = moving;
      nAir.g.visible = moving || s === 3;
      setText(nAir.label, filling ? 'Air is drawn in' : 'Air is forced out');
      setText(nRibMove.label, filling ? 'Ribs move up\nand outwards' : 'Ribs move down\nand inwards');
      setText(nDiaMove.label, filling ? 'Diaphragm\nmoves down' : 'Diaphragm\nmoves up');
      nRoom.g.visible = s === 3;
      setText(nRoom.label, filling ? 'more room,\nless pressure' : 'less room,\nmore pressure');
    },
  };
}
