// A plane electromagnetic wave travelling along a rod (+x): the electric field as a row of red arrows that swing up
// and down (y), the magnetic field as a row of blue arrows that swing side to side (z), in step, and E x B along +x.
// The arrows are built here, not with kit.arrow: each is a unit arrow that is only scaled and flipped on a frame.
import { clamp, TAU, type Col, type Kit } from '../kit';
import type { DeskModel } from '../types';
import type { Group } from 'three';

const N = 21;               // arrows in each row
const SPAN = 0.36;          // the length of rod that carries arrows
const WAVE = SPAN / 2;      // one wavelength
const PERIOD = 3;           // seconds for one swing; the loop is two swings (the wave moves the whole span)
const H = 0.1;              // the height of the rod above the desk
const AMP = 0.065;          // the longest arrow
const K = TAU / WAVE;

/** An arrow one metre long that points along +y from the origin: scale its y to give it a length. */
function unitArrow(kit: Kit, color: Col): Group {
  const m = kit.mat(color, { rough: 0.5 });
  const shaft = kit.cyl(0.002, 0.74, m, 8); shaft.position.y = 0.37;
  const head = kit.cone(0.0056, 0.26, m, 10); head.position.y = 0.87;
  shaft.castShadow = false; head.castShadow = false;
  return kit.group(shaft, head);
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.215));

  // the rod the wave travels along, on two posts; its arrowhead shows the way
  const rod = kit.rod(kit.v(-SPAN / 2 - 0.016, H, 0), kit.v(SPAN / 2 + 0.014, H, 0), 0.0028, kit.mat('dark'));
  const tip = kit.cone(0.008, 0.024, kit.mat('dark'), 16); tip.rotation.z = -Math.PI / 2; tip.position.set(SPAN / 2 + 0.024, H, 0);
  root.add(rod, tip);
  for (const s of [-1, 1]) {
    const x = s * (SPAN / 2 + 0.01);
    const post = kit.cyl(0.003, H - 0.004, kit.mat('grey'), 12); post.position.set(x, (H + 0.004) / 2, 0);
    const foot = kit.cyl(0.014, 0.005, kit.mat('grey'), 24); foot.position.set(x, 0.0065, 0);
    root.add(post, foot);
  }

  const es: Group[] = [], bs: Group[] = [], kx: number[] = [];
  for (let i = 0; i < N; i++) {
    const x = -SPAN / 2 + (i * SPAN) / (N - 1);
    const e = unitArrow(kit, 'red'), b = unitArrow(kit, 'blue');
    e.position.set(x, H, 0); b.position.set(x, H, 0);
    es.push(e); bs.push(b); kx.push(K * x);
    root.add(e, b);
  }
  const eName = kit.label('electric field E', { height: 0.013, color: 'red' }); eName.position.set(-SPAN / 4, H + AMP + 0.028, 0);
  const bName = kit.label('magnetic field B', { height: 0.013, color: 'blue' }); bName.position.set(SPAN / 4, H - 0.03, AMP + 0.03);
  const wayName = kit.label('direction of travel', { height: 0.012 }); wayName.position.set(SPAN / 2 - 0.01, H - 0.034, 0.02);
  root.add(eName, bName, wayName);

  // three arrows that ride on a crest: E, B and the way the wave goes, with a square in each corner between them
  const ride = kit.group(); ride.position.y = H;
  const eBig = kit.arrow(kit.v(), kit.v(0, AMP + 0.014, 0), 'red', 0.0036);
  const bBig = kit.arrow(kit.v(), kit.v(0, 0, AMP + 0.014), 'blue', 0.0036);
  const go = kit.arrow(kit.v(), kit.v(0.075, 0, 0), 'green', 0.0036);
  const eTag = kit.label('E', { height: 0.014, color: 'red' }); eTag.position.set(0, AMP + 0.034, 0);
  const bTag = kit.label('B', { height: 0.014, color: 'blue' }); bTag.position.set(0, 0.004, AMP + 0.036);
  const goTag = kit.label('travel', { height: 0.012, color: 'green' }); goTag.position.set(0.082, -0.014, 0.03);
  const corner = kit.group(), sq = kit.mat('yellow', { rough: 0.9 }), S = 0.02;
  const c1 = kit.box(0.0012, S, S, sq); c1.position.set(0, S / 2, S / 2);     // between E and B
  const c2 = kit.box(S, S, 0.0012, sq); c2.position.set(S / 2, S / 2, 0);     // between E and the way
  const c3 = kit.box(S, 0.0012, S, sq); c3.position.set(S / 2, 0, S / 2);     // between B and the way
  for (const c of [c1, c2, c3]) c.castShadow = false;
  corner.add(c1, c2, c3);
  // the turn from E to B (the fingers of the right hand): a quarter of a ring with an arrowhead
  const curl = kit.group(), R = 0.04, turnPts = [];
  for (let i = 0; i <= 8; i++) { const a = (10 + i * 8.5) * (Math.PI / 180); turnPts.push(kit.v(0, R * Math.cos(a), R * Math.sin(a))); }
  const arc = kit.tube(turnPts, 0.0018, kit.mat('green'), false, 20); arc.castShadow = false;
  const end = 80 * (Math.PI / 180), arcTip = kit.cone(0.005, 0.013, kit.mat('green'), 12); arcTip.position.set(0, R * Math.cos(end), R * Math.sin(end)); arcTip.rotation.x = end + Math.PI / 2; arcTip.castShadow = false;
  curl.add(arc, arcTip);
  ride.add(eBig, bBig, go, eTag, bTag, goTag, corner, curl);
  root.add(ride);

  // in step: a sheet across the rod where both fields are largest, and one where both are zero
  const peak = kit.box(0.0016, AMP * 2.3, AMP * 2.3, kit.mat('yellow', { opacity: 0.3, both: true })); peak.castShadow = false;
  const zero = kit.box(0.0016, AMP * 2.3, AMP * 2.3, kit.mat('grey', { opacity: 0.3, both: true })); zero.castShadow = false;
  const peakName = kit.label('both largest', { height: 0.012, bg: 'yellow' }), zeroName = kit.label('both zero', { height: 0.012 });
  root.add(peak, zero, peakName, zeroName);

  const wrap = (x: number) => ((((x + SPAN / 2) % SPAN) + SPAN) % SPAN) - SPAN / 2;
  return {
    root,
    update({ t, step, exporting }) {
      const w = (t / PERIOD) * TAU;
      const showE = exporting || step !== 2, showB = exporting || step !== 1;
      for (let i = 0; i < N; i++) {
        const v = Math.cos(kx[i]! - w), len = Math.max(1e-4, Math.abs(v) * AMP), thick = clamp(len / 0.012, 0.05, 1);
        const e = es[i]!, b = bs[i]!;
        e.visible = showE; b.visible = showB;
        e.scale.set(thick, len, thick); e.rotation.x = v >= 0 ? 0 : Math.PI;               // up, or down
        b.scale.set(thick, len, thick); b.rotation.x = v >= 0 ? Math.PI / 2 : -Math.PI / 2; // to the reader (+z), or away
      }
      eName.visible = exporting || step <= 1;
      bName.visible = exporting || step === 0 || step === 2;
      wayName.visible = exporting || step === 0;

      // a crest moves along the rod at the wave's speed
      const crest = wrap((t / PERIOD) * WAVE);
      const riding = !exporting && (step === 3 || step === 5);
      ride.visible = riding; ride.position.x = crest;
      corner.visible = step === 3; curl.visible = step === 5;
      const inStep = !exporting && step === 4, node = wrap(crest - WAVE / 4);
      peak.visible = zero.visible = peakName.visible = zeroName.visible = inStep;
      peak.position.set(crest, H, 0); zero.position.set(node, H, 0);
      peakName.position.set(crest, H + AMP + 0.03, 0); zeroName.position.set(node, H - AMP - 0.012, 0);
    },
  };
}
