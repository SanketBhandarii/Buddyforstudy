// The Earth with a slice cut out, so its layers show: the crust, the mantle, the outer core, the inner core.
// The globe turns; each step slides one layer a little out of the cut faces (the inner core swells) and names it.
// The kit has no ball with a slice missing and no flat band with a thickness, so those two are made here.
import { ExtrudeGeometry, Mesh, RingGeometry, Shape, SphereGeometry, Vector3, type BufferGeometry, type Group, type Material, type Object3D } from 'three';
import { TAU, seeded, smooth, type Kit, type Label } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 20;
const RG = 0.13;                 // the globe's radius
const CY = RG + 0.032;           // the height of its middle above the desk
// where each layer ends, from the middle (the mantle and the cores are to scale; the crust is drawn far too thick)
const R_MANTLE = 0.121, R_OUTER = 0.071, R_INNER = 0.026;
const CUT = (110 * Math.PI) / 180; // how wide the slice is
const HOME = 0.32;               // the turn at which the cut faces the reader's first view
const LIFT = 0.008;              // a layer comes this far out of the cut face when its step is on

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.17));
  const own: BufferGeometry[] = [];
  const mesh = (g: BufferGeometry, m: Material) => { own.push(g); const x = new Mesh(g, m); x.castShadow = true; return x; };

  // a small foot, so the globe reads as a model standing on the desk
  const foot = kit.cyl(0.055, 0.012, kit.mat('dark'), 40, 0.045); foot.position.y = 0.01;
  const neck = kit.cyl(0.009, 0.02, kit.mat('dark')); neck.position.y = 0.025;
  root.add(foot, neck);

  const globe = kit.group(); globe.position.y = CY; root.add(globe);
  // The slice is cut round +z (of the globe): the faces of the cut are the two half discs that meet on the axis.
  const from = Math.PI / 2 + CUT / 2, span = TAU - CUT;
  globe.add(mesh(new SphereGeometry(RG, 64, 48, from, span), kit.mat('blue', { rough: 0.55 })));
  const ice = kit.mat('white', { rough: 0.5 });
  globe.add(mesh(new SphereGeometry(RG * 1.004, 48, 5, from, span, 0, 0.3), ice), mesh(new SphereGeometry(RG * 1.004, 48, 5, from, span, Math.PI - 0.3, 0.3), ice));
  // land: low round patches, none of them across the cut
  const sA = Math.sin(CUT / 2), cA = Math.cos(CUT / 2), rnd = seeded(23), land = kit.mat('green', { rough: 0.9 }), p = new Vector3();
  for (let made = 0, tries = 0; made < 22 && tries < 900; tries++) {
    const lat = (rnd() - 0.5) * 2.1, lon = rnd() * TAU, r = RG * (0.13 + rnd() * 0.12); // small, so that none reaches deep into the globe
    p.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)).multiplyScalar(RG * 1.022 - r);
    const sideA = -cA * p.x + sA * p.z, sideB = cA * p.x + sA * p.z; // how far it is in front of each cut face
    if (sideA > -r - 0.004 && sideB > -r - 0.004) continue;
    const blob = kit.ball(r, land, 16); blob.position.copy(p); globe.add(blob); made++;
  }

  // the two cut faces: in a `side`, x runs from the axis out to the rim, y is up, z comes out of the face
  const sides = [kit.group(), kit.group()] as const;
  sides[0].rotation.y = -(Math.PI / 2 - CUT / 2); sides[1].rotation.y = Math.PI / 2 - CUT / 2;
  globe.add(sides[0], sides[1]);
  const at = (side: 0 | 1, u: number, v: number, s: number) => kit.v(side ? -u : u, v, s);
  // The cut is stepped: each deeper layer lies a little further back, so every layer shows an edge and the inner
  // core shows as a ball. A band is a thick half ring; its top is the cut face of its layer.
  // (A band that lies back reaches a little past the axis, to meet the band of the other face in the corner.)
  const band = (inner: number, outer: number, deep: number, past: number) => {
    const sh = new Shape(), a = Math.PI / 2 + past;
    sh.absarc(0, 0, outer, -a, a, false);
    sh.absarc(0, 0, inner, a, -a, true);
    sh.closePath();
    const g = new ExtrudeGeometry(sh, { depth: deep, bevelEnabled: false, curveSegments: 28 });
    own.push(g);
    return g;
  };

  type Layer = { parts: Group[]; level: number; notes: Object3D[]; name: Label; fact: Label };
  const ink = kit.mat('ink');
  const layer = (side: 0 | 1, inner: number, outer: number, level: number, deep: number, m: Material, title: string, fact: string, up: boolean): Layer => {
    const g = band(inner, outer, deep, level < 0 ? 0.27 : 0);
    const parts = ([0, 1] as const).map((s) => {
      const b = new Mesh(g, m); b.position.z = -deep; b.castShadow = false; if (s) b.rotation.z = Math.PI;
      const part = kit.group(b); part.position.z = level; sides[s].add(part);
      return part;
    });
    // its name, with a line to the band
    const a = (up ? 40 : -40) * (Math.PI / 180), mid = (Math.max(inner, R_INNER) + outer) / 2;
    const on = at(side, Math.cos(a) * mid, Math.sin(a) * mid, 0.0005), card = at(side, Math.cos(a) * (RG + 0.036), Math.sin(a) * (RG + 0.036), 0.016);
    const dot = kit.ball(0.004, ink, 10); dot.position.copy(on); dot.castShadow = false;
    const line = kit.rod(on, card, 0.0012, ink); line.castShadow = false;
    const name = kit.label(title, { height: 0.0135 }), more = kit.label(`${title}\n${fact}`, { height: 0.0125 });
    name.position.copy(card); more.position.copy(card);
    parts[side]!.add(dot, line, name, more);
    return { parts, level, notes: [dot, line], name, fact: more };
  };
  const rock = kit.mat('brown', { rough: 0.9 });
  const layers: Layer[] = [
    layer(0, R_MANTLE, 0.1292, 0, 0.0115, rock, 'Crust', '5 to 35 km thick', true),
    // (a deeper band reaches a little way under the band outside it, and the outer core's under the ball, so no gap opens)
    layer(1, R_OUTER, R_MANTLE + 0.0015, -0.003, 0.022, kit.mat('red', { rough: 0.8 }), 'Mantle', '2,900 km thick', true),
    layer(0, R_INNER - 0.005, R_OUTER + 0.0015, -0.009, 0.012, kit.mat('orange', { rough: 0.6 }), 'Outer core', 'liquid metal', false),
  ];
  // the rim of the cut, just behind the crust's band (a band as wide as the globe would poke out through the sea)
  const rim = new RingGeometry(0.127, RG, 48, 1, -Math.PI / 2, Math.PI); own.push(rim);
  for (const s of [0, 1] as const) { const x = new Mesh(rim, rock); x.position.z = -0.0006; x.castShadow = false; if (s) x.rotation.z = Math.PI; sides[s].add(x); }
  // the inner core is a whole ball; its name hangs on the other cut face
  const core = kit.ball(R_INNER, kit.mat('yellow', { glow: 0.55, rough: 0.6 }), 32); core.castShadow = false;
  globe.add(core);
  {
    const on = at(1, 0.011, -0.009, 0.0225), card = at(1, Math.cos(-0.7) * (RG + 0.036), Math.sin(-0.7) * (RG + 0.036), 0.016);
    const line = kit.rod(on, card, 0.0012, ink); line.castShadow = false;
    const name = kit.label('Inner core', { height: 0.0135 }), more = kit.label('Inner core\nsolid metal', { height: 0.0125 });
    name.position.copy(card); more.position.copy(card);
    const part = kit.group(line, name, more); sides[1].add(part);
    layers.push({ parts: [part], level: 0, notes: [line], name, fact: more });
  }

  // from the ground to the centre
  const a0 = at(0, RG + 0.02, 0, 0.004), a1 = at(0, R_INNER + 0.003, 0, 0.004), tip = new Vector3();
  const dive = kit.arrow(a0, a1, 'ink', 0.003);
  const far = kit.label('6,400 km\nto the centre', { height: 0.0125 }); far.position.copy(at(0, RG + 0.04, 0.05, 0.012));
  sides[0].add(dive, far);

  let turn = HOME;
  const out = [0, 0, 0, 0];
  return {
    root,
    update({ t, dt, step, exporting }) {
      // the globe turns all the way round in the first step; after that it sways, so the cut stays in view
      if (exporting) turn = HOME + (t / LOOP) * TAU;
      else if (step === 0) turn += (dt / LOOP) * TAU;
      else {
        let d = HOME + 0.3 * Math.sin((t * TAU) / 7) - turn; d -= TAU * Math.round(d / TAU);
        turn += d * Math.min(1, dt * 3);
      }
      globe.rotation.y = turn;

      const all = exporting || step === 0 || step === 5;
      for (let i = 0; i < 4; i++) {
        const on = !exporting && step === i + 1;
        out[i] = exporting ? 0 : out[i]! + ((on ? 1 : 0) - out[i]!) * Math.min(1, dt * 5);
        const k = out[i]! * (0.8 + 0.2 * Math.sin(t * 3.2)), l = layers[i]!;
        if (i < 3) for (const part of l.parts) part.position.z = l.level + k * LIFT;
        else core.scale.setScalar(1 + k * 0.22);
        l.name.visible = all; l.fact.visible = on;
        for (const n of l.notes) n.visible = all || on;
      }

      const deep = !exporting && step === 5;
      dive.visible = deep; far.visible = deep;
      if (deep) { tip.copy(a0).lerp(a1, 0.25 + 0.75 * smooth(0, 0.6, (t / 4) % 1)); dive.set(a0, tip); }
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
