// Dispersion: a narrow beam of white light goes through a glass prism and comes out as seven colours on a screen.
// The path of each colour is worked out with the law of refraction; only the glass's change from red to violet is made
// larger than real (1.46 to 1.62), so that the fan of colours is wide enough to see.
// The kit has no three-sided block, so the prism's shape is made here with three.js and a kit material.
import { CurvePath, CylinderGeometry, LineCurve3, Mesh, type Vector3 } from 'three';
import { TAU, type Flow, type Kit } from '../kit';
import type { DeskModel } from '../types';

const SIDE = 0.12, TALL = (SIDE * Math.sqrt(3)) / 2;  // the prism's three-sided face
const Y0 = 0.05;                                      // the height of the block the prism stands on
const DEPTH = 0.07;
const XS = 0.16;                                      // where the screen is
const RISE = (20 * Math.PI) / 180;                    // the beam climbs at 20 degrees: it meets the glass at 50 degrees to the normal
const BEAM = 0.12;
const COLOURS = [
  { name: 'red', hex: '#ff4a3d' }, { name: 'orange', hex: '#ff9a2e' }, { name: 'yellow', hex: '#ffe04a' }, { name: 'green', hex: '#3fd16b' },
  { name: 'blue', hex: '#3d8bff' }, { name: 'indigo', hex: '#5a4be0' }, { name: 'violet', hex: '#a44bff' },
];
const INDEX = (i: number) => 1.46 + (0.16 * i) / 6;   // how strongly the glass bends each colour: red the least, violet the most
const BEAT = 0.25;                                    // seconds for a dash of light to reach the place of the one ahead

/** the law of refraction: the new direction of a ray (dx, dy) that crosses a face whose normal (nx, ny) points towards
 *  the side the ray comes from; `eta` is the index it leaves divided by the index it enters */
