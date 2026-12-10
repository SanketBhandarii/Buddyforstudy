// A book's shape, built in code: two cover boards that stand out a little beyond the pages, a spine, a block of
// pages. Every face is mapped to its place on the book's skin (layout.ts) and knows its own size in metres, so the
// paper material can run a pencil line along its edges.
//
// A book's own space: x from the spine (0) to the fore-edge (w), y from its foot (0) up (h), z through its thickness,
// with the front cover facing +z. It turns about its spine the way a real book does.
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { BOARD, OVERHANG, insideUv, skinUv, type BookSize } from './layout';

type P = [number, number, number];
type UvRect = [number, number, number, number];

/** Collects four-cornered faces. Corners are given bottom left, bottom right, top right, top left, as seen from
 *  outside the book. */
class Faces {
  private pos: number[] = []; private nrm: number[] = []; private uv: number[] = []; private face: number[] = []; private idx: number[] = [];
  /** `turn`: the picture is turned a quarter, so stripes run the other way. `solid`: no pencil line (the face is one colour). */
  add(a: P, b: P, c: P, d: P, uv: UvRect, opts: { turn?: boolean; solid?: boolean } = {}) {
    const i = this.pos.length / 3;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const sx = Math.hypot(ux, uy, uz), sy = Math.hypot(vx, vy, vz);
    const [u0, v0, u1, v1] = uv;
    const uvs: [number, number][] = opts.turn ? [[u0, v0], [u0, v1], [u1, v1], [u1, v0]] : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    const at: [number, number][] = [[0, 0], [sx, 0], [sx, sy], [0, sy]];
    [a, b, c, d].forEach((p, k) => {
      this.pos.push(p[0], p[1], p[2]); this.nrm.push(nx, ny, nz); this.uv.push(uvs[k]![0], uvs[k]![1]);
      // a solid face says it is far from every edge, so no line is drawn on it
      if (opts.solid) this.face.push(1, 1, 2, 2); else this.face.push(at[k]![0], at[k]![1], sx, sy);
    });
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('face', new Float32BufferAttribute(this.face, 4));
    g.setIndex(this.idx);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

/** The front cover board, in the space of its hinge: x from the hinge (0) to the fore-edge (w), its outer face at z = 0. */
function coverBoard(f: Faces, { w, h }: BookSize, inside: boolean) {
  const b = BOARD, board = skinUv('board');
  f.add([0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0], skinUv('front'));
  f.add([0, h, 0], [w, h, 0], [w, h, -b], [0, h, -b], board, { solid: true });
  f.add([0, 0, -b], [w, 0, -b], [w, 0, 0], [0, 0, 0], board, { solid: true });
  f.add([w, 0, 0], [w, 0, -b], [w, h, -b], [w, h, 0], board, { solid: true });
  if (inside) f.add([w, 0, -b], [0, 0, -b], [0, h, -b], [w, h, -b], board, { solid: true });
}

/** Everything but the front cover: the back board, the spine, the page block. `pageTop`: also the top page (only an
 *  open book shows it; it then has its own picture, so it is left out here). */
function body(f: Faces, { w, h, t }: BookSize) {
  const b = BOARD, o = OVERHANG, zf = t / 2, zb = -t / 2, zp = t / 2 - b;
  const board = skinUv('board'), edge = skinUv('edge');
  // back board
  f.add([w, 0, zb], [0, 0, zb], [0, h, zb], [w, h, zb], skinUv('back'));
  f.add([0, h, zb + b], [w, h, zb + b], [w, h, zb], [0, h, zb], board, { solid: true });
  f.add([0, 0, zb], [w, 0, zb], [w, 0, zb + b], [0, 0, zb + b], board, { solid: true });
  f.add([w, 0, zb + b], [w, 0, zb], [w, h, zb], [w, h, zb + b], board, { solid: true });
  // spine, and its two ends
  f.add([0, 0, zb], [0, 0, zf], [0, h, zf], [0, h, zb], skinUv('spine'));
  f.add([0, h, zp], [b, h, zp], [b, h, -zp], [0, h, -zp], board, { solid: true });
  f.add([0, 0, -zp], [b, 0, -zp], [b, 0, zp], [0, 0, zp], board, { solid: true });
  // the pages: fore-edge, top, foot
  f.add([w - o, o, zp], [w - o, o, -zp], [w - o, h - o, -zp], [w - o, h - o, zp], edge, { turn: true });
  f.add([b, h - o, zp], [w - o, h - o, zp], [w - o, h - o, -zp], [b, h - o, -zp], edge);
  f.add([b, o, -zp], [w - o, o, -zp], [w - o, o, zp], [b, o, zp], edge);
}

/** A closed book in one piece: what stands on a shelf. */
export function closedBookGeometry(size: BookSize): BufferGeometry {
  const f = new Faces();
  body(f, size);
  const g = new Faces();
  coverBoard(g, size, false);
  const closed = f.build(), cover = g.build();
  cover.translate(0, 0, size.t / 2);
  const out = mergeTwo(closed, cover);
  closed.dispose(); cover.dispose();
  return out;
}

/** The pieces of a book that opens. `cover` is in the space of its hinge (place it at z = t / 2 and turn it about y);
 *  `endpaper`, `page` and `leaf` wear the inside picture. */
export function openBookGeometry(size: BookSize): { cover: BufferGeometry; endpaper: BufferGeometry; body: BufferGeometry; page: BufferGeometry; leaf: BufferGeometry; pageSize: { w: number; h: number } } {
  const { w, h, t } = size, b = BOARD, o = OVERHANG;
  const cover = new Faces(); coverBoard(cover, size, false);
  const endpaper = new Faces();
  endpaper.add([w, 0, -b], [0, 0, -b], [0, h, -b], [w, h, -b], insideUv('endpaper'));
  const bodyF = new Faces(); body(bodyF, size);
  const page = new Faces();
  page.add([b, o, t / 2 - b], [w - o, o, t / 2 - b], [w - o, h - o, t / 2 - b], [b, h - o, t / 2 - b], insideUv('page'));
  return { cover: cover.build(), endpaper: endpaper.build(), body: bodyF.build(), page: page.build(), leaf: leafGeometry(w - o - b, h - 2 * o), pageSize: { w: w - o - b, h: h - 2 * o } };
}

/** One loose page, hinged at x = 0, in strips so it can curl while it turns. */
export const LEAF_STRIPS = 8;
function leafGeometry(w: number, h: number): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], face: number[] = [], idx: number[] = [];
  const [u0, v0, u1, v1] = insideUv('page');
  for (let j = 0; j <= LEAF_STRIPS; j++) {
    const k = j / LEAF_STRIPS;
    for (const top of [0, 1]) {
      pos.push(k * w, top * h, 0); nrm.push(0, 0, 1); uv.push(u0 + (u1 - u0) * k, top ? v1 : v0); face.push(k * w, top * h, w, h);
    }
    if (j < LEAF_STRIPS) { const i = j * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('face', new Float32BufferAttribute(face, 4));
  g.setIndex(idx);
  return g;
}

function mergeTwo(a: BufferGeometry, b: BufferGeometry): BufferGeometry {
  const g = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'face'] as const) {
    const x = a.getAttribute(name), y = b.getAttribute(name);
    const arr = new Float32Array(x.array.length + y.array.length);
    arr.set(x.array as Float32Array, 0); arr.set(y.array as Float32Array, x.array.length);
    g.setAttribute(name, new Float32BufferAttribute(arr, x.itemSize));
  }
  const ia = a.getIndex()!.array, ib = b.getIndex()!.array, n = a.getAttribute('position').count;
  const idx: number[] = [];
  for (let i = 0; i < ia.length; i++) idx.push(ia[i]!);
  for (let i = 0; i < ib.length; i++) idx.push(ib[i]! + n);
  g.setIndex(idx);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
