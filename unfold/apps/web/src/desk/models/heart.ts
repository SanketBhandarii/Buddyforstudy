// Double circulation as a plan standing on the desk: a heart with four chambers that beat, the lungs above, the body
// below, and two loops of vessels. Oxygen-poor blood (blue beads) goes body -> right side -> lungs; oxygen-rich blood
// (red beads) goes lungs -> left side -> body. The heart is seen from the front: its right side is on the reader's left.
// The vessels that leave the heart (pulmonary artery, aorta) pass in front of the atria; that is the use of the depth.
// The kit's tube takes points; here a vessel must follow one part of a longer path exactly, so it is made directly.
import { CatmullRomCurve3, Curve, Mesh, TubeGeometry, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { TAU, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const ROUND = 12;   // seconds for a bead to go along one half of the way (body to lungs, or lungs to body)
const BEAT = 1.2;   // seconds for one heartbeat
const BODY = [0, 0.032, 0] as const, LUNGS = [0, 0.266, 0] as const;
const RA = [-0.04, 0.178, 0] as const, RV = [-0.042, 0.112, 0] as const, LA = [0.04, 0.178, 0] as const, LV = [0.042, 0.112, 0] as const;
const ATRIUM = [0.03, 0.03, 0.03] as const, VENTRICLE = [0.04, 0.046, 0.038] as const;
type P3 = readonly [number, number, number];
// the rounded shapes the blood passes through: middle and half sizes
const SOLIDS: { at: P3; half: P3 }[] = [
  { at: BODY, half: [0.096, 0.027, 0.046] },
  { at: [-0.047, 0.266, 0], half: [0.05, 0.047, 0.036] }, { at: [0.047, 0.266, 0], half: [0.05, 0.047, 0.036] },
  { at: RA, half: ATRIUM }, { at: LA, half: ATRIUM },
  { at: RV, half: VENTRICLE }, { at: LV, half: VENTRICLE },
];

/** one stretch of a longer path */
class Stretch extends Curve<Vector3> {
  constructor(private whole: Curve<Vector3>, private from: number, private to: number) { super(); }
  override getPoint(t: number, target = new Vector3()): Vector3 { return this.whole.getPointAt(this.from + (this.to - this.from) * t, target); }
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.15));
  const own: BufferGeometry[] = [];

  // the body (below), the lungs (above)
  const soft = (at: P3, half: P3, m: Material) => { const b = kit.ball(1, m, 28); b.scale.set(...half); b.position.set(...at); b.castShadow = false; return b; };
  const bodyM = kit.mat('#dfa06c', { opacity: 0.7, rough: 0.9 }), lungM = kit.mat('#ef86a2', { opacity: 0.7, rough: 0.9 });
  root.add(soft(SOLIDS[0]!.at, SOLIDS[0]!.half, bodyM));
  const lungs = kit.group(); lungs.position.set(...LUNGS);
  for (const s of [SOLIDS[1]!, SOLIDS[2]!]) lungs.add(soft([s.at[0] - LUNGS[0], s.at[1] - LUNGS[1], 0], s.half, lungM));
  const pipe = kit.cyl(0.0075, 0.024, kit.mat('#ef86a2', { rough: 0.9 })); pipe.position.y = 0.05; lungs.add(pipe);
  root.add(lungs);

  // the heart: the right side (on the reader's left) holds oxygen-poor blood, the left side oxygen-rich blood
  const poorM = kit.mat('#4c82e2', { opacity: 0.74, rough: 0.6 }), richM = kit.mat('#ea5b64', { opacity: 0.74, rough: 0.6 });
  const ra = soft(RA, SOLIDS[3]!.half, poorM), la = soft(LA, SOLIDS[4]!.half, richM), rv = soft(RV, SOLIDS[5]!.half, poorM), lv = soft(LV, SOLIDS[6]!.half, richM);
  const wall = kit.box(0.004, 0.118, 0.036, kit.mat('#7d3142', { rough: 0.8 })); wall.position.set(0, 0.138, 0); // the two sides do not mix
  root.add(ra, la, rv, lv, wall);

  // the two halves of the way. Blue: body -> vena cava -> right atrium -> right ventricle -> pulmonary artery -> lungs.
  const blue = new CatmullRomCurve3([
    kit.v(...BODY), kit.v(-0.08, 0.03, 0), kit.v(-0.12, 0.052, 0), kit.v(-0.124, 0.1, 0), kit.v(-0.116, 0.158, 0), kit.v(-0.088, 0.184, 0),
    kit.v(...RA), kit.v(...RV), kit.v(-0.036, 0.126, 0.046), kit.v(-0.044, 0.19, 0.056), kit.v(-0.06, 0.232, 0.034), kit.v(-0.055, 0.258, 0.006), kit.v(...LUNGS),
  ], false, 'catmullrom', 0.5);
  // Red: lungs -> pulmonary vein -> left atrium -> left ventricle -> aorta -> body.
  const red = new CatmullRomCurve3([
    kit.v(...LUNGS), kit.v(0.055, 0.26, -0.006), kit.v(0.076, 0.228, -0.034), kit.v(0.05, 0.208, -0.022),
    kit.v(...LA), kit.v(...LV), kit.v(0.036, 0.126, 0.046), kit.v(0.048, 0.196, 0.056), kit.v(0.086, 0.218, 0.038), kit.v(0.118, 0.188, 0.01),
    kit.v(0.124, 0.1, 0), kit.v(0.12, 0.052, 0), kit.v(0.08, 0.03, 0), kit.v(...BODY),
  ], false, 'catmullrom', 0.5);

  // the vessels: a clear pipe along every stretch of a path that is outside the heart, the lungs and the body
  const p = new Vector3();
  const inside = (q: Vector3) => SOLIDS.some((s) => ((q.x - s.at[0]) / s.half[0]) ** 2 + ((q.y - s.at[1]) / s.half[1]) ** 2 + ((q.z - s.at[2]) / s.half[2]) ** 2 < 0.8);
  const vessels = (path: Curve<Vector3>, m: Material) => {
    const N = 400, len = path.getLength();
    for (let i = 0, start = -1; i <= N; i++) {
      const out = i < N && !inside(path.getPointAt(i / N, p));
      if (out && start < 0) start = i;
      if (!out && start >= 0) {
        const a = start / N, b = (i - 1) / N;
        if (b - a > 0.01) {
          const g = new TubeGeometry(new Stretch(path, a, b), Math.max(8, Math.round(((b - a) * len) / 0.004)), 0.009, 10, false); own.push(g);
          const tube = new Mesh(g, m); tube.castShadow = true; root.add(tube);
        }
        start = -1;
      }
    }
  };
  vessels(blue, kit.mat('#8fb3f2', { opacity: 0.6, rough: 0.4 }));
  vessels(red, kit.mat('#f29aa0', { opacity: 0.6, rough: 0.4 }));

  // the blood
  const poor = kit.flow(blue, 16, 0.0062, kit.mat('#1b4fb5', { rough: 0.4 }), false), rich = kit.flow(red, 16, 0.0062, kit.mat('#c9252d', { rough: 0.4 }), false);
  root.add(poor.mesh, rich.mesh);
  const drop = kit.ball(0.0125, kit.mat('yellow', { glow: 0.8, rough: 0.5 }), 16); drop.castShadow = false; drop.visible = false; root.add(drop);

  // names: a card, and a thin line to the part where there is one
  const ink = kit.mat('ink');
  const note = (text: string, at: P3, to?: P3, color?: string) => {
    const l = kit.label(text, { height: 0.0145, color: color ?? 'ink' }); l.position.set(...at);
    const g = kit.group(l);
    if (to) { const line = kit.rod(kit.v(...at), kit.v(...to), 0.001, ink); line.castShadow = false; g.add(line); }
    root.add(g);
    return g;
  };
  const nLungs = note('Lungs', [0, 0.336, 0.03]), nBody = note('Body', [0, 0.026, 0.085]);
  const nPoor = note('oxygen-poor\nblood', [-0.2, 0.12, 0], undefined, 'blue'), nRich = note('oxygen-rich\nblood', [0.2, 0.12, 0], undefined, 'red');
  const nRA = note('Right\natrium', [-0.192, 0.204, 0.02], [-0.06, 0.186, 0.024]), nRV = note('Right\nventricle', [-0.196, 0.136, 0.03], [-0.074, 0.116, 0.024]);
  const nLA = note('Left\natrium', [0.192, 0.204, 0.02], [0.06, 0.186, 0.024]), nLV = note('Left\nventricle', [0.196, 0.136, 0.03], [0.074, 0.116, 0.024]);
  const nCava = note('Vena\ncava', [-0.186, 0.066, 0.01], [-0.131, 0.08, 0.004]), nAorta = note('Aorta', [0.184, 0.066, 0.01], [0.131, 0.08, 0.004]);
  const nPA = note('Pulmonary\nartery', [-0.158, 0.272, 0.04], [-0.062, 0.228, 0.042]), nPV = note('Pulmonary\nvein', [0.16, 0.262, -0.01], [0.08, 0.232, -0.03]);
  // which names show in which step (the file for Apple's viewer shows the first set)
  const SHOW: Object3D[][] = [
    [nLungs, nBody, nPoor, nRich],
    [nRA, nRV, nCava, nPA, nLungs, nBody],
    [nLungs, nPA, nPV],
    [nLA, nLV, nPV, nAorta, nLungs, nBody],
    [nLungs, nBody, nPoor, nRich],
  ];
  const notes = [nLungs, nBody, nPoor, nRich, nRA, nRV, nLA, nLV, nCava, nAorta, nPA, nPV];

  return {
    root,
    update({ t, step, exporting }) {
      const s = exporting ? 0 : step;
      // the beat: the two atria squeeze together, then the two ventricles
      const b = (t / BEAT) % 1;
      const atria = 1 - 0.13 * smooth(0, 0.1, b) * (1 - smooth(0.16, 0.3, b)), ventricles = 1 - 0.13 * smooth(0.28, 0.4, b) * (1 - smooth(0.5, 0.72, b));
      ra.scale.set(ATRIUM[0] * atria, ATRIUM[1] * atria, ATRIUM[2] * atria); la.scale.copy(ra.scale);
      rv.scale.set(VENTRICLE[0] * ventricles, VENTRICLE[1] * ventricles, VENTRICLE[2] * ventricles); lv.scale.copy(rv.scale);
      // the lungs breathe slowly
      lungs.scale.setScalar(1 + 0.035 * Math.sin((t * TAU) / 4));

      // the blood moves on all the time, a little faster each time the ventricles squeeze
      const phase = t / ROUND + 0.006 * Math.sin(TAU * (b - 0.2));
      poor.set(phase); rich.set(phase);
      poor.mesh.visible = s !== 3; rich.mesh.visible = s !== 1;

      // one drop to follow all the way round: it needs both halves, so it goes through the heart twice
      drop.visible = s === 4;
      if (drop.visible) { const u = (((phase % 2) + 2) % 2); (u < 1 ? blue : red).getPointAt(Math.min(0.9999, u < 1 ? u : u - 1), drop.position); }

      const show = SHOW[s] ?? SHOW[0]!;
      for (const n of notes) n.visible = show.includes(n);
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