function bend(dx: number, dy: number, nx: number, ny: number, eta: number): [number, number] {
  const cosi = -(dx * nx + dy * ny), k = 1 - eta * eta * (1 - cosi * cosi), m = eta * cosi - Math.sqrt(Math.max(0, k));
  return [eta * dx + m * nx, eta * dy + m * ny];
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.22, '#1f2747', 'ink'));
  // a dark board behind, so that the light shows; it is smoked glass, so the light also shows from the back
  const board = kit.box(0.42, 0.185, 0.005, kit.mat('#0f1430', { rough: 0.95, opacity: 0.8 })); board.position.set(-0.01, 0.0965, -0.062); board.castShadow = false;
  root.add(board);

  // the prism on its block
  const block = kit.box(SIDE + 0.02, Y0 - 0.004, DEPTH + 0.012, kit.mat('dark', { rough: 0.8 })); block.position.y = 0.004 + (Y0 - 0.004) / 2;
  const prismGeo = new CylinderGeometry(SIDE / Math.sqrt(3), SIDE / Math.sqrt(3), DEPTH, 3).toNonIndexed(); prismGeo.computeVertexNormals();
  const prism = new Mesh(prismGeo, kit.mat('glass', { opacity: 0.36, rough: 0.1, both: true }));
  prism.rotation.x = -Math.PI / 2; prism.position.y = Y0 + TALL / 3; // one corner up, the three-sided face to the reader
  root.add(block, prism);
  const A = kit.v(0, Y0 + TALL, 0), B = kit.v(-SIDE / 2, Y0, 0), C = kit.v(SIDE / 2, Y0, 0);
  const rim = kit.mat('sky', { rough: 0.3 });
  for (const z of [DEPTH / 2, -DEPTH / 2]) for (const [p, q] of [[A, B], [B, C], [C, A]] as const) root.add(kit.rod(kit.v(p.x, p.y, z), kit.v(q.x, q.y, z), 0.0013, rim));
  for (const p of [A, B, C]) root.add(kit.rod(kit.v(p.x, p.y, DEPTH / 2), kit.v(p.x, p.y, -DEPTH / 2), 0.0013, rim));

  // the path of the light
  const d0: [number, number] = [Math.cos(RISE), Math.sin(RISE)];
  const P = kit.v(B.x + 0.45 * (A.x - B.x), B.y + 0.45 * (A.y - B.y), 0);            // where the beam meets the first face
  const S0 = kit.v(P.x - BEAM * d0[0], P.y - BEAM * d0[1], 0);                       // where it leaves the lamp
  const n1: [number, number] = [-Math.sqrt(3) / 2, 0.5], n2: [number, number] = [Math.sqrt(3) / 2, 0.5]; // the two faces' normals, pointing out of the glass
  const white = kit.mat('#fffbe8', { glow: 1, rough: 1 });
  const beam = kit.rod(S0, P, 0.0026, white); beam.castShadow = false;
  root.add(beam);
  const whiteFlow = kit.flow(new LineCurve3(S0, P), 5, 0.0048, white, false);
  root.add(whiteFlow.mesh);

  const screen = kit.group(); screen.position.set(XS, 0, 0); screen.rotation.y = (50 * Math.PI) / 180; // turned a little to the reader
  const sheet = kit.box(0.004, 0.125, 0.1, kit.mat('white', { rough: 0.9, glow: 0.3 })); sheet.position.y = 0.004 + 0.0625;
  screen.add(sheet);
  root.add(screen);

  type Ray = { parts: Mesh[]; flow: Flow; patch: Mesh; E: Vector3; S: Vector3 };
  const rays: Ray[] = COLOURS.map((c, i) => {
    const n = INDEX(i), m = kit.mat(c.hex, { glow: 0.95, rough: 1 });
    const d1 = bend(d0[0], d0[1], n1[0], n1[1], 1 / n);
    // where it meets the second face (the line from A to C)
    const ex = C.x - A.x, ey = C.y - A.y, k = ((A.x - P.x) * ey - (A.y - P.y) * ex) / (d1[0] * ey - d1[1] * ex);
    const E = kit.v(P.x + d1[0] * k, P.y + d1[1] * k, 0);
    const d2 = bend(d1[0], d1[1], -n2[0], -n2[1], n);
    const S = kit.v(XS - 0.003, E.y + (d2[1] / d2[0]) * (XS - 0.003 - E.x), 0);
    const inside = kit.rod(P, E, 0.0015, m), outside = kit.rod(E, S, 0.0017, m); inside.castShadow = outside.castShadow = false;
    const path = new CurvePath<Vector3>(); path.add(new LineCurve3(P, E)); path.add(new LineCurve3(E, S));
    const flow = kit.flow(path, 7, 0.0038, m, false);
    const patch = kit.box(0.0016, 0.0072, 0.036, m); patch.position.set(-0.0028, S.y, 0); patch.castShadow = false;
    screen.add(patch);
    root.add(inside, outside, flow.mesh);
    return { parts: [inside, outside], flow, patch, E, S };
  });
  const mid = rays[3]!, red = rays[0]!, violet = rays[6]!;

  // the lamp: a small torch on a post
  const lamp = kit.group(); lamp.position.copy(S0); lamp.rotation.z = RISE - Math.PI / 2;
  const body = kit.cyl(0.015, 0.05, kit.mat('dark', { rough: 0.5 }), 24); body.position.y = -0.026;
  const lens = kit.cyl(0.011, 0.004, kit.mat('yellow', { glow: 0.9 }), 24); lens.position.y = -0.001;
  lamp.add(body, lens);
  const postTop = kit.v(S0.x - 0.026 * d0[0], S0.y - 0.026 * d0[1], 0);
  const post = kit.rod(kit.v(postTop.x, 0.004, 0), postTop, 0.003, kit.mat('grey'));
  const foot = kit.cyl(0.02, 0.005, kit.mat('dark'), 24); foot.position.set(postTop.x, 0.0065, 0);
  root.add(lamp, post, foot);

  // things that are pointed out in the steps
  const hintMat = kit.mat('white', { opacity: 0.55, rough: 1 });
  const straight = kit.rod(P, kit.v(P.x + 0.175 * d0[0], P.y + 0.175 * d0[1], 0), 0.0012, hintMat); straight.castShadow = false; // the way the beam would go with no prism
  const normalIn = kit.rod(kit.v(P.x + n1[0] * 0.04, P.y + n1[1] * 0.04, 0), kit.v(P.x - n1[0] * 0.03, P.y - n1[1] * 0.03, 0), 0.0011, hintMat); normalIn.castShadow = false;
  const normalOut = kit.rod(kit.v(mid.E.x + n2[0] * 0.04, mid.E.y + n2[1] * 0.04, 0), kit.v(mid.E.x - n2[0] * 0.03, mid.E.y - n2[1] * 0.03, 0), 0.0011, hintMat); normalOut.castShadow = false;
  const markMat = kit.mat('orange', { glow: 0.7 });
  const markIn = kit.ring(0.011, 0.0017, markMat, 40); markIn.rotation.x = 0; markIn.position.set(P.x, P.y, 0.002); markIn.castShadow = false;
  const markOut = kit.ring(0.011, 0.0017, markMat, 40); markOut.rotation.x = 0; markOut.position.set(mid.E.x, mid.E.y, 0.002); markOut.castShadow = false;
  root.add(straight, normalIn, normalOut, markIn, markOut);

  const text = (t: string, x: number, y: number, z: number, o: Parameters<Kit['label']>[1] = {}) => { const l = kit.label(t, { height: 0.0115, ...o }); l.position.set(x, y, z); root.add(l); return l; };
  const lWhite = text('white light', S0.x + 0.02, S0.y + 0.058, 0.01);
  const lPrism = text('glass prism', 0, A.y + 0.022, 0);
  const lScreen = text('screen', XS + 0.005, 0.15, 0);
  const lIn = text('bends as it enters', P.x - 0.05, P.y + 0.055, 0.02);
  const lNo = text('with no prism', P.x + 0.15, P.y + 0.085, 0, { bold: false });
  const lOut = text('bends again', mid.E.x + 0.055, mid.E.y + 0.045, 0.02);
  const lRed = text('red', XS + 0.062, red.S.y + 0.01, 0.05, { color: '#d92c20' });
  const lViolet = text('violet', XS + 0.066, violet.S.y - 0.008, 0.05, { color: '#7a2be0' });
  const lLeast = text('red bends least', 0.085, red.S.y + 0.062, 0.02, { color: '#d92c20' });
  const lMost = text('violet bends most', 0.06, 0.016, 0.06, { color: '#7a2be0' });

  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step;
      // dashes of light run along the rays; a white dash reaches the glass just as the coloured ones set off
      whiteFlow.set(t / (5 * BEAT));
      const phase = t / (7 * BEAT);
      for (let i = 0; i < rays.length; i++) {
        const r = rays[i]!;
        const on = s !== 4 || i === 0 || i === 6; // the last step keeps only red and violet, to compare them
        r.parts[0]!.visible = r.parts[1]!.visible = r.flow.mesh.visible = on;
        if (on) r.flow.set(phase);
        // the spectrum step: each colour of the band widens in turn, from violet up to red
        const turn = s === 3 ? Math.max(0, 1 - Math.abs((((t * 2.2) % 9) - 1) - (6 - i)) / 1.2) : 0;
        r.patch.scale.set(1, 1, 1 + 0.9 * turn);
      }
      const beat = 1 + 0.22 * Math.sin(t * TAU * 0.8);
      markIn.visible = normalIn.visible = lIn.visible = s === 1;
      straight.visible = lNo.visible = s === 1 || s === 4;
      markOut.visible = normalOut.visible = lOut.visible = s === 2;
      markIn.scale.setScalar(beat); markOut.scale.setScalar(beat);
      lWhite.visible = lPrism.visible = lScreen.visible = s === 0;
      lRed.visible = lViolet.visible = s === 3;
      lLeast.visible = lMost.visible = s === 4;
    },
    dispose() { prismGeo.dispose(); },
  };
}
