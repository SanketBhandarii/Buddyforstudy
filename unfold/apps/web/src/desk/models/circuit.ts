// The circuit for Ohm's law (NCERT Science 10, Figure 11.2): cells, a switch, a resistor, an ammeter in series and a
// voltmeter across the resistor. Beads are the electrons; red arrows are the conventional current, the other way.
import { CatmullRomCurve3, Vector3, type Group, type MeshBasicMaterial } from 'three';
import { TAU, clamp, lerp, smooth, type Arrow, type Col, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const Y = 0.016;                 // the height of the wire above the desk
const XL = -0.15, XR = 0.15;     // the loop, seen from above: left, right,
const ZB = -0.055, ZF = 0.115;   // back and front
const LOOP = 8;                  // seconds: the switch opens and closes once
const ON_A = 1.5, ON_B = 7.0, RAMP = 0.2, ON = ON_B - ON_A - RAMP; // the current runs between these times (step 0)
const SWING = 0.9;               // a needle turns this far each way from the middle
const OHMS = 5, VOLTS = 1.5;     // the resistor, and one cell
const BEADS = 21, ARROWS = 4;
const AMZ = 0.005, BIG = 1.2;     // where the ammeter stands on the left side; the meters are drawn a little large

/** A rounded rectangle on the desk plane, in the order the electrons travel: along the front to the left, back along
 *  the left side, along the back to the right, forward along the right side. From (fromX, zf) to (toX, zf). */
function loop(xl: number, xr: number, zb: number, zf: number, r: number, y: number, fromX: number, toX: number): Vector3[] {
  const pts: Vector3[] = [], gap = 0.012;
  const line = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / gap));
    for (let i = 0; i < n; i++) pts.push(new Vector3(lerp(ax, bx, i / n), y, lerp(az, bz, i / n)));
  };
  const arc = (cx: number, cz: number, a0: number) => { for (let i = 0; i < 4; i++) { const a = a0 + (i / 4) * (Math.PI / 2); pts.push(new Vector3(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r)); } };
  line(fromX, zf, xl + r, zf);
  arc(xl + r, zf - r, Math.PI / 2);
  line(xl, zf - r, xl, zb + r);
  arc(xl + r, zb + r, Math.PI);
  line(xl + r, zb, xr - r, zb);
  arc(xr - r, zb + r, Math.PI * 1.5);
  line(xr, zb + r, xr, zf - r);
  arc(xr - r, zf - r, 0);
  line(xr - r, zf, toX, zf);
  pts.push(new Vector3(toX, y, zf));
  return pts;
}

/** Change a label's words. The words can be wider or narrower than before, and a picture that is already on the
 *  graphics card keeps its size: so the old picture is given back and a new one is made. */
function say(label: Label, text: string) { label.set(text); (label.material as MeshBasicMaterial).map?.dispose(); }

