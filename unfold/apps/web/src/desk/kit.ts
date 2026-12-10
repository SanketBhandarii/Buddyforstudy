// The parts a desk model is built from: a fixed set of colours that read well over a camera picture, plain shaded
// materials (they can be written into the file for Apple's AR viewer), solids, tubes, arrows, labels that face the
// reader, and beads that run along a path. Everything is in metres; +y is up; the desk is y = 0.
import {
  BoxGeometry, CanvasTexture, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, LinearFilter, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3,
  type BufferGeometry, type Curve, type Material, type Object3D, type Texture,
} from 'three';

export const COLORS = {
  ink: '#2d2d2d', paper: '#fdfbf7', white: '#ffffff', grey: '#9aa0a6', dark: '#4a4f57',
  red: '#e5484d', orange: '#f08c2e', yellow: '#f6c445', green: '#3fa66b', teal: '#22a6a0', blue: '#2d6fd6', sky: '#7cc4f2',
  purple: '#8b5fd3', pink: '#ea6aa7', brown: '#9a6b3f', sand: '#e6cf9c', metal: '#b8c0c8', copper: '#c7773a', glass: '#bfe6f5',
} as const;
export type ColorName = keyof typeof COLORS;
/** A colour by its name in COLORS, or any CSS hex colour. */
export type Col = ColorName | (string & {});
const hex = (c: Col) => (COLORS as Record<string, string>)[c] ?? c;

export type MatOptions = {
  /** 0 mirror-smooth to 1 chalky (default 0.7) */
  rough?: number;
  metal?: number;
  /** 0 to 1: see-through (default 1, solid) */
  opacity?: number;
  /** lights itself with this strength (the Sun, a lamp, a ray of light): 0 to 1 and more */
  glow?: number;
  /** drawn from both sides (thin sheets) */
  both?: boolean;
};

export type Label = Mesh & { set(text: string): void };
export type Arrow = Group & { set(from: Vector3, to: Vector3): void };
export type Flow = { mesh: InstancedMesh; /** `phase` 0..1 moves every bead once along the whole path */ set(phase: number): void };

