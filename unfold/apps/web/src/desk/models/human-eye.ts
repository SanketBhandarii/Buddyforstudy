// The human eye (NCERT Science 10, Figure 10.1), cut open along its middle: the reader looks into the back half.
// Light comes from the left. Two rays from the top of an object and two from its foot bend at the cornea (most) and
// at the lens (a little more) and meet on the retina: the image is small and upside down. For a near object the
// ciliary muscles tighten and the lens gets fatter (accommodation); the iris changes the size of the pupil.
// The picture of the rays is a sketch, not a calculation: each bundle is drawn round the ray through the middle of
// the pupil, which goes straight on to the retina. The eye is drawn about seven times its real size.
// The kit has no part of a ball or of a ring, so the cut shells and the half rings are made here with three.js.
import { Curve, Mesh, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { TAU, clamp, lerp, type Col, type Flow, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 8;                     // seconds: the object comes near and goes back once
const H = 0.14;                     // the height of the eye's axis above the desk
const EX = 0.05, R = 0.096;         // the eyeball: where its middle is, and its radius
const K = R / 0.085;                // the parts inside were first laid out for an eyeball of 8.5 cm: this is how much larger they are
const TH0 = 0.42;                   // the opening at the front, as an angle from the axis: the cornea covers it
const RC = 0.04 * K;                  // the cornea's own radius: it bulges out of the eyeball
const XOPEN = EX - R * Math.cos(TH0), XCC = XOPEN + Math.sqrt(RC * RC - (R * Math.sin(TH0)) ** 2);
const XI = EX - 0.062 * K;             // the iris
const XL = EX - 0.04 * K;             // the middle of the lens
const RR = R - 0.005;               // the retina's surface
const HO = 0.028;                   // half the object's height
const UP = new Vector3(0, 1, 0);

/** A path of three straight parts: from the object to the cornea, to the lens, to the retina. */
class Path extends Curve<Vector3> {
  p = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  constructor() { super(); }
  private l = [0, 0, 0]; private all = 0;
  fit() { this.all = 0; for (let i = 0; i < 3; i++) { this.l[i] = this.p[i]!.distanceTo(this.p[i + 1]!); this.all += this.l[i]!; } }
  override getPointAt(u: number, target = new Vector3()): Vector3 {
    let d = u * this.all;
    for (let i = 0; i < 3; i++) { if (d <= this.l[i]! || i === 2) return target.lerpVectors(this.p[i]!, this.p[i + 1]!, this.l[i]! > 0 ? Math.min(1, d / this.l[i]!) : 0); d -= this.l[i]!; }
    return target.copy(this.p[3]!);
  }
  override getPoint(u: number, target = new Vector3()): Vector3 { return this.getPointAt(u, target); }
}

const dir = new Vector3();
/** stretch a rod of height 1 (its middle at its origin) from one point to another */
function span(o: Object3D, a: Vector3, b: Vector3) {
  dir.subVectors(b, a);
  const len = Math.max(1e-5, dir.length());
  o.position.copy(a).addScaledVector(dir, 0.5); o.scale.set(1, len, 1);
  o.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.24));
  const own: BufferGeometry[] = [];
  const part = (g: BufferGeometry, m: Material): Mesh => { own.push(g); const x = new Mesh(g, m); x.castShadow = true; return x; };
  /** half a ring round the eye's axis, on the far side of the cut */
  const halfRing = (radius: number, tube: number, m: Material, flat = 1): Mesh => {
    const x = part(new TorusGeometry(radius, tube, 12, 32, Math.PI), m);
    x.rotation.set(0, Math.PI / 2, -Math.PI / 2); x.scale.z = flat;
    return x;
  };

  // ---- the eyeball: the white outer coat with the retina inside it, cut in half; a rim shows the cut
  const white = kit.mat('white', { rough: 0.6, both: true });
  const sclera = part(new SphereGeometry(R, 44, 28, Math.PI, Math.PI, TH0, Math.PI - TH0), white); sclera.rotation.z = Math.PI / 2; sclera.position.set(EX, H, 0);
  const retina = part(new SphereGeometry(RR + 0.001, 44, 24, Math.PI, Math.PI, 1.12, Math.PI - 1.12), kit.mat('#f29b74', { rough: 0.8, both: true })); retina.rotation.z = Math.PI / 2; retina.position.set(EX, H, 0); retina.castShadow = false;
  const rim = part(new TorusGeometry(R - 0.002, 0.0032, 8, 72, TAU - 2 * TH0), kit.mat('white', { rough: 0.6 })); rim.rotation.z = Math.PI + TH0; rim.position.set(EX, H, 0);
  const cornea = part(new SphereGeometry(RC, 28, 12, 0, TAU, 0, Math.asin((R * Math.sin(TH0)) / RC)), kit.mat('glass', { opacity: 0.42, rough: 0.1, both: true })); cornea.rotation.z = Math.PI / 2; cornea.position.set(XCC, H, 0); cornea.castShadow = false;
  const post = kit.cyl(0.011, H - R - 0.002, kit.mat('grey'), 16); post.position.set(EX, (H - R + 0.006) / 2, -0.012);
  const foot = kit.cyl(0.034, 0.006, kit.mat('grey'), 32); foot.position.set(EX, 0.007, -0.012);
  const nerve = kit.tube([kit.v(EX + R - 0.008, H - 0.02, -0.006), kit.v(EX + R + 0.03, H - 0.032, -0.008), kit.v(EX + R + 0.072, H - 0.05, -0.01)], 0.012 * K, kit.mat('yellow', { rough: 0.7 }));
  root.add(sclera, retina, rim, cornea, post, foot, nerve);

  // ---- the iris (a fixed outer part and an inner part that opens and closes the pupil), the lens, the ciliary muscles
  const brown = kit.mat('brown', { rough: 0.7 });
  const irisOut = halfRing(0.027 * K, 0.014 * K, brown, 0.22), irisIn = halfRing(0.0145 * K, 0.0055 * K, brown, 0.5);
  irisOut.position.set(XI, H, 0); irisIn.position.set(XI, H, 0);
  const lens = kit.ball(1, kit.mat('#f6e7a8', { opacity: 0.58, rough: 0.2 }), 32); lens.position.set(XL, H, 0); lens.castShadow = false;
  const ciliary = halfRing(0.056 * K, 0.011 * K, kit.mat('red', { rough: 0.6 })); ciliary.position.set(XL, H, 0);
  const cord = kit.mat('sand', { rough: 0.8 });
  const cords = [0, 1, 2, 3].map(() => { const c = kit.cyl(0.0013, 1, cord, 6); c.castShadow = false; return c; });
  const cordWay = [[1, 0], [-1, 0], [0.6, -0.8], [-0.6, -0.8]]; // up, down, and two on the far side
  root.add(irisOut, irisIn, lens, ciliary, ...cords);

  // ---- the object: an arrow with an orange top and a green foot, on a post
  const hot: Col = '#ff7a2e', cool: Col = '#2fbf6a';
  const object = kit.group();
  const objPost = kit.cyl(0.003, H - HO - 0.004, kit.mat('grey'), 12); objPost.position.y = (H - HO + 0.004) / 2;
  const objFoot = kit.cyl(0.016, 0.005, kit.mat('grey'), 24); objFoot.position.y = 0.0065;
  const objArrow = kit.arrow(kit.v(0, H - HO, 0), kit.v(0, H + HO, 0), 'dark', 0.0042);
  const objTop = kit.ball(0.0065, kit.mat(hot, { glow: 0.5 }), 14); objTop.position.y = H + HO;
  const objLow = kit.ball(0.0065, kit.mat(cool, { glow: 0.5 }), 14); objLow.position.y = H - HO;
  object.add(objPost, objFoot, objArrow, objTop, objLow);
  root.add(object);

  // ---- the rays: two from the top of the object, two from its foot; beads of light run along them
  type Ray = { rods: Mesh[]; path: Path; flow: Flow; top: number; side: number };
  const rays: Ray[] = [];
  for (const top of [1, -1]) for (const side of [1, -1]) {
    const m = kit.mat(top > 0 ? hot : cool, { glow: 0.9, rough: 1 });
    const rods = [0, 1, 2].map(() => { const r = kit.cyl(0.0017, 1, m, 8); r.castShadow = false; return r; });
    const path = new Path();
    const flow = kit.flow(path, 5, 0.0036, m, false);
    root.add(...rods, flow.mesh);
    rays.push({ rods, path, flow, top, side });
  }
  // the image on the retina: a small arrow, and the two points where the rays meet
  const image = kit.arrow(kit.v(), kit.v(0, -0.01, 0), 'dark', 0.003);
  const imgTop = kit.ball(0.0048, kit.mat(hot, { glow: 0.6 }), 12), imgLow = kit.ball(0.0048, kit.mat(cool, { glow: 0.6 }), 12);
  root.add(image, imgTop, imgLow);

  // ---- for the step about the pupil: a lamp that grows bright and dim, and the iris seen from the front
  const lamp = kit.ball(0.02, kit.mat('yellow', { glow: 1, rough: 1 }), 20); lamp.position.set(-0.212, H + 0.078, 0); lamp.castShadow = false;
  const front = kit.group(); front.position.set(-0.085, H + 0.122, 0);
  const fWhite = kit.cyl(0.04, 0.004, kit.mat('white', { rough: 0.6 }), 40); fWhite.rotation.x = Math.PI / 2;
  const fIris = kit.cyl(0.029, 0.004, brown, 40); fIris.rotation.x = Math.PI / 2; fIris.position.z = 0.002;
  const fPupil = kit.cyl(1, 0.004, kit.mat('ink'), 32); fPupil.rotation.x = Math.PI / 2; fPupil.position.z = 0.004;
  front.add(fWhite, fIris, fPupil);
  front.traverse((o) => { o.castShadow = false; });
  root.add(lamp, front);

  const text = (t: string, x: number, y: number, z: number, o: Parameters<Kit['label']>[1] = {}) => { const l = kit.label(t, { height: 0.0145, ...o }); l.position.set(x, y, z); root.add(l); return l; };
  const lCornea = text('cornea', XCC - RC - 0.03, H - 0.05, 0.01);
  const lIris = text('iris', XI - 0.024, H + 0.078, 0.01);
  const lPupil = text('pupil', XI - 0.05, H + 0.034, 0.012);
  const lLens = text('lens', XL + 0.012, H - 0.058, 0.02);
  const lCiliary = text('ciliary muscles', XL + 0.01, H + R + 0.02, 0);
  const lRetina = text('retina', EX + 0.095, H + 0.08, 0);
  const lNerve = text('optic nerve', EX + R + 0.05, H - 0.082, 0);
  const lImage = text('image', EX + 0.045, H - 0.06, 0.014, { bg: 'yellow' });
  const lLight = text('bright light', -0.2, H + 0.118, 0, { bg: 'yellow' });
  const lFront = text('the pupil, from the front', -0.085, H + 0.18, 0);

  const T = new Vector3(), I = new Vector3(), Itop = new Vector3(), Ilow = new Vector3(), a = new Vector3(), b = new Vector3();
  let lastStep = -2, base = 0, bright = '';
  return {
    root,
    update({ t, step, values, exporting }) {
      const s = exporting ? 2 : step, slider = values.far ?? 100;
      // how far the object is: the step about near and far moves it by itself until the reader takes the slider
      if (s !== lastStep) { lastStep = s; base = slider; }
      const manual = !exporting && (s !== 2 || slider !== base);
      const far = manual ? clamp(slider, 25, 200) : 25 * Math.pow(8, 0.5 - 0.5 * Math.cos((t / LOOP) * TAU));
      const near = 25 / far;                                         // 1 at 25 cm: the lens at its fattest
      const xo = -0.115 - 0.115 * (Math.log(far / 25) / Math.log(8));
      object.position.x = xo;

      // the pupil: it closes in bright light (its own step), and is half open otherwise
      const light = s === 3 ? 0.5 - 0.5 * Math.cos((t / 6) * TAU) : 0.45, pupil = lerp(0.0135, 0.0065, light) * K;
      irisIn.scale.set(pupil / (0.009 * K), pupil / (0.009 * K), 0.5);
      // the lens and the muscles round it
      const thick = (0.0115 + 0.0065 * near) * K, wide = (0.031 - 0.003 * near) * K, pull = 1 - 0.1 * near;
      lens.scale.set(thick, wide, wide);
      ciliary.scale.set(pull, pull, 1);
      for (let i = 0; i < 4; i++) {
        const cy = cordWay[i]![0]!, cz = cordWay[i]![1]!;
        a.set(XL, H + cy * wide * 0.96, cz * wide * 0.96); b.set(XL, H + cy * 0.047 * K * pull, cz * 0.047 * K * pull);
        span(cords[i]!, a, b);
      }

      // the rays
      const p = pupil * 0.8, spread = lerp(1.12, 1.0, near), phase = t / 2;
      for (let i = 0; i < 4; i++) {
        const r = rays[i]!;
        T.set(xo, H + r.top * HO, 0);
        // the ray through the middle of the pupil goes straight on, and meets the retina at I
        const m = (H - T.y) / (XI - T.x), dx = 1 / Math.hypot(1, m), dy = m * dx;
        const bb = dx * (XI - EX), d = -bb + Math.sqrt(bb * bb - ((XI - EX) ** 2 - RR * RR));
        I.set(XI + dx * d, H + dy * d, 0);
        const pts = r.path.p;
        pts[0]!.copy(T);
        const yc = H + m * (XCC - RC - XI) + r.side * spread * p;                        // on the cornea
        pts[1]!.set(XCC - Math.sqrt(RC * RC - (yc - H) ** 2), yc, 0);
        pts[2]!.set(XL, H + m * (XL - XI) + r.side * 0.9 * p, 0);                        // in the lens
        pts[3]!.copy(I);
        r.path.fit();
        for (let k = 0; k < 3; k++) span(r.rods[k]!, pts[k]!, pts[k + 1]!);
        r.flow.set(phase);
        (r.top > 0 ? Itop : Ilow).copy(I);
      }
      imgTop.position.copy(Itop); imgLow.position.copy(Ilow);
      a.copy(Ilow); a.x -= 0.008; b.copy(Itop); b.x -= 0.008;
      image.set(a, b);
      const beat = s === 1 ? 1 + 0.35 * Math.sin(t * TAU * 0.8) : 1;
      imgTop.scale.setScalar(beat); imgLow.scale.setScalar(beat);

      // the lamp and the view from the front
      const pup = s === 3;
      lamp.visible = front.visible = lLight.visible = lFront.visible = pup;
      lamp.scale.setScalar(0.55 + 0.75 * light);
      fPupil.scale.set((pupil / K) * 0.72, 1, (pupil / K) * 0.72);
      const now = light > 0.5 ? 'bright light' : 'dim light';
      if (pup && now !== bright) { bright = now; lLight.set(now); }

      const parts = s === 0 && !exporting;
      lCornea.visible = parts; lLens.visible = parts || s === 2 || s === 4; lRetina.visible = parts || s === 1;
      lIris.visible = parts || pup; lPupil.visible = parts; lCiliary.visible = parts || s === 2;
      lNerve.visible = parts || s === 1; lImage.visible = s === 1;
    },
    dispose() { for (const g of own) g.dispose(); },
  };
}
