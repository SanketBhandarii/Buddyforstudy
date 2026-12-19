// The books of the hall: one small mesh each, standing face out on its shelf and leaning back a little. A book starts
// pencilled in (paper, pencil edges, a few strokes: unfinished on purpose, never a flat block that reads as broken);
// its skin (cover, spine, page edges) is painted and sent to the graphics chip when its picture has come, and fades
// in over the sketch. Pictures are asked for in the order a reader needs them: the bookcase in front, then its
// neighbours, then (bytes only, a few at a time, while nothing else waits) the rest of the hall. Skins of bookcases
// far behind the reader are given back when there are too many; their bytes stay, so they come back at once.
import { CanvasTexture, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, Vector3, type ShaderMaterial, type Texture } from 'three';
import { BoxBatch } from '../../../three/boxes';
import { closedBookGeometry } from '../../../three/book/geometry';
import { SKIN, type BookLook } from '../../../three/book/layout';
import { drawSkin, skinColors } from '../../../three/book/skin';
import { follow } from '../../../three/motion';
import { PATTERN, paperMaterial, setPaperColor } from '../../../three/paper';
import { makeCanvas } from '../../../three/pencil';
import { IDLE, colorsOf, prefetchPictures, type PictureLoader } from '../../../three/pictures';
import type { Stage } from '../../../three/stage';
import { rgb, type Rgb } from '../../../three/theme';
import { DEPT_MAP, SUBJECT_LOOK, bookHash, isListed, shelfCover, type ShelfBook } from '../../../lib/books';
import { isOpenable, type BookDims, type Place } from '../plan';
import { DIM, turn, type HallPlan, type Segment } from './hall';

export type Placement = {
  /** a book may stand in more than one bookcase: this names one standing place */
  id: string;
  book: ShelfBook; place: Place; seg: Segment;
  row: number; order: number;
  dims: BookDims; look: BookLook;
  mesh: Mesh; material: ShaderMaterial;
  /** where it stands, in the frame of its wall */
  home: Vector3; lean: number; yaw: number;
  lift: number; liftTo: number;
  skin: 'none' | 'wanted' | 'ready';
  texture: Texture | null;
  flat: Rgb;
  shadow: number;
  taken: boolean;
};

/** How the 3D toolkit should draw a library book. */
export function lookOf(b: ShelfBook): BookLook {
  const subject = SUBJECT_LOOK[b.subject] ?? SUBJECT_LOOK.science;
  // a book we would only list (none unless the server lists them) wears a cover we draw, never its publisher's
  const listed = isListed(b);
  return {
    id: b.id, title: b.title, spineTitle: b.spineTitle, series: b.series || b.publisher || undefined,
    imprint: b.publisher || undefined,
    badge: b.department ? (DEPT_MAP[b.department]?.short ?? b.department.toUpperCase()) : b.classLevel >= 1 ? String(b.classLevel) : undefined, badgeLabel: b.department ? 'Dept' : 'Class',
    subjectLabel: b.subjectLabel, pattern: subject.look as BookLook['pattern'], glyph: subject.glyph,
    colors: listed ? undefined : b.coverColors,
    state: isOpenable(b) ? 'ready' : 'soon',
  };
}

export class Shelves {
  readonly group = new Group();
  readonly list: Placement[] = [];
  readonly byId = new Map<string, Placement>();
  private cases = new Map<number, Group>();
  private shadows: ReturnType<BoxBatch['build']>;
  private soft: ReturnType<BoxBatch['build']>;
  private wanted: Placement[] = [];
  private scratch = makeCanvas(SKIN.W, SKIN.H);
  private moving = new Set<Placement>();
  private offTick: () => void;
  private skinScale: number;
  private live = 0;
  /** a skin became visible, or a book moved: the screen may want to know */
  onChange: (() => void) | null = null;
  /** skins are lettered with the app's fonts: they are painted once the fonts are here (pictures load before that) */
  canPaint = false;
  private rest = false;

