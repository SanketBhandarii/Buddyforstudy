// The Pythagoras theorem with sand. A right triangle lies on the desk with a shallow square tray on each side. The
// trays on the two short sides hold sand (red on a, yellow on b, as in the book's figure) to the same depth. Each is
// lifted over the big tray and tipped; its sand covers a strip of the big tray, a² and b² wide in area, to the same
// depth. The two strips fill the tray on the longest side exactly: a² + b² = c². A slider changes the triangle.
// The kit has no three-sided plate, so the triangle is made here with three.js and a kit material.
import { BufferGeometry, Float32BufferAttribute, Mesh, type Group, type Material } from 'three';
import { TAU, lerp, placeBetween, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

/** the triangles: sides a, b, c in units, and the length of a unit on the desk (each is drawn as large as fits) */
const SHAPES = [[3, 4, 5, 0.034], [5, 12, 13, 0.0135], [6, 8, 10, 0.018]] as const;
const WALL = 0.016, DEPTH = 0.011, T = 0.003;  // a tray: the height of its wall, the depth of the sand, the thickness of its floor and walls
const TIP = (55 * Math.PI) / 180;
const POUR = 5.5, LOOP = 16;

/** a right triangle with legs of 1 along +x and along -z, 1 high: stretched to the triangle that is asked for */
function wedge(): BufferGeometry {
  const C = [0, 0, 0], B = [1, 0, 0], A = [0, 0, -1], up = (p: number[]) => [p[0]!, 1, p[2]!];
  const tri = [up(C), up(B), up(A), C, A, B, C, B, up(B), C, up(B), up(C), B, A, up(A), B, up(A), up(B), A, C, up(C), A, up(C), up(A)];
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(tri.flat(), 3));
  g.computeVertexNormals();
  return g;
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.23));
  const wallMat = kit.mat('dark', { rough: 0.7 }), floorMat = kit.mat('white', { rough: 0.9 });
  const red = kit.mat('red', { rough: 0.95 }), yellow = kit.mat('yellow', { rough: 0.95 });

  const wedgeGeo = wedge();
  const plate = new Mesh(wedgeGeo, kit.mat('teal', { rough: 0.6, both: true })); plate.castShadow = true;
  const corner = kit.box(1, 0.0015, 1, kit.mat('white', { rough: 0.6 })); corner.castShadow = false; // the mark of the right angle
  const longest = kit.cyl(0.0032, 1, kit.mat('orange', { glow: 0.6 }), 12); longest.castShadow = false; // the hypotenuse, lit up in step 0
  root.add(plate, corner, longest);
  // a mark at every unit along the three sides, to count the lengths by (27 are enough for the 5, 12, 13 triangle)
  const tickMat = kit.mat('ink', { rough: 0.8 });
  const ticks = Array.from({ length: 27 }, () => { const x = kit.box(0.002, 0.0012, 0.008, tickMat); x.castShadow = false; root.add(x); return x; });

  type Tray = { g: Group; tilt: Group; floor: Mesh; walls: Mesh[] };
  const tray = (): Tray => {
    const g = kit.group(), tilt = kit.group();
    const floor = kit.box(1, T, 1, floorMat); floor.position.y = T / 2;
    const walls = [0, 1, 2, 3].map((i) => { const w = kit.box(1, WALL, T, wallMat); if (i >= 2) w.rotation.y = Math.PI / 2; return w; });
    tilt.add(floor, ...walls); g.add(tilt); root.add(g);
    return { g, tilt, floor, walls };
  };
  const sizeTray = (t: Tray, s: number) => {
    t.floor.scale.set(s, 1, s);
    t.walls.forEach((w, i) => { w.scale.x = s; const off = (i % 2 ? 1 : -1) * (s / 2 - T / 2); w.position.set(i >= 2 ? off : 0, WALL / 2, i >= 2 ? 0 : off); });
  };
  const slab = (m: Material, on: Tray) => { const x = kit.box(1, 1, 1, m); x.castShadow = false; on.tilt.add(x); return x; };
  const trayA = tray(), trayB = tray(), trayC = tray();
  const small = [{ t: trayA, sand: slab(red, trayA), strip: slab(red, trayC), side: 0, restX: 0, restZ: 0, midX: 0, midZ: 0, stripX: 0, stripW: 0 },
    { t: trayB, sand: slab(yellow, trayB), strip: slab(yellow, trayC), side: 0, restX: 0, restZ: 0, midX: 0, midZ: 0, stripX: 0, stripW: 0 }];
  const curtain = kit.group(); // the falling sand: a thin sheet, one for each colour
  const sheets = [red, yellow].map((m) => { const x = kit.box(1, 1, 1, m); x.castShadow = false; curtain.add(x); return x; });
  root.add(curtain);

  // words: the sides (step 0), the areas (they travel with their trays), the rule
  const say = (text: string, h = 0.013, bg?: 'yellow') => { const l = kit.label(text, { height: h, bg }); root.add(l); return l; };
  const sideNotes = [say('a = 3'), say('b = 4'), say('c = 5')], rightNote = say('right angle', 0.012);
  const areaNotes = [kit.label('a² = 9', { height: 0.013 }), kit.label('b² = 16', { height: 0.013 }), kit.label('c² = 25', { height: 0.013 })];
  trayA.g.add(areaNotes[0]!); trayB.g.add(areaNotes[1]!); trayC.g.add(areaNotes[2]!);
  const rule = say('a² + b² = c²', 0.018, 'yellow'), sum = say('9 + 16 = 25', 0.015);

  // the triangle that is shown: lengths in metres, and where things are
  let which = -1, la = 0, lb = 0, lc = 0, ox = 0, oz = 0, ex = 1, ez = 0, yaw = 0, cx = 0, cz = 0, cmx = 0, cmz = 0;
  const p = kit.v(), q = kit.v();
  const arrange = (i: number) => {
    which = i;
    const [a, b, c, u] = SHAPES[i]!;
    la = a * u; lb = b * u; lc = c * u;
    ox = -lb / 2; oz = la / 2;               // the right angle C; A is at (ox, oz - la), B at (ox + lb, oz)
    ex = lb / lc; ez = la / lc;              // along the longest side, from A to B
    yaw = -Math.atan2(la, lb);               // the big tray is turned to lie along it
    cx = ox + (la + lb) / 2; cz = oz - (la + lb) / 2; cmx = ox + lb / 2; cmz = oz - la / 2;
    plate.position.set(ox, 0.004, oz); plate.scale.set(lb, 0.006, la);
    const k = Math.min(la, lb) * 0.2;
    corner.scale.set(k, 1, k); corner.position.set(ox + k / 2 + 0.002, 0.0108, oz - k / 2 - 0.002);
    placeBetween(longest, p.set(ox, 0.0125, oz - la), q.set(ox + lb, 0.0125, oz));
    let n = 0;
    const tick = (x: number, z: number, turn: number) => { const m = ticks[n++]!; m.visible = true; m.position.set(x, 0.0106, z); m.rotation.y = turn; };
    for (let j = 1; j < a; j++) tick(ox + 0.0055, oz - j * u, Math.PI / 2);
    for (let j = 1; j < b; j++) tick(ox + j * u, oz - 0.0055, 0);
    for (let j = 1; j < c; j++) tick(ox + ex * j * u - ez * 0.0055, oz - la + ez * j * u + ex * 0.0055, Math.atan2(-ez, ex));
    while (n < ticks.length) ticks[n++]!.visible = false;
    sizeTray(trayA, la); sizeTray(trayB, lb); sizeTray(trayC, lc);
    const inner = (lc - 2 * T - 0.0016) / lc; // the sand lies inside the walls
    Object.assign(small[0]!, { side: la, restX: ox - la / 2, restZ: oz - la / 2, midX: ox, midZ: oz - la / 2, stripW: (inner * la * la) / lc, stripX: inner * (-lc / 2 + (la * la) / (2 * lc)) });
    Object.assign(small[1]!, { side: lb, restX: ox + lb / 2, restZ: oz + lb / 2, midX: ox + lb / 2, midZ: oz, stripW: (inner * lb * lb) / lc, stripX: inner * (lc / 2 - (lb * lb) / (2 * lc)) });
    sideNotes[0]!.set(`a = ${a}`); sideNotes[1]!.set(`b = ${b}`); sideNotes[2]!.set(`c = ${c}`);
    sideNotes[0]!.position.set(ox - 0.03, 0.03, oz - la / 2); sideNotes[1]!.position.set(ox + lb / 2, 0.03, oz + 0.026); sideNotes[2]!.position.set(cmx + ez * 0.034, 0.034, cmz - ex * 0.034);
    rightNote.position.set(ox - 0.03, 0.026, oz + 0.03);
    areaNotes[0]!.set(`a² = ${a * a}`); areaNotes[1]!.set(`b² = ${b * b}`); areaNotes[2]!.set(`c² = ${c * c}`);
    areaNotes[0]!.position.set(0, 0.036, 0); areaNotes[1]!.position.set(0, 0.036, 0); areaNotes[2]!.position.set(0, 0.034, -lc / 2 - 0.014);
    sum.set(`${a * a} + ${b * b} = ${c * c}`);
    rule.position.set(0.13, 0.034, 0.125); sum.position.set(0.13, 0.014, 0.172); // front right: clear of every tray, for every triangle
  };
  arrange(0);

  /** a small tray at a moment of its pour: `tau` seconds in (below 0: full, at rest; POUR and more: empty, at rest);
   *  `grown` 0..1 it grows out of its side of the triangle (step 1); `again` 0..1 its sand comes back for the next run */
  const pose = (k: typeof small[number], sheet: Mesh, tau: number, grown: number, again: number) => {
    const s = k.side, going = tau > 0 && tau < POUR;
    const lift = going ? smooth(0.2, 1.0, tau) - smooth(4.6, 5.4, tau) : 0, shift = going ? smooth(0.7, 1.9, tau) - smooth(4.0, 4.9, tau) : 0;
    const tip = going ? smooth(1.9, 2.9, tau) - smooth(3.7, 4.2, tau) : 0, out = tau <= 0 ? 0 : tau >= POUR ? 1 : smooth(2.2, 3.6, tau);
    const reach = k.stripX - (s / 2) * Math.cos(TIP), high = WALL + 0.02 + (s / 2) * Math.sin(TIP); // where it is held to pour: its low edge is then over the middle of its strip
    const x = lerp(lerp(k.midX, k.restX, grown), cx + ex * reach, shift), z = lerp(lerp(k.midZ, k.restZ, grown), cz + ez * reach, shift), y = lerp(0.004, high, lift);
    k.t.g.position.set(x, y, z); k.t.g.scale.setScalar(Math.max(0.001, grown));
    k.t.g.rotation.y = yaw * shift; k.t.tilt.rotation.z = -tip * TIP;
    // the sand in the tray: it slides to the low edge and over it; for the next run it rises again
    const w = s - 2 * T - 0.0016, left = again > 0 ? 1 : 1 - out, deep = DEPTH * (again > 0 ? again : 1);
    k.sand.visible = left > 0.012 && deep > 0.0004;
    k.sand.scale.set(Math.max(0.0001, w * left), Math.max(0.0001, deep), w); k.sand.position.set((w / 2) * (1 - left), T + deep / 2, 0);
    // its strip in the big tray, to the same depth
    const h = DEPTH * out * (1 - smooth(0, 0.6, again));
    k.strip.visible = h > 0.0004;
    k.strip.scale.set(k.stripW, Math.max(0.0001, h), lc - 2 * T - 0.0016); k.strip.position.set(k.stripX, T + h / 2, 0);
    // the sheet of falling sand, from the tray's low edge to the big tray
    sheet.visible = going && out > 0.02 && out < 0.98;
    if (sheet.visible) {
      const a = tip * TIP, from = y - (s / 2) * Math.sin(a), to = 0.004 + T + h, r = (s / 2) * Math.cos(a);
      sheet.position.set(x + ex * r, (from + to) / 2, z + ez * r); sheet.rotation.y = yaw;
      sheet.scale.set(0.0045 * Math.min(1, out * 10, (1 - out) * 10), Math.max(0.001, from - to), s * 0.86);
    }
  };

  let shown = -2, stepT = 0;
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const s = exporting ? 3 : step;
      const want = exporting ? 0 : Math.min(2, Math.max(0, Math.round(values.triangle ?? 1) - 1));
      if (want !== which) arrange(want);
      if (s !== shown) { shown = s; stepT = 0; }
      stepT += dt;

      const trays = s >= 1;
      trayA.g.visible = trayB.g.visible = trayC.g.visible = trays;
      let done = 0;
      if (s === 1) {
        // the three squares grow out of the three sides, one after the other
        const c = stepT % 8, gone = smooth(7.2, 7.9, c), gA = smooth(0.3, 1.4, c) - gone, gB = smooth(1.5, 2.6, c) - gone, gC = smooth(2.7, 3.8, c) - gone;
        pose(small[0]!, sheets[0]!, -1, gA, 0); pose(small[1]!, sheets[1]!, -1, gB, 0);
        trayC.g.position.set(lerp(cmx, cx, gC), 0.004, lerp(cmz, cz, gC)); trayC.g.scale.setScalar(Math.max(0.001, gC)); trayC.g.rotation.y = yaw;
      } else if (trays) {
        // the run: the red tray is poured, then the yellow one; a look at the full tray; the sand goes back
        const c = (exporting ? t : stepT) % LOOP, again = smooth(14.6, 15.8, c);
        pose(small[0]!, sheets[0]!, again > 0 ? POUR : c - 0.5, 1, again); pose(small[1]!, sheets[1]!, again > 0 ? POUR : c - 6.2, 1, again);
        trayC.g.position.set(cx, 0.004, cz); trayC.g.scale.setScalar(1); trayC.g.rotation.y = yaw;
        done = c > 11.7 && again === 0 ? 1 : 0;
      } else { sheets[0]!.visible = sheets[1]!.visible = false; }

      // step 0: the longest side is lit and beats
      longest.visible = s === 0;
      if (s === 0) { const beat = 1 + 0.35 * (0.5 + 0.5 * Math.sin((t * 12 * TAU) / LOOP)); longest.scale.x = longest.scale.z = beat; }
      for (const l of sideNotes) l.visible = s === 0;
      rightNote.visible = s === 0;
      for (const l of areaNotes) l.visible = s >= 1;
      rule.visible = s >= 3; sum.visible = (s === 3 || s === 4) && done === 1;
    },
    dispose() { wedgeGeo.dispose(); },
  };
}
