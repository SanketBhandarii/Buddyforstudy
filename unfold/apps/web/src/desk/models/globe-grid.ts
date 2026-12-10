// A globe on a foot, turning from west to east. On it: the Equator, the two Tropics and the two polar circles as
// rings, and meridians as half rings from pole to pole, the Prime Meridian marked. Steps light up one family of lines
// at a time. A yellow ring is the parallel of the latitude slider; in the last step a yellow meridian (the longitude
// slider) crosses it at a red marker, the place with that latitude and longitude.
// The kit has no half ring, so the meridians are made here.
import { Mesh, TorusGeometry, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { TAU, clamp, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 16;
const RG = 0.1;                    // the globe's radius
const CY = 0.145;                  // the height of its middle above the desk
const LINES = RG * 1.022;          // the lines lie just above the land
const DEG = Math.PI / 180;
const FRONT = -1.25;               // the turn at which longitude 0 faces the reader's first view
// the land, as round patches: [latitude, longitude, how wide in degrees]; the last two are ice
const LAND: [number, number, number][] = [
  [50, -100, 20], [36, -96, 14], [63, -130, 13], [22, -101, 8], [62, -80, 9],
  [-5, -60, 16], [-24, -60, 11], [-42, -68, 6],
  [16, 8, 17], [6, 26, 13], [-14, 25, 13], [-28, 24, 8],
  [49, 12, 10], [60, 38, 14], [56, 80, 19], [62, 118, 17], [36, 98, 17], [24, 78, 10], [27, 47, 10], [15, 103, 7],
  [-25, 134, 12],
  [75, -40, 9], [-90, 0, 21],
];

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.15));
  const own: BufferGeometry[] = [];
  const dir = (lat: number, lon: number, out: Vector3) => out.set(Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.sin(lat * DEG), -Math.cos(lat * DEG) * Math.sin(lon * DEG));
  const p = new Vector3();

  // the foot and the axis
  const foot = kit.cyl(0.055, 0.012, kit.mat('dark'), 40, 0.045); foot.position.y = 0.01;
  const axis = kit.cyl(0.0022, CY + RG + 0.02 - 0.016, kit.mat('metal', { metal: 0.4, rough: 0.4 })); axis.position.y = (CY + RG + 0.02 + 0.016) / 2;
  root.add(foot, axis);

  // the globe: sea, land and ice
  const globe = kit.group(); globe.position.y = CY; root.add(globe);
  globe.add(kit.ball(RG, kit.mat('#3b82e0', { rough: 0.55 }), 56));
  const landM = kit.mat('#58b368', { rough: 0.9 }), iceM = kit.mat('white', { rough: 0.5 });
  LAND.forEach(([lat, lon, wide], i) => {
    // a ball that comes 1.5 mm out of the sea, as a round patch `wide` degrees to each side
    const out = 0.015, x = Math.cos(wide * DEG), r = (((1 + out) ** 2 + 1 - 2 * (1 + out) * x) / (2 * (1 + out - x))) * RG;
    const blob = kit.ball(r, i >= LAND.length - 2 ? iceM : landM, 28); blob.castShadow = false;
    blob.position.copy(dir(lat, lon, p)).multiplyScalar((1 + out) * RG - r);
    globe.add(blob);
  });

  // parallels of latitude: rings
  const parallel = (lat: number, color: string, thick: number) => {
    const r = kit.ring(LINES * Math.cos(lat * DEG), thick, kit.mat(color, { rough: 0.6 }), 72); r.position.y = LINES * Math.sin(lat * DEG); r.castShadow = false;
    globe.add(r); return r;
  };
  const equator = parallel(0, 'red', 0.0022);
  const named = [parallel(23.5, 'orange', 0.0017), parallel(-23.5, 'orange', 0.0017), parallel(66.5, 'pink', 0.0017), parallel(-66.5, 'pink', 0.0017)];
  // meridians of longitude: half rings from the South Pole to the North Pole
  const halfRing = (lon: number, m: Material, thick: number, radius = LINES) => {
    const g = new TorusGeometry(radius, thick, 6, 44, Math.PI); own.push(g);
    const arc = new Mesh(g, m); arc.rotation.z = -Math.PI / 2; // from pole to pole through longitude 0
    const turn = kit.group(arc); turn.rotation.y = lon * DEG;
    globe.add(turn); return turn;
  };
  const meridians: Object3D[] = [];
  for (let k = 1; k < 12; k++) meridians.push(halfRing(k * 30, kit.mat('white', { rough: 0.6 }), 0.0011));
  const prime = halfRing(0, kit.mat('purple', { rough: 0.6 }), 0.0024);

  // the reader's own parallel and meridian, and the place where they cross
  const bright = kit.mat('yellow', { glow: 0.75, rough: 0.6 });
  const myLat = kit.ring(RG * 1.03, 0.0026, bright, 72); myLat.castShadow = false; globe.add(myLat);
  const myLon = halfRing(0, bright, 0.0026, RG * 1.03);
  const pin = kit.ball(0.007, kit.mat('red', { rough: 0.4 }), 18); globe.add(pin);
  const pinNote = kit.label('29°N, 77°E', { height: 0.0125, bg: '#fff3c4' }); globe.add(pinNote);

  // the two halves that the Equator makes: see-through caps, shown in turn
  const capM = kit.mat('yellow', { opacity: 0.26, rough: 1 });
  const north = kit.dome(RG * 1.045, capM, 40), south = kit.dome(RG * 1.045, capM, 40); south.rotation.x = Math.PI;
  north.castShadow = south.castShadow = false; north.position.y = south.position.y = CY;
  root.add(north, south);

  // the names. Those of the parallels stand still beside the globe: north ones on the left, south ones on the right.
  const beside = (text: string, lat: number, side: 1 | -1) => {
    const l = kit.label(text, { height: 0.0108 });
    l.position.set(side * (LINES * Math.cos(lat * DEG) + 0.012 + l.scale.x / 2), CY + LINES * Math.sin(lat * DEG), 0);
    root.add(l); return l;
  };
  const equatorNote = beside('Equator 0°', 0, 1);
  const namedNotes = [beside('Tropic of Cancer\n23.5°N', 23.5, -1), beside('Tropic of Capricorn\n23.5°S', -23.5, 1), beside('Arctic Circle\n66.5°N', 66.5, -1), beside('Antarctic Circle\n66.5°S', -66.5, 1)];
  const northPole = kit.label('North Pole', { height: 0.0115 }); northPole.position.set(0, CY + RG + 0.04, 0);
  const southPole = kit.label('South Pole', { height: 0.0115 }); southPole.position.set(-0.075, CY - RG - 0.012, 0.03);
  const northHalf = kit.label('Northern\nHemisphere', { height: 0.0115, bg: '#fff3c4' }); northHalf.position.set(-RG - 0.055, CY + 0.055, 0);
  const southHalf = kit.label('Southern\nHemisphere', { height: 0.0115, bg: '#fff3c4' }); southHalf.position.set(-RG - 0.05, CY - 0.055, 0);
  const myLatNote = kit.label('29°N', { height: 0.0125, bg: '#fff3c4' });
  root.add(northPole, southPole, northHalf, southHalf, myLatNote);
  const primeNote = kit.label('Prime Meridian\n0°', { height: 0.0112 }); primeNote.position.copy(dir(-36, 0, p)).multiplyScalar(RG + 0.022); globe.add(primeNote);

  const show = (list: Object3D[], on: boolean) => { for (const o of list) o.visible = on; };
  let turn = FRONT - 0.5; // how far the globe has turned
  let saidLat = 29, saidLon = 77; // the numbers the two notes show now
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const s = exporting ? 0 : step;
      const lat = clamp(values.lat ?? 29, 0, 90), lon = clamp(values.lon ?? 77, 0, 180);

      // the globe turns from west to east; in the last two steps it only sways, so that the lines talked about stay in view
      if (exporting) turn = FRONT - 0.5 + (t / LOOP) * TAU;
      else if (s < 3) turn += (dt / LOOP) * TAU;
      else {
        let d = FRONT - (s === 4 ? lon * DEG : 0.25) + 0.42 * Math.sin(t * 0.55) - turn; d -= Math.round(d / TAU) * TAU;
        turn += d * Math.min(1, dt * 3);
      }
      globe.rotation.y = turn;

      // the reader's parallel and meridian
      const c = Math.max(0.02, Math.cos(lat * DEG)), y = Math.sin(lat * DEG);
      myLat.scale.set(c, c, 1); myLat.position.y = RG * 1.03 * y;
      myLon.rotation.y = lon * DEG;
      dir(lat, lon, p);
      pin.position.copy(p).multiplyScalar(RG * 1.035);
      pinNote.position.copy(p).multiplyScalar(RG + 0.03); pinNote.position.y += 0.024;
      myLatNote.position.set(RG * 1.03 * c + 0.014 + myLatNote.scale.x / 2, CY + RG * 1.03 * y + 0.012, 0);
      if (!exporting && (lat !== saidLat || lon !== saidLon)) { saidLat = lat; saidLon = lon; pinNote.set(`${Math.round(lat)}°N, ${Math.round(lon)}°E`); myLatNote.set(`${Math.round(lat)}°N`); }

      // what each step shows
      show(named, s === 0 || s === 2 || s === 4);
      show(meridians, s === 0 || s === 3 || s === 4); prime.visible = s === 0 || s === 3 || s === 4;
      equator.visible = true;
      myLat.visible = s === 2 || s === 4; myLon.visible = s === 4;
      pin.visible = pinNote.visible = s === 4;
      const beat = Math.floor(t / 2.5) % 2;
      north.visible = s === 1 && beat === 0; south.visible = s === 1 && beat === 1;
      northHalf.visible = southHalf.visible = s === 1;
      northPole.visible = southPole.visible = s <= 1;
      equatorNote.visible = s <= 2;
      show(namedNotes, s === 2);
      myLatNote.visible = s === 2;
      primeNote.visible = s === 0 || s === 3;
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
