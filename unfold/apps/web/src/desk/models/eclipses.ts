// The Sun (at -x), the Earth and the Moon, with the two shadows as see-through cones that point away from the Sun.
// The Moon goes round the Earth on a tilted path. When the path crosses the line from the Sun to the Earth just at
// new Moon, the Moon's shadow touches the Earth (a solar eclipse); just at full Moon, the Moon goes into the Earth's
// shadow (a lunar eclipse). The last step turns the path so that the Moon passes above and below the line.
// Sizes and distances are not to scale, and the tilt (5 degrees in truth) is drawn much steeper.
import { Vector3, type Group, type Object3D } from 'three';
import { TAU, seeded, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;
const Y = 0.12;                       // the height of the middles above the desk
const SX = -0.188, SUN = 0.042;
const EX = 0.04, EARTH = 0.035;
const R = 0.09, MOON = 0.0125;         // the Moon's path and the Moon
const TILT = (25 * Math.PI) / 180;
const UMBRA = 0.175;                  // the length of the Earth's dark shadow
const M_UMBRA = 0.057, M_PEN = 0.082; // the Moon's dark shadow, and the lighter shadow round it
// where the Moon is held: its angle round the Earth from the far side (0 is full Moon, half a turn is new Moon)
const AT: Record<number, number> = { 1: Math.PI, 2: Math.PI, 3: 0 };
const SWAY: Record<number, number> = { 1: 0.21, 2: 0.07, 3: 0.44 };

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.235, '#1f2747', 'ink'));
  const still = <T extends Object3D>(o: T): T => { o.traverse((x) => { x.castShadow = false; }); return o; };

  // the Sun, on a post
  const sun = kit.ball(SUN, kit.mat('yellow', { glow: 0.9, rough: 1 }), 32); sun.position.set(SX, Y, 0); sun.castShadow = false;
  const halo = kit.ball(SUN * 1.22, kit.mat('orange', { opacity: 0.22, glow: 0.6 }), 24); halo.position.copy(sun.position); halo.castShadow = false;
  const sunPost = kit.cyl(0.0025, Y, kit.mat('grey')); sunPost.position.set(SX, Y / 2, 0);
  const sunNote = kit.label('Sun', { height: 0.013 }); sunNote.position.set(SX, Y + SUN + 0.03, 0);
  root.add(sun, halo, sunPost, sunNote);

  // sunlight streams towards the Earth
  const rays: Group[] = [];
  for (let i = 0; i < 3; i++) {
    const g = kit.group(still(kit.arrow(kit.v(-0.016, 0, 0), kit.v(0.016, 0, 0), 'yellow', 0.003, { glow: 0.9 })));
    g.userData.z = (i - 1) * 0.03; rays.push(g); root.add(g);
  }

  // the Earth on a post: it spins, and its night half faces away from the Sun
  const spin = kit.group();
  spin.add(kit.ball(EARTH, kit.mat('blue', { rough: 0.55 }), 32));
  const rnd = seeded(11), land = kit.mat('green', { rough: 0.9 });
  for (let i = 0; i < 9; i++) {
    const lat = (rnd() - 0.5) * 2.0, lon = rnd() * TAU, r = EARTH * (0.3 + rnd() * 0.25);
    const blob = kit.ball(r, land, 12);
    blob.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).multiplyScalar(EARTH * 1.035 - r);
    spin.add(blob);
  }
  for (const s of [1, -1]) { const ice = kit.ball(EARTH * 0.36, kit.mat('white', { rough: 0.5 }), 12); ice.position.y = s * EARTH * 0.74; ice.scale.y = 0.75; spin.add(ice); }
  const earthNight = kit.dome(EARTH * 1.035, kit.mat('ink', { opacity: 0.62, both: true, rough: 1 }), 28); earthNight.castShadow = false;
  earthNight.rotation.z = -Math.PI / 2; // the dome's round side points to +x, away from the Sun
  const earth = kit.group(spin, earthNight); earth.position.set(EX, Y, 0);
  const earthPost = kit.cyl(0.0025, Y, kit.mat('grey')); earthPost.position.set(EX, Y / 2, 0);
  const earthNote = kit.label('Earth', { height: 0.013 }); earthNote.position.set(EX, 0.03, 0.05);
  root.add(earth, earthPost, earthNote);

  // the Earth's shadow: a long dark cone
  const dark = kit.mat('#0b1024', { opacity: 0.44, rough: 1 });
  const umbra = kit.cone(EARTH * 0.985, UMBRA, dark, 36); umbra.rotation.z = -Math.PI / 2; umbra.position.set(EX + UMBRA / 2, Y, 0); umbra.castShadow = false;
  const umbraNote = kit.label("Earth's shadow", { height: 0.012 }); umbraNote.position.set(EX + 0.135, Y - 0.05, 0.03);
  root.add(umbra, umbraNote);

  // the Moon's path: tilted about a line (`turn` holds that line, `lean` the tilt)
  const turn = kit.group(), lean = kit.group(); turn.position.set(EX, Y, 0); lean.rotation.x = TILT;
  const path = kit.ring(R, 0.0014, kit.mat('white', { opacity: 0.75 }), 96); path.castShadow = false;
  lean.add(path); turn.add(lean); root.add(turn);
  const pathNote = kit.label('The path of the Moon,\ntilted', { height: 0.0115 }); pathNote.position.set(EX - 0.01, Y + 0.105, -0.02); root.add(pathNote);
  // the level of the Earth's own path, and the line from the Sun through the Earth
  const level = kit.cyl(R * 1.22, 0.0006, kit.mat('yellow', { opacity: 0.17, rough: 1 }), 56); level.position.set(EX, Y, 0); level.castShadow = false;
  const line = kit.rod(kit.v(SX + SUN, Y, 0), kit.v(EX + UMBRA + 0.01, Y, 0), 0.001, kit.mat('yellow', { glow: 0.8 })); line.castShadow = false;
  root.add(level, line);

  // the Moon: a bright one, and a dull red one that is shown while it is in the Earth's shadow
  const bright = kit.group(kit.ball(MOON, kit.mat('#ece8dc', { rough: 0.95 }), 24));
  const pit = kit.mat('#b9b4a6', { rough: 1 });
  for (const [lat, lon, k] of [[0.3, Math.PI, 0.34], [-0.5, Math.PI + 0.7, 0.26], [0.1, Math.PI - 0.9, 0.24], [0.8, 0.6, 0.3], [-0.3, 1.5, 0.28]] as const) {
    const r = MOON * k, c = kit.ball(r, pit, 10);
    c.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).multiplyScalar(MOON * 1.03 - r);
    bright.add(c);
  }
  const red = kit.ball(MOON * 1.04, kit.mat('#7c2f22', { rough: 1 }), 24);
  const moonNight = kit.dome(MOON * 1.07, kit.mat('#14161f', { opacity: 0.84, both: true, rough: 1 }), 20); moonNight.rotation.z = -Math.PI / 2; moonNight.castShadow = false;
  const moonUmbra = kit.cone(MOON * 0.96, M_UMBRA, dark, 24); moonUmbra.rotation.z = -Math.PI / 2; moonUmbra.position.x = M_UMBRA / 2; moonUmbra.castShadow = false;
  const moonPen = kit.cyl(MOON * 0.96, M_PEN, kit.mat('#0b1024', { opacity: 0.2, rough: 1 }), 28, 0.031); moonPen.rotation.z = -Math.PI / 2; moonPen.position.x = M_PEN / 2; moonPen.castShadow = false;
  const moonNote = kit.label('Moon', { height: 0.012 }); moonNote.position.set(0, MOON + 0.02, 0);
  const shadowNote = kit.label("Moon's shadow", { height: 0.012 }); shadowNote.position.set(0.0, -0.048, 0.03);
  const moon = kit.group(bright, red, moonNight, moonUmbra, moonPen, moonNote, shadowNote);
  root.add(moon);

  // where the Moon's shadow lands on the Earth: a dark dot, and a wide lighter patch round it
  const dot = kit.ball(0.0055, kit.mat('#0b1024', { rough: 1 }), 14); dot.scale.x = 0.45; dot.castShadow = false;
  const patch = kit.ball(0.016, kit.mat('#0b1024', { opacity: 0.4, rough: 1 }), 20); patch.scale.x = 0.1; patch.castShadow = false;
  const spot = kit.group(patch, dot); root.add(spot);
  const totalNote = kit.label('Total eclipse here', { height: 0.0115 }); totalNote.position.set(EX - 0.075, Y + 0.082, 0.01);
  const partNote = kit.label('Partial eclipse here', { height: 0.0115 }); partNote.position.set(EX - 0.05, Y - 0.08, 0.03);
  const totalArrow = still(kit.arrow(kit.v(), kit.v(0, 0.01, 0), 'red', 0.0016)), partArrow = still(kit.arrow(kit.v(), kit.v(0, 0.01, 0), 'red', 0.0016));
  root.add(totalNote, partNote, totalArrow, partArrow);

  // what is happening now
  const flash = (text: string, bg: string) => { const l = kit.label(text, { height: 0.0145, bg }); l.position.set(EX, Y + EARTH + 0.045, 0); root.add(l); return l; };
  const solarNote = flash('Solar eclipse', '#fff3c4'), lunarNote = flash('Lunar eclipse', '#fff3c4'), noNote = flash('No eclipse', 'paper');

  let a = Math.PI * 0.6;  // the Moon's angle round the Earth (0 at full Moon), anticlockwise seen from above
  let node = 0;           // how far the tilted path is turned: 0 lets it cross the line from the Sun
  const X = new Vector3(1, 0, 0), normal = new Vector3(), from = new Vector3(), to = new Vector3();
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 0 : step, hold = AT[s];
      if (exporting) { a = ((t / LOOP) * TAU + Math.PI * 0.6) % TAU; node = 0; }
      else {
        node += ((s === 4 ? Math.PI / 2 : 0) - node) * Math.min(1, dt * 2.2);
        if (hold === undefined) a = (a + (dt / LOOP) * TAU) % TAU;
        else { let d = hold + SWAY[s]! * Math.sin(t * 0.75) - a; d -= Math.round(d / TAU) * TAU; a += d * Math.min(1, dt * 2.6); }
      }
      // the Moon's place: on its tilted path
      turn.rotation.y = node;
      const u = a - node, lx = Math.cos(u) * R, lz = -Math.sin(u) * R;
      const my = -lz * Math.sin(TILT), z1 = lz * Math.cos(TILT);
      const mx = lx * Math.cos(node) + z1 * Math.sin(node), mz = -lx * Math.sin(node) + z1 * Math.cos(node);
      moon.position.set(EX + mx, Y + my, mz);
      bright.rotation.y = a;
      spin.rotation.y = (t / LOOP) * TAU * 4;

      // is the Moon in the Earth's shadow? does the Moon's shadow touch the Earth?
      const off = Math.hypot(my, mz);
      const inShadow = mx > 0 && off < EARTH * (1 - mx / UMBRA) + MOON * 0.15;
      red.visible = inShadow; bright.visible = !inShadow;
      const touches = mx < 0 && off < EARTH * 0.93;
      spot.visible = touches;
      if (touches) {
        normal.set(-Math.sqrt(EARTH * EARTH - off * off), my, mz).normalize();
        spot.position.set(EX, Y, 0).addScaledVector(normal, EARTH * 1.01);
        spot.quaternion.setFromUnitVectors(X, normal);
      }

      // sunlight
      for (let i = 0; i < rays.length; i++) {
        const g = rays[i]!, k = (t / 2 + i * 0.37) % 1;
        g.position.set(SX + SUN + 0.03 + k * 0.03, Y, g.userData.z as number);
        g.scale.setScalar(Math.max(0.001, smooth(0, 0.1, k) * (1 - smooth(0.9, 1, k))));
      }

      // what each step shows
      moonPen.visible = s === 2 || s === 0;
      patch.visible = s === 2 || s === 0;
      shadowNote.visible = s === 1;
      umbraNote.visible = s === 0 || s === 3;
      const parts = s === 2 && touches;
      totalNote.visible = partNote.visible = s === 2;
      totalArrow.visible = partArrow.visible = parts;
      if (parts) {
        from.copy(totalNote.position).add(to.set(0.012, -0.014, 0)); to.copy(spot.position).addScaledVector(normal, 0.004);
        totalArrow.set(from, to);
        from.copy(partNote.position).add(to.set(0.004, 0.014, 0)); to.copy(spot.position).addScaledVector(normal, 0.003); to.y -= 0.011;
        partArrow.set(from, to);
      }
      level.visible = line.visible = pathNote.visible = s === 4;
      solarNote.visible = touches && (s === 0 || s === 1);
      lunarNote.visible = inShadow && (s === 0 || s === 3);
      noNote.visible = s === 4 && Math.abs(node - Math.PI / 2) < 0.2 && Math.abs(Math.cos(a)) > 0.86;
    },
  };
}