export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0 below `a`, 1 above `b`, smooth in between */
export const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
/** numbers from 0 to 1 that are the same on every run */
export function seeded(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export class Kit {
  /** true while the file for Apple's AR viewer is written: use fewer beads */
  exporting = false;
  private mats = new Map<string, Material>();
  private owned: { dispose(): void }[] = [];
  private fonts: { head: string; body: string };

  constructor(fonts = { head: '"Kalam", system-ui, sans-serif', body: '"Patrick Hand", system-ui, sans-serif' }) { this.fonts = fonts; }

  private own<T extends { dispose(): void }>(x: T): T { this.owned.push(x); return x; }

  /** A shaded material in a colour. The same options give the same material, so use it freely. */
  mat(color: Col, o: MatOptions = {}): MeshStandardMaterial {
    const key = `${hex(color)}|${o.rough ?? 0.7}|${o.metal ?? 0}|${o.opacity ?? 1}|${o.glow ?? 0}|${o.both ? 1 : 0}`;
    let m = this.mats.get(key) as MeshStandardMaterial | undefined;
    if (!m) {
      m = this.own(new MeshStandardMaterial({ color: new Color(hex(color)), roughness: o.rough ?? 0.7, metalness: o.metal ?? 0 }));
      if (o.opacity !== undefined && o.opacity < 1) { m.transparent = true; m.opacity = o.opacity; m.depthWrite = o.opacity > 0.6; }
      if (o.glow) { m.emissive = new Color(hex(color)); m.emissiveIntensity = o.glow; }
      if (o.both) m.side = DoubleSide;
      this.mats.set(key, m);
    }
    return m;
  }
  /** A material of its own (not shared), for a part whose colour or opacity changes while the model runs. */
  ownMat(color: Col, o: MatOptions = {}): MeshStandardMaterial {
    const m = this.own(this.mat(color, o).clone());
    return m;
  }

  private mesh(g: BufferGeometry, m: Material): Mesh { const x = new Mesh(this.own(g), m); x.castShadow = true; x.receiveShadow = false; return x; }

  ball(radius: number, m: Material, detail = 24): Mesh { return this.mesh(new SphereGeometry(radius, detail, Math.max(8, Math.round(detail * 0.66))), m); }
  box(w: number, h: number, d: number, m: Material): Mesh { return this.mesh(new BoxGeometry(w, h, d), m); }
  /** A cylinder standing on its end: its middle is at the origin, its axis is y. */
  cyl(radius: number, height: number, m: Material, sides = 28, radiusTop = radius): Mesh { return this.mesh(new CylinderGeometry(radiusTop, radius, height, sides), m); }
  cone(radius: number, height: number, m: Material, sides = 28): Mesh { return this.mesh(new ConeGeometry(radius, height, sides), m); }
  /** Half a ball: a dome with its round side up (+y) and its open side down. */
  dome(radius: number, m: Material, detail = 24): Mesh { return this.mesh(new SphereGeometry(radius, detail, Math.max(6, Math.round(detail / 3)), 0, Math.PI * 2, 0, Math.PI / 2), m); }
  /** A ring lying flat on the desk plane (an orbit, a loop of wire): `radius` to the middle of the tube. */
  ring(radius: number, thickness: number, m: Material, segments = 72): Mesh {
    const x = this.mesh(new TorusGeometry(radius, thickness, 8, segments), m);
    x.rotation.x = Math.PI / 2;
    return x;
  }
  /** A flat sheet lying on the desk plane, facing up. */
  sheet(w: number, d: number, m: Material): Mesh { const x = this.mesh(new PlaneGeometry(w, d), m); x.rotation.x = -Math.PI / 2; x.castShadow = false; return x; }
  /** A round pipe through the points (a wire, a blood vessel, a field line, a ray). */
  tube(points: Vector3[], radius: number, m: Material, closed = false, segments = 0): Mesh {
    const curve = new CatmullRomCurve3(points, closed, 'catmullrom', 0.5);
    return this.mesh(new TubeGeometry(curve, segments || Math.max(16, points.length * 8), radius, 8, closed), m);
  }
  /** A straight rod between two points. */
  rod(from: Vector3, to: Vector3, radius: number, m: Material): Mesh {
    const x = this.cyl(radius, 1, m, 10);
    placeBetween(x, from, to);
    return x;
  }

  /** An arrow from one point to another. Call `set(from, to)` to move it. */
  arrow(from: Vector3, to: Vector3, color: Col, thickness = 0.004, o: MatOptions = {}): Arrow {
    const m = this.mat(color, o);
    const g = new Group() as Arrow;
    const shaft = this.cyl(thickness, 1, m, 10), head = this.cone(thickness * 2.6, thickness * 7, m, 14);
    g.add(shaft, head);
    const dir = new Vector3(), unit = new Vector3(), q = new Quaternion(), up = new Vector3(0, 1, 0);
    g.set = (a, b) => {
      dir.subVectors(b, a);
      const len = dir.length(), headLen = Math.min(thickness * 7, len * 0.5);
      g.visible = len > 1e-5;
      if (!g.visible) return;
      q.setFromUnitVectors(up, unit.copy(dir).normalize());
      g.position.copy(a); g.quaternion.copy(q);
      shaft.scale.set(1, Math.max(1e-5, len - headLen), 1); shaft.position.set(0, (len - headLen) / 2, 0);
      head.scale.set(1, headLen / (thickness * 7), 1); head.position.set(0, len - headLen / 2, 0);
    };
    g.set(from, to);
    return g;
  }

  /** A small card of text that always faces the reader. `height` is the height of one line of text in metres.
   *  Use few and short labels: three or four words. Call `set(text)` for a number that changes. */
  label(text: string, o: { height?: number; color?: Col; bg?: Col | null; bold?: boolean } = {}): Label {
    const height = o.height ?? 0.016, px = 64, pad = 22;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const tex = this.own(new CanvasTexture(canvas)) as Texture;
    tex.colorSpace = SRGBColorSpace; tex.minFilter = LinearFilter; tex.generateMipmaps = false;
    const m = this.own(new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    const mesh = new Mesh(this.own(new PlaneGeometry(1, 1)), m) as unknown as Label;
    mesh.userData.billboard = true; mesh.userData.label = true;
    mesh.renderOrder = 10;
    const font = `${o.bold === false ? 400 : 700} ${px}px ${this.fonts.head}`;
    let shown = '';
    mesh.set = (t: string) => {
      if (t === shown) return;
      shown = t;
      const lines = t.split('\n');
      ctx.font = font;
      const w = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + pad * 2, h = Math.ceil(lines.length * px * 1.18) + pad * 1.4;
      // a picture of another size needs new storage on the graphics chip: let go of the old one first
      if (canvas.width !== w || canvas.height !== h) { tex.dispose(); canvas.width = w; canvas.height = h; }
      else ctx.clearRect(0, 0, w, h);
      ctx.font = font; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      if (o.bg !== null) {
        ctx.fillStyle = hex(o.bg ?? 'paper'); ctx.strokeStyle = hex('ink'); ctx.lineWidth = 5;
        const r = 20; ctx.beginPath(); ctx.roundRect(3, 3, w - 6, h - 6, r); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = hex(o.color ?? 'ink');
      lines.forEach((l, i) => ctx.fillText(l, w / 2, pad * 0.7 + px * 1.18 * (i + 0.5)));
      tex.needsUpdate = true;
      const k = height / px;
      mesh.scale.set(w * k, h * k, 1);
    };
    mesh.set(text);
    return mesh;
  }

  /** `count` beads spread along a path; `set(phase)` moves them all along it (electrons in a wire, blood, water). */
  flow(path: Vector3[] | Curve<Vector3>, count: number, radius: number, m: Material, closed = true): Flow {
    const curve = Array.isArray(path) ? new CatmullRomCurve3(path, closed, 'catmullrom', 0.5) : path;
    const n = this.exporting ? Math.min(count, 14) : count;
    const mesh = new InstancedMesh(this.own(new SphereGeometry(radius, 10, 8)), m, n);
    mesh.castShadow = false; mesh.frustumCulled = false;
    const mx = new Matrix4(), p = new Vector3();
    const set = (phase: number) => {
      for (let i = 0; i < n; i++) {
        const u = (((i / n + phase) % 1) + 1) % 1;
        curve.getPointAt(closed ? u : Math.min(0.9999, u), p);
        mx.makeTranslation(p.x, p.y, p.z);
        mesh.setMatrixAt(i, mx);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    set(0);
    return { mesh, set };
  }

  /** A thin round mat for the model to stand on: it marks the model's place on the desk. */
  stand(radius: number, color: Col = 'paper', rim: Col = 'ink'): Group {
    const g = new Group();
    const top = this.cyl(radius, 0.004, this.mat(color, { rough: 0.95 }), 64); top.position.y = 0.002; top.castShadow = false; top.receiveShadow = true;
    const edge = this.ring(radius, 0.0022, this.mat(rim, { rough: 0.9 }), 96); edge.position.y = 0.004; edge.castShadow = false;
    g.add(top, edge);
    return g;
  }

  group(...children: Object3D[]): Group { const g = new Group(); if (children.length) g.add(...children); return g; }
  v(x = 0, y = 0, z = 0): Vector3 { return new Vector3(x, y, z); }

  dispose() { for (const x of this.owned) x.dispose(); this.owned = []; this.mats.clear(); }
}

const UP = new Vector3(0, 1, 0);
/** Stretch a unit-high cylinder (axis y, middle at the origin) from one point to another. */
export function placeBetween(mesh: Object3D, from: Vector3, to: Vector3) {
  const d = new Vector3().subVectors(to, from), len = d.length();
  mesh.position.copy(from).addScaledVector(d, 0.5);
  mesh.scale.set(1, Math.max(1e-6, len), 1);
  if (len > 1e-9) mesh.quaternion.setFromUnitVectors(UP, d.normalize());
}
