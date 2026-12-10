// The Earth turning on its axis in front of the Sun's light: the half that faces the Sun has day, a dark see-through
// half shell that always faces away from the Sun is the night. A flag on India is carried round, from west to east,
// through sunrise, noon, sunset and midnight. A small arc over the flag is the sky of that place: a little Sun on it
// shows where the people there see the Sun (it comes up at the east end and goes down at the west end).
// The axis is drawn upright (as in the book's figure of rotation); sizes and distances are not to scale.
// The kit has no part of a ring, so the turning arrow and the arc of the sky are made here.
import { Mesh, TorusGeometry, Vector3, type BufferGeometry, type Material } from 'three';
import { TAU, seeded, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;                 // seconds for one turn of the Earth (a day)
const Y = 0.14;                  // the height of the middles above the desk
const EX = -0.082, EARTH = 0.08;
const SX = 0.172, SUN = 0.034;
const LAT = (22 * Math.PI) / 180; // the flag stands on India
const SKY = 0.046;               // the radius of the arc of the sky over the flag
const HOURS = EARTH * 1.3;       // the ring of the hours
const DAWN = TAU * 0.75;         // the turn at which the flag meets the light (it is at the front then)
const CLOCK = Array.from({ length: 24 }, (_, h) => (h === 0 ? 'Midnight' : h === 12 ? 'Noon' : h < 12 ? `${h} am` : `${h - 12} pm`));
const partOfDay = (h: number) => (h < 5 || h >= 19 ? 'Night' : h < 7 ? 'Sunrise' : h < 11 ? 'Morning' : h < 13 ? 'Noon' : h < 17 ? 'Afternoon' : 'Sunset');

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.236, '#1f2747', 'ink'));
  const own: BufferGeometry[] = [];
  const arc = (radius: number, tube: number, angle: number, m: Material) => { const g = new TorusGeometry(radius, tube, 8, 48, angle); own.push(g); const x = new Mesh(g, m); x.castShadow = false; return x; };

  // the Sun on a post, and its light: rays that run side by side to the Earth
  const sun = kit.ball(SUN, kit.mat('yellow', { glow: 0.9, rough: 1 }), 32); sun.castShadow = false;
  const halo = kit.ball(SUN * 1.24, kit.mat('orange', { opacity: 0.22, glow: 0.6 }), 24); halo.castShadow = false;
  const sunPost = kit.cyl(0.0025, Y, kit.mat('grey')); sunPost.position.set(SX, Y / 2, 0);
  sun.position.set(SX, Y, 0); halo.position.set(SX, Y, 0);
  const sunNote = kit.label('Sun', { height: 0.013 }); sunNote.position.set(SX, Y + SUN + 0.03, 0);
  root.add(sun, halo, sunPost, sunNote);
  const rays = ([[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]] as const).map(([dy, dz]) => {
    const reach = Math.sqrt(EARTH * EARTH - dy * dy - dz * dz);
    const ray = kit.arrow(kit.v(SX - SUN - 0.016, Y + dy, dz), kit.v(EX + reach + 0.012, Y + dy, dz), 'yellow', 0.0021, { glow: 0.8 });
    ray.traverse((o) => { o.castShadow = false; });
    root.add(ray);
    return ray;
  });

  // the Earth: like a school globe on a post; it spins about an upright axis
  const earth = kit.group(); earth.position.set(EX, Y, 0); root.add(earth);
  const post = kit.cyl(0.0025, Y, kit.mat('grey')); post.position.set(EX, Y / 2, 0); root.add(post);
  const spin = kit.group(); earth.add(spin);
  spin.add(kit.ball(EARTH, kit.mat('blue', { rough: 0.55 }), 40));
  const land = kit.mat('green', { rough: 0.9 }), rnd = seeded(11);
  const at = (lat: number, lon: number, r: number, out: Vector3) => out.set(Math.cos(lat) * Math.cos(lon) * r, Math.sin(lat) * r, -Math.cos(lat) * Math.sin(lon) * r);
  const patch = (lat: number, lon: number, r: number) => { const blob = kit.ball(r, land, 14); at(lat, lon, EARTH * 1.03 - r, blob.position); spin.add(blob); };
  patch(LAT + 0.1, 0.05, EARTH * 0.4); patch(LAT + 0.5, 0.5, EARTH * 0.44); // the land the flag stands on
  for (let i = 0; i < 8; i++) patch((rnd() - 0.5) * 1.9, 1.5 + rnd() * 4.0, EARTH * (0.26 + rnd() * 0.24));
  for (const s of [1, -1]) { const ice = kit.ball(EARTH * 0.34, kit.mat('white', { rough: 0.5 }), 12); ice.position.y = s * EARTH * 0.76; ice.scale.y = 0.75; spin.add(ice); }
  const equator = kit.ring(EARTH * 1.012, 0.001, kit.mat('red')); equator.castShadow = false; spin.add(equator);
  const axis = kit.cyl(0.0016, EARTH * 2.75, kit.mat('white')); earth.add(axis);
  const north = kit.label('N', { height: 0.011, bg: null, color: 'white' }); north.position.set(0, EARTH * 1.38 + 0.014, 0); earth.add(north);

  // the flag on India (its turn round the axis is the turn of the Earth)
  const foot = at(LAT, 0, EARTH, new Vector3());
  const flag = kit.group(); flag.position.copy(foot); flag.rotation.z = LAT - Math.PI / 2; // it stands straight up from the ground
  const pole = kit.cyl(0.0016, 0.046, kit.mat('white')); pole.position.y = 0.023;
  flag.add(pole);
  for (const [k, color] of [[0, '#ff9933'], [1, '#ffffff'], [2, '#138808']] as const) { const band = kit.box(0.0016, 0.0064, 0.028, kit.mat(color, { rough: 0.8 })); band.position.set(0, 0.0428 - k * 0.0064, -0.0156); flag.add(band); }
  const dot = kit.ball(0.0055, kit.mat('red', { rough: 0.5 }), 12); dot.scale.y = 0.5; flag.add(dot);
  spin.add(flag);
  // the sky of that place: an arc from its east, over its head, to its west
  const sky = kit.group(); sky.position.copy(foot); sky.rotation.y = Math.PI / 2;
  const bow = arc(SKY, 0.0016, Math.PI, kit.mat('white', { rough: 0.9 })); bow.rotation.x = Math.PI / 2; sky.add(bow);
  const east = kit.label('E', { height: 0.0125, bg: '#fff3c4' }), west = kit.label('W', { height: 0.0125, bg: '#fff3c4' });
  east.position.set(foot.x + 0.002, foot.y + 0.004, -SKY - 0.014); west.position.set(foot.x + 0.002, foot.y + 0.004, SKY + 0.014);
  spin.add(sky, east, west);
  // where the people at the flag see the Sun: on the arc, on the line from the flag to the Sun
  const seen = kit.ball(0.0095, kit.mat('yellow', { glow: 0.95, rough: 1 }), 16); seen.castShadow = false; earth.add(seen);

  // the night: a dark half shell that always faces away from the Sun
  const night = kit.dome(EARTH * 1.04, kit.mat('ink', { opacity: 0.62, both: true, rough: 1 }), 32); night.castShadow = false;
  night.rotation.z = Math.PI / 2;
  earth.add(night);
  const dayNote = kit.label('Day', { height: 0.014, bg: '#fff3c4' }), nightNote = kit.label('Night', { height: 0.014, color: 'white', bg: '#2a3158' });
  dayNote.position.set(EARTH * 1.0, -EARTH - 0.012, 0.045); nightNote.position.set(-EARTH * 1.3, -EARTH * 0.55, 0.045);
  earth.add(dayNote, nightNote);

  // which way it turns: an arrow round the axis, anticlockwise when seen from above the North Pole
  const turnArrow = kit.group(); turnArrow.position.y = EARTH + 0.018;
  const orange = kit.mat('orange', { rough: 0.6 });
  const sweep = arc(0.03, 0.0022, Math.PI * 1.45, orange); sweep.rotation.x = -Math.PI / 2;
  const tip = kit.cone(0.0062, 0.016, orange, 14); const end = Math.PI * 1.45 + 0.2;
  tip.position.set(Math.cos(end) * 0.03, 0, -Math.sin(end) * 0.03); tip.rotation.set(Math.PI / 2, 0, 0); tip.rotation.order = 'YXZ'; tip.rotation.y = end + Math.PI; tip.castShadow = false;
  turnArrow.add(sweep, tip); turnArrow.rotation.y = 2.2;
  const turnNote = kit.label('West to east', { height: 0.0125 }); turnNote.position.set(-0.012, EARTH + 0.062, 0);
  earth.add(turnArrow, turnNote);

  // the hours of the day: a ring that stays still while the flag goes round under it
  const clock = kit.group();
  const rim = kit.ring(HOURS, 0.001, kit.mat('white', { opacity: 0.7 }), 96); rim.castShadow = false;
  const ticks = kit.flow(Array.from({ length: 48 }, (_, i) => kit.v(Math.cos((i / 48) * TAU) * HOURS, 0, -Math.sin((i / 48) * TAU) * HOURS)), kit.exporting ? 12 : 24, 0.003, kit.mat('white', { rough: 0.6 }), true);
  clock.add(rim, ticks.mesh);
  for (const [text, a] of [['Noon', 0], ['6 pm', 0.25], ['Midnight', 0.5], ['6 am', 0.75]] as const) {
    const l = kit.label(text, { height: 0.0115 });
    l.position.set(Math.cos(a * TAU) * (HOURS + 0.03), -0.046, -Math.sin(a * TAU) * (HOURS + 0.03));
    clock.add(l);
  }
  earth.add(clock);

  // what the time is at the flag: a note that goes round above it
  const note = kit.label('India', { height: 0.013, bg: '#fff3c4' }); earth.add(note);

  let turn = TAU * 0.6; // how far the Earth has turned: 0 is noon at the flag
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 1 : step;
      if (exporting) turn = ((t / LOOP) * TAU + TAU * 0.6) % TAU;
      else {
        let pace = 1;
        if (s === 2) { let d = turn - DAWN; d -= Math.round(d / TAU) * TAU; pace = 3 - 2.82 * Math.exp(-(d * d) / 0.16); } // slowly through the sunrise, quickly round the rest
        else if (s === 4) pace = 3 - 2 * smooth(-0.25, 0.05, Math.cos(turn)); // the night goes by quickly: the Sun is not in the sky then
        turn = (turn + dt * (TAU / LOOP) * pace) % TAU;
      }
      spin.rotation.y = turn;
      const c = Math.cos(turn), z = -Math.sin(turn), wide = Math.cos(LAT) * EARTH;
      const hour = (12 + (turn / TAU) * 24) % 24;

      const arcOn = s === 2 || s === 4;
      sky.visible = east.visible = west.visible = arcOn;
      rays[0]!.visible = rays[1]!.visible = !arcOn; // (they would run through the arc)
      const up = smooth(-0.04, 0.1, c); // 0 while the Sun is under the flag's ground, 1 when it is up
      seen.visible = arcOn && up > 0.01;
      seen.position.set(wide * c + SKY, foot.y, wide * z);
      seen.scale.setScalar(Math.max(0.001, up));

      turnArrow.visible = turnNote.visible = s === 0;
      turnArrow.rotation.y = 2.2 + t * (TAU / LOOP) * 2;
      dayNote.visible = nightNote.visible = s === 1;
      clock.visible = s === 3;
      north.visible = s <= 1;

      note.position.set(c * (wide + 0.03), EARTH + 0.034, z * (wide + 0.03));
      if (!exporting) note.set(s <= 1 ? 'India' : s === 3 ? CLOCK[Math.floor(hour) % 24]! : partOfDay(hour));
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
