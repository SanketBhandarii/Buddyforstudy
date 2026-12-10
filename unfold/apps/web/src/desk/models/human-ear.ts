// How we hear: a human ear cut open, standing upright on the desk as in the book's schematic figure. On the left the
// outer ear (a flat cut shape) and the see-through ear canal; at the end of the canal the eardrum; in the middle ear
// the hammer, the anvil and the stirrup, joined in a chain; then the cochlea, a see-through tube coiled like a snail
// shell and filled with liquid, with the three loops above it; and the nerve that leaves the cochlea for the brain.
// Sound waves are rings that come in from the left and run down the canal. Each ring that reaches the eardrum pushes
// it in, so the eardrum shakes with the sound; the hammer and the anvil turn about one pivot and the stirrup pushes on
// the cochlea; the liquid moves round the coil; a glowing pulse runs along the nerve. Each step sets the chain going one
// part further. Everything is a function of the time alone, and repeats every LOOP seconds.
// The kit has no flat shape with a free outline (the outer ear, the cut side of the head): those solids are made here.
import { CatmullRomCurve3, ExtrudeGeometry, Mesh, Shape, Vector2, Vector3, type BufferGeometry } from 'three';
import { TAU, lerp, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 4;
type P3 = readonly [number, number, number];
const FREQ = 2;                                   // the sound: two waves a second (slowed down, so the eye can follow it)
const RINGS = 8;                                  // the sound waves on their way, one wavelength apart
const DRUM: P3 = [-0.025, 0.22, 0];               // the middle of the eardrum
const SHAKE = 0.005;                              // how far the eardrum moves (drawn far larger than it is)
const PIVOT: P3 = [0.002, 0.262, 0.004];          // the hammer and the anvil turn together about this point
const HANDLE: P3 = [-0.022, 0.222, 0.004];        // where the handle of the hammer rests on the eardrum
const LEG: P3 = [0.026, 0.226, 0.004];            // the end of the long leg of the anvil, where the stirrup hangs
const COIL = { x: 0.1, y: 0.214, r0: 0.046, r1: 0.016, turns: 1.8, z0: 0.004, z1: 0.03 } as const;
// the middle and the inner ear are drawn larger than the rest (by ZOOM): the eardrum is placed at DRUM_AT on the desk
// and the parts behind it are given in their own measure about DRUM
const ZOOM = 1.35, DRUM_AT: P3 = [-0.055, 0.226, 0];
/** a place in the middle or inner ear, as a place on the desk */
const W = (p: P3): P3 => [DRUM_AT[0] + ZOOM * (p[0] - DRUM[0]), DRUM_AT[1] + ZOOM * (p[1] - DRUM[1]), DRUM_AT[2] + ZOOM * (p[2] - DRUM[2])];
const CANAL: P3[] = [[-0.165, 0.226, 0.004], [-0.13, 0.232, 0.002], [-0.09, 0.229, 0], [DRUM_AT[0] - 0.003, DRUM_AT[1], 0]];


export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.235));
  const own: BufferGeometry[] = [];
  const v = (p: P3) => kit.v(p[0], p[1], p[2]);
  /** a flat solid with this outline, `deep` thick, its middle at z = 0 */
  const slab = (pts: [number, number][], deep: number, color: string, glow = 0) => {
    const outline = new CatmullRomCurve3(pts.map(([x, y]) => new Vector3(x, y, 0)), true, 'catmullrom', 0.5).getPoints(120).map((p) => new Vector2(p.x, p.y));
    const g = new ExtrudeGeometry(new Shape(outline), { depth: deep - 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 12 });
    g.translate(0, 0, -(deep - 0.006) / 2); own.push(g);
    const m = new Mesh(g, kit.mat(color, { rough: 0.9, glow })); m.castShadow = true;
    return m;
  };

  // the cut side of the head, as a board behind the ear, held upright by a foot
  const foot = kit.box(0.3, 0.03, 0.07, kit.mat('sand', { rough: 0.9 })); foot.position.set(0.04, 0.004 + 0.015, -0.045);
  const head = slab([[-0.13, 0.03], [0.2, 0.03], [0.218, 0.06], [0.218, 0.33], [0.2, 0.362], [-0.11, 0.362], [-0.13, 0.33], [-0.13, 0.06]], 0.014, '#fbe6d8', 0.25);
  head.position.z = -0.045;
  // the hollow of the middle ear, darker on the board
  const hollow = kit.ball(1, kit.mat('#e8a39b', { rough: 0.9 }), 28); hollow.scale.set(0.046 * ZOOM, 0.05 * ZOOM, 0.004); hollow.position.set(W([0.014, 0.238, 0])[0], W([0.014, 0.238, 0])[1], -0.037); hollow.castShadow = false;
  root.add(foot, head, hollow);

  // the outer ear: a flat cut shape with a rolled rim and a hollow round the opening of the canal
  const pinna = slab([[-0.128, 0.33], [-0.15, 0.372], [-0.188, 0.378], [-0.218, 0.352], [-0.232, 0.3], [-0.228, 0.24], [-0.214, 0.19], [-0.204, 0.148], [-0.197, 0.122], [-0.18, 0.11], [-0.163, 0.124], [-0.156, 0.16], [-0.14, 0.198], [-0.128, 0.24], [-0.124, 0.29]], 0.02, '#f0a98a');
  const rim = kit.tube([kit.v(-0.134, 0.322, 0.012), kit.v(-0.152, 0.36, 0.012), kit.v(-0.188, 0.366, 0.012), kit.v(-0.212, 0.344, 0.012), kit.v(-0.222, 0.3, 0.012), kit.v(-0.218, 0.24, 0.012), kit.v(-0.205, 0.188, 0.012)], 0.0065, kit.mat('#e48d70', { rough: 0.8 }), false, 48);
  const concha = kit.ball(1, kit.mat('#c9675e', { rough: 0.8 }), 24); concha.scale.set(0.028, 0.036, 0.004); concha.position.set(-0.168, 0.232, 0.011); concha.castShadow = false;
  root.add(pinna, rim, concha);

  // the ear canal: a see-through pipe from the outer ear to the eardrum
  const canal = kit.tube(CANAL.map(v), 0.021, kit.mat('#f08a9a', { opacity: 0.38, rough: 0.4 }), false, 48); canal.castShadow = false;
  root.add(canal);

  // the eardrum: a thin round skin across the end of the canal
  // the middle and the inner ear, drawn larger
  const inner = kit.group(); inner.scale.setScalar(ZOOM); inner.position.set(DRUM_AT[0] - ZOOM * DRUM[0], DRUM_AT[1] - ZOOM * DRUM[1], DRUM_AT[2] - ZOOM * DRUM[2]);
  root.add(inner);
  const drum = kit.cyl(0.0165, 0.0035, kit.mat('#a98be0', { rough: 0.5 }), 32); drum.rotation.z = Math.PI / 2;
  const drumG = kit.group(drum); drumG.position.set(...DRUM);
  inner.add(drumG);

  // the three small bones. The hammer and the anvil are one piece that turns about the pivot; the stirrup hangs from
  // the anvil and pushes on the cochlea.
  const at = (p: P3) => kit.v(p[0] - PIVOT[0], p[1] - PIVOT[1], p[2] - PIVOT[2]); // a place in the turning piece
  const hammerM = kit.mat('#f6c445', { rough: 0.5 }), anvilM = kit.mat('orange', { rough: 0.5 }), stirrupM = kit.mat('teal', { rough: 0.5 });
  const chain = kit.group(); chain.position.set(...PIVOT);
  const hHead = kit.ball(0.0115, hammerM, 18); hHead.position.copy(at([-0.006, 0.264, 0.004]));
  const hHandle = kit.rod(at(HANDLE), at([-0.006, 0.258, 0.004]), 0.0038, hammerM);
  const aBody = kit.ball(0.012, anvilM, 18); aBody.position.copy(at([0.013, 0.263, 0.004])); aBody.scale.set(1.1, 0.95, 1);
  const aLeg = kit.rod(at([0.016, 0.256, 0.004]), at(LEG), 0.0036, anvilM);
  const aTop = kit.rod(at([0.018, 0.268, 0.004]), at([0.032, 0.274, 0.004]), 0.0034, anvilM);
  chain.add(hHead, hHandle, aBody, aLeg, aTop);
  inner.add(chain);
  const stirrup = kit.group(); stirrup.position.set(...LEG);
  const sTop = kit.ball(0.0048, stirrupM, 12);
  const sArm1 = kit.rod(kit.v(0, 0, 0), kit.v(0.022, 0.009, 0), 0.0028, stirrupM), sArm2 = kit.rod(kit.v(0, 0, 0), kit.v(0.022, -0.011, 0), 0.0028, stirrupM);
  const sFoot = kit.cyl(0.012, 0.004, stirrupM, 20); sFoot.rotation.z = Math.PI / 2; sFoot.position.set(0.023, -0.001, 0); sFoot.scale.set(1, 1, 0.8);
  stirrup.add(sTop, sArm1, sArm2, sFoot);
  inner.add(stirrup);

  // the inner ear: the cochlea (a see-through coiled tube with liquid in it), the round space the stirrup pushes on,
  // and the three loops above
  const shellM = kit.mat('#f2a65a', { opacity: 0.4, rough: 0.45 }), loopM = kit.mat('#f2a65a', { rough: 0.5 });
  const coilPts: Vector3[] = [];
  for (let i = 0; i <= 60; i++) {
    const s = i / 60, a = Math.PI + s * TAU * COIL.turns, r = lerp(COIL.r0, COIL.r1, s);
    coilPts.push(kit.v(COIL.x + r * Math.cos(a), COIL.y + r * Math.sin(a), lerp(COIL.z0, COIL.z1, s)));
  }
  const coil = kit.tube(coilPts, 0.0105, shellM, false, 140); coil.castShadow = false;
  const vestibule = kit.ball(0.015, shellM, 20); vestibule.position.set(0.064, 0.226, 0.003); vestibule.castShadow = false;
  const loops = [0, 1, 2].map((k) => {
    const ring = kit.ring(0.017, 0.0042, loopM, 40);
    if (k === 0) { ring.rotation.set(0, 0, 0); ring.position.set(0.066, 0.272, -0.002); }
    else if (k === 1) { ring.rotation.set(0, Math.PI / 2, 0); ring.position.set(0.088, 0.276, 0.004); }
    else ring.position.set(0.078, 0.258, 0.004);
    return ring;
  });
  inner.add(coil, vestibule, ...loops);
  const coilWay = new CatmullRomCurve3([vestibule.position.clone(), ...coilPts.slice(2)], false, 'catmullrom', 0.5);
  const liquid = kit.flow(coilWay, 14, 0.0048, kit.mat('#2d8cff', { rough: 0.3, glow: 0.9 }), false);
  inner.add(liquid.mesh);

  // the nerve from the middle of the coil towards the brain, and the signal that runs along it
  const nervePts = [kit.v(COIL.x, COIL.y, COIL.z1), kit.v(0.126, 0.218, 0.024), kit.v(0.15, 0.234, 0.012), kit.v(0.163, 0.258, 0.006), kit.v(0.168, 0.282, 0.004)];
  const nerveWay = new CatmullRomCurve3(nervePts, false, 'catmullrom', 0.5);
  const nerve = kit.tube(nervePts, 0.0058, kit.mat('#f0c24a', { rough: 0.55 }), false, 40);
  const onward = kit.arrow(kit.v(0.168, 0.282, 0.004), kit.v(0.171, 0.308, 0.004), '#f0c24a', 0.0042);
  inner.add(nerve, onward);
  const pulseM = kit.mat('#fff4b8', { glow: 1.1, rough: 0.3 });
  const pulses = [0, 1].map(() => { const m = kit.ball(0.0075, pulseM, 14); m.castShadow = false; inner.add(m); return m; });

  // the sound waves: rings that come in from the left, are gathered by the outer ear and run down the canal
  const soundWay = new CatmullRomCurve3([kit.v(-0.268, 0.23, 0.004), kit.v(-0.215, 0.228, 0.004), ...CANAL.map(v)], false, 'catmullrom', 0.5);
  const ringM = kit.mat('sky', { rough: 0.4, glow: 0.45 });
  const waves = Array.from({ length: RINGS }, () => {
    const ring = kit.ring(0.019, 0.0026, ringM, 40); ring.castShadow = false;
    const g = kit.group(ring); ring.rotation.set(0, Math.PI / 2, 0); // the ring stands across the way, facing along x
    root.add(g);
    return g;
  });
  const inCanal = (() => { const p = new Vector3(); let best = 0, d = 1e9; for (let i = 0; i <= 400; i++) { soundWay.getPointAt(i / 400, p); const x = Math.abs(p.x - CANAL[0]![0]); if (x < d) { d = x; best = i / 400; } } return best; })();

  // names: a card, and a thin line to the part
  const ink = kit.mat('ink');
  const note = (text: string, pos: P3, to?: P3, o: { bg?: string; color?: string } = {}) => {
    const label = kit.label(text, { height: 0.0155, ...o }); label.position.set(...pos);
    const g = kit.group(label), from = v(pos);
    // the line leaves from the lower or upper edge of the card, so it never runs across the words
    if (to) from.y += to[1] < pos[1] ? -0.0105 : 0.0105;
    let line: Mesh | undefined;
    if (to) { line = kit.rod(from, v(to), 0.001, ink); line.castShadow = false; g.add(line); }
    root.add(g);
    return { g, label, line, from };
  };
  const nWaves = note('Sound waves', [-0.215, 0.165, 0.06], undefined, { bg: 'sky' });
  const nOuter = note('Outer ear', [-0.2, 0.43, 0.03], [-0.19, 0.372, 0.012]);
  const nCanal = note('Ear canal', [-0.09, 0.135, 0.06], [-0.095, 0.21, 0.016]);
  const nDrum = note('Eardrum', [-0.1, 0.335, 0.05], [DRUM_AT[0] - 0.002, DRUM_AT[1] + 0.02, 0.004]);
  const nHammer = note('Hammer', [-0.04, 0.37, 0.05], [-0.03, 0.29, 0.014]);
  const nAnvil = note('Anvil', [0.035, 0.365, 0.05], [-0.001, 0.29, 0.016]);
  const nStirrup = note('Stirrup', [0.0, 0.15, 0.07], [0.03, 0.226, 0.008]);
  const nStrong = note('The shake is\npassed on, stronger', [0.07, 0.425, 0.04], undefined, { bg: '#fbd7a5' });
  const nCochlea = note('Cochlea', [0.175, 0.12, 0.07], [0.13, 0.175, 0.03]);
  const nLiquid = note('The liquid inside moves', [0.1, 0.4, 0.04], undefined, { bg: '#c9e6fa' });
  const nNerve = note('Nerve to the brain', [0.17, 0.39, 0.04], [0.196, 0.3, 0.008]);
  const nSignal = note('Signal', [0.2, 0.3, 0.03], undefined, { bg: '#fff4b8' });
  const notes = [nWaves, nOuter, nCanal, nDrum, nHammer, nAnvil, nStirrup, nStrong, nCochlea, nLiquid, nNerve, nSignal];
  const SHOW = [
    [nWaves, nOuter, nCanal],
    [nWaves, nCanal, nDrum],
    [nDrum, nHammer, nAnvil, nStirrup, nStrong],
    [nStirrup, nCochlea, nLiquid],
    [nCochlea, nNerve, nSignal],
  ];
  const setText = (l: Label, text: string) => l.set(text);

  const handleArm = v(HANDLE).sub(v(PIVOT)), legArm = v(LEG).sub(v(PIVOT));
  const L = soundWay.getLength(), wave = L / RINGS;
  return {
    root,
    update({ t, step, exporting }) {
      // how far along the chain the sound has gone in this step: 0 the canal, 1 the eardrum, 2 the bones, 3 the
      // cochlea, 4 the nerve. The file for Apple's viewer shows it all.
      const s = exporting ? 0 : step, reach = exporting ? 4 : step;
      const speed = L / LOOP; // a ring goes the whole way once a loop; the rings are one wavelength apart
      for (let i = 0; i < RINGS; i++) {
        const u = (((t * speed + i * wave) % L) + L) % L / L, g = waves[i]!;
        soundWay.getPointAt(Math.min(0.9999, u), g.position);
        const k = smooth(0, 0.06, u) * (1 - smooth(0.965, 1, u));
        const wide = lerp(1.9, 0.9, smooth(inCanal - 0.22, inCanal, u)) * Math.max(0.02, k);
        g.visible = k > 0.02; g.scale.setScalar(wide);
      }
      // a ring reaches the eardrum at every whole number of wave periods: the eardrum is pushed in then
      const push = Math.cos(t * TAU * FREQ), d = reach >= 1 ? SHAKE * push : 0;
      drumG.position.x = DRUM[0] + d;
      // the hammer rests on the eardrum: the piece turns so that the end of the handle moves with it
      const turn = reach >= 2 ? -d / handleArm.y : 0; // a turn about z moves a point below the pivot sideways by -turn*y
      chain.rotation.z = turn;
      stirrup.position.set(LEG[0] - turn * legArm.y, LEG[1] + turn * legArm.x, LEG[2]);
      // the liquid in the cochlea is pushed round the coil, and rocks with each push of the stirrup
      liquid.mesh.visible = reach >= 3;
      liquid.set(t / LOOP + (reach >= 3 ? 0.012 * push : 0));
      // the signal runs along the nerve
      for (let i = 0; i < pulses.length; i++) {
        const u = (t / (LOOP / 2) + i / pulses.length) % 1, m = pulses[i]!;
        nerveWay.getPointAt(Math.min(0.9999, u), m.position);
        const k = reach >= 4 ? smooth(0, 0.08, u) * (1 - smooth(0.9, 1, u)) : 0;
        m.visible = k > 0.02; m.scale.setScalar(Math.max(0.02, k));
      }

      // the names
      const set = SHOW[s] ?? SHOW[0]!;
      for (const n of notes) n.g.visible = set.includes(n);
      setText(nDrum.label, s === 1 ? 'Eardrum shakes' : 'Eardrum');
      // the card about the signal rides above the first pulse
      const lead = pulses[0]!;
      nSignal.g.visible = s === 4 && lead.visible;
      const [lx, ly, lz] = W([lead.position.x, lead.position.y, lead.position.z]);
      nSignal.label.position.set(lx, ly + 0.024, lz + 0.02);
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
