// Two joints side by side, moving. On the left a hinge joint (the elbow): the upper arm bone lies on two posts, and
// the forearm swings about one pin, from straight to fully bent and back, along one arc. On the right a ball and
// socket joint (the shoulder): the round top of the arm bone turns in a cup on the shoulder bone, and the arm swings
// forward and back, then sideways, then round in a circle, inside a cone. Behind them stands a small figure whose
// own shoulder and elbow do the same, with a mark on each of its eight joints of these two kinds (it is shown in the
// first and the last step; the steps about one joint show that joint alone).
// Everything is a function of the time alone.
import { Vector3, type Group, type Mesh, type Object3D } from 'three';
import { TAU, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;
type P3 = readonly [number, number, number];
const ELBOW: P3 = [-0.135, 0.12, 0.03];            // the pin of the hinge
const UPPER = 0.09, FORE = 0.1;                    // the lengths of the two bones of the hinge
const BEND = (140 * Math.PI) / 180;                // how far the elbow bends
const SHOULDER: P3 = [0.15, 0.25, 0.03];           // the middle of the ball
const ARM = 0.12, REACH = (28 * Math.PI) / 180;            // the arm bone, and how far from the middle of the cone it can lean
const AXIS: P3 = [0.2, -0.98, 0];                  // the middle of the cone: down and away from the shoulder bone
const SIDE: P3 = [0.98, 0.2, 0];                   // sideways for this arm: out and up
const FIGURE: P3 = [-0.04, 0, -0.16];                 // where the small figure stands

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0), dd = new Vector3();
/** stretch a rod (axis y, one unit long) from a to b; nothing is made */
function span(rod: Object3D, a: Vector3, b: Vector3) {
  dd.subVectors(b, a);
  const len = dd.length();
  rod.position.copy(a).addScaledVector(dd, 0.5);
  rod.scale.y = Math.max(1e-6, len);
  if (len > 1e-9) rod.quaternion.setFromUnitVectors(UP, dd.multiplyScalar(1 / len));
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.235));
  const v = (p: P3) => kit.v(p[0], p[1], p[2]);
  const boneM = kit.mat('#f4ead0', { rough: 0.6 }), postM = kit.mat('grey'), hingeM = kit.mat('orange', { rough: 0.5 }), cupM = kit.mat('#4f9fe0', { rough: 0.5, both: true });
  const markM = kit.mat('red', { glow: 0.5, rough: 0.4 });

  /** A bone that runs down from the origin of its group: a shaft with two knobs at its far end, and two at its near end when asked. */
  const bone = (len: number, r: number, nearKnobs: boolean) => {
    const g = kit.group();
    const shaft = kit.cyl(r, len, boneM, 16); shaft.position.y = -len / 2; g.add(shaft);
    for (const end of nearKnobs ? [0, 1] : [1]) for (const side of [-1, 1]) { const k = kit.ball(r * 1.35, boneM, 14); k.position.set(side * r * 0.85, -len * end, 0); g.add(k); }
    return g;
  };
  const post = (x: number, top: number, z: number) => {
    const p = kit.cyl(0.0045, top - 0.004, postM, 10); p.position.set(x, 0.004 + (top - 0.004) / 2, z);
    const foot = kit.cyl(0.02, 0.004, postM, 24); foot.position.set(x, 0.006, z);
    root.add(p, foot);
  };

  // ---- the hinge joint: the upper arm bone lies on two posts; the forearm turns about the pin at the elbow
  const upper = bone(UPPER, 0.0125, true); upper.position.set(...ELBOW); upper.rotation.z = -Math.PI / 2; // it runs to the left of the elbow
  root.add(upper);
  post(ELBOW[0] - UPPER + 0.012, ELBOW[1] - 0.012, ELBOW[2]); post(ELBOW[0] - 0.034, ELBOW[1] - 0.012, ELBOW[2]);
  const barrel = kit.cyl(0.021, 0.046, hingeM, 28); barrel.rotation.x = Math.PI / 2; barrel.position.set(...ELBOW);
  const pin = kit.cyl(0.0065, 0.066, kit.mat('#8a5a2c', { rough: 0.5 }), 14); pin.rotation.x = Math.PI / 2; pin.position.set(...ELBOW);
  root.add(barrel, pin);
  const fore = kit.group(); fore.position.set(...ELBOW);                    // turns about z: 0 is straight (to the right)
  const foreBone = bone(FORE, 0.011, false); foreBone.rotation.z = Math.PI / 2; fore.add(foreBone);
  const foreTip = kit.ball(0.0085, markM, 14); foreTip.position.x = FORE + 0.012; foreTip.castShadow = false; fore.add(foreTip);
  root.add(fore);
  // the one arc its end can move along, with a stop at each end
  const trackM = kit.mat('orange', { rough: 0.6, glow: 0.2 });
  const R = FORE + 0.012;
  const arcPts = Array.from({ length: 25 }, (_, i) => { const a = (BEND * i) / 24; return kit.v(ELBOW[0] + R * Math.cos(a), ELBOW[1] + R * Math.sin(a), ELBOW[2]); });
  const arc = kit.tube(arcPts, 0.0022, trackM, false, 60); arc.castShadow = false;
  const stops = [arcPts[0]!, arcPts[24]!].map((p) => { const s = kit.ball(0.0055, trackM, 10); s.position.copy(p); s.castShadow = false; return s; });
  root.add(arc, ...stops);

  // ---- the ball and socket joint: the shoulder bone stands on a post with a cup on it; the ball of the arm bone turns in the cup
  const axis = v(AXIS).normalize(), side = v(SIDE).normalize(), front = kit.v(0, 0, 1), centre = v(SHOULDER);
  const blade = kit.ball(1, boneM, 24); blade.scale.set(0.011, 0.078, 0.052); blade.position.set(SHOULDER[0] - 0.036, SHOULDER[1] - 0.01, SHOULDER[2]); blade.rotation.z = -0.2;
  root.add(blade); post(SHOULDER[0] - 0.036, SHOULDER[1] - 0.08, SHOULDER[2]);
  const cup = kit.dome(0.032, cupM, 28);
  const cupG = kit.group(cup); cupG.position.copy(centre); cupG.quaternion.setFromUnitVectors(UP, axis.clone().negate());
  root.add(cupG);
  const arm = kit.group(); arm.position.copy(centre);
  const head = kit.ball(0.0255, boneM, 24); arm.add(head, bone(ARM, 0.0115, false));
  const armTip = kit.ball(0.0085, markM, 14); armTip.position.y = -(ARM + 0.014); armTip.castShadow = false; arm.add(armTip);
  root.add(arm);
  // all the places its end can reach: a circle, and the cone inside it
  const far = (ARM + 0.014) * Math.cos(REACH), wide = (ARM + 0.014) * Math.sin(REACH);
  const rim = kit.ring(wide, 0.0022, kit.mat('blue', { rough: 0.6, glow: 0.2 }), 72); rim.castShadow = false;
  const rimG = kit.group(rim); rimG.position.copy(centre).addScaledVector(axis, far); rimG.quaternion.setFromUnitVectors(UP, axis);
  const cone = kit.cone(wide, far, kit.mat('sky', { opacity: 0.2, rough: 0.5, both: true }), 40); cone.castShadow = false;
  const coneG = kit.group(cone); coneG.position.copy(centre).addScaledVector(axis, far / 2); coneG.quaternion.setFromUnitVectors(UP, axis.clone().negate());
  root.add(rimG, coneG);

  // ---- the small figure (it faces the reader): the shoulder on the side of the large ball and socket joint and the
  // elbow on the side of the large hinge move like them
  const fig = kit.group(); fig.position.set(...FIGURE); root.add(fig);
  const thin = 0.0052, ballJ = kit.mat('#4f9fe0', { rough: 0.5 });
  const stick = (a: P3, b: P3) => { const r = kit.rod(v(a), v(b), thin, boneM); fig.add(r); return r; };
  const joint = (at: P3, hinge: boolean, into: Group = fig) => { const j = kit.ball(hinge ? 0.0095 : 0.011, hinge ? hingeM : ballJ, 14); j.position.set(...at); into.add(j); return j; };
  const HIP = 0.132, SH = 0.218, KNEE = 0.074;
  stick([0, HIP, 0], [0, SH + 0.006, 0]); stick([-0.036, SH, 0], [0.036, SH, 0]); stick([-0.021, HIP, 0], [0.021, HIP, 0]);
  const skull = kit.ball(0.024, boneM, 20); skull.position.set(0, SH + 0.042, 0); fig.add(skull);
  for (const sx of [-1, 1]) { const eye = kit.ball(0.0038, kit.mat('ink'), 8); eye.position.set(sx * 0.009, SH + 0.046, 0.0215); eye.castShadow = false; fig.add(eye); }
  const marks: Mesh[] = [];
  for (const sx of [-1, 1]) {
    stick([sx * 0.021, HIP, 0], [sx * 0.023, KNEE, 0]); stick([sx * 0.023, KNEE, 0], [sx * 0.025, 0.014, 0]);
    const foot = kit.ball(1, boneM, 12); foot.scale.set(0.008, 0.005, 0.014); foot.position.set(sx * 0.025, 0.01, 0.006); fig.add(foot);
    marks.push(joint([sx * 0.021, HIP, 0], false), joint([sx * 0.023, KNEE, 0], true));
  }
  // an arm of the figure: a group at the shoulder (it turns as a ball and socket), and inside it a group at the elbow (a hinge)
  const limb = (sx: number) => {
    const sh = kit.group(); sh.position.set(sx * 0.036, SH, 0);
    const el = kit.group(); el.position.y = -0.05;
    sh.add(kit.rod(kit.v(), kit.v(0, -0.05, 0), thin, boneM)); el.add(kit.rod(kit.v(), kit.v(0, -0.046, 0), thin, boneM));
    const hand = kit.ball(0.0075, boneM, 10); hand.position.y = -0.05; el.add(hand);
    sh.add(el); fig.add(sh);
    marks.push(joint([0, 0, 0], false, sh), joint([0, 0, 0], true, el));
    return { sh, el };
  };
  const leftArm = limb(-1), rightArm = limb(1);

  // names
  const ink = kit.mat('ink');
  const note = (text: string, at: P3, to?: P3, bg?: string) => {
    const label = kit.label(text, { height: 0.016, ...(bg ? { bg } : {}) }); label.position.set(...at);
    const g = kit.group(label), from = v(at);
    let line: Mesh | undefined;
    if (to) { line = kit.rod(from, v(to), 0.001, ink); line.castShadow = false; g.add(line); }
    root.add(g);
    return { g, label, line, from };
  };
  const WARM = '#fbd7a5', COOL = '#c9e6fa';
  const nHinge = note('Hinge joint', [-0.15, 0.29, 0.03], undefined, WARM);
  const nBall = note('Ball and socket joint', [0.17, 0.37, 0.03], undefined, COOL);
  const nUpper = note('Upper arm bone', [-0.2, 0.06, 0.13], [ELBOW[0] - 0.06, ELBOW[1] - 0.01, ELBOW[2] + 0.012]);
  const nFore = note('Forearm', [-0.02, 0.05, 0.14], [ELBOW[0] + 0.06, ELBOW[1], ELBOW[2] + 0.01]);
  const nArc = note('one way only', [-0.03, 0.262, 0.03], undefined, WARM);
  const nCup = note('Hollow (socket)', [0.225, 0.32, 0.08], [SHOULDER[0] - 0.006, SHOULDER[1] + 0.024, SHOULDER[2] + 0.024]);
  const nHead = note('Ball', [0.24, 0.235, 0.1], [SHOULDER[0] + 0.01, SHOULDER[1] - 0.012, SHOULDER[2] + 0.022]);
  const nRound = note('all round', [0.16, 0.06, 0.14], undefined, COOL);
  const nSh = note('Shoulder', [0.06, 0.35, FIGURE[2]], [FIGURE[0] + 0.04, SH + 0.006, FIGURE[2]], COOL);
  const nEl = note('Elbow', [-0.12, 0.34, FIGURE[2]], [FIGURE[0] - 0.052, SH - 0.046, FIGURE[2]], WARM);
  const nHip = note('Hip', [0.05, 0.14, FIGURE[2] + 0.12], [FIGURE[0] + 0.026, HIP, FIGURE[2] + 0.008], COOL);
  const nKnee = note('Knee', [0.05, 0.06, FIGURE[2] + 0.12], [FIGURE[0] + 0.028, KNEE, FIGURE[2] + 0.008], WARM);
  const notes = [nHinge, nBall, nUpper, nFore, nArc, nCup, nHead, nRound, nSh, nEl, nHip, nKnee];
  const SHOW = [
    [nHinge, nBall],
    [nHinge, nUpper, nFore, nArc],
    [nBall, nCup, nHead, nRound],
    [nHinge, nBall, nArc, nRound],
    [nHinge, nBall, nSh, nEl, nHip, nKnee],
  ];
  const setText = (l: Label, text: string) => l.set(text);

  const dir = new Vector3(), small = new Vector3(), tan = Math.tan(REACH), elbowAt = new Vector3();
  const window = (c: number, a: number, b: number) => smooth(a, a + 0.5, c) * (1 - smooth(b - 0.5, b, c));
  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step, c = t % LOOP;
      const hingeOn = s !== 2, ballOn = s !== 1, figureOn = exporting || s === 4;
      fig.visible = s === 0 || s === 4; // the steps about one joint show that joint alone

      // the hinge: straight, fully bent, straight again, every three seconds (it rests half bent)
      const bend = hingeOn ? (BEND / 2) * (1 - Math.cos((c * TAU) / 3)) : BEND * 0.3;
      fore.rotation.z = bend;

      // the ball and socket: forward and back, then sideways, then round in a circle (it rests in the middle)
      const w1 = window(c, 0, 3), w2 = window(c, 3, 6), w3 = window(c, 6, 12);
      const p = ballOn ? w2 * Math.sin(((c - 3) * TAU) / 1.5) + w3 * Math.cos(((c - 6) * TAU) / 2) : 0; // sideways
      const q = ballOn ? w1 * Math.sin((c * TAU) / 1.5) + w3 * Math.sin(((c - 6) * TAU) / 2) : 0;       // forward and back
      dir.copy(axis).addScaledVector(side, p * tan).addScaledVector(front, q * tan).normalize();
      arm.quaternion.setFromUnitVectors(DOWN, dir);
      rimG.visible = coneG.visible = s !== 1;

      // the small figure: one arm swings at the shoulder like the large arm, the other forearm bends at the elbow
      const fp = figureOn ? p : 0, fq = figureOn ? q : 0;
      small.set(0.5 + 0.45 * fp, -0.86 + 0.3 * fp, 0.5 * fq).normalize();
      rightArm.sh.quaternion.setFromUnitVectors(DOWN, small);
      rightArm.el.rotation.z = 0.25;
      leftArm.sh.rotation.z = -0.32;
      leftArm.el.rotation.x = -(figureOn ? bend : BEND * 0.3); // an elbow bends the forearm forward
      const beat = s === 4 ? 1 + 0.3 * Math.sin(((c * TAU) / 1.5)) ** 2 : 1;
      for (const m of marks) m.scale.setScalar(beat);

      // the names
      const set = SHOW[s] ?? SHOW[0]!;
      for (const n of notes) n.g.visible = set.includes(n);
      setText(nArc.label, s === 3 ? 'one arc only' : 'one way only');
      setText(nRound.label, s === 3 ? 'all round' : c < 3 ? 'forward and back' : c < 6 ? 'sideways' : 'round in a circle');
      if (s === 4) {
        // the line to the elbow follows it
        leftArm.el.getWorldPosition(elbowAt); root.worldToLocal(elbowAt);
        span(nEl.line!, nEl.from, elbowAt);
      }
    },
  };
}
