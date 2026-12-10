// A book that opens: the cover swings on its hinge, a few pages turn over with a curl, and the first page lies there
// to be read. One of these is enough for a scene: it takes the size and the skin of whichever book is in the
// reader's hands.
//
// Its space is the book's own (see geometry.ts): the spine's foot at the origin, the front cover facing +z.
import { Group, Mesh, Vector3, type BufferGeometry, type ShaderMaterial, type Texture } from 'three';
import { paperMaterial, setPaperColor, type PaperShared } from '../paper';
import type { Rgb } from '../theme';
import { clamp } from '../motion';
import { LEAF_STRIPS, openBookGeometry } from './geometry';
import { BOARD, OVERHANG, type BookSize } from './layout';

/** How far the cover swings when the book is fully open (radians). */
export const OPEN_ANGLE = (164 * Math.PI) / 180;

export class BookModel {
  /** Move, turn and scale this. */
  readonly group = new Group();
  size: BookSize = { w: 0.2, h: 0.27, t: 0.03 };
  private hinge = new Group();
  private cover: Mesh; private endpaper: Mesh; private body: Mesh; private page: Mesh;
  private leaves: { pivot: Group; mesh: Mesh; rest: Float32Array }[] = [];
  private skin: ShaderMaterial; private inside: ShaderMaterial; private insideBoth: ShaderMaterial;
  private pageW = 0.19;
  private open = 0; private fan = 0;

  constructor(shared: PaperShared, leafCount = 5) {
    this.skin = paperMaterial({ shared, map: null, edges: 'face', reveal: 0, sketch: 1 }); // pencilled in until its skin comes
    this.inside = paperMaterial({ shared, map: null, edges: 'face', reveal: 0 });
    this.insideBoth = paperMaterial({ shared, map: null, edges: 'face', reveal: 0, side: 'double' });
    const empty = openBookGeometry(this.size);
    this.cover = new Mesh(empty.cover, this.skin);
    this.endpaper = new Mesh(empty.endpaper, this.inside);
    this.body = new Mesh(empty.body, this.skin);
    this.page = new Mesh(empty.page, this.inside);
    this.hinge.add(this.cover, this.endpaper);
    this.group.add(this.body, this.page, this.hinge);
    for (let i = 0; i < leafCount; i++) {
      const pivot = new Group(), mesh = new Mesh(empty.leaf.clone(), this.insideBoth);
      pivot.add(mesh); this.group.add(pivot);
      this.leaves.push({ pivot, mesh, rest: new Float32Array(0) });
    }
    empty.leaf.dispose();
    this.setBook(this.size);
  }

  /** Take the shape of a book. */
  setBook(size: BookSize) {
    this.size = { ...size };
    const g = openBookGeometry(size);
    const swap = (m: Mesh, geo: BufferGeometry) => { m.geometry.dispose(); m.geometry = geo; };
    swap(this.cover, g.cover); swap(this.endpaper, g.endpaper); swap(this.body, g.body); swap(this.page, g.page);
    this.hinge.position.set(0, 0, size.t / 2);
    this.pageW = g.pageSize.w;
    this.leaves.forEach((leaf, i) => {
      swap(leaf.mesh, i === 0 ? g.leaf : g.leaf.clone());
      leaf.rest = Float32Array.from(leaf.mesh.geometry.getAttribute('position').array as Float32Array);
      // each loose page lies a hair above the one under it
      leaf.pivot.position.set(BOARD, OVERHANG, size.t / 2 - BOARD + 0.0004 * (i + 1));
    });
    if (!this.leaves.length) g.leaf.dispose();
    this.pose();
  }

  /** The outside: `texture` is the book's skin; until it is there the book is pencilled in (paper and pencil). */
  setSkin(texture: Texture | null, flat: Rgb) {
    this.skin.uniforms.map!.value = texture;
    this.skin.uniforms.uReveal!.value = texture ? 1 : 0;
    setPaperColor(this.skin, flat);
  }
  /** The inside of the cover and the pages (drawInside in skin.ts). */
  setInside(texture: Texture | null, flat: Rgb) {
    for (const m of [this.inside, this.insideBoth]) { m.uniforms.map!.value = texture; m.uniforms.uReveal!.value = texture ? 1 : 0; setPaperColor(m, flat); }
  }

  /** 0: closed. 1: the cover lies open. */
  setOpen(k: number) { this.open = clamp(k); this.pose(); }
  /** 0: no page has moved. 1: every loose page has turned over, one after the other. */
  setFan(k: number) { this.fan = clamp(k); this.pose(); }

  private pose() {
    const angle = this.open * OPEN_ANGLE;
    this.hinge.rotation.y = -angle;
    const n = this.leaves.length, lag = 0.55; // how much later each page starts, as a share of one page's turn
    const span = 1 + lag * (n - 1);
    this.leaves.forEach((leaf, i) => {
      const q = clamp((this.fan * span - i * lag));
      const eased = q * q * (3 - 2 * q);
      // a page cannot pass the cover: it turns as far as the cover has opened, less a little for each page under it
      const most = Math.max(0, angle - 0.05 - 0.03 * (n - 1 - i));
      leaf.pivot.rotation.y = -Math.min(most, eased * (OPEN_ANGLE - 0.05));
      leaf.mesh.visible = q > 0.001;
      this.curl(leaf, Math.sin(Math.PI * eased));
    });
  }
  /** A turning page lags behind in the middle, like paper pushed through air. */
  private curl(leaf: { mesh: Mesh; rest: Float32Array }, amount: number) {
    const pos = leaf.mesh.geometry.getAttribute('position');
    const arr = pos.array as Float32Array, rest = leaf.rest;
    if (!rest.length) return;
    for (let j = 0; j <= LEAF_STRIPS; j++) {
      const k = j / LEAF_STRIPS, z = -Math.sin(Math.PI * k) * this.pageW * 0.2 * amount, pull = (1 - Math.cos(Math.PI * k * 0.5)) * this.pageW * 0.05 * amount;
      for (const top of [0, 1]) { const at = (j * 2 + top) * 3; arr[at] = rest[at]! - pull; arr[at + 2] = rest[at + 2]! + z; }
    }
    pos.needsUpdate = true;
  }

  /** The middle of the right-hand page, in the world. */
  pageCenter(out = new Vector3()): Vector3 {
    const { w, h, t } = this.size;
    this.group.updateWorldMatrix(true, false);
    return out.set((BOARD + w - OVERHANG) / 2, h / 2, t / 2 - BOARD).applyMatrix4(this.group.matrixWorld);
  }
  /** The right-hand page's size in metres (before the group's scale). */
  get pageSize() { return { w: this.size.w - OVERHANG - BOARD, h: this.size.h - 2 * OVERHANG }; }

  dispose() {
    for (const m of [this.cover, this.endpaper, this.body, this.page, ...this.leaves.map((l) => l.mesh)]) m.geometry.dispose();
    this.skin.dispose(); this.inside.dispose(); this.insideBoth.dispose();
  }
}
