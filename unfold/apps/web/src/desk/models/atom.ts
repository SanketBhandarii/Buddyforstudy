// Bohr's model of the atom: protons and neutrons packed in the nucleus, electrons going round it in shells.
// A slider picks the element (hydrogen to sodium); every particle is built once and shown or hidden.
import type { Mesh, MeshBasicMaterial } from 'three';
import { TAU, clamp, seeded, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const Y = 0.158;                         // the height of the nucleus above the desk
const SHELL_R = [0.062, 0.108, 0.152];   // K, L, M
const TURN = [4, 8, 16];                 // seconds for one trip round, shell by shell (the loop is 16 s)
const TILT: [number, number][] = [[0.4, -0.12], [0.18, 0.2], [0, -0.1]]; // each shell leans a little its own way
const NUCLEON = 0.0105;
const NAMES = ['', 'Hydrogen', 'Helium', 'Lithium', 'Beryllium', 'Boron', 'Carbon', 'Nitrogen', 'Oxygen', 'Fluorine', 'Neon', 'Sodium'];
const NEUTRONS = [0, 0, 2, 4, 5, 6, 6, 7, 8, 10, 10, 12]; // the most common kind of each atom
const MAX_Z = 11, MAX_N = 12;
const inShell = (z: number, s: number) => (s === 0 ? Math.min(z, 2) : s === 1 ? clamp(z - 2, 0, 8) : Math.max(z - 10, 0));
const outer = (z: number) => (z <= 2 ? 0 : z <= 10 ? 1 : 2);

/** Where the balls of a nucleus of `a` particles sit: they start anywhere, push each other apart and are pulled to the middle. */
function pack(a: number, seed: number): Float32Array {
  const rnd = seeded(seed), p = new Float32Array(a * 3), spread = NUCLEON * Math.cbrt(a) * 1.2, gap = NUCLEON * 1.86;
  const add = (i: number, v: number) => { p[i] = p[i]! + v; };
  for (let i = 0; i < a * 3; i++) p[i] = (rnd() - 0.5) * 2 * spread;
  for (let it = 0; it < 260; it++) {
    for (let i = 0; i < a; i++) {
      for (let j = i + 1; j < a; j++) {
        const dx = p[j * 3]! - p[i * 3]!, dy = p[j * 3 + 1]! - p[i * 3 + 1]!, dz = p[j * 3 + 2]! - p[i * 3 + 2]!;
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        if (d < gap) { const k = ((gap - d) / d) * 0.5; add(i * 3, -dx * k); add(i * 3 + 1, -dy * k); add(i * 3 + 2, -dz * k); add(j * 3, dx * k); add(j * 3 + 1, dy * k); add(j * 3 + 2, dz * k); }
      }
    }
    for (let i = 0; i < a * 3; i++) p[i] = p[i]! * 0.97;
  }
  for (let c = 0; c < 3; c++) { let m = 0; for (let i = 0; i < a; i++) m += p[i * 3 + c]!; m /= a; for (let i = 0; i < a; i++) add(i * 3 + c, -m); }
  return p;
}

/** New words on a label. The kit's `set` keeps the old picture when the new words have another width (the picture's
 *  store on the graphics card has a fixed size), so the old store is given back and made again. */
function write(label: Label, text: string) {
  if (label.userData.text === text) return;
  label.userData.text = text;
  label.set(text);
  (label.material as MeshBasicMaterial).map?.dispose();
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.2));
  const post = kit.cyl(0.0025, Y, kit.mat('grey')); post.position.y = Y / 2;
  root.add(post);

  // the nucleus: 11 protons and 12 neutrons, built once
  const nucleus = kit.group(); nucleus.position.y = Y;
  const protons: Mesh[] = [], neutrons: Mesh[] = [];
  const pm = kit.mat('red', { rough: 0.5 }), nm = kit.mat('metal', { rough: 0.5 });
  for (let i = 0; i < MAX_Z; i++) { const b = kit.ball(NUCLEON, pm, 16); protons.push(b); nucleus.add(b); }
  for (let i = 0; i < MAX_N; i++) { const b = kit.ball(NUCLEON, nm, 16); neutrons.push(b); nucleus.add(b); }
  root.add(nucleus);
  // where each ball sits, element by element; protons and neutrons are mixed through the nucleus
  const packs: Float32Array[] = [new Float32Array(0)];
  for (let z = 1; z <= MAX_Z; z++) packs.push(pack(z + NEUTRONS[z]!, 40 + z));

  // the shells: a ring each, leaning its own way, with places for its electrons
  const ringMat = kit.mat('grey', { rough: 0.9 }), hotMat = kit.mat('orange', { glow: 0.5 });
  const em = kit.mat('blue', { rough: 0.4, glow: 0.25 }), haloMat = kit.mat('orange', { glow: 0.6 });
  const shells = SHELL_R.map((r, s) => {
    const g = kit.group(); g.position.y = Y; g.rotation.set(TILT[s]![0], 0, TILT[s]![1]);
    const ring = kit.ring(r, 0.0013, ringMat, 96); ring.castShadow = false;
    const hot = kit.ring(r, 0.0022, hotMat, 96); hot.castShadow = false; hot.visible = false;
    g.add(ring, hot);
    root.add(g);
    return { g, ring, hot, r };
  });
  type Electron = { ball: Mesh; halo: Mesh; shell: number; k: number };
  const electrons: Electron[] = [];
  [2, 8, 1].forEach((n, s) => {
    for (let k = 0; k < n; k++) {
      const ball = kit.ball(0.0085, em, 16), halo = kit.ring(0.0145, 0.0022, haloMat, 28); halo.castShadow = false; halo.visible = false; // a ring round a valence electron
      ball.add(halo);
      shells[s]!.g.add(ball);
      electrons.push({ ball, halo, shell: s, k });
    }
  });

  // the words
  const name = kit.label('Sodium  2, 8, 1', { height: 0.019 }); name.position.set(0, Y + 0.128, 0);
  const pLabel = kit.label('11 protons', { height: 0.0115, color: 'red' }), nLabel = kit.label('12 neutrons', { height: 0.0115, color: 'dark' });
  pLabel.position.set(0, Y + 0.083, 0); nLabel.position.set(0, Y + 0.06, 0);
  const shellLabels = SHELL_R.map((r, s) => { const l = kit.label('K shell', { height: 0.011 }); l.position.set((s === 1 ? 1 : -1) * r, Y + 0.03 + (s === 0 ? 0.012 : 0), 0.012); return l; });
  const valLabel = kit.label('1 valence electron', { height: 0.0125, bg: 'yellow' }); valLabel.position.set(0, Y - 0.085, 0.06);
  const scaleLabel = kit.label('not to scale', { height: 0.0125 }); scaleLabel.position.set(0, Y - 0.075, 0.05);
  root.add(name, pLabel, nLabel, ...shellLabels, valLabel, scaleLabel);

  let shownZ = 0, shownStep = -1, fillT = 0, shrink = 0;
  const setElement = (z: number) => {
    shownZ = z;
    const n = NEUTRONS[z]!, a = z + n, at = packs[z]!;
    // spread the protons evenly through the list of places, so the two colours are mixed
    let pi = 0, ni = 0;
    for (let i = 0; i < a; i++) {
      const isP = Math.floor(((i + 1) * z) / a) > Math.floor((i * z) / a);
      const b = isP ? protons[pi++]! : neutrons[ni++]!;
      b.position.set(at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!); b.visible = true;
    }
    for (; pi < MAX_Z; pi++) protons[pi]!.visible = false;
    for (; ni < MAX_N; ni++) neutrons[ni]!.visible = false;
    const arr = [0, 1, 2].map((s) => inShell(z, s)).filter((c) => c > 0).join(', ');
    write(name, `${NAMES[z]}  ${arr}`);
    write(pLabel, z === 1 ? '1 proton' : `${z} protons`);
    write(nLabel, n === 0 ? 'no neutrons' : n === 1 ? '1 neutron' : `${n} neutrons`);
    const v = inShell(z, outer(z));
    write(valLabel, v === 1 ? '1 valence electron' : `${v} valence electrons`);
  };
  const setWords = (step: number) => {
    shownStep = step;
    const fill = step === 2;
    write(shellLabels[0]!, fill ? 'holds 2' : 'K shell'); write(shellLabels[1]!, fill ? 'holds 8' : 'L shell'); write(shellLabels[2]!, fill ? 'the next shell' : 'M shell');
  };

  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const z = exporting ? MAX_Z : clamp(Math.round(values.z ?? MAX_Z), 1, MAX_Z), s = exporting ? 0 : step;
      if (z !== shownZ) { setElement(z); fillT = 0; }
      if (s !== shownStep) { setWords(s); fillT = 0; }
      fillT += dt;
      // in the "how shells fill" step the electrons come in one at a time, from the inside, again and again
      const each = 0.55, round = z * each + 3.2, ft = fillT % round;
      const out = outer(z);
      let i = 0;
      for (const e of electrons) {
        const count = inShell(z, e.shell), on = e.k < count;
        e.ball.visible = on;
        if (on) {
          const a = (e.k / count + t / TURN[e.shell]!) * TAU, r = SHELL_R[e.shell]!;
          e.ball.position.set(Math.cos(a) * r, 0, -Math.sin(a) * r); // anticlockwise, seen from above
          const pop = s === 2 ? smooth(0, 0.3, ft - i * each) : 1;
          e.ball.visible = pop > 0.001;
          const beat = s === 3 && e.shell === out ? 1 + 0.16 * Math.sin(t * 5) : 1;
          e.ball.scale.setScalar(Math.max(0.001, pop) * beat);
          e.halo.visible = s === 3 && e.shell === out;
          i++;
        }
      }
      for (let k = 0; k < shells.length; k++) {
        const sh = shells[k]!;
        sh.g.visible = k <= out;
        sh.hot.visible = s === 3 && k === out;
        shellLabels[k]!.visible = (s === 1 || s === 2) && k <= out;
      }
      // the nucleus turns slowly so that its packing shows; in the last step it shrinks towards its true size
      shrink = exporting ? 0 : clamp(shrink + (s === 4 ? dt : -dt) / 1.2);
      const k = 1 - 0.72 * smooth(0, 1, shrink);
      nucleus.scale.setScalar(k);
      nucleus.rotation.set(0.3, (t / 16) * TAU, 0);
      name.visible = true;
      pLabel.visible = nLabel.visible = s === 0;
      valLabel.visible = s === 3;
      scaleLabel.visible = s === 4;
    },
  };
}