  constructor(private stage: Stage, private hall: HallPlan, frames: Matrix4[], private pictures: PictureLoader, private opts: { skinScale: number; maxSkins: number; tinted?: boolean }) {
    this.skinScale = opts.skinScale;
    const pencil = rgb(stage.theme.pencil);
    const shadowBatch = new BoxBatch(stage.shared, { flat: true, shaded: false });
    const softBatch = new BoxBatch(stage.shared, { flat: true, shaded: false, transparent: true });
    for (const seg of hall.cases) {
      const c = seg.cas!, frame = frames[seg.index]!;
      const g = new Group();
      g.matrixAutoUpdate = false; g.matrix.copy(frame); g.matrixWorldNeedsUpdate = true;
      this.cases.set(seg.index, g); this.group.add(g);
      let order = 0;
      c.rows.forEach((row, r) => row.forEach((slot) => {
        if (slot.kind !== 'book') return;
        const book = slot.book, dims = slot.dims, look = lookOf(book);
        const colors = skinColors(look, stage.theme);
        const ghost = look.state === 'soon';
        // (in a window on the homepage a book waiting for its cover wears its subject's colour under the pencil strokes)
        const material = paperMaterial({ shared: stage.shared, map: null, edges: 'face', reveal: 0, sketch: opts.tinted ? 0.3 : 1, color: colors.flat, transparent: ghost, depthWrite: true });
        if (ghost) material.uniforms.uOpacity!.value = 0.55;
        const mesh = new Mesh(closedBookGeometry(dims), material);
        // most books stand straight; now and then one is turned a little, as if someone put it back in a hurry
        const yaw = bookHash(book.id, 3) > 0.7 ? (bookHash(book.id, 4) - 0.5) * 0.12 : (bookHash(book.id, 4) - 0.5) * 0.03;
        const lean = DIM.lean * (0.8 + bookHash(book.id, 5) * 0.4);
        const home = new Vector3(slot.x - c.inner / 2, c.standY[r]! + 0.001, DIM.back + dims.h * Math.sin(lean) + (dims.t / 2) * Math.cos(lean) + 0.004);
        const p: Placement = {
          id: `${c.place.key}/${book.id}`, book, place: c.place, seg, row: r, order: order++, dims, look, mesh, material,
          home, lean, yaw, lift: 0, liftTo: 0, skin: 'none', texture: null, flat: colors.flat, shadow: -1, taken: false,
        };
        mesh.userData.placement = p;
        this.pose(p);
        // the hard shadow of the book on the back of the case: a dark sliver to its right
        p.shadow = shadowBatch.add({ frame, at: [0, 0, 0], size: [0.001, 0.001, 1], color: pencil });
        // and a soft shadow on the board where it stands
        if (!ghost) softBatch.add({ frame, at: [home.x + dims.w / 2 + 0.006, c.standY[r]! + 0.0012, DIM.back + 0.03 + dims.t * 0.6], size: [dims.w + 0.05, dims.t + 0.07, 1], rx: -Math.PI / 2, color: pencil, style: PATTERN.soft });
        g.add(mesh);
        this.list.push(p); this.byId.set(p.id, p);
      }));
    }
    this.shadows = shadowBatch.build();
    this.shadows.mesh.renderOrder = 0;
    this.group.add(this.shadows.mesh);
    this.soft = softBatch.build();
    this.soft.mesh.renderOrder = 1;
    this.group.add(this.soft.mesh);
    for (const p of this.list) this.shade(p);
    this.offTick = stage.loop.add((dt) => this.tick(dt));
  }

  /** Put a book where its lift says: on its shelf, or drawn a little way out towards the reader. */
  private pose(p: Placement) {
    const k = p.lift;
    p.mesh.position.set(p.home.x, p.home.y + k * 0.012, p.home.z + k * 0.055);
    p.mesh.rotation.set(-p.lean * (1 - 0.8 * k), p.yaw * (1 - k), 0);
    p.mesh.visible = !p.taken;
  }
  private shade(p: Placement) {
    const frame = this.cases.get(p.seg.index)!.matrix, off = 0.011 + p.lift * 0.02, h = p.dims.h * Math.cos(p.lean) - 0.004;
    const gone = p.taken || p.look.state === 'soon';
    this.shadows.set(p.shadow, { frame, at: [p.home.x + p.dims.w / 2 + off, p.home.y + h / 2 - off * 0.4, DIM.back + 0.0025], size: gone ? [0.0001, 0.0001, 1] : [p.dims.w, h, 1], color: rgb(this.stage.theme.pencil) });
  }

  /** Lift a book a little (hover, keyboard focus) or let it settle back. */
  setLift(p: Placement | null | undefined, on: boolean) {
    if (!p) return;
    p.liftTo = on ? 1 : 0;
    if (p.lift !== p.liftTo) { this.moving.add(p); this.stage.loop.invalidate(); }
  }
  /** A book leaves its shelf (it is in the reader's hands) or comes back. */
  setTaken(p: Placement, taken: boolean) {
    p.taken = taken; if (taken) { p.lift = p.liftTo = 0; this.moving.delete(p); }
    this.pose(p); this.shade(p); this.stage.loop.invalidate();
  }

  private tick(dt: number): boolean {
    let busy = false;
    for (const p of this.moving) {
      p.lift = follow(p.lift, p.liftTo, 16, dt);
      if (Math.abs(p.lift - p.liftTo) < 0.004) { p.lift = p.liftTo; this.moving.delete(p); }
      this.pose(p); this.shade(p);
      busy = true;
    }
    if (busy) this.onChange?.();
    return this.paint() || busy;
  }

  // ---- skins

