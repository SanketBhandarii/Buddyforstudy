// A volcano cut in half, with the cut face to the reader: the magma chamber under the ground, the vent (a pipe) up
// the middle, the cone made of layers of old lava and ash, the crater on top. Magma churns in the chamber, blobs
// rise up the vent, lava runs down the outside, bombs fly and ash puffs out of the top. The last step builds the cone
// again, one layer after another.
// The kit has no half cylinder and no flat four-sided face, so those are made here.
import { CylinderGeometry, Matrix4, Mesh, PlaneGeometry, Shape, ShapeGeometry, type BufferGeometry, type Group, type Material } from 'three';
import { TAU, clamp, lerp, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;
const CZ = 0.05;                // the cut face stands at this z, so that the half model sits in the middle of the mat
const GR = 0.19, G = 0.085;     // the block of ground: its radius and its height
const CRATER = 0.022;           // the radius of the cone's flat top
const N = 6;                    // the layers of the cone
const H = Array.from({ length: N }, (_, k) => 0.07 + k * 0.016);          // how high the cone is with k + 1 layers
const SLOPE = (0.14 - CRATER) / H[N - 1]!;
const RAD = H.map((h) => CRATER + SLOPE * h);                              // the radius of its foot
const TOP = G + H[N - 1]!;
const ROOT = 0.058;             // the vent starts here, at the top of the chamber
const BUILD = 15, EACH = 1.9;   // the last step: seconds for one whole building of the cone, seconds from layer to layer
const PUFFS = 7, PUFF = 4;      // the clouds of ash, and the seconds one of them lives

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.215));
  const own: BufferGeometry[] = [];
  const mesh = (g: BufferGeometry, m: Material, shadow = true) => { own.push(g); const x = new Mesh(g, m); x.castShadow = shadow; return x; };
  /** the back half of a cylinder or of a cone with a flat top; its cut side is open */
  const half = (top: number, bottom: number, h: number, m: Material) => mesh(new CylinderGeometry(top, bottom, h, 48, 1, false, Math.PI / 2, Math.PI), m);
  const cut = kit.group(); cut.position.z = CZ; root.add(cut); // everything is built round the cut face

  // the ground: layers of rock, with grass on top
  const strata: [number, number, string][] = [[0.004, 0.03, '#5f616d'], [0.03, 0.06, '#86705c'], [0.06, 0.081, '#a78867'], [0.081, G, '#3fa66b']];
  for (const [y0, y1, color] of strata) {
    const m = kit.mat(color, { rough: 0.95 }), block = half(GR, GR, y1 - y0, m), face = mesh(new PlaneGeometry(GR * 2, y1 - y0), m, false);
    block.position.y = face.position.y = (y0 + y1) / 2;
    cut.add(block, face);
  }
  for (const [x, z, s] of [[0.98, -0.2, 1], [0.84, -0.54, 0.85], [-0.8, -0.6, 0.9], [-0.3, -0.95, 1], [0.32, -0.95, 0.8]] as const) {
    const trunk = kit.cyl(0.003 * s, 0.016 * s, kit.mat('brown')); trunk.position.set(x * 0.166, G + 0.008 * s, z * 0.166);
    const crown = kit.ball(0.012 * s, kit.mat('#2a7d4f', { rough: 0.9 }), 12); crown.position.set(x * 0.166, G + 0.024 * s, z * 0.166);
    cut.add(trunk, crown);
  }

  // the cone: each layer is a coat over the one before (ash, then lava, then ash ...); on the cut face the coats show as bands
  const ash = kit.mat('#a99d8f', { rough: 1 }), lavaRock = kit.mat('#7b4a3d', { rough: 0.95 });
  const layers: Group[] = [];
  for (let k = 0; k < N; k++) {
    const m = k % 2 ? lavaRock : ash, h = H[k]!, r = RAD[k]!;
    const body = half(CRATER, r, h, m); body.position.y = h / 2;
    const sh = new Shape(); sh.moveTo(-r, 0); sh.lineTo(r, 0); sh.lineTo(CRATER, h); sh.lineTo(-CRATER, h); sh.closePath();
    const face = mesh(new ShapeGeometry(sh), m, false); face.position.z = 0.0004 * (N - k); // an older layer lies in front of a newer one
    const layer = kit.group(body, face); layer.position.y = G;
    cut.add(layer); layers.push(layer);
  }

  // the magma: a chamber under the ground, and the vent up to the crater. They stand out of the cut face a little.
  const hot = kit.mat('#e2571e', { glow: 0.6, rough: 0.8 }), hotter = kit.mat('#f6a623', { glow: 0.85, rough: 0.8 }), bright = kit.mat('yellow', { glow: 0.95, rough: 0.8 });
  const chamber = kit.group();
  const outerBlob = kit.ball(1, hot, 32); outerBlob.scale.set(0.088, 0.027, 0.014); outerBlob.castShadow = false;
  const innerBlob = kit.ball(1, hotter, 24); innerBlob.scale.set(0.062, 0.016, 0.0165); innerBlob.castShadow = false;
  chamber.add(outerBlob, innerBlob); chamber.position.y = 0.035; cut.add(chamber);
  const churn = kit.flow(Array.from({ length: 16 }, (_, i) => kit.v(Math.cos((i / 16) * TAU) * 0.056, 0.035 + Math.sin((i / 16) * TAU) * 0.011, 0.0165)), 9, 0.0052, bright, true);
  cut.add(churn.mesh);
  const pipe = kit.cyl(0.0085, 1, hot, 20); pipe.castShadow = false; cut.add(pipe);
  const rise = kit.flow([kit.v(0, 0.046, 0.007), kit.v(0, (0.046 + TOP) / 2, 0.007), kit.v(0, TOP, 0.007)], 7, 0.0068, bright, false);
  cut.add(rise.mesh);
  const pool = half(CRATER * 0.84, CRATER * 0.84, 0.004, hotter); pool.castShadow = false; cut.add(pool);

  // the eruption: lava down the outside (one stream at the left edge of the cut, one round the back), bombs, ash
  const onSlope = (dx: number, dz: number, out: number) => {
    const d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d, pts = [];
    for (let i = 0; i <= 8; i++) { const y = lerp(TOP, G, i / 8), r = CRATER + SLOPE * (TOP - y) + 0.0025; pts.push(kit.v(ux * r, y + 0.002, uz * r)); }
    pts.push(kit.v(ux * out, G + 0.004, uz * out));
    return pts;
  };
  const streams = [onSlope(-1, -0.1, 0.168), onSlope(0.5, -0.87, 0.16)].map((pts) => {
    const bed = kit.tube(pts, 0.005, hot, false, 60); bed.castShadow = false;
    const run = kit.flow(pts, 9, 0.0058, hotter, false);
    cut.add(bed, run.mesh);
    return { bed, run };
  });
  const bombs = [
    [kit.v(0, TOP, -0.004), kit.v(-0.03, TOP + 0.05, -0.02), kit.v(-0.07, G + 0.085, -0.04)],
    [kit.v(0, TOP, -0.006), kit.v(0.028, TOP + 0.06, -0.03), kit.v(0.058, G + 0.082, -0.056)],
  ].map((pts) => kit.flow(pts, 4, 0.0042, bright, false));
  for (const b of bombs) cut.add(b.mesh);
  const puffs = Array.from({ length: PUFFS }, (_, i) => { const p = kit.ball(0.015, kit.mat(i % 2 ? '#8b8d95' : '#a9abb2', { rough: 1 }), 14); cut.add(p); return p; });

  // the names
  const names: Label[] = [], leads: Mesh[] = [];
  const name = (text: string, at: [number, number, number], to?: [number, number, number]) => {
    const l = kit.label(text, { height: 0.0125 }); l.position.set(...at); cut.add(l); names.push(l);
    const lead = to ? kit.rod(kit.v(at[0], at[1], at[2] - 0.004), kit.v(...to), 0.0009, kit.mat('ink')) : kit.ball(0.0001, kit.mat('ink'), 4);
    lead.castShadow = false; cut.add(lead); leads.push(lead);
  };
  name('Magma chamber', [0.135, 0.04, 0.035], [0.08, 0.037, 0.012]);
  name('Vent', [-0.05, G + 0.03, 0.03], [-0.008, G + 0.03, 0.01]);
  name('Crater', [-0.07, TOP + 0.035, 0.01], [-0.014, TOP + 0.004, 0.002]);
  name('Lava', [-0.165, G + 0.095, 0.0], [-0.098, G + 0.062, -0.006]);
  name('Ash and gas', [0.12, TOP + 0.09, 0]);
  name('Layers of lava\nand ash', [0.15, G + 0.075, 0.03], [0.07, G + 0.05, 0.004]);
  // which names each step shows
  const SHOWN: number[][] = [[0, 1, 2, 3, 4, 5], [0], [1], [2, 3, 4], [5]];

  const mx = new Matrix4();
  let was = -1, clock = 0;
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step;
      // how much of the cone stands: all of it, or (last step) as many layers as have been laid by now
      let h = H[N - 1]!;
      if (s === 4) {
        if (was !== 4) clock = 0;
        clock += dt;
        const c = clock % BUILD;
        h = H[0]!;
        for (let k = 1; k < N; k++) {
          const g = smooth(0, 1, clamp((c - 0.8 - (k - 1) * EACH) / 1.2)), from = (H[k - 1]! - 0.002) / H[k]!;
          layers[k]!.visible = g > 0;
          layers[k]!.scale.setScalar(lerp(from, 1, g));
          if (g > 0) h = H[k]! * lerp(from, 1, g);
        }
      } else for (let k = 1; k < N; k++) { layers[k]!.visible = true; layers[k]!.scale.setScalar(1); }
      was = s;
      const top = G + h, full = h > H[N - 1]! - 1e-4;

      // magma: it churns in the chamber and rises up the vent
      churn.set(t / 6);
      chamber.scale.setScalar(s === 1 ? 1 + 0.05 * Math.sin((t * TAU) / 2) : 1);
      pipe.scale.y = top - ROOT; pipe.position.y = (top + ROOT) / 2;
      pool.position.y = top + 0.0015; pool.visible = s !== 1;
      rise.mesh.visible = s !== 1;
      rise.set(t / 3);
      if (!full) for (let i = 0; i < rise.mesh.count; i++) { // (while the cone is low, a blob that would be above its top is not shown)
        rise.mesh.getMatrixAt(i, mx);
        if (mx.elements[13]! > top - 0.004) { mx.makeScale(0, 0, 0); rise.mesh.setMatrixAt(i, mx); }
      }

      // the eruption
      const erupt = s === 0 || s === 3 || s === 4;
      for (const st of streams) { st.bed.visible = st.run.mesh.visible = erupt && full; st.run.set(t / 4); }
      for (let i = 0; i < bombs.length; i++) { bombs[i]!.mesh.visible = erupt && full; bombs[i]!.set(t / 1.5 + i * 0.4); }
      for (let i = 0; i < PUFFS; i++) {
        const p = puffs[i]!, k = (t / PUFF + i / PUFFS) % 1;
        p.visible = erupt;
        p.position.set(0.05 * k * k + Math.sin(i * 2.1) * 0.014 * k, top + 0.012 + k * 0.1, -0.006 + Math.cos(i * 1.7) * 0.012 * k);
        p.scale.setScalar(Math.max(0.001, (0.5 + 1.25 * k) * smooth(0, 0.06, k) * (1 - smooth(0.82, 1, k))));
      }

      const shown = SHOWN[s]!;
      for (let i = 0; i < names.length; i++) names[i]!.visible = leads[i]!.visible = shown.includes(i);
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
