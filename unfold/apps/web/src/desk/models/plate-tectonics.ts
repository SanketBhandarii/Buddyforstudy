// A block cut out of the Earth: the hot, soft mantle below (beads go slowly round in two loops: convection) and plates
// of crust riding on it. One place is shown in three ways, as the three kinds of plate edge:
//   apart   two plates of ocean floor move away from a ridge; magma rises into the gap and becomes new crust
//   meet    a plate of ocean floor meets a continent, bends and sinks under it: a trench, volcanoes, mountains
//   slide   two plates slide past each other along a fault (roads that cross the fault are cut and carried away)
// A plate is a row of tiles that travel like a belt: a tile grows where the plate begins and is taken away where it
// ends. The last step (and the file for Apple's viewer) shows the three kinds one after another, five seconds each.
// Nothing is to scale: plates are far thinner and far slower than drawn.
// The kit has no block with a slanted side, so the continent is made here.
import { ExtrudeGeometry, Mesh, Shape, type BufferGeometry, type Group, type Material, type Object3D } from 'three';
import { TAU, clamp, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 15, SCENE = 5;     // the three kinds take turns
const TILE = 2.5;               // seconds for a plate to move on by one tile of the slow belts (the fast belts: half of it)
const W = 0.38, D = 0.16, CZ = 0.07, ZC = CZ - D / 2; // the block; its cut face stands at CZ
const MT = 0.074;               // the top of the mantle
const OC = 0.016;               // how thick a plate of ocean floor is
const DEEP = D + 0.004;         // (parts that lie in the mantle's block stand a little out of its faces)
// apart
const NA = 6, GAP = 0.005, WA = (W / 2 - GAP) / (NA - 1); // (the two plates leave a glowing slit between them)
const ridge = (x: number) => 0.012 * Math.exp(-Math.abs(x) / 0.045);
// meet: the ocean floor runs flat to the bend, then down into the mantle
const NM = 12, FLAT = 0.17, DOWN = 0.1, DIP = (38 * Math.PI) / 180, ROUND = 0.024, WM = (FLAT + DOWN) / (NM - 1);
const BX = -W / 2 + FLAT, BY = MT + OC / 2;
// slide
const NS = 12, WS = W / (NS - 1), FZ = ZC, LAND = 0.034;

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.222));
  const own: BufferGeometry[] = [];
  const quiet = <T extends Object3D>(o: T) => { o.traverse((x) => { x.castShadow = false; }); return o; };

  // the mantle, and its slow turning: two loops of beads on the cut face
  const mantle = kit.box(W, MT - 0.004, D, kit.mat('#d9622b', { rough: 0.9, glow: 0.18 })); mantle.position.set(0, (MT + 0.004) / 2, ZC); root.add(mantle);
  const bead = kit.mat('yellow', { glow: 0.9, rough: 0.8 }), track = kit.mat('#ffd9a0', { rough: 1 });
  const loops = [-1, 1].map((side) => {
    const pts = Array.from({ length: 24 }, (_, i) => kit.v(side * 0.098 + Math.cos((i / 24) * TAU) * 0.062, 0.038 + Math.sin((i / 24) * TAU) * 0.02, CZ + 0.004));
    const path = kit.tube(pts, 0.0011, track, true, 96); path.castShadow = false;
    const flow = kit.flow(pts, 9, 0.0048, bead, true);
    const g = kit.group(path, flow.mesh); root.add(g);
    return { g, flow };
  });

  const scenes = [kit.group(), kit.group(), kit.group()] as const;
  const [apart, meet, slide] = scenes;
  root.add(apart, meet, slide);
  const hot = kit.mat('#f08c2e', { glow: 0.75, rough: 0.8 });
  const sea = kit.mat('sky', { opacity: 0.38, rough: 0.3 });
  const floorA = kit.mat('#4d5a69', { rough: 0.9 }), floorB = kit.mat('#73808f', { rough: 0.9 });
  const details: Object3D[][] = [[], [], []], titles: Object3D[] = [];
  const name = (k: number, text: string, at: [number, number, number], to?: [number, number, number]) => {
    const l = kit.label(text, { height: 0.0125 }); l.position.set(...at); scenes[k]!.add(l); details[k]!.push(l);
    if (to) { const lead = kit.rod(kit.v(at[0], at[1], at[2] - 0.004), kit.v(...to), 0.0009, kit.mat('ink')); lead.castShadow = false; scenes[k]!.add(lead); details[k]!.push(lead); }
  };
  for (const [k, text] of [[0, 'Moving apart'], [1, 'Coming together'], [2, 'Sliding past']] as const) {
    const l = kit.label(text, { height: 0.016, bg: '#fff3c4' }); l.position.set(-0.1, 0.205, ZC); scenes[k]!.add(l); titles.push(l);
  }
  const push = (k: number, from: [number, number, number], to: [number, number, number]) => scenes[k]!.add(quiet(kit.arrow(kit.v(...from), kit.v(...to), 'red', 0.0045)));

  // --- apart: two plates of ocean floor leave a ridge
  const glowing = kit.ball(1, hot, 24); glowing.scale.set(0.05, 0.026, D / 2 + 0.002); glowing.position.set(0, MT - 0.004, ZC); glowing.castShadow = false; apart.add(glowing);
  const tilesA = [-1, 1].map((side) => Array.from({ length: NA }, (_, i) => { const t = kit.box(1, OC, DEEP, i % 2 ? floorA : floorB); apart.add(t); return { t, side, i }; })).flat();
  const rise = kit.flow([kit.v(0, 0.022, CZ + 0.005), kit.v(0, 0.06, CZ + 0.005), kit.v(0, MT + 0.026, CZ + 0.005)], 5, 0.0058, bead, false); apart.add(rise.mesh);
  const waterA = kit.box(W, 0.022, D + 0.002, sea); waterA.position.set(0, MT + OC + 0.011, ZC); waterA.castShadow = false; apart.add(waterA);
  push(0, [-0.035, MT + 0.066, ZC], [-0.135, MT + 0.066, ZC]); push(0, [0.035, MT + 0.066, ZC], [0.135, MT + 0.066, ZC]);
  name(0, 'Ridge', [0, MT + 0.1, ZC], [0, MT + 0.036, ZC]);
  name(0, 'New crust', [0.105, MT + 0.085, CZ + 0.02], [0.022, MT + 0.022, CZ + 0.004]);
  name(0, 'Magma rises', [-0.1, 0.03, CZ + 0.035], [-0.008, 0.05, CZ + 0.008]);

  // --- meet: ocean floor sinks under a continent
  const tilesM = Array.from({ length: NM }, (_, i) => { const t = kit.box(WM + 0.003, OC, DEEP, i % 2 ? floorA : floorB); meet.add(t); return t; });
  const sh = new Shape();
  sh.moveTo(-0.012, MT + 0.0135); sh.lineTo(0.024, MT - 0.012); sh.lineTo(W / 2, MT - 0.012); sh.lineTo(W / 2, MT + 0.04); sh.lineTo(0.002, MT + 0.04); sh.closePath();
  const landGeo = new ExtrudeGeometry(sh, { depth: DEEP, bevelEnabled: false }); own.push(landGeo);
  const continent = new Mesh(landGeo, kit.mat('#c9a97c', { rough: 0.95 }) as Material); continent.castShadow = true; continent.position.z = CZ - D - 0.002; meet.add(continent);
  const grass = kit.box(W / 2 - 0.002, 0.005, DEEP, kit.mat('green', { rough: 0.9 })); grass.position.set((W / 2 + 0.002) / 2, MT + 0.0425, ZC); meet.add(grass);
  const waterM = kit.box(W / 2 + 0.002, 0.021, D + 0.002, sea); waterM.position.set(-W / 4 + 0.001, MT + OC + 0.0105, ZC); waterM.castShadow = false; meet.add(waterM);
  const rock = kit.mat('#8a7667', { rough: 0.95 }), snow = kit.mat('white', { rough: 0.6 });
  const TOP = MT + 0.045;
  for (const [x, z, r, h] of [[0.045, -0.035, 0.022, 0.034], [0.118, 0.005, 0.03, 0.05], [0.158, -0.05, 0.024, 0.036], [0.1, -0.075, 0.026, 0.04]] as const) {
    const hill = kit.cone(r, h, rock, 18); hill.position.set(x, TOP + h / 2, ZC + z);
    const cap = kit.cone(r * 0.36, h * 0.36, snow, 18); cap.position.set(x, TOP + h * 0.823, ZC + z);
    meet.add(hill, cap);
  }
  const VX = 0.075, VZ = CZ - 0.032, VH = 0.046;
  const volcano = kit.cyl(0.03, VH, rock, 20, 0.008); volcano.position.set(VX, TOP + VH / 2, VZ);
  const crater = kit.cyl(0.0068, 0.004, hot, 16); crater.position.set(VX, TOP + VH + 0.0006, VZ); crater.castShadow = false;
  meet.add(volcano, crater);
  const puffs = Array.from({ length: 4 }, (_, i) => { const p = kit.ball(0.011, kit.mat(i % 2 ? '#8b8d95' : '#a9abb2', { rough: 1 }), 12); p.castShadow = false; meet.add(p); return p; });
  const meltPath = [kit.v(0.05, MT - 0.036, CZ + 0.005), kit.v(0.066, MT - 0.006, CZ + 0.005), kit.v(VX, MT + 0.036, CZ + 0.005)];
  const pipe = kit.tube(meltPath, 0.0032, hot, false, 24); pipe.castShadow = false;
  const melt = kit.flow(meltPath, 5, 0.0052, bead, false);
  meet.add(pipe, melt.mesh);
  push(1, [-0.165, MT + 0.066, ZC], [-0.075, MT + 0.066, ZC]); push(1, [0.185, MT + 0.13, CZ - 0.012], [0.125, MT + 0.13, CZ - 0.012]);
  name(1, 'Trench', [-0.03, MT + 0.105, CZ - 0.01], [-0.008, MT + 0.03, CZ - 0.004]);
  name(1, 'Volcanoes\nand mountains', [0.12, MT + 0.175, ZC]);
  name(1, 'The plate sinks', [0.125, 0.05, CZ + 0.035], [0.048, MT - 0.046, CZ + 0.006]);

  // --- slide: two plates pass each other along a fault
  const landA = kit.mat('#d3b582', { rough: 0.95 }), landB = kit.mat('#b99a68', { rough: 0.95 }), tar = kit.mat('dark', { rough: 0.9 }), leaf = kit.mat('#2a7d4f', { rough: 0.9 });
  const tilesS = [1, -1].map((side) => Array.from({ length: NS }, (_, i) => {
    const t = kit.box(1, LAND, D / 2 + 0.002, i % 2 ? landA : landB); slide.add(t);
    let extra: Mesh | undefined;
    if (i % 4 === 0) { extra = kit.box(0.009, 0.002, D / 2 - 0.004, tar); extra.castShadow = false; } // a road that crosses the plate
    else if (i % 4 === 2) extra = kit.ball(0.011, leaf, 12);                                             // a tree
    if (extra) slide.add(extra);
    return { t, side, i, extra };
  })).flat();
  const crack = kit.rod(kit.v(-W / 2, MT + LAND + 0.0012, FZ), kit.v(W / 2, MT + LAND + 0.0012, FZ), 0.0018, kit.mat('ink')); crack.castShadow = false; slide.add(crack);
  const quake = kit.ball(0.012, kit.mat('red', { glow: 0.8, opacity: 0.8 }), 16); quake.position.set(0.04, MT + LAND + 0.004, FZ); quake.castShadow = false; slide.add(quake);
  push(2, [-0.06, MT + LAND + 0.03, FZ + D / 4], [0.06, MT + LAND + 0.03, FZ + D / 4]); push(2, [0.06, MT + LAND + 0.03, FZ - D / 4], [-0.06, MT + LAND + 0.03, FZ - D / 4]);
  name(2, 'Earthquakes\non the fault', [0.1, MT + LAND + 0.095, FZ], [0.045, MT + LAND + 0.012, FZ]);

  // names that belong to no one kind
  const mantleNote = kit.label('Hot, soft mantle', { height: 0.0125 }); mantleNote.position.set(0.125, 0.014, CZ + 0.03); root.add(mantleNote);
  const plateNote = kit.label('Plates', { height: 0.0125 }); plateNote.position.set(-0.12, MT + 0.1, ZC); root.add(plateNote);

  /** a belt of tiles `w` long each, `n` of them, `long` in all: where tile `i` is now. Sets A (its middle) and B (its length) */
  let A = 0, B = 0;
  const belt = (i: number, u: number, n: number, w: number, long: number) => {
    const p = (((i + u) % n) + n) % n, from = Math.max(0, (p - 1) * w), to = Math.min(p * w, long);
    A = (from + to) / 2; B = Math.max(0, to - from);
  };
  /** the ocean floor that sinks: where its middle line is, `s` along it from the left edge. Sets PX, PY and the slope PA */
  let PX = 0, PY = 0, PA = 0;
  const sink = (s: number) => {
    const c = Math.cos(DIP), sn = Math.sin(DIP);
    if (s <= FLAT - ROUND) { PX = -W / 2 + s; PY = BY; PA = 0; return; }
    if (s >= FLAT + ROUND) { const d = s - FLAT; PX = BX + d * c; PY = BY - d * sn; PA = -DIP; return; }
    // round the bend: a curve from the flat part to the slope, with the corner as its handle
    const k = (s - (FLAT - ROUND)) / (2 * ROUND), x0 = BX - ROUND, x2 = BX + ROUND * c, y2 = BY - ROUND * sn;
    PX = (1 - k) * (1 - k) * x0 + 2 * k * (1 - k) * BX + k * k * x2;
    PY = (1 - k) * (1 - k) * BY + 2 * k * (1 - k) * BY + k * k * y2;
    PA = -DIP * k;
  };

  const groups: Group[] = [apart, meet, slide];
  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 4 : step, tour = s === 4;
      const kind = tour ? Math.floor((((t % LOOP) + LOOP) % LOOP) / SCENE) % 3 : Math.max(0, s - 1);
      for (let k = 0; k < 3; k++) {
        groups[k]!.visible = k === kind;
        for (const o of details[k]!) o.visible = s >= 1;
        titles[k]!.visible = tour;
      }
      mantleNote.visible = s === 0 || tour;
      plateNote.visible = s === 0;

      // the mantle turns: up under a ridge and away from it, down where a plate sinks
      const turn = (((t / LOOP) % 1) + 1) % 1, way = kind === 1 ? -1 : 1;
      loops[0]!.flow.set(way * turn); loops[1]!.flow.set(-way * turn);
      loops[1]!.g.visible = kind !== 1;

      if (tour || kind === 0) {
        const u = t / TILE;
        for (const { t: tile, side, i } of tilesA) {
          belt(i, u, NA, WA, W / 2 - GAP);
          tile.visible = B > 0.0005;
          tile.scale.x = Math.max(0.0005, B);
          tile.position.set(side * (GAP + A), MT + OC / 2 + ridge(A), ZC);
        }
        rise.set(t / TILE);
        glowing.scale.y = 0.026 * (1 + 0.06 * Math.sin((t / TILE) * TAU));
      }
      if (tour || kind === 1) {
        const u = t / (TILE / 2);
        for (let i = 0; i < NM; i++) {
          const tile = tilesM[i]!;
          belt(i, u, NM, WM, FLAT + DOWN);
          sink(A);
          tile.visible = B > 0.0005;
          tile.scale.x = clamp(B / WM, 0.02, 1);
          tile.position.set(PX, PY, ZC); tile.rotation.z = PA;
        }
        melt.set(t / TILE);
        for (let i = 0; i < puffs.length; i++) {
          const p = puffs[i]!, k = (((t / (TILE * 2) + i / puffs.length) % 1) + 1) % 1;
          p.position.set(VX + 0.03 * k * k, TOP + VH + 0.008 + k * 0.07, VZ - 0.01 * k);
          p.scale.setScalar(Math.max(0.001, (0.5 + 1.1 * k) * smooth(0, 0.08, k) * (1 - smooth(0.8, 1, k))));
        }
      }
      if (tour || kind === 2) {
        const u = t / (TILE / 2);
        for (const { t: tile, side, i, extra } of tilesS) {
          belt(i, u, NS, WS, W);
          const x = side * (A - W / 2), z = FZ + side * (D / 4 + 0.001);
          tile.visible = B > 0.0005;
          tile.scale.x = Math.max(0.0005, B);
          tile.position.set(x, MT + LAND / 2, z);
          if (extra) { extra.visible = B > WS * 0.7; extra.position.set(x, MT + LAND + (i % 4 === 0 ? 0.001 : 0.008), z); }
        }
        const k = (((t / TILE) % 1) + 1) % 1; // the plates stick, then slip: a shock at the fault
        quake.scale.setScalar(Math.max(0.001, smooth(0, 0.08, k) * (1 - smooth(0.25, 0.7, k)) * 1.6));
      }
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
