// A solenoid (NCERT Science 10, Figure 12.10): a coil of many turns joined to a battery, with its magnetic field.
// The coil's axis is x. The current comes from the battery's + end to the left end of the coil, goes up at the back
// of each turn, towards the reader over the top and down at the front. Curl the fingers of the right hand that way:
// the thumb points to +x. So the field inside runs from left to right, the right end is the north pole (seen from
// there the current runs anticlockwise) and outside the lines loop from the right end back to the left end.
// The field lines are drawn as the book draws them (straight through the inside, wide loops outside), not computed.
import { CatmullRomCurve3, Quaternion, Vector3, type Group, type Mesh } from 'three';
import { TAU, clamp, smooth, type Flow, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;                   // seconds: the arrowheads go once round their field lines
const H = 0.165;                   // the height of the coil's axis above the desk
const L2 = 0.088;                  // half the coil's length
const R = 0.042;                   // the radius of a turn
const TURNS = 8.5;                 // it starts at the back going up and ends at the front going down
const WIRE = 0.0031;
const ZB = 0.14;                   // the battery stands in front
const INSIDE = [0.0095, 0.021, 0.0325];   // how far from the axis each field line runs inside the coil,
const OUT = [0.132, 0.103, 0.076];       // and how far out it loops (the line nearest the axis loops widest)
const THICK = [0.001, 0.0016, 0.0023, 0.0031]; // a field line at 1 A, 2 A, 3 A, and with the iron core
const CORE_L = 0.2, CORE_OUT = -0.108;    // the iron rod, and where its middle waits
const SAMPLES = 180;

/** One closed field line in the flat slice above the axis: [along the axis, away from it]. It follows the field:
 *  left to right inside the coil, out of the right end, over the top and back into the left end. */
function fieldLine(a: number, b: number): [number, number][] {
  const h = b - a, w = 0.42 * h + 0.012;
  const half: [number, number][] = [[L2 + 0.5 * w, a + 0.03 * h], [L2 + 0.9 * w, a + 0.2 * h], [L2 + 1.0 * w, a + 0.46 * h], [L2 + 0.8 * w, a + 0.72 * h], [L2 * 0.62 + 0.42 * w, a + 0.91 * h], [L2 * 0.3 + 0.1 * w, a + 0.985 * h]];
  const pts: [number, number][] = [];
  for (const k of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) pts.push([k * L2, a]);
  pts.push(...half, [0, b]);
  for (let i = half.length - 1; i >= 0; i--) pts.push([-half[i]![0], half[i]![1]]);
  return pts;
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.205));
  // everything but the mat turns, to show the north end to the reader
  const turn = kit.group();
  root.add(turn);
  const dark = kit.mat('dark'), metal = kit.mat('metal', { metal: 0.5, rough: 0.4 }), grey = kit.mat('grey');

  // ---- the wire: battery +, the lead on the left, the coil, the lead on the right, battery -
  const pts: Vector3[] = [];
  const line = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, n: number) => { for (let i = 0; i <= n; i++) { const k = i / n; pts.push(kit.v(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, z0 + (z1 - z0) * k)); } };
  const FLOOR = 0.0085;
  line(-0.04, 0.021, ZB, -0.058, 0.019, ZB, 2);
  line(-0.085, FLOOR, ZB - 0.012, -L2 - 0.03, FLOOR, 0.1, 3);
  line(-L2 - 0.036, FLOOR, 0.07, -L2 - 0.036, FLOOR, -R + 0.026, 5);
  line(-L2 - 0.026, FLOOR, -R, -L2 - 0.012, FLOOR, -R, 1);
  line(-L2, FLOOR + 0.014, -R, -L2, H - 0.012, -R, 7);
  const coilFrom = pts.length;
  const n = Math.round(TURNS * 18);
  for (let i = 0; i <= n; i++) {
    const k = i / n, th = -Math.PI / 2 + k * TURNS * TAU; // from the back, going up
    pts.push(kit.v(-L2 + k * 2 * L2, H + R * Math.cos(th), R * Math.sin(th)));
  }
  const coilTo = pts.length;
  line(L2, H - 0.012, R, L2, FLOOR + 0.014, R, 7);
  const leadOut = pts.length;
  line(L2 + 0.004, FLOOR, R + 0.014, L2 + 0.01, FLOOR, 0.098, 4);
  line(0.085, FLOOR, ZB - 0.012, 0.058, 0.019, ZB, 2);
  line(0.04, 0.021, ZB, -0.02, 0.021, ZB, 3); // through the battery, back to its + end
  const path = new CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const length = path.getLength();
  const coil = kit.tube(pts.slice(coilFrom - 2, coilTo + 2), WIRE, kit.mat('copper', { metal: 0.45, rough: 0.45 }), false, Math.round(TURNS * 30));
  const redLead = kit.tube(pts.slice(1, coilFrom), 0.0027, kit.mat('red'), false, 60);
  const blackLead = kit.tube(pts.slice(coilTo - 1, leadOut + 8), 0.0027, kit.mat('ink'), false, 60);
  turn.add(coil, redLead, blackLead);

  // the beads of current: more of them for a larger current (20, 40 or 60 on the wire)
  const beadMat = kit.mat('yellow', { glow: 0.85, rough: 0.6 });
  const flows: Flow[] = [0, 1, 2, 3].map(() => kit.flow(path, 20, 0.0052, beadMat));
  const per = flows[0]!.mesh.count, offsets = [0, 1 / (2 * per), 1 / (3 * per), 2 / (3 * per)];
  const USES = [[0], [0, 1], [0, 2, 3]]; // which sets of beads show at 1 A, 2 A, 3 A: always evenly spread
  for (const f of flows) turn.add(f.mesh);
  const speedAt = (amps: number) => 0.05 + 0.022 * amps; // metres a second
  const lapsInLoop = Math.max(1, Math.round((speedAt(2) * LOOP * per) / length)); // whole bead-gaps in one loop, so the loop joins up

  // ---- the battery, its + end on the left
  const battery = kit.group();
  const body = kit.cyl(0.015, 0.052, kit.mat('orange', { rough: 0.5 }), 24); body.position.y = 0.004;
  const end = kit.cyl(0.015, 0.014, dark, 24); end.position.y = -0.029;
  const nub = kit.cyl(0.0055, 0.006, metal, 14); nub.position.y = 0.033;
  battery.add(body, end, nub);
  battery.rotation.z = Math.PI / 2; battery.position.set(0, 0.021, ZB);
  const tray = kit.box(0.08, 0.004, 0.034, dark); tray.position.set(0, 0.006, ZB);
  const plus = kit.label('+', { height: 0.016, color: 'red' }); plus.position.set(-0.05, 0.052, ZB + 0.004);
  const minus = kit.label('−', { height: 0.016 }); minus.position.set(0.05, 0.052, ZB + 0.004);
  turn.add(battery, tray, plus, minus);

  // ---- a cradle of four clear posts holds the coil
  const glass = kit.mat('glass', { opacity: 0.5, rough: 0.2 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const top = H - R * 0.72 - WIRE;
      const post = kit.cyl(0.003, top - 0.004, glass, 12); post.position.set(sx * 0.05, (top + 0.004) / 2, sz * R * 0.72); post.castShadow = false;
      turn.add(post);
    }
    const foot = kit.box(0.014, 0.005, R * 2, grey); foot.position.set(sx * 0.05, 0.0065, 0);
    turn.add(foot);
  }

  // ---- the field lines: one flat slice (as the book draws it), set four times round the axis
  const lineMat = kit.mat('blue', { rough: 0.6 }), headMat = kit.mat('blue', { rough: 0.5 });
  const levels: Group[] = THICK.map(() => kit.group());
  const field = kit.group(); field.position.y = H;
  const slices: Group[] = [0, 1, 2, 3].map((s) => { const g = kit.group(); g.rotation.x = (s * TAU) / 4; return g; }); // up, front, down, back
  type Head = { cone: Mesh; line: number; at: number };
  const heads: Head[] = [];
  const tablePos: Float32Array[] = [], tableQ: Quaternion[][] = [];
  const up = new Vector3(0, 1, 0), tan = new Vector3(), p = new Vector3();
  const which = kit.exporting ? [1] : [0, 1, 2, 3];
  INSIDE.forEach((a, k) => {
    const flat = fieldLine(a, OUT[k]!).map(([x, y]) => new Vector3(x, y, 0));
    const curve = new CatmullRomCurve3(flat, true, 'catmullrom', 0.5);
    const pos = new Float32Array(SAMPLES * 2), qs: Quaternion[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      curve.getPointAt(i / SAMPLES, p); curve.getTangentAt(i / SAMPLES, tan);
      pos[i * 2] = p.x; pos[i * 2 + 1] = p.y;
      qs.push(new Quaternion().setFromUnitVectors(up, tan.normalize()));
    }
    tablePos.push(pos); tableQ.push(qs);
    for (const lv of which) {
      const first = kit.tube(flat, THICK[lv]!, lineMat, true, 60); first.castShadow = false;
      slices.forEach((_, s) => { const tube = s === 0 ? first : first.clone(); tube.rotation.x = (s * TAU) / 4; levels[lv]!.add(tube); });
    }
    slices.forEach((g) => {
      for (let j = 0; j < 2; j++) {
        const cone = kit.cone(0.0056, 0.016, headMat, 12); cone.castShadow = false;
        g.add(cone);
        heads.push({ cone, line: k, at: j / 2 + k * 0.13 });
      }
    });
  });
  // the line along the axis itself goes straight on at both ends
  const axis = kit.rod(kit.v(-0.205, 0, 0), kit.v(0.2, 0, 0), 0.0013, lineMat); axis.castShadow = false;
  const axisHeads = [-0.155, 0.205].map((x) => { const c = kit.cone(0.0056, 0.016, headMat, 12); c.rotation.z = -Math.PI / 2; c.position.x = x; c.castShadow = false; return c; });
  field.add(...levels, ...slices, axis, ...axisHeads);
  turn.add(field);

  // ---- the poles, and a see-through bar magnet of the same size (step 2)
  const nName = kit.label('N', { height: 0.02, color: 'white', bg: 'red' }); nName.position.set(L2 + 0.03, H + 0.004, 0.03);
  const sName = kit.label('S', { height: 0.02, color: 'white', bg: 'blue' }); sName.position.set(-L2 - 0.03, H + 0.004, 0.03);
  const ghost = kit.group(); ghost.position.y = H;
  const gn = kit.cyl(R - 0.008, L2, kit.mat('red', { opacity: 0.5, rough: 0.5 }), 28); gn.rotation.z = Math.PI / 2; gn.position.x = L2 / 2; gn.castShadow = false;
  const gs = kit.cyl(R - 0.008, L2, kit.mat('blue', { opacity: 0.5, rough: 0.5 }), 28); gs.rotation.z = Math.PI / 2; gs.position.x = -L2 / 2; gs.castShadow = false;
  ghost.add(gn, gs);
  turn.add(nName, sName, ghost);

  // ---- the rule (step 3): an arrow that goes round the north end the way the current does
  const rule = kit.group(); rule.position.set(L2 + 0.02, H, 0);
  const RR = R + 0.014, arc: Vector3[] = [];
  for (let i = 0; i <= 20; i++) { const th = (i / 20) * TAU * 0.74; arc.push(kit.v(0, RR * Math.cos(th), RR * Math.sin(th))); }
  const ruleMat = kit.mat('red', { glow: 0.5, rough: 0.5 });
  const arcTube = kit.tube(arc, 0.0026, ruleMat, false, 40); arcTube.castShadow = false;
  const arcHead = kit.cone(0.0075, 0.02, ruleMat, 14); arcHead.castShadow = false;
  { const th = TAU * 0.74 + 0.16; arcHead.position.set(0, RR * Math.cos(th), RR * Math.sin(th)); arcHead.quaternion.setFromUnitVectors(up, tan.set(0, -Math.sin(th), Math.cos(th))); }
  rule.add(arcTube, arcHead);
  const thumb = kit.arrow(kit.v(-L2 - 0.03, H, 0), kit.v(L2 + 0.115, H, 0), 'green', 0.004);
  turn.add(rule, thumb);

  // ---- the iron core (step 5)
  const core = kit.cyl(R - 0.012, CORE_L, kit.mat('metal', { metal: 0.7, rough: 0.35 }), 28); core.rotation.z = Math.PI / 2; core.position.set(CORE_OUT, H, 0);
  turn.add(core);

  const text = (t: string, x: number, y: number, z: number, o: Parameters<Kit['label']>[1] = {}) => { const l = kit.label(t, { height: 0.014, ...o }); l.position.set(x, y, z); turn.add(l); return l; };
  const lCoil = text('solenoid', 0, H + R + 0.03, 0);
  const lBattery = text('battery', 0, 0.064, ZB + 0.004);
  const lInside = text('inside: straight lines', 0, H + OUT[0]! + 0.03, 0, { bg: 'yellow' });
  const lRule = text('anticlockwise: north', L2 + 0.03, H + RR + 0.05, 0, { bg: 'yellow' });
  const lThumb = text('thumb: field', L2 + 0.11, H + 0.042, 0, { color: 'green' });
  const lAmps = text('2 A: stronger field', 0, H + OUT[0]! + 0.03, 0, { bg: 'yellow' });
  const lCore = text('iron core', CORE_OUT - 0.03, H + OUT[0]! + 0.03, 0);

  const NOTES = ['1 A: weak field', '2 A: stronger field', '3 A: strongest field'];
  let phase = 0, turned = 0;
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const s = exporting ? 2 : step, amps = exporting ? 2 : clamp(Math.round(values.i ?? 2), 1, 3);

      // the iron core slides in, stays, and slides out again
      const c = (t % 11) / 11;
      const inK = s === 5 ? smooth(0.04, 0.26, c) * (1 - smooth(0.72, 0.94, c)) : 0;
      core.visible = s === 5;
      core.position.x = CORE_OUT * (1 - inK);
      lCore.visible = s === 5;
      lCore.position.x = core.position.x - 0.03;
      lCore.set(inK > 0.9 ? 'electromagnet' : 'iron core');

      // the beads of current
      if (exporting) phase = ((t / LOOP) * lapsInLoop) / per;
      else phase = (phase + (dt * speedAt(amps)) / length) % 1;
      const use = USES[amps - 1]!;
      for (let i = 0; i < flows.length; i++) {
        const on = use.includes(i);
        flows[i]!.mesh.visible = on;
        if (on) flows[i]!.set(phase + offsets[i]!);
      }

      // the field: thicker lines for more current, the thickest with the iron inside
      const showField = s >= 1 && s !== 3; // the rule is about the current alone: the green arrow is the thumb
      const level = inK > 0.9 ? 3 : amps - 1;
      field.visible = showField;
      for (let i = 0; i < levels.length; i++) levels[i]!.visible = i === level;
      if (showField) {
        const lap = t / LOOP;
        for (const h of heads) {
          const u = (((lap + h.at) % 1) + 1) % 1, i = Math.min(SAMPLES - 1, Math.floor(u * SAMPLES)), pos = tablePos[h.line]!;
          h.cone.position.set(pos[i * 2]!, pos[i * 2 + 1]!, 0);
          h.cone.quaternion.copy(tableQ[h.line]![i]!);
        }
      }

      // turn the north end to the reader for the rule
      const want = s === 3 ? -0.8 : 0;
      turned = exporting ? 0 : turned + (want - turned) * Math.min(1, dt * 2.4);
      turn.rotation.y = turned;
      rule.visible = thumb.visible = lRule.visible = lThumb.visible = s === 3;
      rule.rotation.x = t * 1.1; // it goes round the way the current does

      nName.visible = sName.visible = s >= 2;
      ghost.visible = s === 2 && !exporting;
      ghost.scale.setScalar(1 + 0.03 * Math.sin(t * 3));
      lCoil.visible = lBattery.visible = s === 0;
      lInside.visible = s === 1;
      lAmps.visible = s === 4;
      if (s === 4) lAmps.set(NOTES[amps - 1]!);
    },
  };
}
