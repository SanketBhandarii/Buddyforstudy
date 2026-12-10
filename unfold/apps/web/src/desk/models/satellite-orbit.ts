// The Earth turning on its axis, and two satellites going round it. The low one goes over the poles and is fast (three
// rounds while the Earth turns once: with the sizes drawn here that is what gravity asks for; a real low satellite
// makes about sixteen). The far one goes round above the equator once in a day, the same way as the Earth turns, so it
// stays above one place: a beam joins it to a dish on the ground. On each satellite a green arrow is its velocity
// (along the path) and a red arrow is gravity (to the centre of the Earth; shorter far out, where gravity is weaker).
// Sizes and distances are not to scale: the far orbit is really 6.6 times the Earth's radius from its centre.
import { TAU, seeded, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;                // seconds for one turn of the Earth (a day)
const Y = 0.15;                 // the height of the Earth's middle above the desk
const EARTH = 0.048;
const LOW = 0.082, GEO = 0.168;   // the radii of the two orbits
const ROUNDS = 3;               // rounds of the low satellite in one day of the model
const LEAN = (80 * Math.PI) / 180; // the low orbit passes near the poles

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.206, '#1f2747', 'ink'));

  // the Earth on a post; it spins about an upright axis, from west to east
  const spin = kit.group();
  spin.add(kit.ball(EARTH, kit.mat('blue', { rough: 0.55 }), 36));
  const land = kit.mat('green', { rough: 0.9 }), rnd = seeded(23);
  const patch = (lat: number, lon: number, r: number) => {
    const blob = kit.ball(r, land, 14);
    blob.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)).multiplyScalar(EARTH * 1.03 - r);
    spin.add(blob);
  };
  patch(0.1, 0.05, EARTH * 0.42); // the land with the dish
  for (let i = 0; i < 8; i++) patch((rnd() - 0.5) * 1.9, 1.2 + rnd() * 4.4, EARTH * (0.28 + rnd() * 0.24));
  for (const s of [1, -1]) { const ice = kit.ball(EARTH * 0.34, kit.mat('white', { rough: 0.5 }), 12); ice.position.y = s * EARTH * 0.76; ice.scale.y = 0.75; spin.add(ice); }
  const equator = kit.ring(EARTH * 1.012, 0.0009, kit.mat('red')); equator.castShadow = false; spin.add(equator);
  // the dish on the ground, on the equator
  const dish = kit.cone(0.007, 0.007, kit.mat('white', { rough: 0.5 }), 16); dish.rotation.z = Math.PI / 2; dish.position.set(EARTH + 0.0045, 0, 0);
  const town = kit.ball(0.0055, kit.mat('red', { rough: 0.5 }), 12); town.position.set(EARTH, 0, 0); town.scale.x = 0.5;
  spin.add(dish, town);
  const axis = kit.cyl(0.0014, EARTH * 2.9, kit.mat('white'));
  const north = kit.label('N', { height: 0.011, bg: null, color: 'white' }); north.position.y = EARTH * 1.45 + 0.012;
  const earth = kit.group(spin, axis, north); earth.position.y = Y;
  const post = kit.cyl(0.0025, Y, kit.mat('grey')); post.position.y = Y / 2;
  root.add(earth, post);

  // a satellite: a body, two solar panels along its path, a dish that looks at the Earth. It is built at `r` on the x axis
  // of a group; turning the group about y carries it round. The arrows and the dotted line are built the same way.
  const gold = kit.mat('#e3b341', { rough: 0.4, metal: 0.4 }), panel = kit.mat('#2f4fa8', { rough: 0.35, metal: 0.3 }), dots = kit.mat('orange', { glow: 0.7 });
  const satellite = (r: number, size: number, fast: number, pull: number) => {
    const g = kit.group();
    const body = kit.box(size, size * 0.85, size * 0.85, gold); body.position.x = r;
    const eye = kit.cone(size * 0.42, size * 0.45, kit.mat('white', { rough: 0.5 }), 14); eye.rotation.z = -Math.PI / 2; eye.position.x = r - size * 0.72;
    g.add(body, eye);
    for (const s of [1, -1]) { const wing = kit.box(size * 0.8, 0.0014, size * 1.35, panel); wing.position.set(r, 0, s * size * 1.18); g.add(wing); }
    const ahead = size * 1.95;
    const velocity = kit.arrow(kit.v(r, 0, -ahead), kit.v(r, 0, -ahead - fast), 'green', 0.003);
    const gravity = kit.arrow(kit.v(r - size * 1.05, 0, 0), kit.v(r - size * 1.05 - pull, 0, 0), 'red', 0.003);
    const straight = kit.group();
    for (let k = 0; k < 5; k++) { const d = kit.ball(0.004, dots, 8); d.position.set(r, 0, -ahead - 0.006 - k * 0.015); d.castShadow = false; straight.add(d); }
    g.add(velocity, gravity, straight);
    g.traverse((o) => { o.castShadow = false; });
    return { g, velocity, gravity, straight };
  };

  // the low orbit: a ring that passes near the poles and stays where it is while the Earth turns inside it
  const lowPlane = kit.group(); lowPlane.position.y = Y; lowPlane.rotation.x = LEAN; root.add(lowPlane);
  const lowRing = kit.ring(LOW, 0.0013, kit.mat('sky', { rough: 0.9 }), 96); lowRing.castShadow = false;
  const low = satellite(LOW, 0.012, 0.046, 0.019);
  const view = kit.cone(0.014, LOW - EARTH - 0.006, kit.mat('yellow', { opacity: 0.35, glow: 0.5 }), 16); // what its camera sees
  view.rotation.z = -Math.PI / 2; view.position.x = EARTH + (LOW - EARTH - 0.006) / 2; view.castShadow = false; low.g.add(view);
  lowPlane.add(lowRing, low.g);

  // the far orbit, above the equator
  const geoRing = kit.ring(GEO, 0.0014, kit.mat('sky', { rough: 0.9 }), 128); geoRing.position.y = Y; geoRing.castShadow = false; root.add(geoRing);
  const geo = satellite(GEO, 0.017, 0.032, 0.011); geo.g.position.y = Y; root.add(geo.g);
  const beam = kit.rod(kit.v(EARTH + 0.008, 0, 0), kit.v(GEO - 0.03, 0, 0), 0.0013, kit.mat('yellow', { glow: 0.8, opacity: 0.85 })); beam.castShadow = false; geo.g.add(beam);
  const vNote = kit.label('Velocity', { height: 0.0125, bg: '#d5f0de' }), gNote = kit.label('Gravity', { height: 0.0125, bg: '#ffd9cf' });
  vNote.position.set(GEO + 0.01, 0.022, -0.075); gNote.position.set(GEO - 0.045, 0.024, 0.0);
  const above = kit.label('Always above\nthe dish', { height: 0.0125, bg: '#fff3c4' }); above.position.set(GEO * 0.6, 0.032, 0);
  geo.g.add(vNote, gNote, above);

  // the names of the orbits, and how long one round takes
  const lowName = kit.label('Low orbit', { height: 0.013 }), geoName = kit.label('Geostationary orbit', { height: 0.013 });
  lowName.position.set(0, Y + LOW * Math.sin(LEAN) + 0.024, -LOW * Math.cos(LEAN)); geoName.position.set(-0.05, Y - 0.026, GEO * 0.95);
  const lowTime = kit.label('Low orbit:\n90 minutes a round', { height: 0.0125, bg: '#fff3c4' }), geoTime = kit.label('Geostationary orbit:\n24 hours a round', { height: 0.0125, bg: '#fff3c4' });
  lowTime.position.copy(lowName.position); lowTime.position.y += 0.008; geoTime.position.copy(geoName.position); geoTime.position.y -= 0.008;
  const dayNote = kit.label('1 turn: 24 hours', { height: 0.0125, bg: '#fff3c4' }); dayNote.position.set(0, Y + EARTH * 1.45 + 0.036, 0);
  root.add(lowName, geoName, lowTime, geoTime, dayNote);

  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 1 : step, day = (t / LOOP) * TAU;
      spin.rotation.y = day;          // the Earth: once a day
      geo.g.rotation.y = day;         // the far satellite: once a day too, the same way
      low.g.rotation.y = day * ROUNDS; // the low satellite: many times a day

      low.straight.visible = geo.straight.visible = s === 0;
      low.velocity.visible = low.gravity.visible = s === 1 || s === 2;
      geo.velocity.visible = geo.gravity.visible = s === 1 || s === 3;
      vNote.visible = gNote.visible = s === 1;
      view.visible = s === 2;
      beam.visible = s >= 3 || exporting;
      above.visible = s === 4;
      lowName.visible = s <= 1; geoName.visible = s <= 1;
      lowTime.visible = s === 2; geoTime.visible = s === 3 || s === 4;
      dayNote.visible = s === 4; north.visible = s !== 4;
    },
  };
}
