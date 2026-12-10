// A hydraulic lift (NCERT Physics 11, Fig. 9.6 b): a narrow and a wide cylinder joined by a pipe and filled with oil.
// A small force F1 on the narrow piston (area A1) raises the pressure of the oil by F1 / A1 everywhere (Pascal's law),
// so the wide piston (area A2) is pushed up with F2 = F1 x A2 / A1. The oil keeps its volume, so the wide piston
// rises by the narrow piston's travel divided by A2 / A1. The small orange arrows are the pressure: all of one length,
// at right angles to every wall. As many of them push under the wide piston as its area is times the narrow one's.
import { Vector3, type Mesh } from 'three';
import { TAU, clamp, smooth, type Arrow, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 6;                    // seconds: one push and the way back
const X1 = -0.118, X2 = 0.05;      // the middle of the narrow and of the wide cylinder
const R1 = 0.024;                  // the narrow piston's radius; the wide one's is R1 x the square root of the areas' ratio
const YB = 0.014;                  // the floor of the cylinders
const YP = 0.037, RP = 0.02;       // the pipe's height and radius
const Y0 = 0.13;                   // where the oil stands under both pistons before the push
const D1 = 0.07;                   // how far the narrow piston is pushed down
const INIT = 5, MAX = 8;           // the ratio of the areas
const PISTON = 0.008;              // a piston's thickness
const ROD1 = 0.115, ROD2 = 0.082;  // from each piston's underside to the knob, and to the platform
const F1L = 0.02;                  // the length of the arrow of the small force; the large one is this x the ratio
const PL = 0.019;                  // the longest pressure arrow
const XF = X2 + 0.082;             // where the arrow of the large force stands

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.19));
  const dark = kit.mat('dark'), metal = kit.mat('metal', { metal: 0.5, rough: 0.4 }), grey = kit.mat('grey');
  const glass = kit.mat('glass', { opacity: 0.22, rough: 0.1 }), oil = kit.mat('blue', { opacity: 0.36, rough: 0.3 });
  const smoked = kit.mat('dark', { opacity: 0.55, rough: 0.4 }); // the pistons: the arrows that push under them show through
  const still = (m: Mesh) => { m.castShadow = false; return m; };

  const base = kit.box(0.33, YB - 0.004, 0.14, dark); base.position.set(-0.012, (YB + 0.004) / 2, 0);
  root.add(base);

  // ---- the narrow cylinder, the pipe, the wide cylinder (built 1 wide: it is sized by the slider)
  const top1 = Y0 + 0.024, top2 = Y0 + D1 / 2 + 0.024;
  const shell1 = still(kit.cyl(R1 + 0.0022, top1 - YB, glass, 32)); shell1.position.set(X1, (top1 + YB) / 2, 0);
  const oil1 = still(kit.cyl(R1, 1, oil, 32));
  const pipe = still(kit.cyl(RP + 0.002, X2 - X1, glass, 24)); pipe.rotation.z = Math.PI / 2; pipe.position.set((X1 + X2) / 2, YP, 0);
  const pipeOil = still(kit.cyl(RP, X2 - X1, oil, 24)); pipeOil.rotation.z = Math.PI / 2; pipeOil.position.set((X1 + X2) / 2, YP, 0);
  const shell2 = still(kit.cyl(1, top2 - YB, glass, 48)); shell2.position.set(X2, (top2 + YB) / 2, 0);
  const oil2 = still(kit.cyl(1, 1, oil, 48));
  root.add(shell1, oil1, pipe, pipeOil, shell2, oil2);

  // ---- the narrow piston with its rod and knob; the wide piston with its rod, a platform and a car
  const small = kit.group(); small.position.x = X1;
  const disc1 = kit.cyl(R1 - 0.0004, PISTON, smoked, 32); disc1.position.y = PISTON / 2;
  const rod1 = kit.cyl(0.0045, ROD1, metal, 14); rod1.position.y = ROD1 / 2;
  const knob = kit.cyl(0.017, 0.008, kit.mat('red', { rough: 0.5 }), 28); knob.position.y = ROD1 + 0.004;
  small.add(disc1, rod1, knob);
  const disc2 = kit.cyl(1, PISTON, smoked, 48);
  const lift = kit.group(); lift.position.x = X2;
  const rod2 = kit.cyl(0.0075, ROD2, metal, 16); rod2.position.y = ROD2 / 2;
  const plate = kit.box(0.118, 0.007, 0.07, grey); plate.position.y = ROD2 + 0.0035;
  const car = kit.group(); car.position.y = ROD2 + 0.007;
  const body = kit.box(0.09, 0.021, 0.042, kit.mat('red', { rough: 0.45 })); body.position.y = 0.0195;
  const cabin = kit.box(0.046, 0.017, 0.036, kit.mat('sky', { rough: 0.3 })); cabin.position.set(-0.004, 0.0385, 0);
  car.add(body, cabin);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const wheel = kit.cyl(0.0095, 0.008, kit.mat('ink'), 18); wheel.rotation.x = Math.PI / 2; wheel.position.set(sx * 0.028, 0.0095, sz * 0.02); car.add(wheel); }
  lift.add(rod2, plate, car);
  root.add(small, disc2, lift);

  // ---- the two forces, and how far each piston moves
  const f1 = kit.arrow(kit.v(), kit.v(0, -F1L, 0), 'red', 0.0042), f2 = kit.arrow(kit.v(), kit.v(0, F1L, 0), 'green', 0.0048);
  const d1 = kit.arrow(kit.v(), kit.v(0, -0.01, 0), 'purple', 0.0026), d2 = kit.arrow(kit.v(), kit.v(0, 0.01, 0), 'purple', 0.0026);
  root.add(f1, f2, d1, d2);

  // ---- the pressure: small arrows of one length that push on every wall. Each has the place of its tip and its way.
  type Push = { arrow: Arrow; tip: Vector3; way: Vector3; on: 'fixed' | 'small' | 'wide' | 'wall'; n: number };
  const pushes: Push[] = [];
  const push = (x: number, y: number, z: number, wx: number, wy: number, wz: number, on: Push['on'] = 'fixed', n = 0) => {
    // (almost solid, and drawn after the oil and the glass: so the oil in front of an arrow does not dim it)
    const arrow = kit.arrow(kit.v(), kit.v(0, 0.01, 0), 'orange', 0.0027, { glow: 0.6, opacity: 0.99 });
    arrow.traverse((o) => { o.castShadow = false; o.renderOrder = 5; });
    pushes.push({ arrow, tip: kit.v(x, y, z), way: kit.v(wx, wy, wz), on, n });
    root.add(arrow);
  };
  push(0, 0, 0, 0, 1, 0, 'small');                                              // under the narrow piston: one arrow
  for (let n = 0; n < MAX; n++) push(0, 0, 0, 0, 1, 0, 'wide', n);               // under the wide piston: as many as the ratio
  push(X1 - R1, YP + 0.014, 0, -1, 0, 0); push(X1, YB, 0, 0, -1, 0);             // the narrow cylinder's wall and floor
  for (const x of [-0.076, -0.04]) { push(x, YP + RP, 0, 0, 1, 0); push(x, YP - RP, 0, 0, -1, 0); }   // the pipe
  push(0, 0.09, 0, 1, 0, 0, 'wall', 0); push(0, 0.09, 0, 0, 0, 1, 'wall', 1); push(0, 0.09, 0, 0, 0, -1, 'wall', 2); // the wide cylinder's wall

  const text = (t: string, o: Parameters<Kit['label']>[1] = {}) => { const l = kit.label(t, { height: 0.015, ...o }); root.add(l); return l; };
  const lSmall = text('narrow piston'), lWide = text('wide piston'), lOil = text('oil'); lOil.position.set((X1 + X2) / 2 - 0.02, YP + 0.04, 0.02);
  const lSame = text('same pressure everywhere', { bg: 'yellow' }); lSame.position.set(-0.05, YP + 0.058, 0.03);
  const lF1 = text('push: 100 N', { color: 'red' }), lF2 = text('lift: 500 N', { color: 'green' });
  const lD1 = text('down 7 cm', { color: 'purple' }), lD2 = text('up 1.4 cm', { color: 'purple' });

  const from = new Vector3(), to = new Vector3();
  let shown = 0;
  return {
    root,
    update({ t, step, values, exporting }) {
      const s = exporting ? 2 : step;
      const ratio = exporting ? INIT : clamp(Math.round(values.ratio ?? INIT), 2, MAX), R2 = R1 * Math.sqrt(ratio);
      // the push: down, a rest, back up, a rest. The pressure rises as soon as the hand presses.
      const tau = t % LOOP;
      const q = smooth(0.6, 3.1, tau) * (1 - smooth(4.2, 5.6, tau));
      const press = 0.55 + 0.45 * smooth(0.2, 0.8, tau) * (1 - smooth(3.9, 4.5, tau));
      const y1 = Y0 - D1 * q, y2 = Y0 + (D1 * q) / ratio;

      small.position.y = y1; oil1.position.set(X1, (y1 + YB) / 2, 0); oil1.scale.y = y1 - YB;
      shell2.scale.set(R2 + 0.0022, 1, R2 + 0.0022);
      oil2.position.set(X2, (y2 + YB) / 2, 0); oil2.scale.set(R2, y2 - YB, R2);
      disc2.position.set(X2, y2 + PISTON / 2, 0); disc2.scale.set(R2 - 0.0004, 1, R2 - 0.0004);
      lift.position.y = y2;

      // the forces: the large one is the small one times the ratio of the areas
      const forces = s !== 1, numbers = s >= 2;
      from.set(X1, y1 + ROD1 + 0.014 + F1L, 0); to.set(X1, y1 + ROD1 + 0.014, 0); f1.set(from, to);
      from.set(XF, y2 + ROD2, 0); to.set(XF, y2 + ROD2 + F1L * ratio, 0); f2.set(from, to); f2.visible = forces;
      if (ratio !== shown) { shown = ratio; lF2.set(`lift: ${ratio * 100} N`); lD2.set(`up ${(7 / ratio).toFixed(1)} cm`); }
      lF1.visible = lF2.visible = numbers;
      lF1.position.set(X1 - 0.012, y1 + ROD1 + F1L + 0.034, 0); lF2.position.set(XF + 0.004, y2 + ROD2 + F1L * ratio + 0.02, 0);

      // the pressure arrows
      const showP = s >= 1 && s <= 3, len = PL * press;
      for (let i = 0; i < pushes.length; i++) {
        const p = pushes[i]!;
        let on = showP;
        if (p.on === 'small') p.tip.set(X1, y1, 0);
        else if (p.on === 'wide') {
          on = showP && p.n < ratio;
          if (p.n === 0) p.tip.set(X2, y2, 0);
          else { const a = ((p.n - 1) / (ratio - 1)) * TAU + 0.5, r = R2 * 0.64; p.tip.set(X2 + r * Math.cos(a), y2, r * Math.sin(a)); }
        } else if (p.on === 'wall') p.tip.set(X2 + p.way.x * R2, p.tip.y, p.way.z * R2);
        if (on) { from.copy(p.tip).addScaledVector(p.way, -len); p.arrow.set(from, p.tip); }
        p.arrow.visible = on;
      }
      lSame.visible = s === 1;

      // how far each piston moves
      const work = s === 4 && !exporting, xa = X1 - R1 - 0.016, xb = X2 + R2 + 0.016;
      from.set(xa, Y0, 0); to.set(xa, Y0 - D1, 0); d1.set(from, to);
      from.set(xb, Y0, 0); to.set(xb, Y0 + D1 / ratio, 0); d2.set(from, to);
      d1.visible = d2.visible = lD1.visible = lD2.visible = work;
      lD1.position.set(xa - 0.012, Y0 - D1 / 2, 0.05); lD2.position.set(xb + 0.03, Y0 + 0.004, 0.01);

      lSmall.visible = lWide.visible = lOil.visible = s === 0 && !exporting;
      lSmall.position.set(X1 - 0.02, y1 + ROD1 + F1L + 0.036, 0); lWide.position.set(X2, top2 + 0.012, R2 + 0.03);
    },
  };
}