/** A meter with a dial: a needle that turns over a row of marks. It faces +z. `turn(share)` sets the needle, 0 to 1. */
function meter(kit: Kit, color: Col): { group: Group; turn(share: number): void } {
  const group = kit.group();
  const body = kit.box(0.07, 0.052, 0.03, kit.mat(color)); body.position.y = 0.031;
  const face = kit.box(0.06, 0.038, 0.002, kit.mat('white', { rough: 0.9 })); face.position.set(0, 0.035, 0.0155);
  group.add(body, face);
  const py = 0.021, pz = 0.0172, ink = kit.mat('ink');
  for (let i = 0; i <= 6; i++) {
    const a = lerp(SWING, -SWING, i / 6), long = i % 3 === 0;
    const tick = kit.box(0.0018, long ? 0.007 : 0.004, 0.001, ink);
    tick.position.set(-Math.sin(a) * 0.0255, py + Math.cos(a) * 0.0255, pz - 0.0004); tick.rotation.z = a; tick.castShadow = false;
    group.add(tick);
  }
  const needle = kit.group();
  const hand = kit.box(0.0024, 0.024, 0.0012, kit.mat('red')); hand.position.y = 0.011; hand.castShadow = false;
  needle.add(hand); needle.position.set(0, py, pz + 0.0006);
  const cap = kit.cyl(0.004, 0.003, ink, 16); cap.rotation.x = Math.PI / 2; cap.position.set(0, py, pz + 0.001);
  group.add(needle, cap);
  return { group, turn: (share) => { needle.rotation.z = lerp(SWING, -SWING, clamp(share)); } };
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.215));
  const metal = kit.mat('metal', { metal: 0.5, rough: 0.4 }), dark = kit.mat('dark');

  // ---- the switch, at the front on the right: the wire has a gap here that the lever closes
  const SW = 0.095, POST = 0.016; // its middle, and how far its two posts are from the middle
  const wirePts = loop(XL, XR, ZB, ZF, 0.022, Y, SW - POST, SW + POST);
  root.add(kit.tube(wirePts, 0.0022, kit.mat('copper', { metal: 0.4, rough: 0.5 }), false, wirePts.length * 3));
  const swBase = kit.box(0.06, 0.005, 0.026, kit.mat('green')); swBase.position.set(SW, 0.0065, ZF);
  root.add(swBase);
  for (const s of [-1, 1]) { const p = kit.cyl(0.0065, 0.016, metal, 16); p.position.set(SW + s * POST, 0.015, ZF); root.add(p); }
  const lever = kit.group();
  const bar = kit.box(POST * 2 + 0.012, 0.0105, 0.0105, metal); bar.position.x = -POST - 0.004;
  const knob = kit.ball(0.0075, kit.mat('red'), 16); knob.position.set(-POST * 2 - 0.012, 0.002, 0);
  lever.add(bar, knob); lever.position.set(SW + POST, Y, ZF);
  root.add(lever);

  // ---- the cells in their holder, at the front: the + end is on the right
  const SLOT = 0.038, PLUS_X = 0.058, MINUS_X = PLUS_X - SLOT * 4;
  const tray = kit.box(SLOT * 4 + 0.008, 0.004, 0.032, dark); tray.position.set((PLUS_X + MINUS_X) / 2, 0.006, ZF);
  root.add(tray);
  for (const x of [PLUS_X + 0.002, MINUS_X - 0.002]) { const end = kit.box(0.004, 0.026, 0.032, metal); end.position.set(x, 0.017, ZF); root.add(end); }
  const cells: Group[] = [];
  for (let i = 0; i < 4; i++) {
    const c = kit.group();
    const body = kit.cyl(0.0115, 0.024, kit.mat('orange', { rough: 0.5 }), 24); body.position.y = 0.003;
    const foot = kit.cyl(0.0115, 0.008, dark, 24); foot.position.y = -0.013;
    const nub = kit.cyl(0.0045, 0.004, metal, 14); nub.position.y = 0.017;
    c.add(body, foot, nub);
    c.rotation.z = -Math.PI / 2; // the nub (+) points to the right
    c.position.set(PLUS_X - SLOT * (i + 0.5), Y, ZF);
    cells.push(c); root.add(c);
  }
  const plus = kit.label('+', { height: 0.016, color: 'red' }); plus.position.set(PLUS_X + 0.004, 0.046, ZF);
  const minus = kit.label('−', { height: 0.016 }); minus.position.set(MINUS_X - 0.004, 0.046, ZF);
  root.add(plus, minus);

  // ---- the resistor, at the back
  const res = kit.group();
  const rBody = kit.cyl(0.012, 0.056, kit.mat('sand'), 24);
  res.add(rBody);
  ([['green', -0.016], ['ink', -0.005], ['yellow', 0.006]] as [Col, number][]).forEach(([c, y]) => { const band = kit.cyl(0.0126, 0.005, kit.mat(c), 24); band.position.y = y; res.add(band); });
  for (const s of [-1, 1]) { const capEnd = kit.cyl(0.0075, 0.008, metal, 16); capEnd.position.y = s * 0.031; res.add(capEnd); }
  res.rotation.z = Math.PI / 2; res.position.set(0, Y, ZB);
  root.add(res);
  const resNote = kit.label('resistor', { height: 0.012 }); resNote.position.set(0.088, 0.046, ZB);
  root.add(resNote);

  // ---- the ammeter, in the loop on the left; the voltmeter, behind the resistor and joined across it
  const am = meter(kit, 'teal'); am.group.position.set(XL, 0.004, AMZ); am.group.scale.setScalar(BIG);
  const vm = meter(kit, 'purple'); vm.group.position.set(0, 0.004, ZB - 0.085); vm.group.scale.setScalar(BIG);
  root.add(am.group, vm.group);
  for (const s of [-1, 1]) {
    const lead = kit.tube([kit.v(s * 0.03, Y, ZB), kit.v(s * 0.05, Y - 0.004, ZB - 0.035), kit.v(s * 0.024, 0.012, ZB - 0.068)], 0.002, kit.mat(s > 0 ? 'red' : 'ink'));
    const term = kit.cyl(0.004, 0.006, kit.mat(s > 0 ? 'red' : 'ink'), 12); term.rotation.x = Math.PI / 2; term.position.set(s * 0.024, 0.012, ZB - 0.068);
    root.add(lead, term);
  }
  const amps = kit.label('0.60 A', { height: 0.014 }); amps.position.set(XL, 0.09, AMZ);
  const volts = kit.label('3.0 V', { height: 0.014 }); volts.position.set(0, 0.09, ZB - 0.085);
  const series = kit.label('in series', { height: 0.012, bg: 'yellow' }); series.position.set(XL + 0.012, 0.118, AMZ);
  const across = kit.label('across the resistor', { height: 0.012, bg: 'yellow' }); across.position.set(0, 0.118, ZB - 0.085);
  root.add(amps, volts, series, across);

  // ---- the electrons: beads all round the loop (through the cells, the meters and the lever)
  const beadPts = wirePts.slice();
  for (let i = 1; i < 3; i++) beadPts.push(kit.v(SW + POST - (i / 3) * POST * 2, Y, ZF));
  const path = new CatmullRomCurve3(beadPts, true, 'catmullrom', 0.5);
  const beads = kit.flow(path, BEADS, 0.0046, kit.mat('blue', { rough: 0.4 }));
  const count = beads.mesh.count;
  root.add(beads.mesh);
  // when the switch is open no bead hangs in the gap: find where the gap is on the path
  let uGap = 0, best = Infinity; const probe = new Vector3();
  for (let i = 0; i < 1200; i++) { path.getPointAt(i / 1200, probe); const d = Math.hypot(probe.x - SW, probe.z - ZF); if (d < best) { best = d; uGap = i / 1200; } }
  const pStop = uGap + 0.5 / count;

  // ---- the conventional current: arrows that glide round the inside of the loop, against the electrons
  const inner = new CatmullRomCurve3(loop(XL + 0.044, XR - 0.044, ZB + 0.042, ZF - 0.044, 0.02, 0.02, 0, 0.012), true, 'catmullrom', 0.5);
  const arrows: Arrow[] = [];
  for (let i = 0; i < ARROWS; i++) { const a = kit.arrow(kit.v(), kit.v(0.01, 0, 0), 'red', 0.003); arrows.push(a); root.add(a); }
  const curNote = kit.label('current: + to −', { height: 0.012, color: 'red' }); curNote.position.set(-0.01, 0.034, 0.04);
  const elNote = kit.label('electrons: − to +', { height: 0.012, color: 'blue' }); elNote.position.set(XR + 0.01, 0.052, 0.03);
  const ohm = kit.label('3.0 V ÷ 0.60 A = 5 Ω', { height: 0.014, bg: 'yellow' }); ohm.position.set(0, 0.185, 0);
  root.add(curNote, elNote, ohm);

  const AMPS = ['0.00 A', '0.30 A', '0.60 A', '0.90 A', '1.20 A'], VOLT = ['0.0 V', '1.5 V', '3.0 V', '4.5 V', '6.0 V'];
  const OHM = ['', ...[1, 2, 3, 4].map((n) => `${VOLT[n]} ÷ ${AMPS[n]} = ${OHMS} Ω`)];
  /** how long the current has run since the loop began, in seconds (a switch that opens and closes) */
  const run = (tau: number) => tau < ON_A ? 0 : tau < ON_A + RAMP ? (tau - ON_A) ** 2 / (2 * RAMP) : tau < ON_B - RAMP ? RAMP / 2 + tau - ON_A - RAMP
    : tau < ON_B ? ON - (ON_B - tau) ** 2 / (2 * RAMP) : ON;

  let phase = pStop, glide = 0, shown = 0, lastKey = -1;
  const from = new Vector3(), to = new Vector3();
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const n = exporting ? 2 : clamp(Math.round(values.cells ?? 2), 1, 4);
      const cycle = exporting || step === 0; // the switch opens and closes
      const tau = t % LOOP;
      const open = cycle ? 1 - smooth(1.0, 1.5, tau) + smooth(ON_B, ON_B + 0.5, tau) : 0;
      const on = cycle ? smooth(ON_A, ON_A + RAMP, tau) * (1 - smooth(ON_B - RAMP, ON_B, tau)) : 1;
      lever.rotation.z = -0.75 * open;
      for (let i = 0; i < 4; i++) cells[i]!.visible = i < n;

      // more cells, more current: the beads and the arrows move faster
      if (cycle) { phase = pStop + (n / 7) * (run(tau) / ON); glide = (n / ARROWS) * (run(tau) / ON); }
      else { phase = (phase + (dt * n) / (7 * ON)) % 1; glide = (glide + (dt * n) / (ARROWS * ON)) % 1; }
      beads.set(phase);
      for (let i = 0; i < ARROWS; i++) {
        const a = arrows[i]!, u = (((i / ARROWS - glide) % 1) + 1) % 1;
        inner.getPointAt(u, to); inner.getPointAt((u + 0.11) % 1, from);
        a.set(from, to);
        a.visible = on > 0.5;
      }

      // the meters: I = V / R
      const amp = (on * n * VOLTS) / OHMS;
      shown = exporting ? amp : shown + (amp - shown) * Math.min(1, dt * 9);
      am.turn(shown / 1.5); vm.turn((shown * OHMS) / 7.5);
      const key = on > 0.5 ? n : 0;
      if (key !== lastKey) { lastKey = key; say(amps, AMPS[key]!); say(volts, VOLT[key]!); if (key) say(ohm, OHM[key]!); }

      // what each step points out
      const beat = BIG * (1 + 0.05 * Math.sin(t * TAU * 0.9));
      am.group.scale.setScalar(step === 2 && !exporting ? beat : BIG);
      vm.group.scale.setScalar(step === 3 && !exporting ? beat : BIG);
      series.visible = step === 2 && !exporting;
      across.visible = step === 3 && !exporting;
      resNote.visible = !exporting && (step === 0 || step === 5);
      curNote.visible = exporting || step === 1;
      elNote.visible = exporting || step === 1;
      ohm.visible = !exporting && step >= 4;
    },
  };
}
