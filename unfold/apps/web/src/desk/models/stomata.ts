// One stoma of a leaf, made large: a piece of the leaf's skin stands upright on the desk, its outer face to the reader
// and the inside of the leaf (a few round cells and the air space between them) behind it. Two bean-shaped guard cells
// lie in the skin. When water flows into them they swell and bow apart and the pore opens; when they lose water they
// shrink and straighten and the pore shuts. While it is open, beads of carbon dioxide go in through the pore and
// beads of oxygen and water vapour come out. Everything follows one number, how full of water the guard cells are,
// which is a function of the time alone.
// The kit has no sheet with a hole in it (the skin) : that solid is made here. A guard cell cannot change its shape
// as one mesh, so it is a row of thirteen short pieces of pipe that
// move and grow together, with a round cap at each end.
import { CatmullRomCurve3, ExtrudeGeometry, Mesh, Path, Shape, Vector2, Vector3, type BufferGeometry, type Group, type Object3D } from 'three';
import { TAU, lerp, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 10;                 // open, stay open, close, stay closed
const ONE = 5;                   // the steps that show one half: that half slowly, a wait, a quick return
const ROUND = 5;                 // a bead of gas takes this long from one end of its way to the other
const CY = 0.218;                // the height of the middle of the pore
const L = 0.125;                 // half the length of a guard cell
const HX = 0.044, HY = 0.105;    // the hole in the skin under the guard cells
const THICK = 0.028;             // how thick the skin is drawn
const SEGS = 13;                 // the pieces of one guard cell
const STEP = 2 / (SEGS - 1), OVER = 1.3; // from one piece to the next along the cell (the cell runs from -1 to 1); how much a piece overlaps the next
const REACH = 0.8;               // the middles of the end pieces are this share of L from the middle of the cell
const taper = (s: number) => 1 - 0.42 * s * s; // a guard cell is thinner at its ends
const SX = 0.2, SY = 0.178;      // the piece of skin: half its width and half its height
const PORE = 0.036;              // half the width of the pore when it is wide open

const UP = new Vector3(0, 1, 0), d = new Vector3();
/** stretch a rod (axis y, one unit long) from a to b; nothing is made */
function span(rod: Object3D, a: Vector3, b: Vector3) {
  d.subVectors(b, a);
  const len = d.length();
  rod.position.copy(a).addScaledVector(d, 0.5);
  rod.scale.y = Math.max(1e-6, len);
  if (len > 1e-9) rod.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / len));
}