  /** The reader is at `angle`: books of the nearest bookcases are painted first; `reach` is how many bookcases
   *  to each side are worth painting now. */
  want(angle: number, reach: number) {
    const near = (p: Placement) => Math.abs(turn(angle, p.seg.angle));
    const span = (reach + 0.6) * ((Math.PI * 2) / Math.max(6, this.hall.segments.length));
    this.wanted = this.list.filter((p) => p.skin !== 'ready' && near(p) <= span).sort((a, b) => near(a) - near(b) || a.order - b.order);
    for (const p of this.wanted) if (p.skin === 'none') { p.skin = 'wanted'; this.fetch(p, near(p)); }
    if (this.wanted.length) this.stage.loop.invalidate();
    // the rest of the hall, nearest first, as work for later: only the bytes, so a bookcase reached later is drawn
    // at once (asked for once; the queue runs them while nothing more urgent waits)
    if (!this.rest) {
      this.rest = true;
      prefetchPictures(this.list.filter((p) => near(p) > span && p.look.state === 'ready').sort((a, b) => near(a) - near(b) || a.order - b.order).map((p) => shelfCover(p.book)), IDLE);
    }
    // too many skins held: the ones farthest behind the reader go back to flat colour
    if (this.live > this.opts.maxSkins) {
      const far = this.list.filter((p) => p.skin === 'ready' && near(p) > span * 1.6).sort((a, b) => near(b) - near(a));
      for (const p of far) { if (this.live <= this.opts.maxSkins * 0.8) break; this.drop(p); }
    }
  }
  /** Ask now for the covers of some books not yet near (the homepage's scroll is about to walk to their bookcase):
   *  they are painted as soon as the reader gets there. */
  prefetch(which: (p: Placement) => boolean) {
    for (const p of this.list) if (p.skin === 'none' && which(p)) { p.skin = 'wanted'; this.fetch(p, 0); }
  }
  private covers = new Map<string, CanvasImageSource | null>();
  private fetch(p: Placement, priority: number) {
    const url = p.look.state === 'ready' ? shelfCover(p.book) : undefined;
    if (!url) { this.covers.set(p.id, null); return; }
    const maxW = Math.round(SKIN.front.w * this.skinScale), large = p.book.coverUrl;
    // the small picture missing: the large one, before giving up on the real cover
    this.pictures.load(url, maxW, priority).catch((e) => (large && large !== url ? this.pictures.load(large, maxW, priority) : Promise.reject(e))).then(
      (pic) => { if (!p.look.colors) { const c = colorsOf(pic); if (c) p.look = { ...p.look, colors: c }; } this.covers.set(p.id, pic); this.stage.loop.invalidate(); },
      () => { this.covers.set(p.id, null); this.stage.loop.invalidate(); }, // no picture: it wears a cover we draw
    );
  }
  /** Paint at most one waiting skin whose picture has come. True while some are still waiting. */
  private paint(): boolean {
    if (!this.canPaint) return false;
    const i = this.wanted.findIndex((p) => p.skin === 'wanted' && this.covers.has(p.id));
    if (i >= 0) {
      const p = this.wanted.splice(i, 1)[0]!;
      const cover = this.covers.get(p.id) ?? null;
      this.covers.delete(p.id);
      drawSkin(this.scratch, { look: p.look, theme: this.stage.theme, cover, scale: this.skinScale, aspect: p.dims.w / p.dims.h });
      const tex = new CanvasTexture(this.scratch);
      tex.generateMipmaps = true; tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter;
      tex.anisotropy = Math.min(4, this.stage.renderer.capabilities.getMaxAnisotropy());
      // sent to the graphics chip now: the one canvas all skins are painted on is free for the next
      this.stage.renderer.initTexture(tex);
      p.texture = tex; p.skin = 'ready'; this.live++;
      p.material.uniforms.map!.value = tex;
      const u = p.material.uniforms.uReveal!;
      // a short fade from the sketch to the cover (none when the reader wants stillness: motion.speed is 0)
      this.stage.motion.to(0.3, (k) => { u.value = k; });
      this.onChange?.();
    }
    return this.wanted.some((p) => p.skin === 'wanted' && this.covers.has(p.id));
  }
  private drop(p: Placement) {
    p.texture?.dispose(); p.texture = null; p.skin = 'none'; this.live--;
    p.material.uniforms.map!.value = null; p.material.uniforms.uReveal!.value = 0;
  }
  /** Colours or fonts changed: every skin is painted again, and flat colours follow. */
  retheme() {
    for (const p of this.list) {
      const c = skinColors(p.look, this.stage.theme);
      p.flat = c.flat; setPaperColor(p.material, c.flat);
      if (p.skin === 'ready') this.drop(p); else p.skin = 'none';
      this.shade(p);
    }
    this.covers.clear();
  }
  get skinsLive() { return this.live; }

  dispose() {
    this.offTick();
    for (const p of this.list) { p.mesh.geometry.dispose(); p.material.dispose(); p.texture?.dispose(); }
    this.shadows.dispose(); this.soft.dispose();
    this.list.length = 0; this.byId.clear();
  }
}
