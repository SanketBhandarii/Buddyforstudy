// Electrolysis of water: a beaker of water on a base, two graphite rods under upturned test tubes, a battery in front.
// Bubbles rise from both rods and the gas pushes the water down the tubes: twice as fast over the cathode (hydrogen)
// as over the anode (oxygen). One run takes 13 seconds, then the tubes fill again.
// The kit has no open (hollow) pipe, so the beaker and the two tubes are made here with three.js and kit materials.
import { CylinderGeometry, Mesh, type Material } from 'three';
import { TAU, clamp, seeded, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const BASE = 0.028;                 // the height of the base the beaker stands on
const RB = 0.088, HB = 0.108;       // the beaker
const WL = BASE + 0.066;            // the water level in the beaker at the start
const XE = 0.041;                   // the rods stand at -XE (cathode) and +XE (anode)
const RT = 0.021, RI = 0.0185;      // a test tube, outside and inside
const MOUTH = BASE + 0.008, TOP = 0.2; // a tube's open end and the flat end of its inside
const GAS = 0.04;                   // the height of the oxygen at the end of a run; the hydrogen is twice as high
const RISE = (3 * GAS * RI * RI) / (RB * RB - 2 * RT * RT); // the water pushed out of the tubes lifts the level in the beaker
const LOOP = 16, RUN = 13;

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.2));
  const rig = kit.group(); rig.scale.setScalar(1.16); // everything is laid out a little smaller than it is shown
  root.add(rig);
  const glass = kit.mat('glass', { opacity: 0.3, rough: 0.15, both: true }), water = kit.mat('sky', { opacity: 0.5, rough: 0.2 });
  const made: CylinderGeometry[] = [];
  const pipe = (r: number, h: number, m: Material) => { const g = new CylinderGeometry(r, r, h, 40, 1, true); made.push(g); const x = new Mesh(g, m); x.castShadow = false; return x; };

  // the base: the rods go through the beaker's floor into it, and the wires come out at its front
  const base = kit.cyl(RB + 0.006, BASE, kit.mat('dark', { rough: 0.8 }), 48); base.position.y = BASE / 2;
  const wall = pipe(RB, HB, glass); wall.position.y = BASE + HB / 2;
  const rim = kit.ring(RB, 0.002, kit.mat('sky', { rough: 0.4 }), 72); rim.position.y = BASE + HB; rim.castShadow = false;
  const pool = kit.cyl(RB - 0.003, 1, water, 48); pool.castShadow = false;
  rig.add(base, wall, rim, pool);

  // the two rods (electrodes), each in a rubber stopper, each under a test tube
  const rodMat = kit.mat('ink', { rough: 0.6 }), bubbleMat = kit.mat('white', { rough: 0.3, glow: 0.35 }), ringMat = kit.mat('orange', { glow: 0.5 });
  const rnd = seeded(5);
  const sides = [-1, 1].map((side) => {
    const x = side * XE, n = side < 0 ? 12 : 6; // twice as many bubbles of hydrogen
    const rod = kit.cyl(0.0052, 0.056, rodMat, 14); rod.position.set(x, BASE + 0.028, 0);
    const stopper = kit.cyl(0.0125, 0.007, kit.mat('brown'), 20, 0.009); stopper.position.set(x, BASE + 0.0035, 0);
    const tube = pipe(RT, TOP - MOUTH, glass); tube.position.set(x, (TOP + MOUTH) / 2, 0);
    const cap = kit.dome(RT, glass, 24); cap.scale.y = 0.32; cap.position.set(x, TOP, 0); cap.castShadow = false;
    const lip = kit.ring(RT, 0.0014, kit.mat('sky', { rough: 0.4 }), 40); lip.position.set(x, MOUTH, 0); lip.castShadow = false;
    const column = kit.cyl(RI, 1, water, 28); column.position.x = x; column.castShadow = false; // the water inside the tube, above the level of the beaker
    const level = kit.ring(RT + 0.0012, 0.0016, ringMat, 40); level.position.x = x; level.castShadow = false; level.visible = false;
    const bar = kit.cyl(0.003, 1, kit.mat('teal'), 10); bar.position.set(side * (XE + RT + 0.012), 0, 0.012); bar.castShadow = false; bar.visible = false;
    const bubbles = Array.from({ length: n }, (_, i) => {
      const b = kit.ball(0.005, bubbleMat, 10); b.castShadow = false; b.visible = false;
      rig.add(b);
      return { b, at: i / n, from: BASE + 0.016 + rnd() * 0.036, a: rnd() * TAU, r: 0.007 + rnd() * 0.005 };
    });
    rig.add(rod, stopper, tube, cap, lip, column, level, bar);
    return { x, column, level, bar, bubbles, share: side < 0 ? 2 : 1 };
  });

  // the battery, in front; its negative end is joined to the left rod (the cathode), its positive end to the right rod
  const BZ = 0.142;
  const body = kit.box(0.078, 0.034, 0.04, kit.mat('yellow', { rough: 0.6 })); body.position.set(0, 0.019, BZ);
  const band = kit.box(0.0786, 0.01, 0.0406, kit.mat('dark')); band.position.set(0, 0.0325, BZ);
  const minus = kit.cyl(0.005, 0.009, kit.mat('dark', { metal: 0.3 }), 14); minus.position.set(-0.024, 0.04, BZ);
  const plus = kit.cyl(0.005, 0.009, kit.mat('red'), 14); plus.position.set(0.024, 0.04, BZ);
  rig.add(body, band, minus, plus);
  const way = (s: number) => [kit.v(s * 0.024, 0.043, BZ), kit.v(s * 0.05, 0.045, BZ - 0.004), kit.v(s * 0.068, 0.014, BZ - 0.03), kit.v(s * 0.052, 0.011, 0.092), kit.v(s * XE, 0.014, 0.05), kit.v(s * XE, 0.016, 0)];
  const wireN = kit.tube(way(-1), 0.0026, kit.mat('blue', { rough: 0.5 })), wireP = kit.tube(way(1), 0.0026, kit.mat('red', { rough: 0.5 }));
  rig.add(wireN, wireP);
  // electrons: out of the negative end to the cathode, and from the anode back to the positive end
  const dot = kit.mat('yellow', { glow: 0.7, rough: 0.5 });
  const toCathode = kit.flow(way(-1), 9, 0.0044, dot, false), fromAnode = kit.flow(way(1).reverse(), 9, 0.0044, dot, false);
  rig.add(toCathode.mesh, fromAnode.mesh);

  // words
  const say = (text: string, x: number, y: number, z: number, h = 0.012) => { const l = kit.label(text, { height: h }); l.position.set(x, y, z); rig.add(l); return l; };
  const hName = say('hydrogen', -XE - 0.012, TOP + 0.036, 0, 0.014), oName = say('oxygen', XE + 0.012, TOP + 0.036, 0, 0.014);
  const waterNote = say('water with\na little acid', 0.142, 0.082, 0.02), rodNote = say('graphite rod', -0.14, 0.066, 0.03), battNote = say('battery', 0, 0.07, BZ + 0.012);
  const cathode = say('cathode  −', -0.14, 0.066, 0.03), anode = say('anode  +', 0.14, 0.066, 0.03);

  let shownStep = -2;
  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 4 : step; // the file for Apple's viewer: the whole run, with the two gases named
      if (s !== shownStep) {
        shownStep = s;
        hName.set(s === 4 ? 'hydrogen\n2 volumes' : 'hydrogen'); oName.set(s === 4 ? 'oxygen\n1 volume' : 'oxygen');
      }
      // one run: the gas collects for 13 seconds, stays a moment, then the tubes fill with water again
      const c = t % LOOP, on = c < RUN, gas = clamp(c / RUN) * (1 - smooth(14.2, 15.8, c));
      const lift = RISE * gas;
      pool.scale.y = WL + lift - BASE - 0.002; pool.position.y = BASE + 0.002 + pool.scale.y / 2;
      for (const side of sides) {
        const top = TOP - GAS * side.share * gas, low = WL + lift;
        side.column.scale.y = Math.max(1e-4, top - low); side.column.position.y = (top + low) / 2;
        side.level.position.y = top;
        side.level.visible = s === 4 || (s === 2 && side.share === 2) || (s === 3 && side.share === 1);
        side.bar.visible = s === 4 && gas > 0.04;
        side.bar.scale.y = Math.max(1e-4, TOP - top); side.bar.position.y = (TOP + top) / 2;
        for (const k of side.bubbles) {
          // each bubble leaves the rod, rises to the surface in the tube and is gone; nine trips in one loop
          const u = (k.at + (t * 9) / LOOP) % 1;
          k.b.visible = on && c > u * 1.6 && u < 0.96;
          const sway = k.a + u * 7;
          k.b.position.set(side.x + k.r * Math.cos(sway), k.from + u * (top - 0.005 - k.from), k.r * Math.sin(sway));
          k.b.scale.setScalar(0.7 + 0.5 * u);
        }
      }
      const flowing = on && (s === 1 || s === 4 || exporting);
      toCathode.mesh.visible = fromAnode.mesh.visible = flowing;
      const p = ((t * 4) / LOOP) % 1;
      toCathode.set(p); fromAnode.set(p);

      waterNote.visible = rodNote.visible = battNote.visible = s === 0;
      cathode.visible = s === 1 || s === 2; anode.visible = s === 1 || s === 3;
      hName.visible = s === 2 || s === 4; oName.visible = s === 3 || s === 4;
    },
    dispose() { for (const g of made) g.dispose(); },
  };
}
