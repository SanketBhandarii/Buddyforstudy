// Image formation by a concave mirror (NCERT Science 10, Figure 9.7). The principal axis runs along x at height H.
// The mirror stands on the right with its pole P at x = XP and its hollow, shining side to the left; its centre of
// curvature C and its principal focus F are in front of it, on the left. The candle stands at x = XP - u.
// Three rays leave the tip of the flame: one parallel to the axis (reflected through F), one through F, or as if
// from F (reflected parallel to the axis), and one to the pole (reflected at an equal angle). Where they meet is the
// image: v = u f / (u - f), the mirror formula with u and f as plain lengths. v > 0: a real image in front of the
// mirror, upside down. v < 0 (the candle inside F): the rays spread out and their back-extensions (dashes) meet
// behind the mirror, at the virtual image. The mirror is drawn as the true part of a sphere of radius 2f; the rays
// are those of the book (true near the axis), bent where they meet the curved surface. Focal length 8 cm, true size.
// The kit has no part of a sphere, so the mirror's two shells are made here with three.js.
import { Curve, CurvePath, LineCurve3, Mesh, SphereGeometry, Vector3, type Group, type Object3D } from 'three';
import { TAU, type Col, type Flow, type Kit } from '../kit';
import type { DeskModel } from '../types';

const LOOP = 12;                  // seconds: the candle comes near and goes back once
const H = 0.14;                   // the height of the principal axis above the desk
const XP = 0.1;                   // the pole of the mirror
const F = 0.08, RC = 2 * F;       // the focal length and the radius of curvature
const HO = 0.036;                 // the height of the candle's flame tip above the axis
const AP = 0.09;                  // half the mirror's height
const XL = -0.236, XR = 0.236;    // the rays are drawn between these,
const YMIN = 0.012, YMAX = 0.3;   // and between these heights
const UP = new Vector3(0, 1, 0);
/** how far the mirror's surface is in front of its pole, at a height above the axis */
const sag = (y: number) => RC - Math.sqrt(RC * RC - Math.min(y * y, AP * AP));

