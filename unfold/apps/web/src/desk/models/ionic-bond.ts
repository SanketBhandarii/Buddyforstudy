// How sodium chloride forms: a sodium atom (2, 8, 1) and a chlorine atom (2, 8, 7) side by side, their shells drawn as
// rings on two discs that lean towards the reader. Sodium's one outer electron (blue, with a yellow ring) jumps across
// into the gap in chlorine's outer shell. Sodium becomes Na+ (its empty outer shell goes: the ion is smaller), chlorine
// becomes Cl- (a little larger), and the two ions pull together.
// The shells, their sizes and the speed of the electrons are a picture to count with, not to scale.
import type { Material, Mesh } from 'three';
import { TAU, lerp, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const Y = 0.108, TILT = 0.75;             // the height of the nuclei, and how far the discs lean to the reader
const RK = 0.022, RL = 0.042, RM = 0.062; // the three shells
const X_NA = -0.092, X_CL = 0.082;        // where the atoms stand at the start
const GROW = 0.08;                        // the chloride ion is this much larger than the chlorine atom
const LOOP = 16;
const E = 0.0064;                         // an electron

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.19));
  const ringMat = kit.mat('grey', { rough: 0.9 }), hotMat = kit.mat('yellow', { glow: 0.6, rough: 0.6 }), postMat = kit.mat('dark');

  const atom = (x: number, nucleusColor: 'orange' | 'green', sign: string, name: string, config: string) => {
    const carrier = kit.group(); carrier.position.x = x;
    const post = kit.cyl(0.003, Y, postMat, 10); post.position.y = Y / 2;
    const foot = kit.cyl(0.02, 0.006, postMat, 24); foot.position.y = 0.006;
    const plane = kit.group(); plane.position.y = Y; plane.rotation.x = TILT;
    const nucleus = kit.ball(0.0155, kit.mat(nucleusColor, { rough: 0.5 }), 24);
    const rings = [RK, RL, RM].map((r) => { const ring = kit.ring(r, 0.0013, ringMat, 80); ring.castShadow = false; plane.add(ring); return ring; });
    const hot = [RL, RM].map((r) => { const ring = kit.ring(r, 0.0024, hotMat, 80); ring.castShadow = false; ring.visible = false; plane.add(ring); return ring; });
    plane.add(nucleus);
    const signLabel = kit.label(sign, { height: 0.0125, bg: null, color: 'white' }); signLabel.position.set(0, Y, 0);
    (signLabel.material as Material).depthTest = false; // the symbol is written on the nucleus: it sits at the ball's middle and is drawn over it
    const nameLabel = kit.label(name, { height: 0.013 }); nameLabel.position.set(0, Y + 0.078, -0.055);
    const configLabel = kit.label(config, { height: 0.014 }); configLabel.position.set(0, 0.03, 0.082);
    carrier.add(post, foot, plane, signLabel, nameLabel, configLabel);
    root.add(carrier);
    return { carrier, plane, rings, hot, signLabel, nameLabel, configLabel };
  };
  const na = atom(X_NA, 'orange', 'Na', 'sodium atom', '2, 8, 1'), cl = atom(X_CL, 'green', 'Cl', 'chlorine atom', '2, 8, 7');

  // the electrons: sodium's are blue, chlorine's are pink, so the one that changes sides can be told apart afterwards
  const blue = kit.mat('blue', { rough: 0.4, glow: 0.25 }), pink = kit.mat('pink', { rough: 0.4, glow: 0.25 });
  const electrons = (on: typeof na, m: typeof blue, n: number) => Array.from({ length: n }, () => { const b = kit.ball(E, m, 14); b.castShadow = false; on.plane.add(b); return b; });
  const naK: Mesh[] = electrons(na, blue, 2), naL: Mesh[] = electrons(na, blue, 8);
  const clK: Mesh[] = electrons(cl, pink, 2), clL: Mesh[] = electrons(cl, pink, 8), clM: Mesh[] = electrons(cl, pink, 7);
  // the electron that jumps: it lives on a disc of its own that leans like the two others, so it can cross from one to the other
  const stage = kit.group(); stage.position.y = Y; stage.rotation.x = TILT;
  const hopper = kit.ball(E * 1.1, blue, 16); hopper.castShadow = false;
  const halo = kit.ring(0.0125, 0.0022, hotMat, 28); halo.castShadow = false;
  hopper.add(halo);
  stage.add(hopper);
  root.add(stage);

  // step 3: two arrows, each ion pulled towards the other
  const pullA = kit.arrow(kit.v(), kit.v(0.01), 'red', 0.003), pullB = kit.arrow(kit.v(), kit.v(0.01), 'red', 0.003);
  root.add(pullA, pullB);
  const formula = kit.label('sodium chloride, NaCl', { height: 0.015, bg: 'yellow' }); formula.position.set(-0.005, Y + 0.105, -0.05);
  root.add(formula);

  const round = (balls: Mesh[], r: number, a0: number, first = 0, slots = balls.length) => {
    for (let i = 0; i < balls.length; i++) { const a = a0 + ((i + first) / slots) * TAU; balls[i]!.position.set(r * Math.cos(a), 0, r * Math.sin(a)); }
  };
  const a = kit.v(), b = kit.v();
  let shown = -2, clock = 0, base = 0, entered = 0, ionised: boolean | null = null;
  return {
    root,
    update({ t, dt, step, exporting }) {
      clock += dt;
      const T = exporting ? t : clock; // the electrons' own time: it never jumps, whatever the step
      const s = exporting ? -1 : step;
      if (s !== shown) {
        shown = s; entered = T;
        base = Math.ceil((T - 2) / 4) * 4; // the jump starts when the outer electron next comes round to the side that faces chlorine
      }
      // how far the story has gone: `hop` the electron's way across, `ion` the change of size, `pull` the coming together
      let hop = 0, ion = 0, pull = 0, size = 1;
      if (s === -1) {
        const c = T % LOOP, back = smooth(14.6, 15.2, c);
        hop = c < 15 ? smooth(2.5, 5, c) : 0; ion = smooth(5.4, 7.6, c) * (1 - back); pull = smooth(8.2, 11, c) * (1 - back);
        size = 1 - smooth(14.6, 14.95, c) + smooth(15.3, 15.7, c);
      } else if (s === 1) {
        const c = T - base, cc = c < 0 ? 0 : c % 8;
        hop = cc < 7 ? smooth(2.5, 5, cc) : 0;
        size = 1 - smooth(6.6, 6.95, cc) + smooth(7.1, 7.45, cc);
      } else if (s === 2) { const cc = (T - entered) % 8; hop = 1; ion = smooth(0.5, 3, cc) - smooth(7, 7.8, cc); }
      else if (s === 3) { const cc = (T - entered) % 8; hop = 1; ion = 1; pull = smooth(0.5, 3.4, cc) - smooth(6.8, 7.8, cc); }
      else if (s === 4) { hop = 1; ion = 1; pull = 1; }

      const xNa = X_NA + 0.024 * pull, xCl = X_CL - 0.02 * pull;
      na.carrier.position.x = xNa; cl.carrier.position.x = xCl;

      // the shells turn: K once in 4 seconds, L once in 8, M once in 4; chlorine's turn the other way
      const aK = (T / 4) * TAU, aL = -(T / 8) * TAU;
      const mine = ((T - 2.9) / 4) * TAU, gap = Math.PI - ((T - 4.6) / 4) * TAU; // sodium's outer electron, and the empty place in chlorine's outer shell
      const rCl = RM * (1 + GROW * ion);
      round(naK, RK, aK); round(naL, RL, aL);
      round(clK, RK, -aK); round(clL, RL, -aL); round(clM, rCl, gap, 1, 8);
      cl.rings[2]!.scale.setScalar(rCl / RM); cl.hot[1]!.scale.setScalar(rCl / RM);
      // sodium's outer shell is empty once the electron has gone: it closes in and is no longer there
      const shrink = lerp(1, RL / RM, ion);
      na.rings[2]!.scale.setScalar(shrink); na.rings[2]!.visible = ion < 0.97;

      a.set(xNa + RM * Math.cos(mine), 0, RM * Math.sin(mine)); b.set(xCl + rCl * Math.cos(gap), 0, rCl * Math.sin(gap));
      const arc = Math.sin(Math.PI * hop);
      hopper.position.lerpVectors(a, b, hop); hopper.position.z -= 0.034 * arc; hopper.position.y += 0.014 * arc;
      hopper.scale.setScalar(Math.max(0.001, size) * (1 + 0.25 * arc));
      hopper.visible = size > 0.02;
      halo.visible = s <= 1;

      const now = hop > 0.97;
      if (now !== ionised) {
        ionised = now;
        na.signLabel.set(now ? 'Na⁺' : 'Na'); cl.signLabel.set(now ? 'Cl⁻' : 'Cl');
        na.nameLabel.set(now ? 'sodium ion' : 'sodium atom'); cl.nameLabel.set(now ? 'chloride ion' : 'chlorine atom');
        na.configLabel.set(now ? '2, 8' : '2, 8, 1'); cl.configLabel.set(now ? '2, 8, 8' : '2, 8, 7');
      }

      // the outer shells light up: the ones that are not full (steps 0 and 1), the full ones at the end
      const beat = 1 + 0.03 * Math.sin((T * 8 * TAU) / LOOP);
      na.hot[1]!.visible = (s === 0 || s === 1) && hop < 0.03; na.hot[1]!.scale.setScalar(beat);
      cl.hot[1]!.visible = s === 0 || s === 1 || s === 4 || (s === -1 && pull > 0.95);
      if (cl.hot[1]!.visible) cl.hot[1]!.scale.setScalar((rCl / RM) * (s === 4 ? beat : 1));
      na.hot[0]!.visible = s === 4 || (s === -1 && pull > 0.95); na.hot[0]!.scale.setScalar(beat);

      const pulling = s === 3 && pull < 0.9;
      pullA.visible = pullB.visible = pulling;
      if (pulling) {
        const y = Y + 0.066, z = -0.062, w = 0.5 + 0.5 * Math.sin((T * 16 * TAU) / LOOP);
        a.set(xNa - 0.012, y, z); b.set(xNa + 0.02 + 0.008 * w, y, z); pullA.set(a, b);
        a.set(xCl + 0.012, y, z); b.set(xCl - 0.02 - 0.008 * w, y, z); pullB.set(a, b);
      }
      na.nameLabel.visible = cl.nameLabel.visible = s !== 4 && !pulling && !(s === -1 && pull > 0.95);
      formula.visible = s === 4 || (s === -1 && pull > 0.95);
    },
  };
}
