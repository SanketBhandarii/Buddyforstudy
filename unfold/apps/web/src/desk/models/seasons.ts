// The Earth going round the Sun on its tilted axis: which half leans to the Sun, month by month.
import { Vector3 } from 'three';
import { TAU, seeded, type Kit } from '../kit';
import type { DeskModel } from '../types';

const R = 0.165;          // the path's radius
const Y = 0.125;          // the height of the Sun's middle above the desk
const EARTH = 0.04;
const TILT = (23.5 * Math.PI) / 180;
// where the Earth is on its path, as a share of the year from December (at +x), going anticlockwise seen from above
const AT: Record<number, number> = { 2: 0.5, 3: 0, 4: 0.25 };

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.23, '#1f2747', 'ink'));

  // the Sun, on a thin post so it reads as an object standing on the desk
  const sun = kit.ball(0.05, kit.mat('yellow', { glow: 0.9, rough: 1 }), 32);
  sun.position.y = Y; sun.castShadow = false;
  const halo = kit.ball(0.064, kit.mat('orange', { opacity: 0.22, glow: 0.6 }), 24); halo.position.y = Y; halo.castShadow = false;
  const post = kit.cyl(0.0025, Y, kit.mat('grey')); post.position.y = Y / 2;
  root.add(sun, halo, post);

  // the Earth's path, with the four months on it
  const path = kit.ring(R, 0.0016, kit.mat('white', { opacity: 0.7 })); path.position.y = Y; path.castShadow = false;
  root.add(path);
  const months: [string, number][] = [['December', 0], ['March', 0.25], ['June', 0.5], ['September', 0.75]];
  for (const [name, share] of months) {
    const l = kit.label(name, { height: 0.013 });
    l.position.set(Math.cos(share * TAU) * (R + 0.052), 0.03, -Math.sin(share * TAU) * (R + 0.052));
    root.add(l);
  }

  // the Earth: a place on the path, a tilt that never changes, a spin inside the tilt
  const place = kit.group(), tilt = kit.group(), spin = kit.group();
  tilt.rotation.z = -TILT; // the north pole leans towards +x, all year
  const sea = kit.ball(EARTH, kit.mat('blue', { rough: 0.55 }), 32);
  spin.add(sea);
  const rnd = seeded(7), land = kit.mat('green', { rough: 0.9 });
  for (let i = 0; i < 9; i++) {
    const lat = (rnd() - 0.5) * 2.0, lon = rnd() * TAU, r = EARTH * (0.3 + rnd() * 0.25);
    const blob = kit.ball(r, land, 12);
    blob.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).multiplyScalar(EARTH * 1.035 - r); // a flat patch that just shows above the sea
    spin.add(blob);
  }
  for (const s of [1, -1]) { const ice = kit.ball(EARTH * 0.36, kit.mat('white', { rough: 0.5 }), 12); ice.position.y = s * EARTH * 0.74; ice.scale.y = 0.75; spin.add(ice); }
  const axis = kit.cyl(0.0014, EARTH * 3.1, kit.mat('white'));
  const equator = kit.ring(EARTH * 1.015, 0.0009, kit.mat('red'));
  tilt.add(spin, axis, equator);
  // the night side: a dark half shell that always faces away from the Sun
  const night = kit.dome(EARTH * 1.035, kit.mat('ink', { opacity: 0.62, both: true, rough: 1 }), 28); night.castShadow = false;
  place.add(tilt, night);
  place.position.y = Y;
  root.add(place);

  const north = kit.label('N', { height: 0.01, bg: null, color: 'white' }); north.position.set(0, EARTH * 1.85, 0); tilt.add(north);
  const tiltNote = kit.label('tilted 23.5°', { height: 0.012 }); place.add(tiltNote); tiltNote.position.set(0.012, EARTH * 2.6, 0);
  const sunray = kit.arrow(kit.v(), kit.v(0, 0, 0.01), 'yellow', 0.0022, { glow: 0.8 });
  root.add(sunray);

  let share = 0; // where the Earth is, as a share of the year
  const away = new Vector3(), up = new Vector3(0, 1, 0), from = new Vector3(), to = new Vector3();
  return {
    root,
    update({ t, dt, step, exporting }) {
      const hold = exporting ? undefined : AT[step];
      if (hold === undefined) share = (share + dt / 16) % 1;
      else { let d = hold - share; d -= Math.round(d); share = (share + d * Math.min(1, dt * 2.2) + 1) % 1; } // go the short way round, then wait there
      if (exporting) share = (t / 16) % 1;
      const a = share * TAU;
      place.position.set(Math.cos(a) * R, Y, -Math.sin(a) * R);
      spin.rotation.y = t * 2.4;
      away.set(place.position.x, 0, place.position.z).normalize();
      night.quaternion.setFromUnitVectors(up, away);
      // the ray of sunlight that reaches the Earth
      from.set(0, Y, 0).addScaledVector(away, 0.062); to.copy(place.position).addScaledVector(away, -EARTH * 1.25);
      sunray.set(from, to);
      sunray.visible = step >= 2 || exporting;
      tiltNote.visible = step === 1;
    },
  };
}
