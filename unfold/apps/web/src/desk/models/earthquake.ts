// A block of the ground cut open, with the cut face to the reader. A fault (a slanted crack) divides the rock: the
// block on the right jumps up along it and the one on the left down (the layers no longer meet), and that slip, at the focus deep down, sends out
// three waves. On the cut face a wave is a growing arc of beads; where it meets the ground it shows as a growing half
// ring round the epicentre. Three houses in a row shake as each wave passes, the nearest one most, and a seismograph
// (frame and turning drum shake, the heavy bob with the pen stays still) has the record of the shaking on its drum.
// Between two earthquakes the blocks come slowly back so that the motion can repeat; nothing is to scale.
// The kit has no slanted block and no half ring, so the rock on the two sides of the fault and the rings are made here.
import { ExtrudeGeometry, Matrix4, Mesh, Shape, TorusGeometry, type BufferGeometry, type Group, type Material } from 'three';
import { TAU, clamp, lerp, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 6;                 // seconds from one earthquake to the next
const W = 0.38, D = 0.17, G = 0.125; // the block: how wide, how deep (front to back), how high
const CZ = 0.07;                // the cut face stands at this z
const FY = 0.048, DEPTH = G - FY; // the focus: its height, and how deep it is under the ground
const LEAN = 0.75;              // the fault leans: it runs through the focus
const faultX = (y: number) => (y - FY) * LEAN;
const SLIP = 0.008;             // how far the two blocks slip past each other
const V = 0.075;                // how fast a wave travels (metres of the model in a second)
const EMIT = [0.1, 0.6, 1.1];   // when the three waves leave the focus
const REACH = 0.168;            // a ring on the ground is shown as far as this from the epicentre
const HOUSES: [number, number][] = [[-0.042, -0.04], [-0.1, -0.062], [-0.158, -0.042]]; // where they stand: x, and z behind the cut edge
const SX = 0.122, SZ = -0.07;   // the seismograph
const FROM = (-35 * Math.PI) / 180, TO = (215 * Math.PI) / 180; // the part of a wave front that is drawn on the cut face

/** how much the ground shakes (-1 to 1) at a place on the surface, `rho` from the epicentre, `tau` seconds into the loop */
function shake(rho: number, tau: number) {
  const r = Math.hypot(rho, DEPTH), amp = Math.pow(DEPTH / r, 1.6);
  let s = 0;
  for (let k = 0; k < EMIT.length; k++) {
    const age = tau - EMIT[k]! - r / V;
    if (age > 0 && age < 0.9) s += Math.sin(age * 34) * smooth(0, 0.08, age) * (1 - age / 0.9);
  }
  return s * amp;
}
const SEISMO = Math.hypot(SX, SZ);

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.226));
  const own: BufferGeometry[] = [];
  const mesh = (g: BufferGeometry, m: Material, shadow = true) => { own.push(g); const x = new Mesh(g, m); x.castShadow = shadow; return x; };

  // the rock on the two sides of the fault: layers that met before the slip
  const west = kit.group(), east = kit.group(); root.add(west, east);
  const floor = kit.box(W - 0.002, 0.009, D - 0.002, kit.mat('#3c3d45', { rough: 1 })); floor.position.set(0, 0.0085, CZ - D / 2); root.add(floor); // (it shows under a block that has gone up)
  const strata: [number, number, string][] = [[0.008, 0.034, '#5f616d'], [0.034, 0.064, '#86705c'], [0.064, 0.094, '#a78867'], [0.094, 0.116, '#cdb083'], [0.116, G, '#3fa66b']];
  for (const [y0, y1, color] of strata) {
    const m = kit.mat(color, { rough: 0.95 });
    for (const side of [-1, 1]) {
      const sh = new Shape();
      sh.moveTo(faultX(y0), y0); sh.lineTo((side * W) / 2, y0); sh.lineTo((side * W) / 2, y1); sh.lineTo(faultX(y1), y1); sh.closePath();
      const slab = mesh(new ExtrudeGeometry(sh, { depth: D, bevelEnabled: false }), m);
      slab.position.z = CZ - D;
      (side < 0 ? west : east).add(slab);
    }
  }
  const dark = kit.mat('ink', { rough: 1 });
  const crack = kit.rod(kit.v(faultX(0.008), 0.008, CZ + 0.0012), kit.v(faultX(G + 0.004), G + 0.004, CZ + 0.0012), 0.0017, dark); crack.castShadow = false;
  const crackTop = kit.rod(kit.v(faultX(G), G + 0.0012, CZ), kit.v(faultX(G), G + 0.0012, CZ - D), 0.0017, dark); crackTop.castShadow = false;
  root.add(crack, crackTop);
  // which way each side is pushed: two arrows along the fault
  const along = (y: number, dx: number) => kit.v(faultX(y) + dx, y, CZ + 0.007);
  const pushA = kit.arrow(along(0.104, -0.028), along(0.064, -0.028), 'white', 0.003), pushB = kit.arrow(along(0.022, 0.03), along(0.062, 0.03), 'white', 0.003);
  for (const a of [pushA, pushB]) a.traverse((o) => { o.castShadow = false; });
  root.add(pushA, pushB);

  // the focus, the epicentre straight above it, and the line between them
  const hot = kit.mat('red', { glow: 0.85, rough: 0.8 });
  const focus = kit.ball(0.009, hot, 20); focus.position.set(0, FY, CZ + 0.004); focus.castShadow = false;
  const flash = kit.ball(0.014, kit.mat('orange', { opacity: 0.45, glow: 0.8 }), 18); flash.position.copy(focus.position); flash.castShadow = false;
  root.add(focus, flash);
  for (let i = 0; i < 4; i++) {
    const y0 = lerp(FY + 0.016, G - 0.004, i / 4), dash = kit.rod(kit.v(0, y0, CZ + 0.002), kit.v(0, y0 + (G - FY - 0.02) / 4 - 0.006, CZ + 0.002), 0.0012, kit.mat('white'));
    dash.castShadow = false; root.add(dash);
  }
  const spot = kit.cyl(0.009, 0.003, kit.mat('red', { rough: 0.6 }), 24); spot.position.set(0, G + 0.0015, CZ - 0.009);
  const pin = kit.cone(0.006, 0.018, kit.mat('red', { rough: 0.6 }), 16); pin.rotation.x = Math.PI; pin.position.set(0, G + 0.013, CZ - 0.009);
  root.add(spot, pin);

  // the waves: on the cut face arcs of beads that grow from the focus, on the ground half rings round the epicentre
  const bright = kit.mat('yellow', { glow: 0.9, rough: 0.8 });
  const fronts = EMIT.map(() => { const f = kit.flow([kit.v(0, FY, CZ), kit.v(0.01, FY, CZ)], 40, 0.0036, bright, false); root.add(f.mesh); return f.mesh; });
  const rings = EMIT.map(() => { const r = mesh(new TorusGeometry(1, 0.011, 6, 64, Math.PI), bright, false); r.rotation.x = -Math.PI / 2; r.position.set(0, G + 0.0055, CZ); root.add(r); return r; });

  // three houses in a row, further and further from the epicentre
  const wall = kit.mat('paper', { rough: 0.9 }), roof = kit.mat('red', { rough: 0.8 }), door = kit.mat('brown');
  const houses: Group[] = HOUSES.map(([x, z]) => {
    const h = kit.group();
    const body = kit.box(0.03, 0.022, 0.026, wall); body.position.y = 0.011;
    const top = kit.cone(0.025, 0.016, roof, 4); top.rotation.y = Math.PI / 4; top.position.y = 0.03;
    const way = kit.box(0.007, 0.012, 0.002, door); way.position.set(0, 0.006, 0.0135);
    h.add(body, top, way); h.position.set(x, G, CZ + z);
    west.add(h);
    return h;
  });

  // the seismograph: a frame with a turning drum (they shake with the ground) and a heavy bob with a pen (it stays still)
  const seismo = kit.group(); seismo.position.set(SX, G, CZ + SZ); east.add(seismo);
  const frame = kit.group(), still = kit.group(); seismo.add(frame, still);
  const steel = kit.mat('metal', { rough: 0.4, metal: 0.5 }), wood = kit.mat('brown', { rough: 0.85 });
  const base = kit.box(0.094, 0.006, 0.058, wood); base.position.y = 0.003;
  const post = kit.cyl(0.003, 0.09, steel, 12); post.position.set(0.039, 0.051, -0.02);
  const arm = kit.rod(kit.v(0.039, 0.094, -0.02), kit.v(-0.004, 0.094, 0), 0.0026, steel);
  frame.add(base, post, arm);
  for (const s of [-1, 1]) { const rest = kit.box(0.004, 0.03, 0.012, wood); rest.position.set(-0.004 + s * 0.031, 0.021, 0); frame.add(rest); }
  const DRUM = 0.0165, DY = 0.034;
  const drum = kit.group(); drum.position.set(-0.004, DY, 0); frame.add(drum);
  const paper = kit.cyl(DRUM, 0.054, kit.mat('white', { rough: 0.9 }), 28); paper.rotation.z = Math.PI / 2; drum.add(paper);
  // the record on the drum: what the pen wrote in one turn (the drum turns once from one earthquake to the next)
  const record = kit.tube(Array.from({ length: 180 }, (_, i) => {
    const a = (i / 180) * TAU, tau = (((-a / TAU) % 1) + 1) % 1 * LOOP;
    return kit.v(-0.013 * shake(SEISMO, tau), Math.cos(a) * (DRUM + 0.0004), Math.sin(a) * (DRUM + 0.0004));
  }), 0.001, kit.mat('blue', { rough: 0.6 }), true, 540);
  record.castShadow = false; drum.add(record);
  const thread = kit.rod(kit.v(-0.004, 0.094, 0), kit.v(-0.004, 0.072, 0), 0.0011, kit.mat('ink'));
  const bob = kit.ball(0.0115, kit.mat('dark', { rough: 0.35, metal: 0.6 }), 20); bob.position.set(-0.004, DY + DRUM + 0.0205, 0);
  const pen = kit.cone(0.0032, 0.012, kit.mat('blue', { rough: 0.5 }), 12); pen.rotation.x = Math.PI; pen.position.set(-0.004, DY + DRUM + 0.006, 0);
  still.add(thread, bob, pen);

  // the names
  const names: Label[] = [], leads: Mesh[] = [];
  const name = (text: string, at: [number, number, number], to?: [number, number, number], bg?: string) => {
    const l = kit.label(text, { height: 0.0125, bg: bg ?? 'paper' }); l.position.set(...at); root.add(l); names.push(l);
    const lead = to ? kit.rod(kit.v(at[0], at[1], at[2] - 0.004), kit.v(...to), 0.0009, dark) : kit.ball(0.0001, dark, 4);
    lead.castShadow = false; root.add(lead); leads.push(lead);
  };
  name('Fault', [0.105, 0.05, CZ + 0.03], [faultX(0.085) + 0.004, 0.085, CZ + 0.004]);                 // 0
  name('Focus', [-0.07, 0.03, CZ + 0.03], [-0.012, FY - 0.003, CZ + 0.008]);                            // 1
  name('Epicentre', [0.03, G + 0.07, CZ + 0.004], [0.003, G + 0.024, CZ - 0.008]);                          // 2
  name('Seismic waves', [-0.135, 0.075, CZ + 0.035]);                                                   // 3
  name('Shakes most', [HOUSES[0]![0], G + 0.075, CZ + HOUSES[0]![1]], undefined, '#fff3c4');            // 4
  name('Shakes least', [HOUSES[2]![0], G + 0.075, CZ + HOUSES[2]![1]], undefined, '#fff3c4');           // 5
  name('Seismograph', [SX, G + 0.135, CZ + SZ]);                                                        // 6
  name('Heavy bob', [SX - 0.075, G + 0.095, CZ + SZ + 0.03], [SX - 0.016, G + 0.071, CZ + SZ + 0.004]); // 7
  name('Turning drum', [SX + 0.02, G + 0.03, CZ + 0.035], [SX + 0.006, G + 0.034, CZ + SZ + 0.02]);     // 8
  const SHOWN: number[][] = [[0], [1, 2], [3], [4, 5], [6, 7, 8]], EXPORT = [0, 1, 2];

  const mx = new Matrix4();
  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step, tau = ((t % LOOP) + LOOP) % LOOP;

      // the slip: the right block jumps up along the fault and the left one down; they come slowly back before the next earthquake
      const slip = (SLIP / 2) * (smooth(0.05, 0.3, tau) - smooth(3.9, 5.9, tau));
      east.position.set(slip * 0.6, slip * 0.8, 0); west.position.set(-slip * 0.6, -slip * 0.8, 0);
      const jolt = Math.exp(-tau * 1.6);
      flash.scale.setScalar(1 + 1.5 * jolt + 0.12 * Math.sin(tau * TAU));
      focus.scale.setScalar(1 + 0.35 * jolt);

      // the three waves
      for (let k = 0; k < EMIT.length; k++) {
        const age = tau - EMIT[k]!, r = V * age, front = fronts[k]!, ring = rings[k]!, n = front.count;
        const size = age > 0 ? clamp(1.3 - r * 4.2, 0.45, 1.3) : 0;
        for (let i = 0; i < n; i++) {
          const a = lerp(FROM, TO, i / (n - 1)), x = r * Math.cos(a), y = FY + r * Math.sin(a);
          const inside = size > 0 && Math.abs(x) < W / 2 - 0.004 && y > 0.012 && y < G - 0.004;
          const q = inside ? size : 0;
          mx.makeScale(q, q, q);
          if (inside) mx.setPosition(x, y, CZ + 0.004); else mx.setPosition(0, FY, CZ); // (a bead that is not shown waits at the focus)
          front.setMatrixAt(i, mx);
        }
        front.instanceMatrix.needsUpdate = true;
        const rho = r > DEPTH ? Math.sqrt(r * r - DEPTH * DEPTH) : 0;
        ring.visible = rho > 0.004 && rho < REACH;
        const wide = ring.visible ? rho : 0.004;
        ring.scale.set(wide, wide, 0.34 * (1 - 0.55 * (wide / REACH)));
      }

      // the houses and the seismograph shake as the waves pass
      for (let i = 0; i < houses.length; i++) {
        const h = houses[i]!, p = HOUSES[i]!, q = shake(Math.hypot(p[0], p[1]), tau);
        h.rotation.z = 0.34 * q; h.position.x = p[0] + 0.004 * q; h.position.y = G + 0.004 * Math.abs(q);
      }
      frame.position.x = 0.013 * shake(SEISMO, tau);
      drum.rotation.x = (tau / LOOP) * TAU;

      pushA.visible = pushB.visible = s === 0;
      const shown = exporting ? EXPORT : SHOWN[s]!;
      for (let i = 0; i < names.length; i++) names[i]!.visible = leads[i]!.visible = shown.includes(i);
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
