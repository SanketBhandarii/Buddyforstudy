// Lettering in a 3D scene: signs, labels and notes are painted on one shared canvas (a sheet) and shown on flat
// pieces that are all drawn together, in one draw call however many there are.
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, Vector3, type ShaderMaterial } from 'three';
import { makeCanvas, type Ctx } from './pencil';
import { paperMaterial, type PaperShared } from './paper';

export type LabelCell = { x: number; y: number; w: number; h: number };

/** Lays labels out on a canvas, row after row. Sizes are in canvas pixels. When everything is painted, `finish()`
 *  cuts the canvas down to the part that was used. */
export class LabelSheet {
  private work: HTMLCanvasElement;
  private ctx: Ctx;
  private x = 0; private y = 0; private rowH = 0;
  canvas: HTMLCanvasElement | null = null;
  /** a label did not fit: the sheet is full */
  full = false;
  constructor(readonly width = 2048, private maxHeight = 2048) {
    this.work = makeCanvas(width, maxHeight);
    this.ctx = this.work.getContext('2d')!;
  }
  /** Reserve a box and paint in it. Null when the sheet is full. */
  add(w: number, h: number, paint: (ctx: Ctx, x: number, y: number, w: number, h: number) => void): LabelCell | null {
    const pad = 4;
    w = Math.ceil(w); h = Math.ceil(h);
    if (this.x + w + pad > this.width) { this.x = 0; this.y += this.rowH + pad; this.rowH = 0; }
    if (this.y + h + pad > this.maxHeight || w + pad > this.width) { this.full = true; return null; }
    const cell: LabelCell = { x: this.x + pad / 2, y: this.y + pad / 2, w, h };
    this.x += w + pad; this.rowH = Math.max(this.rowH, h);
    this.ctx.save();
    this.ctx.beginPath(); this.ctx.rect(cell.x, cell.y, cell.w, cell.h); this.ctx.clip();
    paint(this.ctx, cell.x, cell.y, cell.w, cell.h);
    this.ctx.restore();
    return cell;
  }
  /** The finished canvas: only as tall as what was painted. */
  finish(): HTMLCanvasElement {
    if (this.canvas) return this.canvas;
    const used = Math.max(16, Math.ceil((this.y + this.rowH + 4) / 16) * 16);
    const out = makeCanvas(this.width, Math.min(used, this.maxHeight));
    out.getContext('2d')!.drawImage(this.work, 0, 0);
    this.work.width = this.work.height = 1; // let the large working canvas go
    this.canvas = out;
    return out;
  }
  /** Texture coordinates [u0, v0, u1, v1] of a box, once the sheet is finished. */
  uv(c: LabelCell): [number, number, number, number] {
    const H = this.finish().height, e = 0.5; // half a pixel inside, so a neighbour never shows at the border
    return [(c.x + e) / this.width, 1 - (c.y + c.h - e) / H, (c.x + c.w - e) / this.width, 1 - (c.y + e) / H];
  }
}

/** Collects flat labelled pieces and builds one mesh of them. */
export class LabelBatch {
  private items: { frame: Matrix4; w: number; h: number; cell: LabelCell }[] = [];
  /** A piece `w` by `h` metres, centred at the origin of `frame` and facing its +z, showing a box of the sheet. */
  add(frame: Matrix4, w: number, h: number, cell: LabelCell | null) { if (cell) this.items.push({ frame: frame.clone(), w, h, cell }); }
  get count() { return this.items.length; }
  build(sheet: LabelSheet, shared: PaperShared, anisotropy = 4): { mesh: Mesh; texture: CanvasTexture; dispose(): void } {
    const pos: number[] = [], nrm: number[] = [], uvs: number[] = [], idx: number[] = [];
    const v = new Vector3(), n = new Vector3();
    for (const it of this.items) {
      const i = pos.length / 3, [u0, v0, u1, v1] = sheet.uv(it.cell), { w, h } = it;
      n.set(0, 0, 1).transformDirection(it.frame);
      for (const [x, y, u, vv] of [[-w / 2, -h / 2, u0, v0], [w / 2, -h / 2, u1, v0], [w / 2, h / 2, u1, v1], [-w / 2, h / 2, u0, v1]] as const) {
        v.set(x, y, 0).applyMatrix4(it.frame);
        pos.push(v.x, v.y, v.z); nrm.push(n.x, n.y, n.z); uvs.push(u, vv);
      }
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    const texture = new CanvasTexture(sheet.finish());
    texture.generateMipmaps = true; texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter; texture.anisotropy = anisotropy;
    const material: ShaderMaterial = paperMaterial({ shared, map: texture, transparent: true, shaded: false, edges: false, depthWrite: false });
    const mesh = new Mesh(g, material);
    mesh.renderOrder = 2; // after the furniture it lies on
    mesh.frustumCulled = false;
    return { mesh, texture, dispose: () => { g.dispose(); texture.dispose(); material.dispose(); } };
  }
}

/** A frame for LabelBatch.add: a place in a parent frame, turned by `rz` about the direction it faces. */
export function labelFrame(parent: Matrix4, x: number, y: number, z: number, rz = 0): Matrix4 {
  const m = new Matrix4().makeRotationZ(rz);
  m.setPosition(x, y, z);
  return m.premultiply(parent);
}
