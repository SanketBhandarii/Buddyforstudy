// A strip of coast cut out of the ground: land on the left, sea on the right. The air above goes round in a loop of
// beads (red where it is warm, blue where it is cool). By day the land is hotter than the sea: the air rises over the
// land and the wind near the ground blows from the sea (sea breeze). By night the loop turns the other way (land
// breeze). The Sun crosses the sky and sets, the Moon follows; two thermometers show that the land heats and cools
// faster than the water; a flag and two palms show the wind.
// The file for Apple's viewer holds one whole day and night. The loop of air is drawn far too low and too small.
// The kit has no slanted block (the beach) and no beads of two colours on one path, so those are made here.
import { CatmullRomCurve3, ExtrudeGeometry, Matrix4, Mesh, Shape, Vector3, type BufferGeometry, type Material } from 'three';
import { TAU, clamp, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 16;                // seconds for a day and a night
const W = 0.38, D = 0.15, CZ = 0.065, ZC = CZ - D / 2;
const G = 0.05, SEA = 0.04;     // the height of the land and of the water
const LX = 0.115, LY0 = 0.088, LY1 = 0.2, LR = 0.03; // the loop of air: half its width, its bottom, its top, how round its corners are
const CY = (LY0 + LY1) / 2, HY = (LY1 - LY0) / 2;
const RX = 0.17, RY = 0.185, Y0 = 0.085; // the path of the Sun and of the Moon across the sky
const SPEED = 0.16;             // turns of the loop in a second when the wind is strongest
const TLX = -0.05, TSX = 0.085, TZ = CZ - 0.022; // the two thermometers

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.222));
  const own: BufferGeometry[] = [];

  // the ground: the land, a beach that slopes down under the water, and the sea
  const sh = new Shape();
  sh.moveTo(-W / 2, 0.004); sh.lineTo(W / 2, 0.004); sh.lineTo(W / 2, 0.014); sh.lineTo(0.07, 0.022); sh.lineTo(0.004, SEA + 0.002); sh.lineTo(-0.025, G); sh.lineTo(-W / 2, G); sh.closePath();
  const groundGeo = new ExtrudeGeometry(sh, { depth: D, bevelEnabled: false }); own.push(groundGeo);
  const ground = new Mesh(groundGeo, kit.mat('sand', { rough: 0.95 }) as Material); ground.castShadow = true; ground.position.z = CZ - D; root.add(ground);
  const grass = kit.box(0.115, 0.004, D, kit.mat('green', { rough: 0.9 })); grass.position.set(-W / 2 + 0.0575, G + 0.002, ZC); root.add(grass);
  const water = kit.box(W / 2 + 0.004, SEA - 0.006, D + 0.002, kit.mat('blue', { opacity: 0.74, rough: 0.25 })); water.position.set(W / 4 - 0.002, (SEA + 0.006) / 2, ZC); water.castShadow = false; root.add(water);
  const foam = kit.mat('white', { rough: 0.6 });
  const waves = Array.from({ length: 3 }, () => { const w = kit.cyl(0.0017, 0.066, foam, 8); w.rotation.x = Math.PI / 2; w.castShadow = false; root.add(w); return w; });

  // things that show the wind: two palms and a flag on the beach, a boat on the sea
  const trunk = kit.mat('brown', { rough: 0.9 }), leaf = kit.mat('#2a7d4f', { rough: 0.9 });
  const crowns = ([[-0.155, -0.04, 0.052], [-0.105, -0.052, 0.044]] as const).map(([x, z, h]) => {
    const stem = kit.cyl(0.0034, h, trunk, 10, 0.0024); stem.position.set(x, G + h / 2, ZC + z);
    const crown = kit.group(); crown.position.set(x, G + h, ZC + z);
    for (let i = 0; i < 5; i++) { const f = kit.ball(1, leaf, 10); f.scale.set(0.017, 0.0035, 0.006); const a = (i / 5) * TAU; f.position.set(Math.cos(a) * 0.013, -0.003, Math.sin(a) * 0.013); f.rotation.y = -a; f.rotation.z = -0.35; f.rotation.order = 'YZX'; crown.add(f); }
    root.add(stem, crown);
    return crown;
  });
  const hutX = -0.15, hutZ = ZC + 0.03;
  const hut = kit.box(0.034, 0.022, 0.028, kit.mat('paper', { rough: 0.9 })); hut.position.set(hutX, G + 0.015, hutZ);
  const roof = kit.cone(0.028, 0.016, kit.mat('red', { rough: 0.8 }), 4); roof.rotation.y = Math.PI / 4; roof.position.set(hutX, G + 0.034, hutZ);
  const mast = kit.cyl(0.0016, 0.062, kit.mat('white'), 8); mast.position.set(-0.02, G + 0.031 - 0.003, ZC + 0.038);
  const flag = kit.group(); flag.position.set(-0.02, G + 0.052, ZC + 0.038);
  const cloth = kit.box(0.03, 0.016, 0.0018, kit.mat('pink', { rough: 0.8 })); cloth.position.x = 0.015; flag.add(cloth);
  root.add(hut, roof, mast, flag);
  const boat = kit.group(); boat.position.set(0.135, SEA, ZC - 0.03);
  const hull = kit.box(0.04, 0.008, 0.014, trunk); hull.position.y = 0.003;
  const pole = kit.cyl(0.0012, 0.034, kit.mat('white'), 8); pole.position.y = 0.022;
  const sail = kit.cone(0.014, 0.028, kit.mat('white', { rough: 0.8 }), 3); sail.scale.z = 0.15; sail.position.set(0.004, 0.024, 0);
  boat.add(hull, pole, sail); root.add(boat);

  // two thermometers: one stands on the land, one in the water
  const glass = kit.mat('white', { opacity: 0.32, rough: 0.2 }), spirit = kit.mat('red', { rough: 0.5, glow: 0.25 });
  const TH = 0.062;
  const thermo = (x: number, y: number) => {
    const g = kit.group(); g.position.set(x, y, TZ);
    const tube = kit.cyl(0.0048, TH, glass, 14); tube.position.y = 0.012 + TH / 2; tube.castShadow = false;
    const bulb = kit.ball(0.0082, spirit, 16); bulb.position.y = 0.008;
    const level = kit.cyl(0.0032, 1, spirit, 10); level.castShadow = false;
    g.add(bulb, level, tube); root.add(g);
    return level;
  };
  const landLevel = thermo(TLX, G), seaLevel = thermo(TSX, SEA - 0.012);
  const warmer = kit.label('Warmer', { height: 0.0125, bg: '#ffd9cf' }); root.add(warmer);

  // the Sun and the Moon
  const sun = kit.group();
  const sunBall = kit.ball(0.027, kit.mat('yellow', { glow: 0.9, rough: 1 }), 28), halo = kit.ball(0.034, kit.mat('orange', { opacity: 0.22, glow: 0.6 }), 20);
  sunBall.castShadow = false; halo.castShadow = false; sun.add(sunBall, halo);
  const moon = kit.ball(0.02, kit.mat('#ece8dc', { rough: 0.95, glow: 0.25 }), 24); moon.castShadow = false;
  root.add(sun, moon);

  // the loop of air: beads of two colours on one path
  const pts: Vector3[] = [];
  const corner = (cx: number, cy: number, from: number) => { for (let i = 0; i <= 4; i++) { const a = from - (i / 4) * (Math.PI / 2); pts.push(kit.v(cx + Math.cos(a) * LR, cy + Math.sin(a) * LR, ZC)); } };
  corner(-LX + LR, LY1 - LR, Math.PI); corner(LX - LR, LY1 - LR, Math.PI / 2); corner(LX - LR, LY0 + LR, 0); corner(-LX + LR, LY0 + LR, -Math.PI / 2); // clockwise, from the left side
  const curve = new CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const path = kit.tube(pts, 0.0011, kit.mat('grey', { opacity: 0.55 }), true, 120); path.castShadow = false; root.add(path);
  const N = kit.exporting ? 12 : 18;
  const dummy = [kit.v(0, CY, ZC), kit.v(0.01, CY, ZC)];
  const warm = kit.flow(dummy, N, 0.0068, kit.mat('red', { rough: 0.6, glow: 0.3 }), false).mesh, cool = kit.flow(dummy, N, 0.0068, kit.mat('blue', { rough: 0.6 }), false).mesh;
  root.add(warm, cool);

  // the wind near the ground, and the names
  const wind = kit.arrow(kit.v(0.07, G + 0.03, CZ - 0.012), kit.v(-0.07, G + 0.03, CZ - 0.012), 'teal', 0.0048);
  wind.traverse((o) => { o.castShadow = false; });
  root.add(wind);
  const seaBreeze = kit.label('Sea breeze', { height: 0.015, bg: '#fff3c4' }), landBreeze = kit.label('Land breeze', { height: 0.015, bg: '#fff3c4' });
  seaBreeze.position.set(0.1, G + 0.052, CZ - 0.004); landBreeze.position.set(-0.1, G + 0.056, CZ - 0.004);
  const rises = kit.label('Warm air rises', { height: 0.0125, bg: '#ffd9cf' }), sinks = kit.label('Cool air sinks', { height: 0.0125, bg: '#d6e8fb' });
  const landNote = kit.label('Land', { height: 0.0125 }), seaNote = kit.label('Sea', { height: 0.0125 });
  landNote.position.set(-0.12, 0.026, CZ + 0.02); seaNote.position.set(0.13, 0.02, CZ + 0.02);
  root.add(seaBreeze, landBreeze, rises, sinks, landNote, seaNote);

  let tod = 0.25;   // the time of day: 0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight
  let phase = 0;    // how far the air has gone round its loop
  const mx = new Matrix4(), p = new Vector3(), from = new Vector3(), to = new Vector3();
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 9 : step;
      if (exporting) { tod = (((t / LOOP) % 1) + 1) % 1; phase = (-SPEED * LOOP / TAU) * Math.cos(tod * TAU); }
      else {
        if (s === 0) { const k = (t % 7) / 7; tod = 0.035 + 0.215 * smooth(0, 0.72, k); } // the morning, again and again: the Sun climbs and the land heats up
        else { const goal = s >= 3 ? 0.75 : 0.25; let d = goal - tod; d -= Math.floor(d); if (d > 0.97) d -= 1; tod = (tod + Math.min(Math.max(d, -0.01), dt * 0.2) + 1) % 1; } // time runs forward to noon or to midnight, and waits there
        phase += dt * SPEED * Math.sin(tod * TAU);
      }
      const heat = Math.sin(tod * TAU); // 1 at noon (the land is hotter), -1 at midnight (the sea is warmer)
      const night = smooth(0.2, -0.2, heat);

      // the Sun and the Moon cross the sky from the land to the sea
      const c = Math.cos(tod * TAU), sunUp = smooth(0.02, 0.3, heat), moonUp = smooth(0.02, 0.3, -heat);
      sun.position.set(-RX * c, Y0 + RY * Math.max(0, heat), ZC - 0.035); sun.scale.setScalar(Math.max(0.001, sunUp)); sun.visible = sunUp > 0.01;
      moon.position.set(RX * c, Y0 + RY * Math.max(0, -heat), ZC - 0.035); moon.scale.setScalar(Math.max(0.001, moonUp)); moon.visible = moonUp > 0.01;

      // the thermometers: the land swings far, the water only a little
      const land = 0.5 + 0.38 * heat, sea = 0.48 + 0.07 * heat;
      landLevel.scale.y = 0.012 + land * (TH - 0.016); landLevel.position.y = 0.008 + landLevel.scale.y / 2;
      seaLevel.scale.y = 0.012 + sea * (TH - 0.016); seaLevel.position.y = 0.008 + seaLevel.scale.y / 2;
      warmer.visible = Math.abs(heat) > 0.3 && (s === 0 || s === 3 || exporting);
      warmer.position.set(heat > 0 ? TLX - 0.012 : TSX + 0.04, (heat > 0 ? G + TH + 0.034 : SEA + TH - 0.004), TZ + 0.012);

      // the air: red while it rises over the warmer ground and flows away high up, blue while it sinks and flows back
      const loopOn = s >= 1;
      warm.visible = cool.visible = path.visible = loopOn;
      const mid = Math.PI * (0.75 - 0.5 * night); // the middle of the warm part of the loop, as an angle round its centre
      for (let i = 0; i < N; i++) {
        curve.getPointAt((((i / N + phase) % 1) + 1) % 1, p);
        let a = Math.atan2((p.y - CY) / HY, p.x / LX) - mid; a -= Math.round(a / TAU) * TAU;
        const w = smooth(1.75, 1.4, Math.abs(a));
        mx.makeScale(w, w, w); mx.setPosition(p); warm.setMatrixAt(i, mx);
        mx.makeScale(1 - w, 1 - w, 1 - w); mx.setPosition(p); cool.setMatrixAt(i, mx);
      }
      warm.instanceMatrix.needsUpdate = cool.instanceMatrix.needsUpdate = true;

      // the wind near the ground: from the cooler side to the warmer side
      const blow = clamp(heat * 1.6, -1, 1);
      from.set(0.075 * blow, G + 0.03, CZ - 0.012); to.set(-0.075 * blow, G + 0.03, CZ - 0.012);
      wind.set(from, to);
      const named = s === 2 || s === 4 || exporting;
      if (!named) wind.visible = false;
      seaBreeze.visible = named && heat > 0.35; landBreeze.visible = named && heat < -0.35;
      const told = (s === 1 || s === 4 || exporting) && Math.abs(heat) > 0.35, side = heat > 0 ? -1 : 1;
      rises.visible = sinks.visible = told;
      rises.position.set(side * 0.172, CY + 0.012, ZC); sinks.position.set(-side * 0.172, CY + 0.012, ZC);
      landNote.visible = seaNote.visible = s === 0 || s === 3;

      // what the wind does: the flag flies with it, the palms lean, the boat rocks, waves run up the beach
      flag.scale.x = -blow || 0.001; flag.rotation.y = 0.25 * Math.sin((t / LOOP) * TAU * 12) * Math.abs(blow);
      for (let i = 0; i < crowns.length; i++) crowns[i]!.rotation.z = 0.3 * blow + 0.05 * Math.sin((t / LOOP) * TAU * (8 + i * 2));
      boat.rotation.z = 0.08 * Math.sin((t / LOOP) * TAU * 6); boat.position.y = SEA + 0.0015 * Math.sin((t / LOOP) * TAU * 6 + 1);
      for (let i = 0; i < waves.length; i++) {
        const k = (((t / 4 + i / 3) % 1) + 1) % 1, wv = waves[i]!;
        wv.position.set(0.17 - 0.155 * k, SEA + 0.0006, ZC + (i - 1) * 0.03);
        wv.scale.setScalar(Math.max(0.001, Math.sin(Math.PI * k)));
      }
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
