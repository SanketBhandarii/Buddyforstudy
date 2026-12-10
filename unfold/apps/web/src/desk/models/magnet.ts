// A bar magnet on a clear post, with its field lines on every side of it (the book can only draw one flat slice).
// Beads run along the lines from N to S outside and back from S to N inside; compass needles on the mat follow the
// field while the magnet turns slowly.
import { CatmullRomCurve3, Vector3, type Group, type Mesh } from 'three';
import { TAU, type Flow, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 20;          // seconds: the magnet turns once
const H = 0.135;          // the height of the magnet's middle above the desk
const L2 = 0.065;         // half the magnet's length; N is at -x, S at +x
const RM = 0.016;         // half its thickness
const OUT = [0.042, 0.075, 0.112]; // how far from the axis each line passes, level with the magnet's middle
const SLICES = 6;         // the flat slice of the book, turned round the magnet this many times
const POLE = 0.052;       // for the compass needles the magnet is two poles, this far from its middle
const SPEED = 0.026;      // metres a second: the beads

/** The field lines of a bar that is magnetised evenly along its length, in the flat slice z = 0 (x along the bar, y
 *  away from it). Each line is a closed loop: N to S outside, S to N inside. The points follow the field's direction. */
function fieldLines(): [number, number][][] {
  // the bar's two end faces as sheets of pole: + on the N face, - on the S face
  const face: [number, number][] = [];
  for (let k = 0; k < 4; k++) { const r = (RM * (k + 0.5)) / 4, n = 4 + 8 * k; for (let j = 0; j < n; j++) { const a = ((j + 0.5 * k) / n) * TAU; face.push([r * Math.cos(a), r * Math.sin(a)]); } }
  const q = (Math.PI * RM * RM) / face.length, soft = 0.0025 ** 2, out: [number, number] = [0, 0];
  const dir = (x: number, y: number) => {
    let bx = 0, by = 0;
    for (const [cy, cz] of face) {
      const dy = y - cy, s = dy * dy + cz * cz + soft;
      let dx = x + L2, d = Math.pow(dx * dx + s, -1.5); bx += q * dx * d; by += q * dy * d;
      dx = x - L2; d = Math.pow(dx * dx + s, -1.5); bx -= q * dx * d; by -= q * dy * d;
    }
    if (Math.abs(x) < L2 && Math.abs(y) < RM) bx -= 4 * Math.PI; // inside, the magnet's own magnetisation: from S to N
    const len = Math.hypot(bx, by) || 1;
    out[0] = bx / len; out[1] = by / len;
    return out;
  };
  const lines: [number, number][][] = [];
  for (const start of OUT) {
    const h = 0.001, pts: [number, number][] = [];
    let x = 0, y = start;
    for (let i = 0; i < 4000; i++) {
      pts.push([x, y]);
      let d = dir(x, y); const k1x = d[0], k1y = d[1];
      d = dir(x + (h / 2) * k1x, y + (h / 2) * k1y); const k2x = d[0], k2y = d[1];
      d = dir(x + (h / 2) * k2x, y + (h / 2) * k2y); const k3x = d[0], k3y = d[1];
      d = dir(x + h * k3x, y + h * k3y);
      const nx = x + (h / 6) * (k1x + 2 * k2x + 2 * k3x + d[0]), ny = y + (h / 6) * (k1y + 2 * k2y + 2 * k3y + d[1]);
      if (i > 50 && x < 0 && nx >= 0 && ny > RM) break; // once round
      x = nx; y = Math.max(0.0005, ny);
    }
    const n = Math.min(72, Math.max(28, Math.round(pts.length / 7))), even: [number, number][] = [];
    for (let i = 0; i < n; i++) even.push(pts[Math.floor((i / n) * pts.length)]!);
    lines.push(even);
  }
  return lines;
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.19));
  const post = kit.cyl(0.006, H - RM, kit.mat('glass', { opacity: 0.55, rough: 0.2 }), 20); post.position.y = (H - RM) / 2;
  const foot = kit.cyl(0.03, 0.006, kit.mat('grey'), 32); foot.position.y = 0.007;
  root.add(post, foot);

  // everything that turns with the magnet
  const turn = kit.group(); turn.position.y = H;
  root.add(turn);

  // the magnet: solid, and a see-through one for the step that looks inside
  const solid = kit.group(), clear = kit.group();
  for (const [g, o] of [[solid, 1], [clear, 0.45]] as [Group, number][]) {
    const n = kit.box(L2, RM * 2, RM * 2, kit.mat('red', { opacity: o, rough: 0.5 })); n.position.x = -L2 / 2;
    const s = kit.box(L2, RM * 2, RM * 2, kit.mat('blue', { opacity: o, rough: 0.5 })); s.position.x = L2 / 2;
    if (o < 1) { n.castShadow = false; s.castShadow = false; }
    g.add(n, s);
  }
  const nName = kit.label('N', { height: 0.017, color: 'white', bg: 'red' }); nName.position.set(-L2 + 0.016, RM + 0.02, 0);
  const sName = kit.label('S', { height: 0.017, color: 'white', bg: 'blue' }); sName.position.set(L2 - 0.016, RM + 0.02, 0);
  turn.add(solid, clear, nName, sName);

  // the field lines: one flat slice, copied round the magnet
  const lineMat = kit.mat('dark', { rough: 0.8 }), beadMat = kit.mat('orange', { glow: 0.35, rough: 0.5 });
  const flat = fieldLines();
  const slices: Group[] = [], flows: Flow[][] = [], laps: number[] = [];
  const first: Mesh[] = [], curves: CatmullRomCurve3[] = [];
  flat.forEach((line) => {
    const pts = line.map(([x, y]) => new Vector3(x, y, 0));
    curves.push(new CatmullRomCurve3(pts, true, 'catmullrom', 0.5));
    const tube = kit.tube(pts, 0.0012, lineMat, true, Math.round(pts.length * 1.5));
    tube.castShadow = false;
    first.push(tube);
    flows.push([]);
  });
  // how far from the axis each line runs inside the magnet
  const within = flat.map((line) => line.reduce((best, p) => (p[1] < RM && Math.abs(p[0]) < Math.abs(best[0]) ? p : best), [1, 0] as [number, number])[1]);
  for (let s = 0; s < SLICES; s++) {
    const g = kit.group(); g.rotation.x = (s / SLICES) * TAU; // slice 0 points up, slice 3 down: the two the book draws
    flat.forEach((_, k) => {
      g.add(s === 0 ? first[k]! : first[k]!.clone());
      const length = curves[k]!.getLength();
      const flow = kit.flow(curves[k]!, kit.exporting ? 5 : Math.round(length / 0.045), 0.0034, beadMat);
      flows[k]!.push(flow); g.add(flow.mesh);
      if (s === 0) laps.push(Math.max(1, Math.round((SPEED * LOOP) / length))); // whole times round in one loop, so the loop joins up
      // an arrowhead where the line is furthest out: it points from the N side to the S side
      const head = kit.cone(0.0048, 0.014, lineMat, 12); head.rotation.z = -Math.PI / 2; head.position.set(0.004, OUT[k]!, 0); head.castShadow = false;
      g.add(head);
      if (!kit.exporting) { // and one inside the magnet, from S to N: seen when the magnet is see-through
        const back = kit.cone(0.0036, 0.011, lineMat, 12); back.rotation.z = Math.PI / 2; back.position.set(-0.004, within[k]!, 0); back.castShadow = false;
        g.add(back);
      }
    });
    slices.push(g); turn.add(g);
  }

  // strong and weak: two hoops of the same size, one at the N pole and one far out. Count the lines through each.
  const hoopMat = kit.mat('yellow', { glow: 0.5 });
  const near = kit.ring(0.021, 0.0022, hoopMat, 48); near.rotation.set(0, Math.PI / 2, 0); near.position.set(-L2 - 0.012, 0, 0); near.castShadow = false;
  const far = kit.ring(0.021, 0.0022, hoopMat, 48); far.rotation.set(0, Math.PI / 2, 0); far.position.set(0, OUT[1]! + 0.012, 0); far.castShadow = false;
  const strong = kit.label('strong: lines close', { height: 0.012, bg: 'yellow' }); strong.position.set(-L2 - 0.085, 0, 0);
  const weak = kit.label('weak: lines far apart', { height: 0.012, bg: 'yellow' }); weak.position.set(0, OUT[2]! + 0.03, 0);
  const inside = kit.label('inside: S to N', { height: 0.013, bg: 'yellow' }); inside.position.set(0, H + OUT[2]! + 0.03, 0);
  turn.add(near, far, strong, weak); root.add(inside);

  // compass needles on the mat: the red end is the needle's north pole
  const spots: [number, number][] = [], needles: Group[] = [];
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU, x = Math.cos(a) * 0.145, z = Math.sin(a) * 0.145;
    const base = kit.cyl(0.024, 0.006, kit.mat('white', { rough: 0.6 }), 32); base.position.set(x, 0.007, z);
    const rim = kit.ring(0.024, 0.002, kit.mat('teal'), 40); rim.position.set(x, 0.01, z);
    const needle = kit.group(); needle.position.set(x, 0.0135, z);
    const red = kit.cone(0.0055, 0.019, kit.mat('red'), 12); red.scale.x = 0.4; red.rotation.z = -Math.PI / 2; red.position.x = 0.0095;
    const tail = kit.cone(0.0055, 0.019, kit.mat('dark'), 12); tail.scale.x = 0.4; tail.rotation.z = Math.PI / 2; tail.position.x = -0.0095;
    const pin = kit.ball(0.003, kit.mat('metal', { metal: 0.5 }), 10);
    needle.add(red, tail, pin);
    root.add(base, rim, needle);
    spots.push([x, z]); needles.push(needle);
  }
  const compassNote = kit.label('compass', { height: 0.012 }); compassNote.position.set(spots[0]![0], 0.045, spots[0]![1]);
  root.add(compassNote);

  return {
    root,
    update({ t, step, exporting }) {
      const turnAt = (t / LOOP) * TAU, share = t / LOOP;
      turn.rotation.y = turnAt;
      const all = exporting || step >= 1;
      for (let s = 0; s < SLICES; s++) slices[s]!.visible = all || s % (SLICES / 2) === 0;
      for (let k = 0; k < flows.length; k++) { const phase = (share * laps[k]!) % 1; for (const f of flows[k]!) f.set(phase); }

      // each needle lies along the level part of the field at its place
      const c = Math.cos(turnAt), s = Math.sin(turnAt);
      for (let i = 0; i < needles.length; i++) {
        const wx = spots[i]![0], wz = spots[i]![1];
        const x = wx * c - wz * s, z = wx * s + wz * c; // the compass, as the magnet sees it
        const dn = Math.pow((x + POLE) ** 2 + H * H + z * z, -1.5), ds = Math.pow((x - POLE) ** 2 + H * H + z * z, -1.5);
        const bx = (x + POLE) * dn - (x - POLE) * ds, bz = z * dn - z * ds;
        needles[i]!.rotation.y = Math.atan2(-(-bx * s + bz * c), bx * c + bz * s);
      }

      const look = step === 4 && !exporting;
      solid.visible = !look; clear.visible = look; inside.visible = look;
      const hoops = step === 3 && !exporting, beat = hoops ? 1 + 0.08 * Math.sin(t * 4) : 1;
      near.visible = far.visible = strong.visible = weak.visible = hoops;
      near.scale.setScalar(beat); far.scale.setScalar(beat);
      compassNote.visible = step === 2 && !exporting;
    },
  };
}
