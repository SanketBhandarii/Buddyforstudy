// The Moon going round the Earth, with sunlight coming from one side (+x). The half of the Moon that faces the Sun is
// always lit; a plate above the Earth shows how much of that lit half we see from the Earth.
import { CircleGeometry, Mesh, Vector3, type Group } from 'three';
import { TAU, seeded, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 16;
const Y = 0.105;           // the height of the middles of the Earth and the Moon above the desk
const EARTH = 0.031;
const MOON = 0.021;
const R = 0.15;            // the radius of the Moon's path
const PY = 0.25, PR = 0.042; // the plate "what we see from the Earth": its middle and its radius
// where the Moon is held, as a share of its path from the new Moon (at +x, towards the Sun), anticlockwise seen from above
const AT: Record<number, number> = { 1: 0, 2: 0.125, 3: 0.25, 4: 0.375, 5: 0.5 };

// (the first line is the longest, so the card keeps one size whatever the second line says)
function phaseName(s: number): string {
  const near = (x: number, w: number) => Math.abs(s - x) < w;
  if (s < 0.035 || s > 0.965) return 'From the Earth we see\nnew Moon';
  if (near(0.5, 0.035)) return 'From the Earth we see\nfull Moon';
  if (near(0.25, 0.03) || near(0.75, 0.03)) return 'From the Earth we see\nhalf Moon';
  if (s < 0.25) return 'From the Earth we see\nwaxing crescent';
  if (s < 0.5) return 'From the Earth we see\nwaxing gibbous';
  if (s < 0.75) return 'From the Earth we see\nwaning gibbous';
  return 'From the Earth we see\nwaning crescent';
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.19, '#1f2747', 'ink'));
  const own: { dispose(): void }[] = [];

  // sunlight: arrows that stream in from the Sun's side, all the same way (the Sun is very far away)
  const rays: Group[] = [];
  for (let i = 0; i < 5; i++) {
    const g = kit.group(kit.arrow(kit.v(0.025, 0, 0), kit.v(-0.025, 0, 0), 'yellow', 0.0032, { glow: 0.9 }));
    g.userData.z = (i - 2) * 0.062;
    g.traverse((o) => { o.castShadow = false; });
    rays.push(g); root.add(g);
  }
  const sunNote = kit.label('Sunlight', { height: 0.014 }); sunNote.position.set(0.218, Y + 0.05, 0); root.add(sunNote);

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
  const shade = kit.mat('ink', { opacity: 0.62, both: true, rough: 1 });
  const earthNight = kit.dome(EARTH * 1.035, shade, 28); earthNight.castShadow = false;
  earthNight.rotation.z = Math.PI / 2; // the dome's round side points to -x, away from the Sun
  const earth = kit.group(spin, earthNight); earth.position.y = Y;
  const post = kit.cyl(0.0025, Y, kit.mat('grey')); post.position.y = Y / 2;
  const earthNote = kit.label('Earth', { height: 0.013 }); earthNote.position.set(0, 0.034, 0.055);
  root.add(earth, post, earthNote);

  // the Moon's path, and the Moon: it keeps the same face to the Earth, and its dark half faces away from the Sun
  const path = kit.ring(R, 0.0016, kit.mat('white', { opacity: 0.7 })); path.position.y = Y; path.castShadow = false;
  root.add(path);
  const face = kit.group();
  face.add(kit.ball(MOON, kit.mat('#ece8dc', { rough: 0.95 }), 28));
  const pit = kit.mat('#b9b4a6', { rough: 1 });
  for (const [lat, lon, k] of [[0.3, Math.PI, 0.34], [-0.5, Math.PI + 0.7, 0.26], [0.1, Math.PI - 0.9, 0.22], [0.8, 0.6, 0.3], [-0.3, -0.5, 0.28], [-0.9, 2.2, 0.24]] as const) {
    const r = MOON * k, c = kit.ball(r, pit, 10);
    c.position.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).multiplyScalar(MOON * 1.03 - r);
    face.add(c);
  }
  const moonNight = kit.dome(MOON * 1.06, kit.mat('#14161f', { opacity: 0.84, both: true, rough: 1 }), 24); moonNight.castShadow = false;
  moonNight.rotation.z = Math.PI / 2;
  const moon = kit.group(face, moonNight);
  const moonNote = kit.label('Moon', { height: 0.013 }); moonNote.position.set(0, MOON + 0.022, 0); moon.add(moonNote);
  root.add(moon);

  // the way we look at the Moon from the Earth
  const look = kit.arrow(kit.v(), kit.v(0.01, 0, 0), 'sky', 0.0022);
  const lookNote = kit.label('our view', { height: 0.011 });
  root.add(look, lookNote);

  // what we see from the Earth: a round plate above the Earth, the same on both of its sides. Each side is a dark
  // disc, a lit half disc, and an oval (lit or dark) that makes the curved edge between light and dark.
  const plate = kit.group(); plate.position.y = PY;
  const back = kit.cyl(PR * 1.09, 0.004, kit.mat('ink', { rough: 0.9 }), 48); back.rotation.x = Math.PI / 2;
  plate.add(back);
  const darkM = kit.mat('#2b3150', { rough: 1 }), litM = kit.mat('#fff4cf', { glow: 0.45, rough: 1 });
  const round = new CircleGeometry(PR, 48), half = new CircleGeometry(PR, 32, -Math.PI / 2, Math.PI);
  own.push(round, half);
  const disc = (g: CircleGeometry, m: typeof darkM, z: number) => { const x = new Mesh(g, m); x.position.z = z; x.castShadow = false; return x; };
  const sides: { lit: Mesh; ovalLit: Mesh; ovalDark: Mesh }[] = [];
  for (const s of [0, 1]) {
    const lit = disc(half, litM, 0.0008), ovalLit = disc(round, litM, 0.0016), ovalDark = disc(round, darkM, 0.0016);
    const side = kit.group(disc(round, darkM, 0), lit, ovalLit, ovalDark);
    side.position.z = s ? -0.0022 : 0.0022; side.rotation.y = s ? Math.PI : 0; // the back is the front turned round: it reads right from behind too
    plate.add(side); sides.push({ lit, ovalLit, ovalDark });
  }
  root.add(plate);
  // a "thought" from the Earth up to the plate
  for (const [y, r] of [[Y + EARTH + 0.014, 0.0045], [Y + EARTH + 0.03, 0.006], [Y + EARTH + 0.049, 0.0075]] as const) {
    const dot = kit.ball(r, kit.mat('white', { rough: 0.9 }), 12); dot.position.set(0, y, 0); dot.castShadow = false; root.add(dot);
  }
  const seen = kit.label(kit.exporting ? 'Seen from the Earth' : phaseName(0), { height: 0.0125 });
  seen.position.set(0, PY + PR + 0.03, 0); root.add(seen);

  let share = 0; // where the Moon is on its path: 0 new, 0.25 half (waxing), 0.5 full
  const from = new Vector3(), to = new Vector3(), dir = new Vector3();
  return {
    root,
    update({ t, dt, step, exporting }) {
      const hold = exporting ? undefined : AT[step];
      if (exporting) share = (t / LOOP) % 1;
      else if (hold === undefined) share = (share + dt / LOOP) % 1;
      else {
        let d = hold - share; d -= Math.round(d);
        if (d < -0.4) d += 1; // from full back to new: go on round, the way the Moon really goes
        share = (share + d * Math.min(1, dt * 2.4) + 1) % 1;
      }
      const a = share * TAU, c = Math.cos(a);
      moon.position.set(Math.cos(a) * R, Y, -Math.sin(a) * R);
      face.rotation.y = a;
      spin.rotation.y = (t / LOOP) * TAU * 6;

      // sunlight streams in
      for (let i = 0; i < rays.length; i++) {
        const g = rays[i]!, k = (t / 2 + i * 0.37) % 1;
        g.position.set(0.232 - k * 0.032, Y, g.userData.z as number);
        g.scale.setScalar(Math.max(0.001, smooth(0, 0.08, k) * (1 - smooth(0.92, 1, k))));
      }

      // our view: from the Earth to the Moon
      dir.set(Math.cos(a), 0, -Math.sin(a));
      from.set(0, Y, 0).addScaledVector(dir, EARTH * 1.12); to.copy(moon.position).addScaledVector(dir, -MOON * 1.35);
      look.set(from, to);
      lookNote.position.copy(from).lerp(to, 0.5); lookNote.position.x += dir.z * 0.055; lookNote.position.z -= dir.x * 0.055; lookNote.position.y += 0.008;

      // the plate: the lit half is on the right while the Moon grows, on the left while it shrinks
      const growing = share < 0.5, w = Math.max(0.001, Math.abs(c));
      for (const s of sides) {
        s.lit.rotation.z = growing ? 0 : Math.PI;
        s.lit.visible = c < 0.999;
        s.ovalDark.visible = c > 0; s.ovalLit.visible = c <= 0;
        s.ovalDark.scale.x = w; s.ovalLit.scale.x = w;
      }
      if (!exporting) seen.set(phaseName(share));
    },
    dispose() { for (const x of own) x.dispose(); },
  };
}