type Seg = { g: Group; body: Mesh; s: number; side: number; spots: Mesh[]; cap?: Mesh; capAt: number };
type Bead = { mesh: Mesh; way: CatmullRomCurve3; at: number };

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.215));
  const own: BufferGeometry[] = [];

  // a foot that holds the piece of skin upright
  const foot = kit.cyl(1, 0.046, kit.mat('sand', { rough: 0.9 }), 40); foot.scale.set(0.15, 1, 0.052); foot.position.y = 0.004 + 0.023;
  root.add(foot);

  // the skin of the leaf: a sheet with a wavy edge and a hole where the pore is
  const edge = (a: number) => 1 + 0.04 * Math.sin(5 * a + 0.6) + 0.025 * Math.sin(8 * a + 2);
  const outline: Vector2[] = [];
  for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, r = edge(a); outline.push(new Vector2(Math.cos(a) * SX * r, Math.sin(a) * SY * r)); }
  const shape = new Shape(outline), hole = new Path();
  hole.absellipse(0, 0, HX, HY, 0, TAU, true, 0); shape.holes.push(hole);
  const skinG = new ExtrudeGeometry(shape, { depth: THICK - 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 28 });
  skinG.translate(0, 0, -(THICK - 0.008) / 2); own.push(skinG);
  const skin = new Mesh(skinG, kit.mat('#a5d98f', { rough: 0.85 })); skin.castShadow = true; skin.position.y = CY;
  root.add(skin);
  // the walls between the cells of the skin: they run out from the pore to the edge
  const wallM = kit.mat('#4f9a58', { rough: 0.85 });
  for (const a of [0.42, 1.22, 1.95, 2.72, 3.62, 4.4, 5.05, 5.86]) {
    const c = Math.cos(a), s = Math.sin(a), r0 = 1 / Math.hypot(c / HX, s / HY), r1 = edge(a) * 0.985 / Math.hypot(c / SX, s / SY);
    const wall = kit.box(0.0045, r1 - r0, THICK + 0.002, wallM); wall.castShadow = false;
    wall.position.set(c * (r0 + r1) / 2, CY + s * (r0 + r1) / 2, 0); wall.rotation.z = a - Math.PI / 2;
    root.add(wall);
  }

  // inside the leaf, behind the skin: four round cells with an air space between them
  const innerM = kit.mat('#4fae63', { rough: 0.75 });
  const INNER: [number, number, number][] = [[-0.12, 0.088, 0.063], [0.118, 0.092, 0.061], [-0.124, -0.08, 0.065], [0.116, -0.084, 0.063]];
  for (const [x, y, r] of INNER) { const cell = kit.ball(r, innerM, 24); cell.position.set(x, CY + y, -(THICK / 2 + r * 0.82)); cell.scale.z = 0.85; root.add(cell); }

  // the two guard cells: rows of short pieces of pipe, with chloroplasts on both faces
  const guardM = kit.mat('#f4e27c', { rough: 0.6 }), greenM = kit.mat('#2f9e52', { rough: 0.6 });
  const segs: Seg[] = [];
  for (const side of [-1, 1]) for (let i = 0; i < SEGS; i++) {
    const at = -1 + i * STEP, half = (STEP * OVER) / 2;
    const body = kit.cyl(taper(at - half), 1, guardM, 24, taper(at + half));
    const g = kit.group(body), spots: Mesh[] = [];
    if (i % 2 === 0 && i > 0 && i < SEGS - 1) for (const face of [1, -1]) {
      const spot = kit.ball(1, greenM, 10); spot.scale.set(0.0085, 0.0125, 0.0055); spot.castShadow = false; spot.userData.face = face;
      spots.push(spot); g.add(spot);
    }
    const seg: Seg = { g, body, s: at, side, spots, capAt: 0 };
    if (i === 0 || i === SEGS - 1) { seg.cap = kit.ball(1, guardM, 16); seg.capAt = i ? 1 : -1; g.add(seg.cap); }
    segs.push(seg);
    root.add(g);
  }
  const shownSeg = segs[SEGS + 6]!, namedSeg = segs[9]!; // the middle of the right cell; the upper part of the left one

  // water that goes into the guard cells from the cells beside them, and back
  const waterM = kit.mat('blue', { rough: 0.35, glow: 0.2 });
  const drops = [-1, 1].flatMap((side) => [-0.062, 0, 0.062].map((y) => { const m = kit.ball(0.009, waterM, 12); m.castShadow = false; root.add(m); return { m, side, y }; }));

  // the gases: each bead has its own way through the pore, from the air to a cell inside the leaf or back
  const N = kit.exporting ? 3 : 4;
  const gas = (m: Mesh['material'], inwards: boolean, offs: [number, number, number, number, number][]): Bead[] => offs.slice(0, N).map(([sx, sy, py, ex, ey], i) => {
    const pts = [kit.v(sx, CY + sy, 0.17), kit.v(sx * 0.35, CY + py + (sy - py) * 0.35, 0.07), kit.v(0, CY + py, 0), kit.v(ex * 0.45, CY + py + (ey - py) * 0.5, -0.05), kit.v(ex, CY + ey, -0.1)];
    if (!inwards) pts.reverse();
    const mesh = kit.ball(0.0095, m as never, 12); mesh.castShadow = false; root.add(mesh);
    return { mesh, way: new CatmullRomCurve3(pts, false, 'catmullrom', 0.5), at: i / N };
  });
  const co2 = gas(kit.mat('dark', { rough: 0.5 }), true, [[-0.1, 0.1, 0.06, -0.055, 0.08], [0.09, 0.07, 0.036, 0.055, 0.085], [-0.03, 0.14, 0.076, -0.057, 0.04], [0.13, 0.12, 0.05, 0.055, 0.05]]);
  const o2 = gas(kit.mat('red', { rough: 0.5 }), false, [[0.1, -0.01, 0.006, 0.055, -0.02], [-0.11, 0.0, -0.014, -0.057, -0.015], [0.13, 0.03, 0.016, 0.055, 0.012], [-0.13, -0.03, -0.004, -0.055, -0.03]]);
  const vapour = gas(kit.mat('sky', { rough: 0.4, glow: 0.15 }), false, [[-0.08, -0.11, -0.052, -0.055, -0.07], [0.07, -0.13, -0.072, 0.053, -0.08], [-0.02, -0.15, -0.04, -0.05, -0.095], [0.11, -0.09, -0.062, 0.055, -0.06]]);
  // water vapour that stays inside the leaf while the pore is shut
  const kept = [[-0.02, 0.04, -0.055], [0.022, -0.01, -0.075], [-0.014, -0.06, -0.06], [0.016, 0.075, -0.085]].map(([x, y, z]) => { const m = kit.ball(0.0095, kit.mat('sky', { rough: 0.4, glow: 0.15 }), 12); m.castShadow = false; root.add(m); return { m, x: x!, y: CY + y!, z: z! }; });

  // names: a card, and a thin line to the part
  const ink = kit.mat('ink');
  const note = (text: string, at: [number, number, number], to?: [number, number, number], o: { bg?: string; color?: string } = {}) => {
    const label = kit.label(text, { height: 0.016, ...o }); label.position.set(...at);
    const g = kit.group(label), from = kit.v(...at);
    let line: Mesh | undefined;
    if (to) { line = kit.rod(from, kit.v(...to), 0.001, ink); line.castShadow = false; g.add(line); }
    root.add(g);
    return { g, label, line, from };
  };
  const nGuard = note('Guard cells', [-0.15, 0.45, 0.03], [-0.04, CY + 0.05, 0.02]);
  const nPore = note('Stomatal pore', [0.015, 0.478, 0.03], [0, CY + 0.04, 0]);
  const nGreen = note('Chloroplast', [0.17, 0.447, 0.05], [0.06, CY, 0.02]);
  const nOut = note('Outside air', [-0.13, 0.03, 0.17]);
  const nIn = note('Inside the leaf', [0.215, 0.395, -0.1], [0.135, CY + 0.137, -0.072]);
  const nState = note('Water flows in:\nthe cells swell', [0, 0.465, 0.03]);
  const nCo2 = note('Carbon dioxide in', [-0.12, 0.445, 0.13], undefined, { bg: 'dark', color: 'white' });
  const nO2 = note('Oxygen out', [0.2, 0.27, 0.17], undefined, { bg: 'red', color: 'white' });
  const nVapour = note('Water vapour out', [0.12, 0.035, 0.17], undefined, { bg: 'sky' });
  const setText = (l: Label, text: string) => l.set(text);

  const aim = new Vector3(), p = new Vector3();
  let shown = -1; // how full the guard cells are drawn (it eases to where the time says, so a new step does not jump)
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step;
      // how full of water the guard cells are: 0 limp (the pore is shut), 1 swollen (the pore is wide open)
      let k: number;
      if (s === 1 || s === 2) { const c = t % ONE, half = smooth(0.3, 3.0, c) - smooth(4.2, 4.9, c); k = s === 1 ? half : 1 - half; }
      else if (s === 3) k = 1;
      else { const c = t % LOOP; k = smooth(0.2, 2.6, c) - smooth(6.0, 8.4, c); }
      shown = exporting || shown < 0 ? k : shown + (k - shown) * Math.min(1, dt * 7);
      k = shown;

      // the guard cells: fuller cells are thicker and bow away from each other (their ends stay together)
      const r0 = lerp(0.025, 0.036, k), mid = r0 + 0.0006 + PORE * k, end = r0 * 0.53, deep = lerp(0.022, 0.03, k), tall = L * REACH * (1 - 0.03 * k);
      for (const o of segs) {
        const bow = (mid - end) * -2 * o.s, len = Math.hypot(bow, tall) * STEP * OVER;
        o.g.position.set(o.side * (end + (mid - end) * (1 - o.s * o.s)), CY + tall * o.s, 0);
        o.g.rotation.z = -o.side * 0.8 * Math.atan2(bow, tall);
        o.body.scale.set(r0, len, deep);
        const r = r0 * taper(o.s), z = deep * taper(o.s);
        for (const spot of o.spots) spot.position.set(o.side * r * 0.3, 0, (spot.userData.face as number) * z * 0.93);
        if (o.cap) { const e = taper(o.s + (o.capAt * STEP * OVER) / 2); o.cap.position.y = (o.capAt * len) / 2; o.cap.scale.set(r0 * e, r0 * e * 1.25, deep * e); }
      }

      // water goes into the guard cells as they fill, and back out as they empty
      const wet = s <= 2 ? smooth(0.02, 0.2, k) * (1 - smooth(0.8, 0.98, k)) : 0;
      for (const o of drops) {
        o.m.visible = wet > 0.01;
        o.m.position.set(o.side * lerp(0.17, mid, k), CY + o.y, THICK / 2 + 0.014);
        o.m.scale.setScalar(Math.max(0.01, wet));
      }

      // the gases pass while the pore is open
      const gate = smooth(0.3, 0.75, k);
      const run = (beads: Bead[], on: boolean) => {
        for (const b of beads) {
          const u = (b.at + t / ROUND) % 1, size = on ? gate * smooth(0, 0.1, u) * (1 - smooth(0.88, 1, u)) : 0;
          b.mesh.visible = size > 0.01;
          b.way.getPoint(u, b.mesh.position);
          b.mesh.scale.setScalar(Math.max(0.01, size));
        }
      };
      run(co2, s === 0 || s === 3); run(o2, s === 0 || s === 3); run(vapour, s === 0 || s >= 3);
      for (let i = 0; i < kept.length; i++) {
        const o = kept[i]!, size = s === 4 ? 1 - gate : 0;
        o.m.visible = size > 0.01;
        const w = (t * TAU) / LOOP; // they drift about, and are back where they began after one loop
        o.m.position.set(o.x + 0.01 * Math.sin(3 * w + i * 2.1), o.y + 0.012 * Math.sin(2 * w + i * 1.3), o.z + 0.008 * Math.cos(4 * w + i));
        o.m.scale.setScalar(Math.max(0.01, size));
      }

      // the names
      nGuard.g.visible = nGreen.g.visible = s === 0;
      nPore.g.visible = s === 0 && k > 0.5;
      nOut.g.visible = s === 0 || s >= 3; nIn.g.visible = s >= 3;
      nCo2.g.visible = nO2.g.visible = nVapour.g.visible = s === 3;
      nState.g.visible = s === 1 || s === 2 || s === 4;
      if (s === 1) setText(nState.label, 'Water flows in:\nthe cells swell');
      else if (s === 2) setText(nState.label, 'Water flows out:\nthe cells shrink');
      else if (s === 4) setText(nState.label, k > 0.5 ? 'Open: water is lost' : 'Closed: water is saved');
      if (s === 0) {
        p.copy(namedSeg.g.position); p.z = deep * 0.8; span(nGuard.line!, nGuard.from, p);
        aim.copy(shownSeg.g.position); aim.x += r0 * 0.3; aim.z = deep; span(nGreen.line!, nGreen.from, aim);
      }
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
