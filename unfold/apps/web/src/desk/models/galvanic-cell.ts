// The Daniell cell: a zinc rod in zinc sulphate solution (left) and a copper rod in copper sulphate solution (right),
// joined by a salt bridge and by a wire through a voltmeter. Electrons (yellow beads) run through the wire from the
// zinc (anode, negative) to the copper (cathode, positive). Zinc ions leave the zinc rod, which gets thinner; copper
// ions land on the copper rod, which gets thicker; in the bridge negative ions go to the zinc side and positive ions
// to the copper side. The change of the rods is much faster and larger here than in a real cell.
// The kit has no open (hollow) pipe, so the two beakers are made here with three.js and kit materials.
import { CylinderGeometry, Mesh, Vector3, type Material } from 'three';
import { TAU, clamp, lerp, seeded, smooth, type Kit } from '../kit';
import type { DeskModel } from '../types';

const XB = 0.09, RB = 0.06, HB = 0.118;   // the beakers stand at -XB (zinc) and +XB (copper)
const FLOOR = 0.006, WL = 0.088;          // a beaker's floor and the level of its solution
const XR = 0.116, RR = 0.0095;            // the rods
const ROD_TOP = 0.182, ROD_LOW = 0.016;
const XS = 0.056;                         // the legs of the salt bridge
const MY = 0.25, MR = 0.036;              // the voltmeter: the height of its middle, and its radius
const LOOP = 16, RUN = 14;

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.2));
  const glass = kit.mat('glass', { opacity: 0.3, rough: 0.15, both: true }), rim = kit.mat('sky', { rough: 0.4 });
  const made: CylinderGeometry[] = [];
  const pipe = (r: number, h: number, m: Material) => { const g = new CylinderGeometry(r, r, h, 44, 1, true); made.push(g); const x = new Mesh(g, m); x.castShadow = false; return x; };

  // two beakers of solution: zinc sulphate has no colour, copper sulphate is blue
  const beaker = (x: number, liquid: Material) => {
    const wall = pipe(RB, HB, glass); wall.position.set(x, FLOOR + HB / 2, 0);
    const floor = kit.cyl(RB, 0.004, glass, 44); floor.position.set(x, FLOOR - 0.002, 0); floor.castShadow = false;
    const lip = kit.ring(RB, 0.002, rim, 64); lip.position.set(x, FLOOR + HB, 0); lip.castShadow = false;
    const foot = kit.ring(RB, 0.0018, rim, 64); foot.position.set(x, FLOOR, 0); foot.castShadow = false;
    const pool = kit.cyl(RB - 0.003, WL - FLOOR, liquid, 44); pool.position.set(x, (WL + FLOOR) / 2, 0); pool.castShadow = false;
    root.add(wall, floor, lip, foot, pool);
  };
  beaker(-XB, kit.mat('#c9d3da', { opacity: 0.45, rough: 0.2 }));
  beaker(XB, kit.mat('#4a90e8', { opacity: 0.3, rough: 0.2 }));

  // the rods: the part above the solution keeps its size, the part in the solution changes
  const zincMat = kit.mat('metal', { rough: 0.45, metal: 0.5 }), copperMat = kit.mat('#d9803a', { rough: 0.5, metal: 0.3 });
  const rod = (x: number, m: Material) => {
    const upper = kit.cyl(RR, ROD_TOP - WL, m, 20); upper.position.set(x, (ROD_TOP + WL) / 2, 0);
    const lower = kit.cyl(RR, WL - ROD_LOW, m, 20); lower.position.set(x, (WL + ROD_LOW) / 2, 0);
    root.add(upper, lower);
    return lower;
  };
  const zincLow = rod(-XR, zincMat), copperLow = rod(XR, copperMat);
  const copperWet = kit.mat('#e0843a', { rough: 0.5, metal: 0.2, glow: 0.3 }); // copper seen through the blue solution: a little brighter, so that it stays copper-coloured
  copperLow.material = copperWet;

  // the salt bridge: an upturned U of jelly with a salt in it, one leg in each beaker
  const arch = (z: number) => [kit.v(-XS, 0.04, z), kit.v(-XS, 0.128, z), kit.v(-XS + 0.017, 0.158, z), kit.v(0, 0.168, z), kit.v(XS - 0.017, 0.158, z), kit.v(XS, 0.128, z), kit.v(XS, 0.04, z)];
  const bridge = kit.tube(arch(0), 0.0105, kit.mat('#e9d28f', { opacity: 0.55, rough: 0.5 }), false, 72); bridge.castShadow = false;
  root.add(bridge);
  // negative ions go to the zinc side (where positive zinc ions gather), positive ions to the copper side
  const negative = kit.flow(arch(0.0045).reverse(), 9, 0.0042, kit.mat('pink', { rough: 0.4, glow: 0.3 }), false);
  const positive = kit.flow(arch(-0.0045), 9, 0.0042, kit.mat('green', { rough: 0.4, glow: 0.3 }), false);
  root.add(negative.mesh, positive.mesh);

  // the voltmeter on a post behind the bridge, and the wire from rod to rod through it
  const post = kit.cyl(0.0036, MY - MR, kit.mat('dark'), 10); post.position.set(0, (MY - MR) / 2, -0.02);
  const foot = kit.cyl(0.022, 0.006, kit.mat('dark'), 24); foot.position.set(0, 0.006, -0.02);
  const body = kit.cyl(MR, 0.016, kit.mat('dark', { rough: 0.6 }), 40); body.rotation.x = Math.PI / 2; body.position.set(0, MY, -0.01);
  const face = kit.cyl(MR - 0.004, 0.002, kit.mat('white', { rough: 0.6 }), 40); face.rotation.x = Math.PI / 2; face.position.set(0, MY, -0.0012); face.castShadow = false;
  root.add(post, foot, body, face);
  const tickMat = kit.mat('ink');
  for (let i = 0; i <= 3; i++) { // marks at 0, 0.5, 1 and 1.5 volts
    const a = ((i / 3 - 0.5) * 110 * Math.PI) / 180, tick = kit.box(0.002, 0.006, 0.001, tickMat);
    tick.position.set(Math.sin(a) * 0.026, MY - 0.014 + Math.cos(a) * 0.026, 0.0004); tick.rotation.z = -a; tick.castShadow = false;
    root.add(tick);
  }
  const needle = kit.group(); needle.position.set(0, MY - 0.014, 0.0012);
  const hand = kit.box(0.0026, 0.028, 0.0014, kit.mat('red', { rough: 0.5 })); hand.position.y = 0.014; hand.castShadow = false;
  const hub = kit.cyl(0.004, 0.003, kit.mat('ink'), 14); hub.rotation.x = Math.PI / 2; hub.castShadow = false;
  needle.add(hand, hub);
  root.add(needle);
  const wireWay = [kit.v(-XR, 0.03, 0), kit.v(-XR, 0.12, 0), kit.v(-XR, ROD_TOP + 0.03, 0), kit.v(-XR + 0.016, MY - 0.004, -0.003), kit.v(-XR + 0.04, MY, -0.008), kit.v(-MR, MY, -0.01),
    kit.v(MR, MY, -0.01), kit.v(XR - 0.04, MY, -0.008), kit.v(XR - 0.016, MY - 0.004, -0.003), kit.v(XR, ROD_TOP + 0.03, 0), kit.v(XR, 0.12, 0), kit.v(XR, 0.03, 0)];
  const wire = kit.tube([kit.v(-XR, ROD_TOP, 0), ...wireWay.slice(2, 10), kit.v(XR, ROD_TOP, 0)], 0.0026, kit.mat('ink', { rough: 0.5 }), false, 96);
  const clipMat = kit.mat('dark');
  for (const s of [-1, 1]) { const clip = kit.cyl(0.0115, 0.008, clipMat, 16); clip.position.set(s * XR, ROD_TOP - 0.002, 0); root.add(clip); }
  // electrons: up the zinc rod, through the wire and the meter, down the copper rod
  const electrons = kit.flow(wireWay, 16, 0.0048, kit.mat('yellow', { glow: 0.8, rough: 0.5 }), false);
  root.add(wire, electrons.mesh);

  // zinc ions leave the zinc rod; copper ions come to the copper rod and stay on it as copper
  const rnd = seeded(23), few = kit.exporting ? 5 : 7;
  const zincIon = kit.mat('#6f7a88', { rough: 0.4 }), copperIon = kit.mat('blue', { rough: 0.35 });
  const ions = (side: number) => Array.from({ length: few }, (_, i) => {
    const a = side < 0 ? -1.3 + rnd() * 2.6 : Math.PI - 1.3 + rnd() * 2.6; // on the side of the rod that faces the middle of its beaker (and the reader)
    const y = 0.026 + rnd() * 0.05, far = 0.03 + rnd() * 0.035, fa = a + (rnd() - 0.5) * 0.9;
    const ion = kit.ball(0.0062, side < 0 ? zincIon : copperIon, 12); ion.castShadow = false;
    const metal = kit.ball(0.0058, copperWet, 10); metal.castShadow = false; metal.visible = false; metal.scale.set(1, 1.5, 1);
    root.add(ion); if (side > 0) root.add(metal);
    const x = side * XR;
    return { ion, metal, at: i / few + rnd() * 0.05, near: new Vector3(Math.cos(a), 0, Math.sin(a)), y,
      away: new Vector3(x + Math.cos(fa) * (RR + far), clamp(y + (rnd() - 0.5) * 0.04, 0.02, WL - 0.012), Math.sin(fa) * (RR + far) * 0.8) };
  });
  const zincIons = ions(-1), copperIons = ions(1);

  // words and arrows
  const say = (text: string, x: number, y: number, z: number, h = 0.013, bg?: 'yellow') => { const l = kit.label(text, { height: h, bg }); l.position.set(x, y, z); root.add(l); return l; };
  const zincNote = say('zinc', -XR - 0.04, 0.2, 0.01), copperNote = say('copper', XR + 0.045, 0.2, 0.01);
  const zincSay = say('zinc sulphate\nsolution', -XB - 0.012, 0.03, RB + 0.03, 0.012), copperSay = say('copper sulphate\nsolution', XB + 0.012, 0.03, RB + 0.03, 0.012);
  const bridgeNote = say('salt bridge', 0, 0.198, 0.012, 0.012);
  const meterNote = say('voltmeter', 0, MY + MR + 0.022, 0);
  const negNote = say('− ions', -0.045, 0.2, 0.014, 0.012), posNote = say('+ ions', 0.045, 0.2, 0.014, 0.012);
  const eNote = say('electrons', -0.078, MY + 0.03, 0, 0.012), iNote = say('current', 0.078, MY + 0.03, 0, 0.012);
  const eArrow = kit.arrow(kit.v(-0.104, MY + 0.012, 0), kit.v(-0.05, MY + 0.012, 0), 'yellow', 0.0026, { glow: 0.6 });
  const iArrow = kit.arrow(kit.v(0.104, MY + 0.012, 0), kit.v(0.05, MY + 0.012, 0), 'red', 0.0026);
  const negArrow = kit.arrow(kit.v(-0.022, 0.184, 0.014), kit.v(-0.068, 0.184, 0.014), 'pink', 0.0024);
  const posArrow = kit.arrow(kit.v(0.022, 0.184, 0.014), kit.v(0.068, 0.184, 0.014), 'green', 0.0024);
  root.add(eArrow, iArrow, negArrow, posArrow);

  let shown = -2, clock = 0;
  return {
    root,
    update({ t, dt, step, exporting }) {
      const s = exporting ? 4 : step; // the file for Apple's viewer: everything at once
      if (s !== shown) {
        shown = s; clock = 0;
        zincNote.set(s === 0 ? 'zinc' : 'anode  −'); copperNote.set(s === 0 ? 'copper' : 'cathode  +');
        zincSay.set(s === 1 ? 'Zn → Zn²⁺ + 2e⁻\noxidation' : 'zinc sulphate\nsolution'); copperSay.set(s === 2 ? 'Cu²⁺ + 2e⁻ → Cu\nreduction' : 'copper sulphate\nsolution');
        meterNote.set(s === 4 ? '1.1 V' : 'voltmeter');
      }
      clock += dt;
      // one run: the zinc rod wears away and the copper rod grows for 14 seconds, then both go back to the start
      const c = (exporting ? t : clock) % LOOP;
      const worn = s === 0 ? 0 : clamp(c / RUN) * (1 - smooth(RUN + 0.4, LOOP - 0.2, c));
      const thin = lerp(1, 0.5, worn), thick = lerp(1, 1.55, worn);
      zincLow.scale.set(thin, 1, thin); copperLow.scale.set(thick, 1, thick);

      electrons.set(((t * 3) / LOOP) % 1);
      needle.rotation.z = -(((1.1 / 1.5 - 0.5) * 110 * Math.PI) / 180) * (1 + 0.025 * Math.sin((t * 24 * TAU) / LOOP));

      const showZinc = s === 1 || s >= 3, showCopper = s >= 2;
      for (const k of zincIons) {
        const u = (k.at + (t * 4) / LOOP) % 1, r = RR * thin + 0.004, go = smooth(0.05, 0.85, u);
        k.ion.visible = showZinc && u < 0.97;
        k.ion.position.set(lerp(-XR + k.near.x * r, k.away.x, go), lerp(k.y, k.away.y, go), lerp(k.near.z * r, k.away.z, go));
        k.ion.scale.setScalar(Math.min(1, u * 9, (1 - u) * 16));
      }
      for (const k of copperIons) {
        const u = (k.at + (t * 4) / LOOP) % 1, r = RR * thick + 0.002, go = smooth(0.05, 0.7, u), landed = u > 0.7;
        k.ion.visible = showCopper && !landed; k.metal.visible = showCopper && landed;
        k.ion.position.set(lerp(k.away.x, XR + k.near.x * r, go), lerp(k.away.y, k.y, go), lerp(k.away.z, k.near.z * r, go));
        k.ion.scale.setScalar(Math.min(1, u * 9));
        k.metal.position.set(XR + k.near.x * (r - 0.002), k.y, k.near.z * (r - 0.002));
        k.metal.scale.set(1, 1.5 * Math.min(1, (1 - u) * 8), 1); // it becomes part of the rod
      }
      negative.mesh.visible = positive.mesh.visible = s >= 3;
      const b = ((t * 2) / LOOP) % 1;
      negative.set(b); positive.set(b);

      zincSay.visible = s <= 1; copperSay.visible = s === 0 || s === 2;
      zincNote.visible = s <= 1 || s === 4; copperNote.visible = s === 0 || s === 2 || s === 4;
      bridgeNote.visible = s === 0;
      negNote.visible = posNote.visible = negArrow.visible = posArrow.visible = s === 3;
      meterNote.visible = s === 0 || s === 4;
      eNote.visible = eArrow.visible = s === 2 || s === 4; iNote.visible = iArrow.visible = s === 4;
    },
    dispose() { for (const g of made) g.dispose(); },
  };
}