/** A path of two straight parts (a ray that folds back at the mirror). Its three points are moved on every frame. */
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
  if (q.x < XL) k = Math.min(k, (XL - p.x) / dx);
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
  const grey = kit.mat('grey'), ink = kit.mat('ink');

  // ---- the mirror: a part of a sphere about C. Its hollow side shines; its back is dull
  const open = Math.asin(AP / RC), edge = XP - sag(AP);
  // the half behind the plane of the rays is solid; the half in front is clear, so that the reader sees the rays meet the mirror
  const shineGeo = new SphereGeometry(RC, 32, 12, Math.PI, Math.PI, 0, open), backGeo = new SphereGeometry(RC + 0.003, 32, 12, Math.PI, Math.PI, 0, open), clearGeo = new SphereGeometry(RC + 0.0015, 32, 12, 0, Math.PI, 0, open);
  const shine = new Mesh(shineGeo, kit.mat('glass', { rough: 0.12, metal: 0.35, both: true }));
  const back = new Mesh(backGeo, kit.mat('dark', { rough: 0.8, both: true }));
  const clear = new Mesh(clearGeo, kit.mat('glass', { opacity: 0.24, rough: 0.15, both: true }));
  for (const m of [shine, back, clear]) { m.rotation.z = -Math.PI / 2; m.position.set(XP - RC, H, 0); }
  back.castShadow = true;
  // the mirror as the book draws it: its curve in the plane of the rays
  const arc: Vector3[] = [];
  for (let i = 0; i <= 16; i++) { const a = -open + (2 * open * i) / 16; arc.push(kit.v(XP - RC + RC * Math.cos(a), H + RC * Math.sin(a), 0)); }
  const curve = kit.tube(arc, 0.0024, kit.mat('blue', { rough: 0.4 }), false, 32); curve.castShadow = false;
  root.add(clear, curve);
  const rim = kit.ring(AP + 0.001, 0.0026, kit.mat('sky', { rough: 0.3 }), 64); rim.rotation.set(0, Math.PI / 2, 0); rim.position.set(edge, H, 0);
  const post = kit.cyl(0.004, H - AP - 0.004, grey, 14); post.position.set(edge, (H - AP + 0.004) / 2, 0);
  const foot = kit.cyl(0.024, 0.006, grey, 28); foot.position.set(edge, 0.007, 0);
  const axis = kit.rod(kit.v(XL, H, 0), kit.v(XR, H, 0), 0.0013, kit.mat('dark')); axis.castShadow = false;
  root.add(shine, back, rim, post, foot, axis);
  ([[XP - RC, 'C'], [XP - F, 'F'], [XP, 'P']] as [number, string][]).forEach(([x, name]) => {
    const dot = kit.ball(0.0044, ink, 12); dot.position.set(x, H, 0); dot.castShadow = false;
    const tag = kit.label(name, { height: 0.015 }); tag.position.set(x + (name === 'P' ? 0.014 : 0), H - 0.025, 0.004);
    root.add(dot, tag);
  });

  // ---- step 0: rays parallel to the axis, from every side of it, that the mirror sends back through F
  const bundle = kit.group();
  const sun = kit.mat('yellow', { glow: 0.9, rough: 1 });
  const bundleFlows: Flow[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.26, r = 0.06;
    const p0 = kit.v(XL + 0.03, H + r * Math.sin(a), r * Math.cos(a)), p1 = kit.v(XP - sag(r), p0.y, p0.z);
    const p2 = kit.v(XP - F, H, 0).multiplyScalar(1.85).addScaledVector(p1, -0.85); // through F and on
    const inRod = kit.rod(p0, p1, 0.0019, sun), outRod = kit.rod(p1, p2, 0.0019, sun); inRod.castShadow = outRod.castShadow = false;
    const path = new CurvePath<Vector3>(); path.add(new LineCurve3(p0, p1)); path.add(new LineCurve3(p1, p2));
    const flow = kit.flow(path, 6, 0.0046, sun, false);
    bundleFlows.push(flow);
    bundle.add(inRod, outRod, flow.mesh);
  }
  const lFocus = kit.label('principal focus', { height: 0.014, bg: 'yellow' }); lFocus.position.set(XP - F - 0.03, H + 0.078, 0);
  const lMirror = kit.label('concave mirror', { height: 0.014 }); lMirror.position.set(XP + 0.01, H + AP + 0.03, 0);
  bundle.add(lFocus);
  root.add(bundle, lMirror);

  // ---- the candle (the object) on a post that reaches up to the axis, and its two images
  const candle = (opacity: number, glow: number): Group => {
    const g = kit.group();
    const wax = kit.cyl(0.006, HO * 0.62, kit.mat('green', { opacity, rough: 0.6 }), 18); wax.position.y = HO * 0.31;
    const flame = kit.ball(HO * 0.18, kit.mat('orange', { opacity, glow, rough: 1 }), 14); flame.scale.y = 1.3; flame.position.y = HO * 0.77; // its tip is HO above the axis
    wax.castShadow = flame.castShadow = opacity === 1;
    g.add(wax, flame);
    return g;
  };
  const object = kit.group();
  const objPost = kit.cyl(0.003, H - 0.004, grey, 12); objPost.position.y = (H + 0.004) / 2;
  const objFoot = kit.cyl(0.014, 0.005, grey, 24); objFoot.position.y = 0.0065;
  const objCandle = candle(1, 0.9); objCandle.position.y = H;
  object.add(objPost, objFoot, objCandle);
  const realImage = candle(1, 0.9), virtualImage = candle(0.45, 0.5);
  // a real image falls on a screen: a white card on a post, below the axis so that it is not in the way of the candle's light
  const card = kit.box(0.003, 1, 0.06, kit.mat('white', { rough: 0.95, opacity: 0.8 })); card.castShadow = false;
  const cardPost = kit.cyl(0.0026, 1, grey, 10);
  root.add(object, realImage, virtualImage, card, cardPost);
  const lObject = kit.label('candle', { height: 0.014 });
  const lImage = kit.label('real image', { height: 0.014, bg: 'yellow' });
  const lNumbers = kit.label('u = −22.0 cm\nv = −12.6 cm', { height: 0.014 }); lNumbers.position.set(XP - 0.03, H + AP + 0.05, 0);
  root.add(lObject, lImage, lNumbers);

  // ---- the three rays from the tip of the flame: two rods each, beads of light on them, and dashes for the lines traced back
  type Ray = { one: Mesh; two: Mesh; path: Bent; flow: Flow; back: Group };
  const dashes = (m: ReturnType<Kit['mat']>, n: number): Group => {
    const g = kit.group();
    for (let i = 0; i < n; i++) { const d = kit.cyl(0.0016, 0.5 / n, m, 6); d.position.y = (i + 0.5) / n; d.castShadow = false; g.add(d); }
    return g;
  };
  const rays: Ray[] = (['#ff5a3c', '#3d8bff', '#34c26a'] as Col[]).map((c) => {
    const m = kit.mat(c, { glow: 0.9, rough: 1 });
    const one = kit.cyl(0.0021, 1, m, 8), two = kit.cyl(0.0021, 1, m, 8); one.castShadow = two.castShadow = false;
    const path = new Bent();
    const flow = kit.flow(path, 6, 0.0046, m, false);
    const back = dashes(m, 9);
    root.add(one, two, flow.mesh, back);
    return { one, two, path, flow, back };
  });
  const fromFocus = dashes(kit.mat('#3d8bff', { glow: 0.9, rough: 1 }), 4); // inside F the second ray only seems to come from F
  root.add(fromFocus);

  const T = new Vector3(), L = new Vector3(), E = new Vector3(), I = new Vector3(), Q = new Vector3(), F1 = new Vector3(XP - F, H, 0);
  let lastStep = -2, base = 0, shownU = -1, shownKind = '';
  return {
    root,
    update({ t, step, values, exporting }) {
      const s = exporting ? -1 : step, slider = values.u ?? 22;
      // where the candle is: each step shows its own case, until the reader takes the slider
      if (s !== lastStep) { lastStep = s; base = slider; }
      const manual = !exporting && (s === 5 || slider !== base), swing = Math.sin((t / 8) * TAU);
      let u = exporting ? 0.175 + 0.055 * Math.cos((t / LOOP) * TAU)
        : manual ? slider / 100 : s === 2 ? 0.215 + 0.035 * swing : s === 3 ? 0.135 + 0.015 * swing : s === 4 ? 0.037 + 0.007 * swing : 0.22;
      if (Math.abs(u - F) < 0.0004) u = F + 0.0004; // at F itself the image is endlessly far away
      const on = s !== 0;
      bundle.visible = !on; lMirror.visible = s === 0;
      if (!on) for (const f of bundleFlows) f.set(t / 2.6);

      // the image: k is its height over the candle's (positive: real and upside down, negative: virtual and upright)
      const k = F / (u - F), real = k > 0, size = Math.abs(k);
      T.set(XP - u, H + HO, 0); I.set(XP - u * k, H - HO * k, 0);
      object.position.x = XP - u; object.visible = on;
      lObject.position.set(XP - u, H + HO + 0.024, 0); lObject.visible = on && real;

      // step 1 brings the rays in one after another
      const turn = s === 1 ? t % 9 : 99, phase = t / 3;
      let meets = true, hits = true;
      for (let i = 0; i < 3; i++) {
        const r = rays[i]!;
        // where the ray meets the mirror
        if (i === 0) L.set(XP - sag(HO), H + HO, 0);                         // parallel to the axis, then through F
        else if (i === 1) {                                                   // through F (or as if from F), then parallel
          // where the line through the flame and F meets the sphere
          const sx = (real ? 1 : -1) * (F1.x - T.x), sy = (real ? 1 : -1) * (F1.y - T.y), sl = Math.hypot(sx, sy), ux = sx / sl, uy = sy / sl;
          const cx = T.x - (XP - RC), cy = T.y - H, b = cx * ux + cy * uy, far = -b + Math.sqrt(Math.max(0, b * b - (cx * cx + cy * cy - RC * RC)));
          L.set(T.x + ux * far, T.y + uy * far, 0);
          hits = Math.abs(L.y - H) < AP - 0.004;
        }
        else L.set(XP, H, 0);                                                 // to the pole, then away at an equal angle
        // and where it goes after: to the image, or straight away from the image behind the mirror
        if (real) E.copy(I); else E.copy(L).multiplyScalar(21).addScaledVector(I, -20);
        const inside = clip(L, E);
        if (real && !inside) meets = false;
        const show = on && i * 2.2 <= turn && (i !== 1 || hits);
        span(r.one, T, L, show); span(r.two, L, E, show);
        r.path.a.copy(T); r.path.b.copy(L); r.path.c.copy(E); r.path.fit();
        r.flow.mesh.visible = show;
        if (show) r.flow.set(phase);
        // the virtual image: each reflected ray traced back through the mirror to where it seems to come from
        Q.copy(I);
        if (!real && !clip(L, Q)) meets = false;
        spanFrom(r.back, L, Q, show && !real);
      }
      spanFrom(fromFocus, F1, T, on && !real && hits && 2.2 <= turn);

      // the image itself
      const seen = on && meets && turn >= 6.6;
      realImage.visible = seen && real; virtualImage.visible = seen && !real;
      const img = real ? realImage : virtualImage;
      img.position.set(I.x, H, 0); img.scale.setScalar(size); img.rotation.z = real ? Math.PI : 0;
      const cardOn = seen && real, low = H - HO * size - 0.012;
      card.visible = cardPost.visible = cardOn;
      if (cardOn) {
        card.position.set(I.x - 0.0035, (H + 0.012 + low) / 2, 0); card.scale.y = H + 0.012 - low;
        cardPost.position.set(I.x - 0.0035, (low + 0.004) / 2, 0); cardPost.scale.y = Math.max(0.001, low - 0.004);
      }
      const kind = !meets ? 'image very far away' : real ? 'real image' : 'virtual image';
      if (kind !== shownKind) { shownKind = kind; lImage.set(kind); }
      lImage.visible = on && turn >= 6.6;
      if (!meets) lImage.position.set(real ? XL + 0.06 : XR - 0.05, H + (real ? 0.06 : 0.11), 0);
      else if (real) lImage.position.set(I.x, low - 0.02, 0.03); // under the card, a little nearer the reader
      else lImage.position.set(I.x, I.y + 0.026, 0);

      // the numbers of the mirror formula, in the book's signs: in front of the mirror is negative
      lNumbers.visible = manual;
      if (manual && u !== shownU) {
        shownU = u;
        const v = (I.x - XP) * 100;
        lNumbers.set(`u = −${(u * 100).toFixed(1)} cm\n${Math.abs(v) > 500 ? 'v: very far' : `v = ${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} cm`}`);
      }
    },
    dispose() { shineGeo.dispose(); backGeo.dispose(); clearGeo.dispose(); },
  };
}
