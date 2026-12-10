// A ball thrown from a small launcher: its path (a row of ghost balls, one for every fifth of a second), the
// horizontal velocity that stays the same and the vertical velocity that changes, and the angle that throws farthest.
// Slow motion and not to scale: the launch speed is the same at every angle.
import { Vector3, type Mesh } from 'three';
import { clamp, type Kit } from '../kit';
import type { DeskModel } from '../types';

const rad = (deg: number) => (deg * Math.PI) / 180;
const TOP = 0.064;                // the height of the table the ball is thrown over (room for the arrow that points down)
const X0 = -0.18, Y0 = TOP + 0.016; // where the ball leaves from (the launcher's pivot)
const RMAX = 0.36;                // the farthest throw (at 45°): it just fits on the mat
const LOOP = 4.4, REST = 1.0;     // seconds: one throw at the first angle and the wait after it
const INIT = 60;                  // degrees: the first angle (the slider's start; the one the Apple file keeps)
const VG = (LOOP - REST) / (2 * Math.sin(rad(INIT))); // launch speed / gravity, in seconds
const V = RMAX / VG, G = V / VG;  // the launch speed and gravity of this slow model
const K = 0.42;                   // an arrow is this many metres long for 1 m/s
const TICK = 0.2, GHOSTS = 19;    // a ghost ball every fifth of a second
const HOLD = 1.6;                 // seconds the ball waits at the top, in the step about the top
const BALL = 0.011;

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.215));

  // the ground: a long low table with a mark every tenth of the farthest throw
  const table = kit.box(RMAX + 0.06, 0.006, 0.07, kit.mat('sand', { rough: 0.95 })); table.position.set(X0 + RMAX / 2, TOP - 0.003, 0);
  root.add(table);
  for (const x of [X0 - 0.018, X0 + RMAX + 0.018]) { const leg = kit.box(0.012, TOP - 0.01, 0.062, kit.mat('brown')); leg.position.set(x, (TOP - 0.006 + 0.004) / 2, 0); root.add(leg); }
  for (let i = 0; i <= 10; i++) {
    const mark = kit.box(0.0018, 0.001, i % 5 === 0 ? 0.034 : 0.016, kit.mat('brown')); mark.position.set(X0 + (RMAX * i) / 10, TOP + 0.0004, 0); mark.castShadow = false;
    root.add(mark);
  }

  // the launcher: a barrel that tilts about the point the ball starts from
  const breech = kit.ball(0.016, kit.mat('dark', { rough: 0.5 }), 24); breech.position.set(X0, Y0, 0);
  const barrel = kit.group(); barrel.position.set(X0, Y0, 0);
  const pipe = kit.cyl(0.0138, 0.046, kit.mat('dark', { rough: 0.5 }), 24); pipe.rotation.z = -Math.PI / 2; pipe.position.x = 0.03;
  const lip = kit.cyl(0.0155, 0.006, kit.mat('grey'), 24); lip.rotation.z = -Math.PI / 2; lip.position.x = 0.052;
  barrel.add(pipe, lip);
  root.add(breech, barrel);
  for (const s of [-1, 1]) { const wheel = kit.cyl(0.016, 0.007, kit.mat('brown'), 24); wheel.rotation.x = Math.PI / 2; wheel.position.set(X0, Y0, s * 0.0215); root.add(wheel); }

  // the ball and its two velocity arrows
  const ball = kit.ball(BALL, kit.mat('orange', { rough: 0.45 }), 24);
  const across = kit.arrow(kit.v(), kit.v(0.01, 0, 0), 'blue', 0.0028);
  const updown = kit.arrow(kit.v(), kit.v(0, 0.01, 0), 'green', 0.0028);
  const acrossName = kit.label('vx', { height: 0.012, color: 'blue' }), updownName = kit.label('vy', { height: 0.012, color: 'green' });
  root.add(ball, across, updown, acrossName, updownName);

  // the ghost balls, and a thin post under each (they show equal steps across)
  const ghostMat = kit.mat('orange', { opacity: 0.5, rough: 0.6 }), postMat = kit.mat('blue', { opacity: 0.55 });
  const ghosts: Mesh[] = [], posts: Mesh[] = [];
  for (let i = 0; i < GHOSTS; i++) {
    const g = kit.ball(0.0052, ghostMat, 12); g.castShadow = false; g.visible = false;
    const p = kit.cyl(0.0011, 1, postMat, 8); p.castShadow = false; p.visible = false;
    ghosts.push(g); posts.push(p); root.add(g, p);
  }

  // where the ball lands, and the farthest it can land
  const peg = kit.cone(0.006, 0.02, kit.mat('red'), 16); peg.rotation.x = Math.PI; peg.castShadow = false;
  const far = kit.cone(0.006, 0.02, kit.mat('yellow', { glow: 0.4 }), 16); far.rotation.x = Math.PI; far.position.set(X0 + RMAX, TOP + 0.01, 0.026); far.castShadow = false;
  const farName = kit.label('farthest', { height: 0.012, bg: 'yellow' }); farName.position.set(X0 + RMAX, TOP + 0.036, 0.026);
  root.add(peg, far, farName);
  const topName = kit.label('top: vy = 0', { height: 0.013, bg: 'yellow' });
  root.add(topName);

  // the paths at 30°, 45° and 60°, for the last step
  const arcs = kit.group();
  for (const deg of [30, 45, 60]) {
    const a = rad(deg), T = 2 * VG * Math.sin(a), pts: Vector3[] = [];
    for (let i = 0; i <= 24; i++) { const s = (T * i) / 24; pts.push(kit.v(X0 + V * Math.cos(a) * s, Y0 + V * Math.sin(a) * s - (G * s * s) / 2, 0)); }
    const arc = kit.tube(pts, 0.0013, deg === 45 ? kit.mat('yellow', { glow: 0.5 }) : kit.mat('purple'), false, 48); arc.castShadow = false;
    const name = kit.label(`${deg}°`, { height: 0.012, bg: deg === 45 ? 'yellow' : 'paper' });
    name.position.set(X0 + (V * Math.cos(a) * T) / 2 + (deg === 45 ? 0.03 : 0), Y0 + (V * Math.sin(a)) ** 2 / (2 * G) + 0.014, -0.001);
    arcs.add(arc, name);
  }
  root.add(arcs);

  let clock = 0, lastDeg = NaN, lastStep = -1;
  const at = new Vector3(), tip = new Vector3();
  return {
    root,
    update({ t, dt, step, values, exporting }) {
      const deg = exporting ? INIT : clamp(values.angle ?? INIT, 15, 75);
      const a = rad(deg), vx = V * Math.cos(a), vy0 = V * Math.sin(a), T = (2 * vy0) / G;
      const hold = !exporting && step === 3 ? HOLD : 0;
      if (exporting) clock = t % LOOP;
      else {
        if (deg !== lastDeg || step !== lastStep) clock = 0; // a new angle or a new step: throw again at once
        lastDeg = deg; lastStep = step;
        clock = (clock + dt) % (T + hold + REST);
      }
      // the time since the launch, with the wait at the top taken out
      const s = hold ? (clock < T / 2 ? clock : clock < T / 2 + hold ? T / 2 : clock - hold) : clock;
      const flying = s < T, f = Math.min(s, T), vy = vy0 - G * f;
      barrel.rotation.z = a;
      at.set(X0 + vx * f, Y0 + vy0 * f - (G * f * f) / 2, 0);
      ball.position.copy(at);

      const showAcross = flying && (exporting || step !== 2), showUpdown = flying && (exporting || step !== 1);
      across.set(at, tip.set(at.x + vx * K, at.y, 0)); across.visible = across.visible && showAcross;
      acrossName.position.set(at.x + vx * K + 0.016, at.y - 0.004, 0); acrossName.visible = across.visible;
      updown.set(at, tip.set(at.x, at.y + vy * K, 0)); updown.visible = updown.visible && showUpdown;
      updownName.position.set(at.x - 0.004, at.y + vy * K + (vy < 0 ? -0.014 : 0.014), 0); updownName.visible = updown.visible && Math.abs(vy) * K > 0.006;

      const withPosts = !exporting && step === 1;
      for (let i = 0; i < GHOSTS; i++) {
        const tk = (i + 1) * TICK, g = ghosts[i]!, p = posts[i]!;
        const on = tk < T - 0.02 && tk <= f;
        g.visible = on; p.visible = on && withPosts;
        if (!on) continue;
        const x = X0 + vx * tk, y = Y0 + vy0 * tk - (G * tk * tk) / 2;
        g.position.set(x, y, 0);
        p.position.set(x, (y + TOP) / 2, 0); p.scale.y = Math.max(0.001, y - TOP);
      }

      peg.position.set(X0 + vx * T, TOP + 0.01, 0.026);
      const best = !exporting && step === 4;
      arcs.visible = best; far.visible = best; farName.visible = best;
      topName.visible = !exporting && step === 3;
      topName.position.set(X0 + (vx * T) / 2, Y0 + (vy0 * vy0) / (2 * G) + 0.034, 0);
    },
  };
}
