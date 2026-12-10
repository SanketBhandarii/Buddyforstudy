// The volume of a sphere, by pouring. A glass ball just fits a glass cylinder (the same radius, height = 2r). The ball
// opens into two bowls (hemispheres); each is filled with water, lifted over the cylinder and tipped. The first bowl
// brings the water to one third of the cylinder's height, the second to two thirds: V = 2/3 of π r² × 2r = 4/3 π r³.
// A bowl is part of a ball, so the water in it stays a level cap of that ball however the bowl is tipped: it runs out
// exactly as the lip dips below the water's surface.
// The kit has no open (hollow) pipe, so the cylinder's wall is made here with three.js and kit materials.
import { CylinderGeometry, Mesh, type Group } from 'three';
import { lerp, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const R = 0.052;                          // the radius of the ball and of the cylinder
const FLOOR = 0.006;                      // the cylinder's floor
const RW = R * 0.94;                      // the water in a bowl: a little inside the glass
const XR = 0.122, YR = 0.009 + R;         // where a bowl rests: the middle of its rim
const XP = 0.03, YP = 0.168;              // where it is held to pour
const Y_TOP = 0.225, Y_IN = FLOOR + R + 0.0008; // the whole ball above the cylinder, and inside it
const TIP = (100 * Math.PI) / 180;
const POUR = 6;                           // seconds for one fill-lift-tip-pour-return
const LOOP = 24;
const capVolume = (h: number) => h * h * (3 * RW - h); // the water in a bowl up to height h (times π/3)

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.2));
  const glass = kit.mat('glass', { opacity: 0.28, rough: 0.15, both: true }), edge = kit.mat('teal', { rough: 0.5 });
  const ballGlass = kit.mat('#f3b6d3', { opacity: 0.42, rough: 0.2, both: true }), ballEdge = kit.mat('purple', { rough: 0.5 }); // the ball is rose glass, so that it shows inside the cylinder
  const water = kit.mat('blue', { opacity: 0.6, rough: 0.2 }), dark = kit.mat('dark');

  // the cylinder: radius r, height 2r, with marks at one third and two thirds
  const pipeGeo = new CylinderGeometry(R, R, 2 * R, 48, 1, true);
  const pipe = new Mesh(pipeGeo, glass); pipe.position.y = FLOOR + R; pipe.castShadow = false;
  const floor = kit.cyl(R, 0.004, glass, 48); floor.position.y = FLOOR - 0.002; floor.castShadow = false;
  const top = kit.ring(R, 0.0019, edge, 64); top.position.y = FLOOR + 2 * R; top.castShadow = false;
  const foot = kit.ring(R, 0.0019, edge, 64); foot.position.y = FLOOR; foot.castShadow = false;
  const level = kit.cyl(R - 0.0025, 1, water, 48); level.castShadow = false; level.visible = false;
  root.add(pipe, floor, top, foot, level);
  for (const k of [1, 2]) { const mark = kit.ring(R + 0.0007, 0.0012, kit.mat('ink'), 64); mark.position.y = FLOOR + (2 * R * k) / 3; mark.castShadow = false; root.add(mark); }

  // the two halves of the ball: a bowl each, with the water it holds, and a ring on the desk for it to rest in
  const bowls = [-1, 1].map((side) => {
    const at = kit.group();                       // the middle of the bowl's rim (the middle of the ball it is half of)
    const turn = kit.group();                     // the bowl turns about that point
    const shell = kit.dome(R - 0.0012, ballGlass, 36); shell.rotation.x = Math.PI; shell.castShadow = false;
    const rim = kit.ring(R - 0.0012, 0.002, ballEdge, 64); rim.castShadow = false;
    turn.add(shell, rim);
    const pool = kit.group(); pool.position.y = -RW; // the water does not turn with the bowl: its top stays level
    const cap = kit.dome(RW, water, 30); cap.rotation.x = Math.PI; cap.position.y = RW; cap.castShadow = false;
    const lid = kit.cyl(RW, 0.0008, water, 36); lid.position.y = RW; lid.castShadow = false;
    pool.add(cap, lid);
    at.add(turn, pool);
    const rest = kit.ring(0.027, 0.0036, dark, 40); rest.position.set(side * XR, 0.0085, 0);
    root.add(at, rest);
    return { side, at, turn, pool };
  });
  const stream = kit.cyl(0.0048, 1, kit.mat('blue', { opacity: 0.8, rough: 0.2 }), 12); stream.castShadow = false; stream.visible = false;
  root.add(stream);

  // step 0: the radius and the height
  const front = R + 0.02;
  const rArrow = kit.group(kit.arrow(kit.v(R / 2, 0.006, front), kit.v(R, 0.006, front), 'red', 0.0026), kit.arrow(kit.v(R / 2, 0.006, front), kit.v(0, 0.006, front), 'red', 0.0026));
  const hArrow = kit.group(kit.arrow(kit.v(R + 0.02, FLOOR + R, 0.02), kit.v(R + 0.02, FLOOR + 2 * R, 0.02), 'teal', 0.0026), kit.arrow(kit.v(R + 0.02, FLOOR + R, 0.02), kit.v(R + 0.02, FLOOR, 0.02), 'teal', 0.0026));
  const say = (text: string, x: number, y: number, z: number, h = 0.013, color?: 'red' | 'teal', bg?: 'yellow') => { const l = kit.label(text, { height: h, color, bg }); l.position.set(x, y, z); root.add(l); return l; };
  const rNote = say('r', -0.016, 0.018, front, 0.017, 'red'), hNote = say('2r', R + 0.046, FLOOR + R, 0.02, 0.017, 'teal');
  const halfNotes = bowls.map((b) => say('half the ball', b.side * (XR + 0.004), YR + 0.03, 0));
  const marks = ['1/3', '2/3'].map((text, i) => say(text, 0, FLOOR + (2 * R * (i + 1)) / 3 + 0.004, R + 0.006, 0.0115));
  const formula = say('V = 4/3 π r³', 0, 0.03, 0.155, 0.019, undefined, 'yellow');
  const share = say('ball = 2/3 of cylinder', 0, 0.158, -0.03, 0.013);
  root.add(rArrow, hArrow);

  let poured = 0;
  /** One bowl at a moment: `apart` 0 the halves are one ball at height `ball`, 1 they rest as bowls; `tau` seconds into
   *  this bowl's pour (below 0: not yet, it is empty; POUR and more: done, it is empty again). Adds what it has poured. */
  const pose = (b: { side: number; at: Group; turn: Group; pool: Group }, apart: number, ball: number, tau: number) => {
    const going = tau > 0 && tau < POUR;
    const lift = going ? smooth(1.2, 2.0, tau) - smooth(5.2, 5.9, tau) : 0, shift = going ? smooth(1.7, 2.5, tau) - smooth(4.4, 5.2, tau) : 0;
    const tip = going ? smooth(2.5, 4.2, tau) - smooth(4.25, 4.9, tau) : 0;
    const x = b.side * lerp(lerp(0.0003, XR, apart), XP, shift), y = lerp(lerp(ball, YR, apart), YP, lift);
    const angle = (Math.PI / 2) * (1 - apart) + tip * TIP; // as halves of the ball the bowls face each other
    b.at.position.set(x, y, 0);
    b.turn.rotation.z = b.side * angle;
    // the water: it rises as the bowl fills, and runs out as the lip goes down
    let h = 0;
    if (going && tau < 4.25) h = Math.min(RW * smooth(0.1, 1.1, tau), RW * Math.max(0, 1 - Math.sin(Math.min(angle, Math.PI / 2))));
    const out = tau >= POUR || (going && tau >= 4.25) ? 1 : going && tau > 2.5 ? 1 - capVolume(h) / capVolume(RW) : 0;
    poured += out;
    b.pool.visible = h > 0.0015;
    if (b.pool.visible) { const wide = Math.sqrt(2 * RW * h - h * h) / RW; b.pool.scale.set(wide, h / RW, wide); } else b.pool.scale.setScalar(0.01);
    if (going && out > 0.004 && out < 0.996) { // the stream falls from the lowest point of the lip
      stream.visible = true;
      const lipX = x - b.side * R * Math.cos(angle), lipY = y - R * Math.sin(angle), thin = Math.min(1, out * 14, (1 - out) * 14);
      stream.userData.x = lipX; stream.userData.y = lipY; stream.scale.x = stream.scale.z = 0.35 + 0.65 * thin;
    }
  };
  /** the whole picture: the bowls, the stream, and the water in the cylinder (`before` thirds were there already) */
  const show = (apart: number, ball: number, tauA: number, tauB: number, before: number, drain: number) => {
    poured = before; stream.visible = false;
    pose(bowls[0]!, apart, ball, tauA); pose(bowls[1]!, apart, ball, tauB);
    const h = ((2 * R) / 3) * poured * (1 - drain);
    level.visible = h > 0.0008;
    level.scale.y = Math.max(0.0001, h); level.position.y = FLOOR + h / 2;
    if (stream.visible) {
      const from = stream.userData.y as number, to = FLOOR + h;
      stream.position.set(stream.userData.x as number, (from + to) / 2, 0); stream.scale.y = Math.max(0.001, from - to);
    } else { stream.position.set(0, YP, 0); stream.scale.set(0.35, 0.001, 0.35); } // out of sight it keeps one place, so that the loop repeats exactly
    return h;
  };

  let shown = -2, stepT = 0;
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 4 : step;
      if (s !== shown) { shown = s; stepT = 0; }
      stepT += dt;
      let h = 0, apart = 0;
      if (s === 0) { const c = stepT % 6; h = show(0, lerp(Y_TOP, Y_IN, smooth(0.5, 2, c) - smooth(3.7, 5.2, c)), -1, -1, 0, 0); }
      else if (s === 1) { const c = stepT % 7; apart = smooth(0.6, 2.6, c) - smooth(5.4, 6.8, c); h = show(apart, Y_TOP, -1, -1, 0, 0); }
      else if (s === 2) { const c = stepT % 8; apart = 1; h = show(1, Y_TOP, Math.min(c, POUR), -1, 0, smooth(7.3, 7.9, c)); }
      else if (s === 3) { const c = stepT % 8, again = smooth(7.3, 7.9, c); apart = 1; h = show(1, Y_TOP, POUR, Math.min(c, POUR), -again, 0); }
      else {
        // the whole story: the ball goes into the cylinder and out, opens, the two bowls are poured, then all goes back
        const c = (exporting ? t : stepT) % LOOP, back = smooth(21, 22.6, c);
        apart = smooth(3.6, 5.3, c) - smooth(21.8, 23.7, c);
        h = show(apart, lerp(Y_TOP, Y_IN, smooth(0.4, 1.6, c) - smooth(2.3, 3.4, c)), c - 5.5, c - 11.5, 0, back);
      }
      const third = (2 * R) / 3;
      marks[0]!.visible = h > third * 0.96; marks[1]!.visible = h > third * 1.96;
      rArrow.visible = hArrow.visible = rNote.visible = hNote.visible = s === 0;
      for (const l of halfNotes) l.visible = s === 1 && apart > 0.9;
      formula.visible = s === 4; share.visible = s === 4 && h > third * 1.96;
    },
    dispose() { pipeGeo.dispose(); },
  };
}
