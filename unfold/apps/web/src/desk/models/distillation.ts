// Distillation of a mixture of acetone and water: a round flask on a tripod over a burner, a thermometer in its neck,
// a sloping condenser with a jacket of cold water (in at the low end, out at the high end) and a conical flask.
// Vapour beads rise from the boiling mixture and go into the condenser; half way down they become drops that run on and
// fall into the conical flask. Its level rises while the level in the round flask falls. One run takes 20 seconds.
// The kit has no open (hollow) pipe or open cone, so the neck and the conical flask are made here with three.js.
import { CylinderGeometry, Mesh, Vector3, type Material } from 'three';
import { TAU, clamp, placeBetween, seeded, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const FX = -0.118, FY = 0.128, RF = 0.046;   // the round flask: its middle and its radius
const RL = 0.042;                             // the liquid in it (a little inside the glass)
const RN = 0.0125, NECK = 0.262;              // the neck: its radius and its top
const RX = 0.168, FLOOR = 0.005;              // the conical flask
const RB = 0.042, RT = 0.013, HB = 0.072;     // its body: wide at the bottom, narrow at the top
const FULL = 0.03;                            // the height of the distillate at the end of a run
const LOOP = 20;
// the condenser's inner tube runs straight from A (at the neck) to C, then bends down into the conical flask
const AX = FX + 0.011, AY = 0.228, UX = 0.92, UY = -0.3915;

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.235));
  const rig = kit.group(); rig.position.z = 0.03; rig.scale.setScalar(1.06); // laid out about the tube's plane (z = 0); the hoses go behind and in front of it
  root.add(rig);
  const glass = kit.mat('glass', { opacity: 0.28, rough: 0.15, both: true }), rim = kit.mat('sky', { rough: 0.4 });
  const metal = kit.mat('metal', { rough: 0.45, metal: 0.4 }), dark = kit.mat('dark', { rough: 0.8 });
  const mixture = kit.mat('sky', { opacity: 0.62, rough: 0.2 }), acetone = kit.mat('teal', { opacity: 0.7, rough: 0.2 });
  const made: CylinderGeometry[] = [];
  const pipe = (rTop: number, rBottom: number, h: number, m: Material) => { const g = new CylinderGeometry(rTop, rBottom, h, 36, 1, true); made.push(g); const x = new Mesh(g, m); x.castShadow = false; return x; };
  const on = (s: number, dx = 0, dy = 0, dz = 0) => kit.v(AX + UX * s + dx, AY + UY * s + dy, dz); // a point on the tube, `s` metres from A

  // the burner and the tripod with its wire gauze
  const burnerBase = kit.cyl(0.024, 0.008, dark, 28); burnerBase.position.set(FX, 0.008, 0);
  const chimney = kit.cyl(0.0075, 0.042, metal, 16); chimney.position.set(FX, 0.031, 0);
  const flame = kit.group(); flame.position.set(FX, 0.052, 0);
  const flameOut = kit.cone(0.0115, 0.03, kit.mat('blue', { opacity: 0.75, glow: 0.9, rough: 1 }), 16); flameOut.position.y = 0.015; flameOut.castShadow = false;
  const flameIn = kit.cone(0.006, 0.017, kit.mat('sky', { glow: 1, rough: 1 }), 12); flameIn.position.y = 0.0085; flameIn.castShadow = false;
  flame.add(flameOut, flameIn);
  const gauzeY = FY - RF - 0.0015;
  const gauze = kit.box(0.092, 0.002, 0.092, kit.mat('grey', { rough: 0.9 })); gauze.position.set(FX, gauzeY, 0);
  const tripodRing = kit.ring(0.04, 0.0024, dark, 40); tripodRing.position.set(FX, gauzeY - 0.003, 0);
  rig.add(burnerBase, chimney, flame, gauze, tripodRing);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + Math.PI / 2; rig.add(kit.rod(kit.v(FX + Math.cos(a) * 0.04, gauzeY - 0.003, Math.sin(a) * 0.04), kit.v(FX + Math.cos(a) * 0.056, 0.004, Math.sin(a) * 0.056), 0.0026, dark)); }

  // the round flask, its neck, the stopper and the thermometer (its bulb is level with the side tube)
  const bulb = kit.ball(RF, glass, 36); bulb.position.set(FX, FY, 0); bulb.castShadow = false;
  const neckY = FY + Math.sqrt(RF * RF - RN * RN);
  const neck = pipe(RN, RN, NECK - neckY, glass); neck.position.set(FX, (NECK + neckY) / 2, 0);
  const stopper = kit.cyl(0.011, 0.016, kit.mat('brown'), 20, 0.0145); stopper.position.set(FX, NECK + 0.003, 0);
  const TH0 = 0.213, TH1 = 0.34, TZ = -0.003; // the thermometer: from its bulb to its top
  const thermo = kit.cyl(0.0036, TH1 - TH0, kit.mat('#f3e3a0', { opacity: 0.9, rough: 0.3 }), 12); thermo.position.set(FX, (TH0 + TH1) / 2, TZ); thermo.castShadow = false;
  const thermoBulb = kit.ball(0.0052, kit.mat('red', { rough: 0.3 }), 12); thermoBulb.position.set(FX, TH0, TZ);
  const thread = kit.cyl(0.0042, 1, kit.mat('red', { glow: 0.5, rough: 0.4 }), 10); thread.castShadow = false; // a red band round the stem: easy to see from a metre away
  rig.add(bulb, neck, stopper, thermo, thermoBulb, thread);
  const degreesY = (deg: number) => 0.272 + (deg / 100) * 0.062; // where the red thread ends at a temperature

  // the mixture in the round flask: a bowl of liquid, scaled so that it always fits the round glass
  const brew = kit.group(); brew.position.set(FX, FY - RL, 0);
  const bowl = kit.dome(RL, mixture, 30); bowl.rotation.x = Math.PI; bowl.position.y = RL; bowl.castShadow = false;
  const brewTop = kit.cyl(RL, 0.0008, mixture, 32); brewTop.position.y = RL; brewTop.castShadow = false;
  brew.add(bowl, brewTop);
  rig.add(brew);
  const rnd = seeded(11);
  const bubbles = Array.from({ length: 8 }, (_, i) => {
    const b = kit.ball(0.0042, kit.mat('white', { rough: 0.3, glow: 0.35 }), 10); b.castShadow = false; b.visible = false;
    rig.add(b);
    return { b, at: i / 8 + rnd() * 0.08, a: rnd() * TAU, r: 0.004 + rnd() * 0.011 };
  });

  // the condenser: a thin glass tube from the neck that slopes down and bends into the conical flask, and a wide
  // jacket of water round its middle part
  const S1 = 0.05, S2 = 0.215, SC = 0.2554; // the jacket's two ends and the tube's bend, along the tube
  const tubeWay = [on(0), on(0.085), on(0.17), on(SC), kit.v(0.156, 0.111, 0), kit.v(RX, 0.094, 0), kit.v(RX, 0.08, 0)];
  const tube = kit.tube(tubeWay, 0.0078, glass, false, 64); tube.castShadow = false;
  const jacket = kit.cyl(0.0175, 1, kit.mat('sky', { opacity: 0.3, rough: 0.15 }), 28); placeBetween(jacket, on(S1), on(S2)); jacket.castShadow = false;
  const capMat = kit.mat('glass', { opacity: 0.55, rough: 0.2 });
  for (const s of [S1, S2]) { const cap = kit.cyl(0.0185, 1, capMat, 28); placeBetween(cap, on(s - 0.003), on(s + 0.003)); cap.castShadow = false; rig.add(cap); }
  const SIN = S2 - 0.02, SOUT = S1 + 0.02;   // where the water goes in (low end, under the jacket) and out (high end, on top)
  const nozzleIn = kit.rod(on(SIN, 0, -0.014), on(SIN, 0, -0.034), 0.0052, capMat), nozzleOut = kit.rod(on(SOUT, 0, 0.014), on(SOUT, 0, 0.034), 0.0052, capMat);
  rig.add(tube, jacket, nozzleIn, nozzleOut);
  // the rubber hoses: cold water comes from the front; the warmer water goes up, back and down behind the stand
  const hoseIn = [kit.v(0.07, 0.008, 0.15), kit.v(0.082, 0.01, 0.09), kit.v(0.086, 0.045, 0.03), on(SIN, 0.002, -0.055), on(SIN, 0, -0.03)];
  const hoseOut = [on(SOUT, 0, 0.03), on(SOUT, 0.004, 0.05, -0.012), kit.v(-0.02, 0.262, -0.07), kit.v(0.0, 0.2, -0.125), kit.v(0.012, 0.07, -0.15), kit.v(0.02, 0.008, -0.16)];
  const hoseA = kit.tube(hoseIn, 0.0056, kit.mat('blue', { opacity: 0.45, rough: 0.5 }), false, 40), hoseB = kit.tube(hoseOut, 0.0056, kit.mat('orange', { opacity: 0.45, rough: 0.5 }), false, 56);
  hoseA.castShadow = hoseB.castShadow = false;
  rig.add(hoseA, hoseB);
  // the cooling water: in at the low end, up along the front of the jacket, out at the high end
  const waterWay = [...hoseIn, on(SIN, -0.004, -0.008, 0.008), on(SIN - 0.03, -0.004, -0.006, 0.0125), on((SIN + SOUT) / 2, 0, -0.004, 0.012), on(SOUT + 0.03, 0.003, 0.002, 0.0125), on(SOUT, 0.003, 0.008, 0.008), ...hoseOut];
  const water = kit.flow(waterWay, 26, 0.0037, kit.mat('blue', { glow: 0.35, rough: 0.4 }), false);
  rig.add(water.mesh);

  // a stand with a clamp holds the condenser
  const SZ = -0.07, SX = 0.03;
  const standBase = kit.box(0.085, 0.009, 0.06, dark); standBase.position.set(SX, 0.0085, SZ + 0.012);
  const standRod = kit.cyl(0.0034, 0.25, metal, 12); standRod.position.set(SX, 0.134, SZ);
  const grip = on(0.14);
  const clampArm = kit.rod(kit.v(SX, grip.y, SZ), kit.v(grip.x, grip.y, -0.017), 0.003, dark);
  const boss = kit.box(0.014, 0.014, 0.014, dark); boss.position.set(SX, grip.y, SZ);
  rig.add(standBase, standRod, clampArm, boss);

  // the conical flask and the distillate in it
  const coneBody = pipe(RT, RB, HB, glass); coneBody.position.set(RX, FLOOR + HB / 2, 0);
  const coneNeck = pipe(RT, RT, 0.02, glass); coneNeck.position.set(RX, FLOOR + HB + 0.01, 0);
  const coneFloor = kit.cyl(RB, 0.003, glass, 36); coneFloor.position.set(RX, FLOOR, 0); coneFloor.castShadow = false;
  const coneRim = kit.ring(RT + 0.001, 0.0017, rim, 36); coneRim.position.set(RX, FLOOR + HB + 0.02, 0); coneRim.castShadow = false;
  const coneFoot = kit.ring(RB, 0.0017, rim, 56); coneFoot.position.set(RX, FLOOR + 0.001, 0); coneFoot.castShadow = false;
  const distillate = kit.cyl(RB - 0.003, 1, acetone, 36, RB - 0.003 - (FULL * (RB - RT)) / HB); distillate.castShadow = false;
  rig.add(coneBody, coneNeck, coneFloor, coneRim, coneFoot, distillate);

  // vapour: from the boiling liquid up the neck, into the side tube and down to the middle of the jacket; drops: on from there
  const SM = 0.125;
  const vapour = kit.flow([kit.v(FX, FY + 0.004, 0.004), kit.v(FX, 0.18, 0.004), kit.v(FX - 0.001, 0.214, 0.004), kit.v(FX + 0.004, 0.2275, 0.002), on(0.025), on(0.07), on(SM)], 15, 0.0052, kit.mat('#7fdcd2', { opacity: 0.85, glow: 0.55, rough: 0.6 }), false);
  const drops = kit.flow([on(SM, 0, -0.002), on(0.19, 0, -0.002), on(SC, 0, -0.002), kit.v(0.156, 0.109, 0), kit.v(RX, 0.094, 0), kit.v(RX, 0.06, 0), kit.v(RX, FLOOR + 0.006, 0)], 9, 0.0042, kit.mat('#178f8a', { rough: 0.3, glow: 0.2 }), false);
  rig.add(vapour.mesh, drops.mesh);

  // words
  const say = (text: string, x: number, y: number, z: number, h = 0.013, bg?: 'yellow') => { const l = kit.label(text, { height: h, bg }); l.position.set(x, y, z); rig.add(l); return l; };
  const flaskNote = say('distillation flask', FX - 0.072, 0.165, 0.03);
  const mixNote = say('acetone + water', FX - 0.012, 0.118, RF + 0.012, 0.0125);
  const burnerNote = say('burner', FX - 0.062, 0.03, 0.03);
  const thermoNote = say('thermometer', FX + 0.058, 0.318, 0);
  const condNote = say('water condenser', 0.045, 0.232, 0.01);
  const coneNote = say('conical flask', RX + 0.012, 0.128, 0.02);
  const inNote = say('cold water in', 0.085, 0.034, 0.165, 0.0125), outNote = say('water out', 0.012, 0.29, -0.07, 0.0125);
  const vapourNote = say('vapour', FX - 0.045, 0.24, 0.012, 0.0125), dropsNote = say('drops', 0.115, 0.175, 0.012, 0.0125);
  const whyNote = say('acetone boils at 56 °C\nwater boils at 100 °C', 0.02, 0.3, 0, 0.0125, 'yellow');

  let shown = -2, clock = 0, degrees = -1;
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 3 : step; // the file for Apple's viewer: the whole run, with the distillate named
      if (s !== shown) {
        if (s === 1) clock = 0; // the heating starts again, so that the reader sees the thermometer climb
        else if (s >= 2 && clock % LOOP < 4.5) clock = 4.5; // later steps: the drops are already running
        shown = s; degrees = -1;
        flaskNote.set(s >= 3 ? 'water stays\nbehind' : 'distillation flask');
        coneNote.set(s >= 3 ? 'pure acetone' : 'conical flask');
      }
      clock += dt;
      // one run: the mixture warms up, boils at 56 °C while acetone comes over, then everything goes back to the start
      const c = s === 0 ? 0 : (exporting ? t : clock) % LOOP;
      const back = smooth(18.2, 19.8, c), hot = smooth(0, 2.2, c) - back, boiling = c > 1.9 && c < 17;
      const over = clamp((c - 3) / 13.5) * (1 - back); // the share of the acetone that has come over

      const temp = 25 + 31 * hot, top = degreesY(temp);
      thread.scale.y = top - TH0; thread.position.set(FX, (top + TH0) / 2, TZ);
      const whole = Math.round(temp);
      if (s !== 0 && whole !== degrees) { degrees = whole; thermoNote.set(`${whole} °C`); } else if (s === 0 && degrees !== -2) { degrees = -2; thermoNote.set('thermometer'); }

      const flicker = 1 + 0.1 * Math.sin((t * 46 * TAU) / LOOP) + 0.06 * Math.sin((t * 73 * TAU) / LOOP);
      flame.scale.set(s === 0 ? 0.8 : 1, (s === 0 ? 0.7 : 1) * flicker, s === 0 ? 0.8 : 1);

      const h = RL * (1 - 0.42 * over), wide = Math.sqrt(2 * RL * h - h * h) / RL; // the level in the round flask
      brew.scale.set(wide, h / RL, wide);
      const d = Math.max(0.0004, FULL * over);
      distillate.scale.y = d; distillate.position.set(RX, FLOOR + 0.0015 + d / 2, 0);
      distillate.visible = over > 0.004;

      for (const k of bubbles) {
        const u = (k.at + (t * 14) / LOOP) % 1, y = 0.006 + u * (h - 0.01), room = Math.sqrt(Math.max(0, 2 * RL * y - y * y)) - 0.006;
        const r = Math.min(k.r, Math.max(0, room));
        k.b.visible = boiling && u < 0.95;
        k.b.position.set(FX + r * Math.cos(k.a + u * 5), FY - RL + y, r * Math.sin(k.a + u * 5));
        k.b.scale.setScalar(0.7 + 0.5 * u);
      }
      vapour.mesh.visible = boiling;
      drops.mesh.visible = c > 2.9 && c < 17.6;
      vapour.set(((t * 5) / LOOP) % 1); drops.set(((t * 7) / LOOP) % 1); water.set(((t * 3) / LOOP) % 1);

      flaskNote.visible = s === 0 || s >= 3; mixNote.visible = s <= 1;
      thermoNote.visible = s === 0 || s === 1 || s === 4;
      burnerNote.visible = s === 0; condNote.visible = s === 0 || s === 2; coneNote.visible = s === 0 || s === 3;
      inNote.visible = outNote.visible = s === 2;
      vapourNote.visible = (s === 1 || s === 2) && boiling; dropsNote.visible = s === 2 && drops.mesh.visible;
      whyNote.visible = s === 4;
    },
    dispose() { for (const g of made) g.dispose(); },
  };
}
