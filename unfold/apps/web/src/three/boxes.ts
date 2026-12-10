// Furniture made of boards: every board is the same unit box, stretched, turned and coloured per instance, and the
// whole lot is one draw call. The paper material draws the pencil line along each board's edges and its pattern.
import { BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, Vector3, type BufferGeometry, type ShaderMaterial } from 'three';
import { PATTERN, paperMaterial, type PaperShared } from './paper';
import type { Rgb } from './theme';

export type BoxSpec = {
  /** the frame the box is placed in (a bookcase, a wall); the identity when left out */
  frame?: Matrix4;
  /** the middle of the box in that frame, and its size */
  at: [number, number, number];
  size: [number, number, number];
  color: Rgb;
  style?: number;
  /** a turn about the frame's y axis, then its z axis (radians) */
  ry?: number; rz?: number; rx?: number;
};

const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), X = new Vector3(1, 0, 0);

/** Collect boxes, then build them into one mesh. `flat`: the pieces are flat sheets facing +z of their frame (shadows,
 *  patches of light) instead of boxes; their size's third number is ignored. */
export class BoxBatch {
  private specs: BoxSpec[] = [];
  constructor(private shared: PaperShared, private opts: { flat?: boolean; transparent?: boolean; edges?: boolean; shaded?: boolean; fog?: boolean } = {}) {}
  add(spec: BoxSpec): number { this.specs.push(spec); return this.specs.length - 1; }
  get count() { return this.specs.length; }

  build(extra = 0): { mesh: InstancedMesh; material: ShaderMaterial; set(i: number, spec: BoxSpec): void; dispose(): void } {
    const flat = !!this.opts.flat;
    const geometry: BufferGeometry = flat ? new PlaneGeometry(1, 1) : new BoxGeometry(1, 1, 1);
    const n = this.specs.length + extra;
    const style = new Float32Array(n);
    geometry.setAttribute('style', new InstancedBufferAttribute(style, 1));
    // a sheet also knows its size in metres, for the patterns that need it
    const material = paperMaterial({ shared: this.shared, edges: this.opts.edges === false || flat ? false : 'box', sized: true, patterns: true, transparent: this.opts.transparent, shaded: this.opts.shaded, fog: this.opts.fog, depthWrite: !this.opts.transparent });
    const mesh = new InstancedMesh(geometry, material, Math.max(1, n));
    mesh.count = n;
    const m = new Matrix4(), q = new Quaternion(), q2 = new Quaternion(), p = new Vector3(), s = new Vector3(), c = new Color();
    const set = (i: number, b: BoxSpec) => {
      q.setFromAxisAngle(Y, b.ry ?? 0);
      if (b.rx) q.multiply(q2.setFromAxisAngle(X, b.rx));
      if (b.rz) q.multiply(q2.setFromAxisAngle(Z, b.rz));
      m.compose(p.set(...b.at), q, s.set(b.size[0], b.size[1], flat ? 1 : b.size[2]));
      if (b.frame) m.premultiply(b.frame);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.setRGB(b.color[0], b.color[1], b.color[2])); // plain numbers: the material uses them as they are
      style[i] = b.style ?? PATTERN.plain;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      geometry.getAttribute('style').needsUpdate = true;
    };
    this.specs.forEach((b, i) => set(i, b));
    mesh.frustumCulled = false; // the pieces are spread over the whole scene
    return { mesh, material, set, dispose: () => { geometry.dispose(); material.dispose(); mesh.dispose(); } };
  }
}
