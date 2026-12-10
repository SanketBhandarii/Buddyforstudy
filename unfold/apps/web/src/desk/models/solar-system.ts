// The Sun and its eight planets. Each planet goes round at its own speed, the inner ones faster. Steps point at the
// rocky planets and at the giants, run a race from one start line, and shrink the planets to their true size beside
// this Sun. Sizes, distances and times are not to scale (a step says so).
// The kit has no flat ring with a hole, so the mat under the outer planets is made here.
import { Mesh, RingGeometry, type Group, type Object3D } from 'three';
import { TAU, seeded, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 36;
const Y = 0.075;           // the height of the paths above the desk
const SUN = 0.026;
const GATHER = 1.8, RACE = 11; // the race of the "longer year" step: seconds to come to the start line, seconds of one whole round

type Planet = {
  name: string; year: string;
  /** the radius of its path, and its own radius, in the model */
  orbit: number; r: number;
  /** how many times it goes round in one loop (a whole number, so the loop closes) */
  turns: number;
  /** its true radius as a share of the Sun's */
  real: number;
  /** how far its name stands above it */
  lift: number;
};
const PLANETS: Planet[] = [
  { name: 'Mercury', year: '88 days', orbit: 0.042, r: 0.0045, turns: 18, real: 0.0035, lift: 0.03 },
  { name: 'Venus', year: '225 days', orbit: 0.056, r: 0.007, turns: 14, real: 0.0087, lift: 0.014 },
  { name: 'Earth', year: '1 year', orbit: 0.079, r: 0.0075, turns: 11, real: 0.0092, lift: 0.031 },
  { name: 'Mars', year: '2 years', orbit: 0.1, r: 0.0055, turns: 8, real: 0.0049, lift: 0.014 },
  { name: 'Jupiter', year: '12 years', orbit: 0.136, r: 0.018, turns: 5, real: 0.1005, lift: 0.014 },
  { name: 'Saturn', year: '29 years', orbit: 0.177, r: 0.0145, turns: 3, real: 0.0837, lift: 0.018 },
  { name: 'Uranus', year: '84 years', orbit: 0.211, r: 0.011, turns: 2, real: 0.0365, lift: 0.013 },
  { name: 'Neptune', year: '165 years', orbit: 0.235, r: 0.0105, turns: 1, real: 0.0354, lift: 0.013 },
];
const TIMED = [0, 2, 4, 7]; // the planets whose year is written in the "longer year" step
const TIMES = PLANETS.map((p) => `${p.name}\n${p.year}`);

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.25, '#1f2747', 'ink'));
  const own: { dispose(): void }[] = [];

  // the Sun, on a thin post
  const sun = kit.ball(SUN, kit.mat('yellow', { glow: 0.9, rough: 1 }), 32); sun.position.y = Y; sun.castShadow = false;
  const halo = kit.ball(SUN * 1.25, kit.mat('orange', { opacity: 0.22, glow: 0.6 }), 24); halo.position.y = Y; halo.castShadow = false;
  const post = kit.cyl(0.0025, Y, kit.mat('grey')); post.position.y = Y / 2;
  root.add(sun, halo, post);

  // the planets: a place on the path, and inside it a body that can spin and shrink
  const body = (i: number): Object3D => {
    const r = PLANETS[i]!.r, g = kit.group();
    const ball = (color: string, rough = 0.8) => { g.add(kit.ball(r, kit.mat(color, { rough }), i > 3 ? 28 : 20)); };
    // a belt of cloud round a giant, between two latitudes (in radians)
    const belt = (from: number, to: number, color: string) => {
      const b = kit.cyl(r * Math.cos(from) * 1.03, r * (Math.sin(to) - Math.sin(from)), kit.mat(color, { rough: 0.9 }), 28, r * Math.cos(to) * 1.03);
      b.position.y = (r * (Math.sin(to) + Math.sin(from))) / 2; g.add(b);
    };
    if (i === 0) ball('#a9a39a', 0.95);
    else if (i === 1) ball('#e9c46a');
    else if (i === 2) {
      ball('blue', 0.55);
      const rnd = seeded(5), land = kit.mat('green', { rough: 0.9 });
      for (let k = 0; k < 6; k++) {
        const lat = (rnd() - 0.5) * 1.8, lon = rnd() * TAU, s = r * (0.32 + rnd() * 0.2), blob = kit.ball(s, land, 10);
        blob.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).multiplyScalar(r * 1.05 - s);
        g.add(blob);
      }
      for (const s of [1, -1]) { const ice = kit.ball(r * 0.36, kit.mat('white', { rough: 0.5 }), 10); ice.position.y = s * r * 0.76; ice.scale.y = 0.75; g.add(ice); }
    } else if (i === 3) {
      ball('#d0553a', 0.9);
      const ice = kit.ball(r * 0.34, kit.mat('white', { rough: 0.5 }), 10); ice.position.y = r * 0.78; ice.scale.y = 0.7; g.add(ice);
    } else if (i === 4) {
      ball('#e3b983');
      belt(0.2, 0.48, '#b97a4e'); belt(-0.48, -0.2, '#b97a4e'); belt(0.78, 1.0, '#c99566'); belt(-1.0, -0.78, '#c99566');
      const spot = kit.ball(r * 0.2, kit.mat('#c8432f', { rough: 0.9 }), 12);
      spot.position.set(Math.cos(-0.34) * r * 0.9, Math.sin(-0.34) * r * 0.9, 0); spot.scale.y = 0.65; g.add(spot);
    } else if (i === 5) {
      ball('#e8d49a');
      belt(0.25, 0.5, '#cdb277'); belt(-0.5, -0.25, '#cdb277');
      // the rings: two flat bands with a gap, tilted, and always tilted the same way
      const rings = kit.group();
      const a = kit.ring(r * 1.5, r * 0.2, kit.mat('#d9c48d', { rough: 0.9 }), 56); a.scale.z = 0.07;
      const b = kit.ring(r * 1.93, r * 0.13, kit.mat('#b7a273', { rough: 0.9 }), 56); b.scale.z = 0.07;
      rings.add(a, b); rings.rotation.z = 0.45; rings.rotation.x = 0.12;
      g.userData.still = rings; // (it does not spin with the planet: it is put beside the body below)
    } else if (i === 6) {
      ball('#9fdcdc', 0.7);
      const ring = kit.ring(r * 1.5, r * 0.07, kit.mat('white', { rough: 0.9 }), 40); ring.scale.z = 0.5;
      const rings = kit.group(ring); rings.rotation.z = 1.4; // Uranus lies on its side
      g.userData.still = rings;
    } else {
      ball('#3f66d8', 0.7);
      belt(0.3, 0.52, '#6f8fe8');
    }
    return g;
  };

  const places: Group[] = [], bodies: Object3D[] = [], names: Label[] = [];
  for (let i = 0; i < PLANETS.length; i++) {
    const p = PLANETS[i]!;
    const path = kit.ring(p.orbit, 0.0011, kit.mat('white', { opacity: 0.6 }), 96); path.position.y = Y; path.castShadow = false;
    const b = body(i), sized = kit.group(b), place = kit.group(sized);
    if (b.userData.still) sized.add(b.userData.still as Object3D);
    const name = kit.label(p.name, { height: 0.0115 }); name.position.y = p.r + p.lift; place.add(name);
    place.position.y = Y;
    root.add(path, place);
    places.push(place); bodies.push(b); names.push(name);
  }
  const sizeds = places.map((pl) => pl.children[0]!);

  // the Moon goes round the Earth
  const MOON_R = 0.0135;
  const moonPath = kit.ring(MOON_R, 0.0006, kit.mat('white', { opacity: 0.6 }), 40); moonPath.castShadow = false;
  const moon = kit.ball(0.0028, kit.mat('#ece8dc', { rough: 0.95 }), 12);
  const moonSystem = kit.group(moonPath, moon); sizeds[2]!.add(moonSystem);

  // the asteroids: many small rocks between Mars and Jupiter, on a path that is a little uneven
  const rnd = seeded(31), belt: ReturnType<Kit['v']>[] = [];
  for (let k = 0; k < 40; k++) { const a = (k / 40) * TAU, r = 0.1125 + (rnd() - 0.5) * 0.007; belt.push(kit.v(Math.cos(a) * r, Y + (rnd() - 0.5) * 0.006, -Math.sin(a) * r)); }
  const rocks = kit.flow(belt, 38, 0.0021, kit.mat('#b9ad9c', { rough: 1 }), true);
  const rocksNote = kit.label('Asteroid belt', { height: 0.0105 }); rocksNote.position.set(-0.085, Y + 0.05, -0.085);
  const rocksLine = kit.rod(kit.v(-0.08, Y + 0.004, -0.08), kit.v(-0.085, Y + 0.04, -0.085), 0.0009, kit.mat('white'));
  root.add(rocks.mesh, rocksNote, rocksLine);

  // two see-through mats that mark the family a step talks about
  const inner = kit.cyl(0.1075, 0.0008, kit.mat('orange', { opacity: 0.2, rough: 1 }), 64); inner.position.y = Y - 0.0006; inner.castShadow = false;
  const hole = new RingGeometry(0.1165, 0.2475, 80); own.push(hole);
  const outer = new Mesh(hole, kit.mat('sky', { opacity: 0.2, rough: 1, both: true })); outer.rotation.x = -Math.PI / 2; outer.position.y = Y - 0.0006;
  root.add(inner, outer);

  // the start line of the race
  const line = kit.rod(kit.v(SUN * 1.3, Y, 0), kit.v(0.249, Y, 0), 0.0012, kit.mat('yellow', { glow: 0.7 })); line.castShadow = false;
  const lineNote = kit.label('Start line', { height: 0.011 }); lineNote.position.set(0.215, Y - 0.04, 0.03);
  root.add(line, lineNote);

  const W = PLANETS.map((p) => (TAU * p.turns) / LOOP);
  const ang = PLANETS.map(() => 0); // where each planet is on its path
  let was = -1, clock = 0;
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step;
      // where the planets are. On the screen each one keeps its place from frame to frame, so that the race can call
      // them to the start line; in the file their places come from the time alone.
      if (exporting) for (let i = 0; i < ang.length; i++) ang[i] = (W[i]! * t) % TAU;
      else {
        if (s === 3 && was !== 3) clock = 0;
        clock += dt;
        const gather = s === 3 && clock % RACE < GATHER;
        for (let i = 0; i < ang.length; i++) {
          if (gather) { let d = -ang[i]!; d -= Math.round(d / TAU) * TAU; ang[i] = ang[i]! + d * Math.min(1, dt * 5); }
          else ang[i] = (ang[i]! + W[i]! * dt) % TAU;
        }
        was = s;
      }
      // the true sizes beside this Sun: the planets shrink, wait and grow again
      const beat = 0.5 - 0.5 * Math.cos((t * TAU) / 9), small = s === 4 ? smooth(0.12, 0.6, beat) : 0;
      for (let i = 0; i < PLANETS.length; i++) {
        const p = PLANETS[i]!, a = ang[i]!;
        places[i]!.position.set(Math.cos(a) * p.orbit, Y, -Math.sin(a) * p.orbit);
        const k = 1 + ((SUN * p.real) / p.r - 1) * small;
        sizeds[i]!.scale.setScalar(k);
        const name = names[i]!;
        name.visible = s === 0 || s === 4 || (s === 1 && i < 4) || (s === 2 && i > 3) || (s === 3 && TIMED.includes(i));
        if (!exporting) name.set(s === 3 ? TIMES[i]! : p.name);
      }
      bodies[2]!.rotation.y = (t / LOOP) * TAU * 30;
      bodies[4]!.rotation.y = (t / LOOP) * TAU * 12;
      const m = (t / LOOP) * TAU * 33;
      moon.position.set(Math.cos(m) * MOON_R, 0, -Math.sin(m) * MOON_R);
      rocks.set((t / LOOP) * 6);

      inner.visible = s === 1; outer.visible = s === 2;
      rocksNote.visible = rocksLine.visible = s === 1;
      line.visible = lineNote.visible = s === 3;
    },
    dispose() { for (const x of own) x.dispose(); },
  };
}
