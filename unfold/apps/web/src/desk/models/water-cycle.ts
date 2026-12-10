// The water cycle on a small landscape: vapour rises from the sea, gathers in a cloud, falls as rain on the hill and
// runs down the river to the sea. The whole loop always moves; a step points at one part of it.
import { CatmullRomCurve3, Vector3, type Object3D } from 'three';
import { TAU, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const SEA = 0.018;                       // the height of the sea's surface above the desk
// the land is made of low domes: [x, z, radius, height, the height of its base]
const LOW: [number, number, number, number, number][] = [[0.06, -0.015, 0.12, 0.036, 0.012], [-0.03, -0.1, 0.07, 0.024, 0.012]];
const HILL: [number, number, number, number, number] = [0.085, -0.05, 0.08, 0.115, 0.03];
const HILL2: [number, number, number, number, number] = [0.0, -0.09, 0.05, 0.055, 0.028];
const CLOUD = [0.075, 0.24, -0.045] as const;
const SUN = [-0.13, 0.275, -0.05] as const;

/** how high the ground is at a place */
function ground(x: number, z: number): number {
  let y = SEA;
  for (const [cx, cz, r, h, base] of [...LOW, HILL, HILL2]) {
    const k = 1 - ((x - cx) ** 2 + (z - cz) ** 2) / (r * r);
    if (k > 0) y = Math.max(y, base + h * Math.sqrt(k));
  }
  return y;
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.2));

  // the sea, and the land in it
  const sea = kit.cyl(0.19, SEA - 0.004, kit.mat('blue', { rough: 0.3, opacity: 0.9 }), 64); sea.position.y = 0.004 + (SEA - 0.004) / 2; sea.castShadow = false;
  root.add(sea);
  const mound = ([x, z, r, h, base]: [number, number, number, number, number], color: string, grow = 1, flat = 1) => {
    const d = kit.dome(r * grow, kit.mat(color, { rough: 0.95 }), 40); d.scale.y = (h * flat) / (r * grow); d.position.set(x, base, z); root.add(d); return d;
  };
  for (const l of LOW) { mound(l, 'sand', 1.07, 0.62); mound(l, 'green'); }
  mound(HILL, '#8a7256'); mound(HILL2, '#2f8f5a');
  const snow = kit.dome(0.034, kit.mat('white', { rough: 0.6 }), 24); snow.scale.y = 1.25; snow.position.set(HILL[0], HILL[4] + HILL[3] + 0.004 - 0.034 * 1.25, HILL[1]); root.add(snow);
  for (const [x, z, s] of [[0.125, 0.045, 1], [0.148, 0.012, 0.8], [0.1, 0.07, 0.85], [-0.05, -0.085, 0.8]] as const) {
    const y = ground(x, z) - 0.002;
    const trunk = kit.cyl(0.0035 * s, 0.02 * s, kit.mat('brown')); trunk.position.set(x, y + 0.01 * s, z);
    const crown = kit.ball(0.015 * s, kit.mat('#2a7d4f', { rough: 0.9 }), 14); crown.position.set(x, y + 0.03 * s, z);
    root.add(trunk, crown);
  }

  // the river: down the hill, across the low land, into the sea
  const way = new CatmullRomCurve3(([[0.072, -0.02], [0.06, 0.005], [0.06, 0.03], [0.04, 0.045], [0.045, 0.068], [0.02, 0.078], [0.0, 0.092], [-0.02, 0.106]] as [number, number][]).map(([x, z]) => new Vector3(x, 0, z))).getPoints(44);
  const bed = way.map((p, i) => new Vector3(p.x, i > 41 ? SEA - 0.004 : ground(p.x, p.z) + 0.0005, p.z));
  root.add(kit.tube(bed, 0.0055, kit.mat('blue', { rough: 0.3 }), false, 132));
  const river = kit.flow(bed.map((p) => p.clone().setY(p.y + 0.0045)), 12, 0.0042, kit.mat('glass', { rough: 0.3 }), false);
  root.add(river.mesh);

  // the Sun, with two rays down to the sea
  const sun = kit.ball(0.03, kit.mat('yellow', { glow: 0.9, rough: 1 }), 28); sun.position.set(...SUN); sun.castShadow = false;
  const halo = kit.ball(0.039, kit.mat('orange', { opacity: 0.22, glow: 0.6 }), 20); halo.position.set(...SUN); halo.castShadow = false;
  root.add(sun, halo);
  for (const [dx, dz] of [[0.028, 0.03], [0.058, 0.0]] as const) {
    const ray = kit.arrow(kit.v(SUN[0] + dx * 0.9, SUN[1] - 0.045, SUN[2] + dz * 0.9), kit.v(SUN[0] + dx * 2.1, SUN[1] - 0.105, SUN[2] + dz * 2.1), 'yellow', 0.0026, { glow: 0.9 });
    ray.traverse((o) => { o.castShadow = false; });
    root.add(ray);
  }

  // the cloud
  const cloud = kit.group(); cloud.position.set(...CLOUD);
  const puff = kit.mat('#eef3f8', { rough: 1 }), under = kit.mat('#c7d3e0', { rough: 1 });
  for (const [x, y, z, r, m] of [[0, 0.008, 0, 0.036, puff], [-0.04, 0, 0.004, 0.027, puff], [0.04, 0.002, -0.004, 0.029, puff], [0.012, 0.004, 0.026, 0.026, puff], [-0.012, 0.004, -0.026, 0.026, puff], [0, -0.012, 0, 0.03, under], [-0.028, -0.01, 0.01, 0.022, under], [0.03, -0.01, 0.006, 0.023, under]] as const) {
    const b = kit.ball(r, m, 18); b.position.set(x, y, z); if (m === under) b.scale.y = 0.6; cloud.add(b);
  }
  root.add(cloud);

  // water vapour: from the sea (and a little from the plants) up to the cloud
  const vapour = kit.mat('sky', { rough: 0.5, opacity: 0.9 });
  const rising = ([[-0.11, 0.03], [-0.085, -0.055], [-0.095, 0.1]] as [number, number][]).map(([x, z], i) =>
    kit.flow([kit.v(x, SEA, z), kit.v(x - 0.012, 0.09, z * 0.85), kit.v(x + 0.02, 0.17, z * 0.55 - 0.01), kit.v(-0.02, 0.222 + i * 0.006, -0.03), kit.v(CLOUD[0] - 0.03, CLOUD[1], CLOUD[2])], 8, 0.0048, vapour, false));
  const breath = kit.flow([kit.v(0.125, 0.07, 0.045), kit.v(0.14, 0.13, 0.03), kit.v(0.12, 0.19, -0.005), kit.v(CLOUD[0] + 0.02, CLOUD[1] - 0.005, CLOUD[2] + 0.005)], 5, 0.004, vapour, false);
  // rain: from the cloud down to the hill
  const drop = kit.mat('blue', { rough: 0.3 });
  const rain = ([[0.05, -0.035], [0.088, -0.018], [0.112, -0.07], [0.07, -0.082], [0.128, -0.035], [0.03, -0.062]] as [number, number][]).map(([x, z]) =>
    kit.flow([kit.v(x + 0.004, CLOUD[1] - 0.012, z), kit.v(x, ground(x, z) - 0.003, z)], 4, 0.0042, drop, false));
  for (const f of [...rising, breath, ...rain]) root.add(f.mesh);

  // the four parts of the loop: a name and an arrow each
  const part = (name: string, at: [number, number, number], from: [number, number, number], to: [number, number, number]) => {
    const label = kit.label(name, { height: 0.015 }); label.position.set(...at);
    const a = kit.v(...from), b = kit.v(...to);
    const arrow = kit.arrow(a, b, 'red', 0.0042); arrow.traverse((o) => { o.castShadow = false; });
    const mover = kit.group(arrow); // the arrow slides to and fro along its own length
    root.add(label, mover);
    return { label, mover, dir: b.clone().sub(a).normalize() };
  };
  const parts: { label: Label; mover: Object3D; dir: Vector3 }[] = [
    part('Evaporation', [-0.15, 0.158, 0.0], [-0.15, 0.045, 0.0], [-0.15, 0.128, 0.0]),
    part('Condensation', [CLOUD[0], CLOUD[1] + 0.062, CLOUD[2]], [-0.075, 0.235, -0.01], [-0.012, 0.25, -0.03]),
    part('Precipitation', [0.19, 0.098, 0.03], [0.176, 0.212, 0.01], [0.176, 0.126, 0.01]),
    part('Collection', [0.04, 0.05, 0.155], [0.07, 0.088, 0.055], [0.014, 0.056, 0.098]),
  ];

  return {
    root,
    update({ t, step, exporting }) {
      const all = exporting || step === 0;
      for (const f of rising) f.set(t / 6);
      breath.set(t / 6);
      for (let i = 0; i < rain.length; i++) rain[i]!.set(t / 1.5 + i * 0.37);
      river.set(t / 6);

      const beat = Math.sin((t * TAU) / 2);
      cloud.position.y = CLOUD[1] + 0.003 * Math.sin((t * TAU) / 6);
      cloud.scale.setScalar(!all && step === 2 ? 1.05 + 0.05 * beat : 1);
      const warm = !all && step === 1 ? 1.08 + 0.08 * beat : 1;
      sun.scale.setScalar(warm); halo.scale.setScalar(warm);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i]!, on = all || step === i + 1;
        p.label.visible = on; p.mover.visible = on;
        p.mover.position.copy(p.dir).multiplyScalar((all ? 0.004 : 0.009) * beat);
      }
    },
  };
}
