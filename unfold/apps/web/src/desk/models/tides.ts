// The Earth with its water as a see-through shell that is stretched into two bulges: one towards the Moon, one away
// from it. The Earth turns under the bulges, so a place on the coast (a red post) meets high water twice a day.
// Later steps add the Sun: in line with the Moon its pull adds (spring tide), at a right angle it takes away (neap tide).
// The bulges are drawn far too big, and sizes, distances and times are not to scale.
import { Vector3 } from 'three';
import { TAU, seeded, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 8;                 // one turn of the Earth (a day)
const MONTH = 22;               // seconds for the Moon to go once round, in the last step
const Y = 0.13;                 // the height of the middles above the desk
const EARTH = 0.05, SEA = EARTH * 1.2;
const R = 0.15, MOON = 0.014;
const SX = -0.205, SUN = 0.034;
const PULL_M = 0.17, PULL_S = 0.07; // how much each one stretches the water (the Sun: a little under half of the Moon)
// where the Moon is held (its angle round the Earth, anticlockwise seen from above; the Sun is at half a turn)
const AT: Record<number, number> = { 0: 0, 1: 0, 2: Math.PI, 3: Math.PI * 1.5 };

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.245, '#1f2747', 'ink'));

  // the Earth on a post; it spins about an upright axis
  const spin = kit.group();
  spin.add(kit.ball(EARTH, kit.mat('blue', { rough: 0.55 }), 36));
  const land = kit.mat('green', { rough: 0.9 }), rnd = seeded(19);
  const patch = (lat: number, lon: number, r: number) => {
    const blob = kit.ball(r, land, 14);
    blob.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)).multiplyScalar(EARTH * 1.03 - r);
    spin.add(blob);
  };
  patch(0.12, 0.42, EARTH * 0.42); // the land whose coast carries the post
  for (let i = 0; i < 8; i++) patch((rnd() - 0.5) * 1.9, 1.3 + rnd() * 4.4, EARTH * (0.28 + rnd() * 0.24));
  for (const s of [1, -1]) { const ice = kit.ball(EARTH * 0.34, kit.mat('white', { rough: 0.5 }), 12); ice.position.y = s * EARTH * 0.76; ice.scale.y = 0.75; spin.add(ice); }
  const axis = kit.cyl(0.0014, EARTH * 3.0, kit.mat('white'));
  // a place on the coast: a tall post with a red top. The water climbs it and falls back as the Earth turns.
  const pole = kit.rod(kit.v(EARTH * 0.96, 0, 0), kit.v(EARTH * 1.62, 0, 0), 0.0018, kit.mat('white'));
  const knob = kit.ball(0.006, kit.mat('red', { rough: 0.5 }), 16); knob.position.set(EARTH * 1.62, 0, 0);
  const town = kit.ball(0.0065, kit.mat('red', { rough: 0.5 }), 14); town.position.set(EARTH * 1.0, 0, 0); town.scale.x = 0.5;
  const placeNote = kit.label(kit.exporting ? 'A place on the coast' : 'High tide', { height: 0.0125, bg: '#fff3c4' }); placeNote.position.set(EARTH * 1.62 + 0.012, 0.03, 0);
  spin.add(pole, knob, town, placeNote);
  const earth = kit.group(spin, axis); earth.position.y = Y;
  const post = kit.cyl(0.0025, Y, kit.mat('grey')); post.position.y = Y / 2;
  root.add(earth, post);

  // the water: a ball that is stretched along the line of the pull
  const water = kit.ball(SEA, kit.mat('sky', { opacity: 0.5, rough: 0.25 }), 44); water.position.y = Y; water.castShadow = false;
  root.add(water);

  // the Moon, and the Sun (it comes in with the third step)
  const moon = kit.group(kit.ball(MOON, kit.mat('#ece8dc', { rough: 0.95 }), 24));
  const pit = kit.mat('#b9b4a6', { rough: 1 });
  for (const [lat, lon, k] of [[0.3, 0.4, 0.34], [-0.5, 2.0, 0.26], [0.1, 3.4, 0.24], [0.8, 4.6, 0.3], [-0.3, 5.4, 0.28]] as const) {
    const r = MOON * k, c = kit.ball(r, pit, 10);
    c.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).multiplyScalar(MOON * 1.03 - r);
    moon.add(c);
  }
  const moonNote = kit.label('Moon', { height: 0.0125 }); moonNote.position.set(0, -MOON - 0.02, 0); moon.add(moonNote);
  const path = kit.ring(R, 0.0013, kit.mat('white', { opacity: 0.6 }), 96); path.position.y = Y; path.castShadow = false;
  root.add(moon, path);
  const sun = kit.group();
  const sunBall = kit.ball(SUN, kit.mat('yellow', { glow: 0.9, rough: 1 }), 28), halo = kit.ball(SUN * 1.22, kit.mat('orange', { opacity: 0.22, glow: 0.6 }), 20);
  sunBall.castShadow = false; halo.castShadow = false;
  const sunPost = kit.cyl(0.0025, Y, kit.mat('grey')); sunPost.position.y = -Y / 2;
  const sunNote = kit.label('Sun', { height: 0.0125 }); sunNote.position.set(0, SUN + 0.028, 0);
  sun.add(sunBall, halo, sunPost, sunNote); sun.position.set(SX, Y, 0);
  root.add(sun);

  // the pulls: a long arrow to the Moon, a shorter one to the Sun
  const moonPull = kit.arrow(kit.v(), kit.v(0.01, 0, 0), 'red', 0.0034), sunPull = kit.arrow(kit.v(), kit.v(0.01, 0, 0), 'orange', 0.0034);
  moonPull.traverse((o) => { o.castShadow = false; }); sunPull.traverse((o) => { o.castShadow = false; });
  const moonPullNote = kit.label("Moon's pull", { height: 0.0115 }), sunPullNote = kit.label("Sun's pull", { height: 0.0115 });
  root.add(moonPull, sunPull, moonPullNote, sunPullNote);

  // the names of the water levels (first step), and what kind of tide it is (when the Sun is there)
  const highA = kit.label('High tide', { height: 0.0125 }), highB = kit.label('High tide', { height: 0.0125 }), low = kit.label('Low tide', { height: 0.0125 });
  highA.position.set(SEA * 1.25, Y - 0.06, 0.01); highB.position.set(-SEA * 1.25, Y - 0.06, 0.01); low.position.set(0, Y + EARTH * 1.5 + 0.022, 0);
  const kind = kit.label('Spring tide', { height: 0.0155, bg: '#fff3c4' }); kind.position.set(0, Y + EARTH * 1.5 + 0.045, 0);
  root.add(highA, highB, low, kind);

  let a = 0;       // the Moon's angle round the Earth
  let sunOn = 0;   // 0: no Sun yet, 1: the Sun is there and pulls
  const from = new Vector3(), to = new Vector3();
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step, hold = AT[s];
      if (exporting) { a = 0; sunOn = 0; }
      else {
        sunOn += ((s >= 2 ? 1 : 0) - sunOn) * Math.min(1, dt * 3);
        if (hold === undefined) a = (a + (dt / MONTH) * TAU) % TAU;
        else {
          // go on round to the place, the way the Moon really goes (a small step back is allowed)
          let d = (((hold - a) % TAU) + TAU) % TAU; if (d > TAU - 0.6) d -= TAU;
          a = (a + Math.sign(d) * Math.min(Math.abs(d), dt * 1.5) + TAU) % TAU;
        }
      }
      const mx = Math.cos(a), mz = -Math.sin(a);
      moon.position.set(mx * R, Y, mz * R);
      const day = ((t / LOOP) * TAU) % TAU;
      spin.rotation.y = day;

      // the shape of the water: the two pulls add, each as a stretch along its own line (the Sun is at half a turn)
      const cx = PULL_M * Math.cos(2 * a) + PULL_S * sunOn, cz = PULL_M * Math.sin(2 * a);
      const A = Math.hypot(cx, cz), lean = Math.atan2(cz, cx) / 2;
      water.rotation.y = lean;
      water.scale.set(1 + A, 1 - A / 2, 1 - A / 2);

      // the pulls
      from.set(mx * EARTH * 1.7, Y + 0.012, mz * EARTH * 1.7); to.set(mx * (EARTH * 1.7 + 0.044), Y + 0.012, mz * (EARTH * 1.7 + 0.044));
      moonPull.set(from, to);
      moonPullNote.position.set(mx * 0.108, Y + 0.048, mz * 0.108);
      from.set(-EARTH * 1.7, Y - 0.012, 0); to.set(-EARTH * 1.7 - 0.028 * Math.max(0.02, sunOn), Y - 0.012, 0);
      sunPull.set(from, to);
      sunPullNote.position.set(-0.1, Y - 0.048, 0.012);
      sun.scale.setScalar(Math.max(0.001, sunOn)); sun.visible = sunOn > 0.02;
      sunPull.visible = sunOn > 0.5; sunPullNote.visible = (s === 2 || s === 3) && sunOn > 0.5;
      moonPull.visible = s !== 1; moonPullNote.visible = s === 0;

      // the place on the coast: is its water high or low, rising or falling?
      const w = 2 * (day - lean), level = Math.cos(w);
      if (!exporting) placeNote.set(level > 0.5 ? 'High tide' : level < -0.5 ? 'Low tide' : Math.sin(w) > 0 ? 'Tide falling' : 'Tide rising');
      placeNote.visible = exporting || s >= 1;
      highA.visible = highB.visible = low.visible = s === 0;
      const line = Math.abs(Math.cos(a));
      kind.visible = s >= 2 && sunOn > 0.8 && (line > 0.93 || line < 0.36);
      if (!exporting && kind.visible) kind.set(line > 0.5 ? 'Spring tide' : 'Neap tide');
    },
  };
}
