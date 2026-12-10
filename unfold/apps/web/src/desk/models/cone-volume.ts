// A cone and a cylinder with the same base and the same height. The cone is filled with sand, lifted, tipped and
// poured into the cylinder three times; the level rises by a third each time. Volume of a cone = 1/3 of the cylinder's.
// The kit has no open (hollow) cone or pipe, so the two glass vessels are made here with three.js and kit materials.
import { ConeGeometry, CylinderGeometry, Mesh, Vector3 } from 'three';
import { TAU, lerp, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const R = 0.052, H = 0.145;          // the base radius and the height of both vessels
const FLOOR = 0.005;                 // just above the mat
const X_CONE = -0.088, X_CYL = 0.078;
const RS = R * 0.94, HS = H * 0.94;  // the sand: a little inside the glass, in the same proportion in both vessels
const TIP = (120 * Math.PI) / 180;   // how far the cone turns over to pour
// where the cone's point is while it pours: its lip is then just above the middle of the cylinder
const LIP_X = R * Math.cos(TIP) + H * Math.sin(TIP), LIP_Y = -R * Math.sin(TIP) + H * Math.cos(TIP);
const POUR_X = X_CYL - 0.012 - LIP_X, POUR_Y = FLOOR + H + 0.026 - LIP_Y;
const POUR = 5;                      // seconds for one fill-lift-tip-pour-return
const LOOP = 20;                     // three pours, a look at the full cylinder, and it empties to start again

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.19));
  const glass = kit.mat('glass', { opacity: 0.34, rough: 0.15, both: true }), edge = kit.mat('blue', { rough: 0.5 });
  const sand = kit.mat('sand', { rough: 0.95 }), sandDark = kit.mat('#d9b96f', { rough: 0.95 });

  // the cylinder: an open glass pipe on a glass floor, with marks at one third and two thirds
  const pipeGeo = new CylinderGeometry(R, R, H, 44, 1, true), cupGeo = new ConeGeometry(R, H, 44, 1, true);
  const cyl = kit.group(); cyl.position.set(X_CYL, FLOOR, 0);
  const pipe = new Mesh(pipeGeo, glass); pipe.position.y = H / 2;
  const floor = kit.cyl(R, 0.003, glass, 44); floor.position.y = 0.0015; floor.castShadow = false;
  const cylRim = kit.ring(R, 0.0019, edge, 64); cylRim.position.y = H;
  const cylFoot = kit.ring(R, 0.0019, edge, 64); cylFoot.position.y = 0.002;
  cyl.add(pipe, floor, cylRim, cylFoot);
  for (const k of [1, 2]) { const mark = kit.ring(R + 0.0006, 0.0011, kit.mat('ink'), 64); mark.position.y = 0.003 + (HS * k) / 3; mark.castShadow = false; cyl.add(mark); }
  const level = kit.cyl(RS, 1, sand, 44); level.visible = false;
  cyl.add(level);
  root.add(cyl);

  // the cone: a glass cup with its point down, resting in a ring on three legs
  const cone = kit.group();
  const cup = new Mesh(cupGeo, glass); cup.rotation.x = Math.PI; cup.position.y = H / 2;
  const coneRim = kit.ring(R, 0.0019, edge, 64); coneRim.position.y = H;
  const heap = kit.group(); // the sand in the cone: it grows from the point, and runs out at the lip
  const heapMesh = kit.cone(RS, HS, sand, 44); heapMesh.rotation.x = Math.PI; heapMesh.position.y = HS / 2;
  heap.add(heapMesh);
  cone.add(cup, coneRim, heap);
  root.add(cone);
  const legs = kit.group(); legs.position.set(X_CONE, 0, 0);
  const holdAt = 0.42, holdR = R * holdAt + 0.003, holdY = FLOOR + H * holdAt, legMat = kit.mat('dark');
  const hold = kit.ring(holdR, 0.0022, legMat, 40); hold.position.y = holdY;
  legs.add(hold);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; legs.add(kit.rod(kit.v(Math.cos(a) * holdR, holdY, Math.sin(a) * holdR), kit.v(Math.cos(a) * (holdR + 0.022), 0.004, Math.sin(a) * (holdR + 0.022)), 0.0022, legMat)); }
  root.add(legs);

  // the falling sand: a thin stream, and grains that run down it
  const stream = kit.cyl(0.0055, 1, sandDark, 12); stream.castShadow = false; stream.visible = false;
  const lipX = X_CYL - 0.012, lipY = FLOOR + H + 0.026;
  const grains = kit.flow([kit.v(lipX, lipY, 0), kit.v(lipX + 0.002, lipY - 0.05, 0), kit.v(lipX + 0.003, FLOOR + 0.004, 0)], 9, 0.0046, sand, false);
  grains.mesh.visible = false;
  root.add(stream, grains.mesh);

  // step 0: a ring that goes from one rim to the other (the same base), and a bar as tall as both (the same height)
  const hoop = kit.group();
  const hoopRing = kit.ring(R + 0.004, 0.0028, kit.mat('orange', { glow: 0.4 }), 64); hoopRing.castShadow = false;
  const hoopLabel = kit.label('the same base', { height: 0.012 }); hoopLabel.position.y = 0.03;
  hoop.add(hoopRing, hoopLabel);
  const barX = (X_CONE + X_CYL) / 2 - 0.004, barZ = 0.055;
  const bar = kit.group(
    kit.arrow(kit.v(barX, FLOOR + H / 2, barZ), kit.v(barX, FLOOR + H, barZ), 'teal', 0.0028),
    kit.arrow(kit.v(barX, FLOOR + H / 2, barZ), kit.v(barX, FLOOR, barZ), 'teal', 0.0028),
  );
  const barLabel = kit.label('the same\nheight', { height: 0.0115, color: 'teal' }); barLabel.position.set(barX, 0.024, barZ + 0.06);
  root.add(hoop, bar, barLabel);

  const marks = ['1/3', '2/3', 'full'].map((text, i) => { const l = kit.label(text, { height: 0.0115 }); l.position.set(X_CYL + R + 0.026, FLOOR + (HS * (i + 1)) / 3, 0); return l; });
  const formula = kit.label('V = 1/3 π r² h', { height: 0.018, bg: 'yellow' }); formula.position.set(-0.005, 0.05, 0.135);
  const three = kit.label('3 cones = 1 cylinder', { height: 0.012 }); three.position.set(-0.005, 0.016, 0.15);
  root.add(...marks, formula, three);

  const a = new Vector3(), b = new Vector3();
  let shownStep = -1, stepT = 0;

  /** one moment of the story: `done` pours are in the cylinder already; `tau` seconds into the next one (0..5);
   *  `filling` false keeps the cone empty at rest; `drain` 0..1 empties the cylinder to start again */
  const pose = (done: number, tau: number, filling: boolean, drain: number) => {
    const fill = filling ? smooth(0.1, 0.95, tau) : 0;
    const lift = filling ? smooth(0.95, 1.8, tau) - smooth(4.0, 4.9, tau) : 0;
    const tip = filling ? smooth(1.6, 2.5, tau) - smooth(3.75, 4.3, tau) : 0;
    const out = filling ? smooth(2.4, 3.8, tau) : 0;
    cone.position.set(lerp(X_CONE, POUR_X, tip), lerp(FLOOR, POUR_Y, lift), 0);
    cone.rotation.z = -tip * TIP;
    // the sand in the cone: growing from the point, then shrinking towards the lip it runs out of
    const s = out > 0 ? Math.cbrt(1 - out) : Math.cbrt(fill);
    heap.visible = s > 0.03;
    heap.scale.setScalar(Math.max(0.001, s));
    if (out > 0) heap.position.set(RS * (1 - s), 0.003 + HS * (1 - s), 0); else heap.position.set(0, 0.003, 0);
    // the sand in the cylinder
    const h = ((done + out) / 3) * HS * (1 - drain);
    level.visible = h > 0.0008;
    level.scale.y = Math.max(0.0001, h); level.position.y = 0.003 + h / 2;
    const pouring = out > 0.015 && out < 0.985;
    stream.visible = grains.mesh.visible = pouring;
    if (pouring) {
      a.set(lipX, lipY - 0.004, 0); b.set(lipX + 0.003, FLOOR + 0.003 + h, 0);
      stream.position.copy(a).add(b).multiplyScalar(0.5); stream.scale.y = a.y - b.y;
      const thin = Math.min(1, out * 12, (1 - out) * 12); stream.scale.x = stream.scale.z = 0.4 + 0.6 * thin;
    }
  };

  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 4 : step;
      if (s !== shownStep) { shownStep = s; stepT = 0; }
      stepT += dt;
      if (s === 0) pose(0, 0, false, 0);
      else if (s <= 3) { const c = stepT % (POUR + 2.4); pose(s - 1, Math.min(c, POUR), true, 0); } // this pour again and again, with a look at the level in between
      else {
        const c = (exporting ? t : stepT) % LOOP;
        if (c < 3 * POUR) pose(Math.floor(c / POUR), c % POUR, true, 0);
        else pose(3, 0, false, smooth(LOOP - 1.5, LOOP - 0.2, c));
      }
      if (grains.mesh.visible) grains.set((t * 1.6) % 1);

      // step 0: the ring travels from the cone's rim to the cylinder's and back
      const show0 = s === 0;
      hoop.visible = bar.visible = barLabel.visible = show0;
      if (show0) hoop.position.set(lerp(X_CONE, X_CYL, 0.5 - 0.5 * Math.cos((stepT / 5) * TAU)), FLOOR + H, 0);
      const full = level.visible ? level.scale.y / HS : 0;
      marks[0]!.visible = s >= 1 && full > 0.3; marks[1]!.visible = s >= 2 && full > 0.63; marks[2]!.visible = s >= 3 && full > 0.97;
      formula.visible = three.visible = s === 4;
    },
    dispose() { pipeGeo.dispose(); cupGeo.dispose(); },
  };
}
