// Image formation by a thin convex lens (NCERT Science 10, Figure 9.16). The principal axis runs along x at height H,
// the lens stands at x = 0, the candle on the left at x = -u. Three rays leave the tip of the flame: one parallel to
// the axis (it bends through F on the far side), one through the optical centre O (straight on), one through F on the
// near side (it comes out parallel). Where they meet is the image: v = u f / (u - f), the lens formula with the
// candle's distance u taken as a plain length. Inside F the rays spread out; their back-extensions (dashes) meet at
// the virtual image. The focal length is 6 cm, drawn at its true size.
import { Curve, CurvePath, LineCurve3, Vector3, type Group, type Mesh, type Object3D } from 'three';
import { TAU, type Col, type Flow, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;                  // seconds: the candle comes near and goes back once
const H = 0.135;                  // the height of the principal axis above the desk
const F = 0.06;                   // the focal length
const HO = 0.034;                 // the height of the candle's flame tip above the axis
const LENS_R = 0.082;             // half the lens's height
const XR = 0.236;                 // the rays are drawn as far as this from the lens,
const YMIN = 0.012, YMAX = 0.3;   // and between these heights
const UP = new Vector3(0, 1, 0);

/** A path of two straight parts (a ray that bends once in the lens). Its three points are moved on every frame. */
class Bent extends Curve<Vector3> {
  a = new Vector3(); b = new Vector3(); c = new Vector3();
  constructor() { super(); }
  private l1 = 0; private l2 = 0;
  fit() { this.l1 = this.a.distanceTo(this.b); this.l2 = this.b.distanceTo(this.c); }
  override getPointAt(u: number, target = new Vector3()): Vector3 {
    const d = u * (this.l1 + this.l2);
    return d <= this.l1 ? target.lerpVectors(this.a, this.b, this.l1 > 0 ? d / this.l1 : 0) : target.lerpVectors(this.b, this.c, this.l2 > 0 ? (d - this.l1) / this.l2 : 0);
  }
  override getPoint(u: number, target = new Vector3()): Vector3 { return this.getPointAt(u, target); }
}

const dir = new Vector3();
/** stretch a rod of height 1 (its middle at its origin) from one point to another */
function span(o: Object3D, a: Vector3, b: Vector3, show = true) {
  dir.subVectors(b, a);
  const len = dir.length();
  o.visible = show && len > 1e-4;
  if (!o.visible) return;
  o.position.copy(a).addScaledVector(dir, 0.5); o.scale.set(1, len, 1);
  o.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
}
/** the same for a row of dashes that starts at its origin and is 1 long */
function spanFrom(o: Object3D, a: Vector3, b: Vector3, show = true) {
  dir.subVectors(b, a);
  const len = dir.length();
  o.visible = show && len > 1e-4;
  if (!o.visible) return;
  o.position.copy(a); o.scale.set(1, len, 1);
  o.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
}
/** shorten the line from p to q so that it stays inside the model; true when q itself is inside */
function clip(p: Vector3, q: Vector3): boolean {
  const dx = q.x - p.x, dy = q.y - p.y;
  let k = 1;
  if (q.x > XR) k = Math.min(k, (XR - p.x) / dx);
  if (q.x < -XR) k = Math.min(k, (-XR - p.x) / dx);
  if (q.y < YMIN) k = Math.min(k, (YMIN - p.y) / dy);
  if (q.y > YMAX) k = Math.min(k, (YMAX - p.y) / dy);
  if (k >= 1) return true;
  k = Math.max(0, k);
  q.set(p.x + dx * k, p.y + dy * k, 0);
  return false;
}

export function build(kit: Kit): DeskModel {
  const root = kit.group();
  root.add(kit.stand(0.245));
  const grey = kit.mat('grey');

  // ---- the lens on its post, the principal axis, and the marks F and 2F on both sides
  const lens = kit.ball(LENS_R, kit.mat('glass', { opacity: 0.5, rough: 0.1 }), 36); lens.scale.x = 0.15; lens.position.y = H; lens.castShadow = false;
  const rim = kit.ring(LENS_R, 0.0016, kit.mat('sky', { rough: 0.3 }), 64); rim.rotation.set(0, Math.PI / 2, 0); rim.position.y = H; rim.castShadow = false;
  const lensPost = kit.cyl(0.004, H - LENS_R - 0.004, grey, 14); lensPost.position.y = (H - LENS_R + 0.004) / 2;
  const lensFoot = kit.cyl(0.024, 0.006, grey, 28); lensFoot.position.y = 0.007;
  const axis = kit.rod(kit.v(-XR, H, 0), kit.v(XR, H, 0), 0.0013, kit.mat('dark')); axis.castShadow = false;
  root.add(lens, rim, lensPost, lensFoot, axis);
  const ink = kit.mat('ink');
  ([[-2 * F, '2F'], [-F, 'F'], [0, 'O'], [F, 'F'], [2 * F, '2F']] as [number, string][]).forEach(([x, name]) => {
    const dot = kit.ball(0.0042, ink, 12); dot.position.set(x, H, 0); dot.castShadow = false;
    const tag = kit.label(name, { height: 0.015 }); tag.position.set(x, H - 0.024, 0.004);
    root.add(dot, tag);
  });

  // ---- step 0: a bundle of rays parallel to the axis, from every side of it, that the lens brings to F
  const bundle = kit.group();
  const sun = kit.mat('yellow', { glow: 0.9, rough: 1 });
  const bundleFlows: Flow[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * TAU, r = i === 6 ? 0 : 0.052;
    const p0 = kit.v(-0.2, H + r * Math.sin(a), r * Math.cos(a)), p1 = kit.v(0, p0.y, p0.z), far = 0.074 / F;
    const p2 = kit.v(F + 0.074, H - (p0.y - H) * far, -p0.z * far);
    const inRod = kit.rod(p0, p1, 0.0019, sun), outRod = kit.rod(p1, p2, 0.0019, sun); inRod.castShadow = outRod.castShadow = false;
    const path = new CurvePath<Vector3>(); path.add(new LineCurve3(p0, p1)); path.add(new LineCurve3(p1, p2));
    const flow = kit.flow(path, 5, 0.0046, sun, false);
    bundleFlows.push(flow);
    bundle.add(inRod, outRod, flow.mesh);
  }
  const lFocus = kit.label('principal focus', { height: 0.014, bg: 'yellow' }); lFocus.position.set(F + 0.012, H + 0.05, 0);
  const lLens = kit.label('convex lens', { height: 0.014 }); lLens.position.set(0, H + LENS_R + 0.024, 0);
  bundle.add(lFocus);
  root.add(bundle, lLens);

  // ---- the candle (the object) on a post that reaches up to the axis, and its two images
  const candle = (opacity: number, glow: number): Group => {
    const g = kit.group();
    const wax = kit.cyl(0.007, HO * 0.64, kit.mat('teal', { opacity, rough: 0.6 }), 18); wax.position.y = HO * 0.32;
    const flame = kit.ball(HO * 0.165, kit.mat('orange', { opacity, glow, rough: 1 }), 14); flame.scale.y = 1.3; flame.position.y = HO * 0.79; // its tip is HO above the axis
    wax.castShadow = flame.castShadow = opacity === 1;
    g.add(wax, flame);
    return g;
  };
  const object = kit.group();
  const objPost = kit.cyl(0.0032, H - 0.004, grey, 12); objPost.position.y = (H + 0.004) / 2;
  const objFoot = kit.cyl(0.015, 0.005, grey, 24); objFoot.position.y = 0.0065;
  const objCandle = candle(1, 0.9); objCandle.position.y = H;
  object.add(objPost, objFoot, objCandle);
  const realImage = candle(1, 0.9), virtualImage = candle(0.45, 0.5);
  // a real image falls on a screen: a white card on a post
  const card = kit.box(0.003, 1, 0.07, kit.mat('white', { rough: 0.95, opacity: 0.8 })); card.castShadow = false;
  const cardPost = kit.cyl(0.0026, 1, grey, 10);
  root.add(object, realImage, virtualImage, card, cardPost);
  const lObject = kit.label('candle', { height: 0.014 });
  const lImage = kit.label('real image', { height: 0.014, bg: 'yellow' });
  const lNumbers = kit.label('u = −15 cm\nv = +10 cm', { height: 0.014 }); lNumbers.position.set(0, H + LENS_R + 0.04, 0);
  root.add(lObject, lImage, lNumbers);

  // ---- the three rays from the tip of the flame: two rods each, beads of light on them, and dashes for the lines traced back
  type Ray = { one: Mesh; two: Mesh; path: Bent; flow: Flow; back: Group };
  const dashes = (m: ReturnType<Kit['mat']>, n: number): Group => {
    const g = kit.group();
    for (let i = 0; i < n; i++) { const d = kit.cyl(0.0016, 0.5 / n, m, 6); d.position.y = (i + 0.5) / n; d.castShadow = false; g.add(d); }
    return g;
  };
  const rays: Ray[] = (['#ff5a3c', '#34c26a', '#3d8bff'] as Col[]).map((c) => {
    const m = kit.mat(c, { glow: 0.9, rough: 1 });
    const one = kit.cyl(0.0021, 1, m, 8), two = kit.cyl(0.0021, 1, m, 8); one.castShadow = two.castShadow = false;
    const path = new Bent();
    const flow = kit.flow(path, 6, 0.0046, m, false);
    const back = dashes(m, 9);
    root.add(one, two, flow.mesh, back);
    return { one, two, path, flow, back };
  });
  const toFocus = dashes(kit.mat('#3d8bff', { glow: 0.9, rough: 1 }), 5); // inside F the third ray only seems to come from F
  root.add(toFocus);

  const T = new Vector3(), L = new Vector3(), E = new Vector3(), I = new Vector3(), Q = new Vector3(), O = new Vector3(0, H, 0), F1 = new Vector3(-F, H, 0);
  let lastStep = -2, base = 0, shownU = -1, shownKind = '';
  return {
    root,
    update({ t, step, values, exporting }) {
      const s = exporting ? -1 : step, slider = values.u ?? 15;
      // where the candle is: each step shows its own case, until the reader takes the slider
      if (s !== lastStep) { lastStep = s; base = slider; }
      const manual = !exporting && (s === 5 || slider !== base), swing = Math.sin((t / 8) * TAU);
      let u = exporting ? 0.095 + 0.065 * Math.cos((t / LOOP) * TAU)
        : manual ? slider / 100 : s === 2 ? 0.15 + 0.025 * swing : s === 3 ? 0.1025 + 0.0165 * swing : s === 4 ? 0.036 + 0.008 * swing : 0.15;
      if (Math.abs(u - F) < 0.0004) u = F + 0.0004; // at F itself the image is endlessly far away
      const on = s !== 0;
      bundle.visible = !on; lLens.visible = s === 0;
      if (!on) for (const f of bundleFlows) f.set(t / 2.4);

      // the image: k is its height over the candle's (positive: real and upside down, negative: virtual and upright)
      const k = F / (u - F), real = k > 0, size = Math.abs(k);
      T.set(-u, H + HO, 0); I.set(u * k, H - HO * k, 0);
      object.position.x = -u; object.visible = on;
      lObject.position.set(-u, H + HO + 0.024, 0); lObject.visible = on && real;

      // step 1 brings the rays in one after another
      const turn = s === 1 ? t % 9 : 99, phase = t / 3;
      let meets = true, hits = true;
      for (let i = 0; i < 3; i++) {
        const r = rays[i]!;
        // where the ray meets the lens, and where it goes after
        if (i === 0) { L.set(0, H + HO, 0); E.set(F * 20, H + HO - HO * 20, 0); }       // parallel to the axis, then through F
        else if (i === 1) { L.copy(O); E.set(u * 20, H - HO * 20, 0); }                 // through the centre, straight on
        else { L.set(0, I.y, 0); E.set(5, I.y, 0); hits = Math.abs(I.y - H) < LENS_R - 0.004; } // through F (or as if from F), then parallel
        if (real) E.copy(I);
        const inside = clip(L, E);
        if (real && !inside) meets = false;
        const show = on && i * 2.2 <= turn && (i < 2 || hits);
        span(r.one, T, L, show); span(r.two, L, E, show);
        r.path.a.copy(T); r.path.b.copy(L); r.path.c.copy(E); r.path.fit();
        r.flow.mesh.visible = show;
        if (show) r.flow.set(phase);
        // the virtual image: each ray traced back to where it seems to come from
        Q.copy(I);
        if (!real && !clip(i === 1 ? T : L, Q)) meets = false;
        spanFrom(r.back, i === 1 ? T : L, Q, show && !real);
      }
      spanFrom(toFocus, F1, T, on && !real && hits && 4.4 <= turn);

      // the image itself
      const seen = on && meets && turn >= 6.6;
      realImage.visible = seen && real; virtualImage.visible = seen && !real;
      const img = real ? realImage : virtualImage;
      img.position.set(I.x, H, 0); img.scale.setScalar(size); img.rotation.z = real ? Math.PI : 0;
      const cardOn = seen && real, low = H - HO * size - 0.012;
      card.visible = cardPost.visible = cardOn;
      if (cardOn) {
        card.position.set(I.x + 0.0035, (H + 0.012 + low) / 2, 0); card.scale.y = H + 0.012 - low;
        cardPost.position.set(I.x + 0.0035, (low + 0.004) / 2, 0); cardPost.scale.y = Math.max(0.001, low - 0.004);
      }
      const kind = !meets ? 'image very far away' : real ? 'real image' : 'virtual image';
      if (kind !== shownKind) { shownKind = kind; lImage.set(kind); }
      lImage.visible = on && turn >= 6.6;
      if (!meets) lImage.position.set(real ? XR - 0.05 : -XR + 0.05, H + (real ? 0.05 : 0.11), 0);
      else if (real) lImage.position.set(I.x, H + 0.034, 0);
      else lImage.position.set(I.x, I.y + 0.026, 0);

      // the numbers of the lens formula, in the book's signs: u is negative, a real image's v is positive
      lNumbers.visible = manual;
      if (manual && u !== shownU) {
        shownU = u;
        const v = I.x * 100;
        lNumbers.set(`u = −${(u * 100).toFixed(1)} cm\n${Math.abs(v) > 500 ? 'v: very far' : `v = ${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} cm`}`);
      }
    },
  };
}
