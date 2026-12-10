// The book in the reader's hands. Taking a book: it slides off its shelf, straightens, travels to the reader while it
// turns about its spine to face them, its cover swings open, a few pages turn over, and the reader goes into the
// first page, which becomes the screen. Putting it back is the same film run backwards.
//
// The whole journey is one timeline, so a pose is a pure function of time: it can be skipped to its end at any moment
// (the reader acted again), and it is shorter after the first time.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Quaternion, Vector3, type PerspectiveCamera, type Texture } from 'three';
import { BookModel } from '../../../three/book/model';
import { BOARD, INSIDE, OVERHANG, SKIN } from '../../../three/book/layout';
import { drawInside, drawSkin } from '../../../three/book/skin';
import { Timeline, clamp, ease } from '../../../three/motion';
import { makeCanvas } from '../../../three/pencil';
import type { PictureLoader } from '../../../three/pictures';
import type { Stage } from '../../../three/stage';
import { mixRgb, rgb } from '../../../three/theme';
import type { Placement } from './books';

type Span = 'out' | 'fly' | 'open' | 'fan' | 'dive';
const makeTimeline = () => new Timeline<Span>({
  out: [0, 0.24, ease.inOutSoft],
  fly: [0.13, 0.7, ease.inOut],
  open: [0.6, 1.06, ease.out],
  fan: [0.68, 1.16, ease.linear],
  dive: [0.98, 1.36, ease.inOutSoft],
});
/** The moment of the journey when the book's own page may start to show over the scene (seconds). */
const LAND_AT = 1.02;

export type HeroState = 'idle' | 'taking' | 'held' | 'returning';
export type HeroHost = {
  stage: Stage;
  pictures: PictureLoader;
  /** the camera as it rests in front of the bookcase (no sway, no dive) */
  restCamera(pos: Vector3, quat: Quaternion): void;
  /** the part of the canvas that is free of the screen's own bars, in CSS pixels */
  freeRect(): { w: number; h: number };
  setTaken(p: Placement, taken: boolean): void;
  /** 0: the camera rests. 1: it is inside the page, at `pos` and `quat`. */
  setDive(k: number, pos: Vector3, quat: Quaternion): void;
  /** how the inside of the cover is labelled ('From the class 10 shelf') */
  noteFor(p: Placement): string;
};

export class Hero {
  readonly model: BookModel;
  state: HeroState = 'idle';
  book: Placement | null = null;
  private tl = makeTimeline();
  private time = 0;
  private rate = 1;
  private landed = false;
  private onLand: (() => void) | null = null;
  private onEnd: (() => void) | null = null;
  private offTick: () => void;
  /** how many books this reader has taken in this visit: the journey is quicker after the first */
  private seen = 0;

  // the journey's fixed points, worked out when a book is taken
  private p0 = new Vector3(); private q0 = new Quaternion(); private qUp = new Quaternion(); private outDir = new Vector3();
  private holdPos = new Vector3(); private holdQuat = new Quaternion();
  private divePos = new Vector3(); private diveQuat = new Quaternion();
  private pos = new Vector3(); private quat = new Quaternion(); private swing = new Quaternion(); private tmp = new Vector3();
  private skinCanvas = makeCanvas(8, 8); private insideCanvas = makeCanvas(8, 8);
  private skinTex: Texture | null = null; private insideTex: Texture | null = null;
  private sharp = 0;

  constructor(private host: HeroHost) {
    this.model = new BookModel(host.stage.shared, host.stage.tier === 'full' ? 5 : 3);
    this.model.group.visible = false;
    host.stage.scene.add(this.model.group);
    this.offTick = host.stage.loop.add((dt) => this.tick(dt));
  }

  get busy() { return this.state === 'taking' || this.state === 'returning'; }

  /** Take a book off its shelf. `onLand`: the page may start to show over the scene. `onEnd`: the journey is over. */
  take(p: Placement, onLand: () => void, onEnd?: () => void) {
    if (this.busy) this.finish();
    if (this.state === 'held' && this.book) this.release();
    this.prepare(p);
    this.state = 'taking'; this.time = 0; this.landed = false; this.onLand = onLand; this.onEnd = onEnd ?? null;
    this.rate = this.seen++ ? 1.5 : 1;
    this.apply();
    this.host.stage.loop.invalidate();
  }
  /** The book is already in the reader's hands (they arrive from its page): show it open, without a journey. */
  hold(p: Placement, again = false) {
    if (this.busy) this.finish();
    if (this.state === 'held' && this.book === p && !again) return;
    if (this.book && this.book !== p) this.release();
    this.prepare(p);
    this.state = 'held'; this.time = this.tl.duration; this.seen++;
    this.apply();
  }
  /** Show the journey of taking `p` at a share of it, from 0 (on its shelf) to 1 (open, the reader inside its first
   *  page), without playing it: the homepage's scroll moves it. A null book, or 0, puts the book back at once. */
  pose(p: Placement | null, k: number) {
    if (!p || k <= 0) { if (this.book) this.release(); return; }
    if (this.busy) this.finish();
    if (this.book !== p) { if (this.book) this.release(); this.prepare(p); }
    this.state = 'held'; this.onLand = this.onEnd = null;
    this.time = clamp(k, 0, 1) * this.tl.duration;
    this.apply();
    this.host.stage.loop.invalidate();
  }
  /** Put the book back where it was. */
  putBack(onEnd?: () => void) {
    if (!this.book || this.state === 'idle') { onEnd?.(); return; }
    if (this.state === 'taking') this.time = Math.min(this.time, this.tl.duration);
    this.state = 'returning'; this.onEnd = onEnd ?? null; this.onLand = null;
    this.rate = this.seen > 1 ? 1.9 : 1.45;
    this.host.stage.loop.invalidate();
  }
  /** The reader acted again: jump to the end of whatever is playing. */
  finish() {
    if (this.state === 'taking') { this.time = this.tl.duration; this.step(0); }
    else if (this.state === 'returning') { this.time = 0; this.step(0); }
  }
  /** Calm mode: no journey. The book is simply in the reader's hands, or simply back. */
  set calm(on: boolean) { this.still = on; }
  private still = false;

  /** The shelves were built again: the book this held is no longer one of theirs. */
  forget() { this.book = null; this.state = 'idle'; this.model.group.visible = false; this.host.setDive(0, this.divePos, this.diveQuat); this.onEnd = this.onLand = null; }

  private release() {
    if (this.book) this.host.setTaken(this.book, false);
    this.book = null; this.state = 'idle';
    this.model.group.visible = false;
    this.host.setDive(0, this.divePos, this.diveQuat);
  }

  private prepare(p: Placement) {
    const { stage } = this.host, cam = stage.camera as PerspectiveCamera;
    this.book = p;
    // where it stands now (it may be lifted a little under the pointer)
    p.mesh.updateWorldMatrix(true, false);
    p.mesh.matrixWorld.decompose(this.p0, this.q0, this.tmp);
    // straightened, it faces into the room as its bookcase does
    p.mesh.parent!.updateWorldMatrix(true, false);
    p.mesh.parent!.matrixWorld.decompose(this.tmp, this.qUp, new Vector3());
    this.outDir.set(0, 0, 1).applyQuaternion(this.qUp);

    // where it is held: in the middle of the free part of the screen, square to the reader
    const camPos = new Vector3(), camQuat = new Quaternion();
    this.host.restCamera(camPos, camQuat);
    const right = new Vector3(1, 0, 0).applyQuaternion(camQuat), up = new Vector3(0, 1, 0).applyQuaternion(camQuat), fwd = new Vector3(0, 0, -1).applyQuaternion(camQuat);
    const tan = Math.tan((cam.fov * Math.PI) / 360), H = stage.size.h, free = this.host.freeRect();
    const { w, h, t } = p.dims;
    // and never so close that its cover shows larger than the picture has pixels (about 300 across): a held book is
    // framed by the room around it rather than blown up into a blur
    const sharpest = (w * H * stage.size.dpr) / (2 * tan * COVER_PX * 1.25);
    const dh = Math.max((h * H) / (2 * tan * 0.6 * free.h), (w * H) / (2 * tan * 0.66 * free.w), sharpest, 0.3);
    this.holdQuat.copy(camQuat);
    this.holdPos.copy(camPos).addScaledVector(fwd, dh).addScaledVector(right, -w / 2).addScaledVector(up, -h / 2);

    // where the reader ends: so close to the first page that it covers the screen
    const pageW = w - OVERHANG - BOARD, pageH = h - 2 * OVERHANG;
    const dDive = Math.min((pageW * 0.96) / (2 * tan * cam.aspect), (pageH * 0.96) / (2 * tan)) * 0.8;
    const seen = 2 * dDive * tan; // metres of the page the screen shows from top to bottom
    const pageMid = this.tmp.copy(this.holdPos).addScaledVector(right, (BOARD + w - OVERHANG) / 2).addScaledVector(up, h / 2).addScaledVector(fwd, -(t / 2 - BOARD));
    // a wide screen shows only part of the page's height: its top part, where a page starts
    const lift = Math.max(0, (pageH - seen) / 2 - 0.006);
    this.divePos.copy(pageMid).addScaledVector(up, lift).addScaledVector(fwd, -dDive);
    this.diveQuat.copy(camQuat);

    this.model.setBook(p.dims);
    this.model.setSkin(p.texture, p.flat);
    const paper = rgb(stage.theme.paper);
    this.model.setInside(null, mixRgb(paper, rgb(stage.theme.paperDeep), 0.15));
    this.model.group.visible = true;
    this.host.setTaken(p, true);
    this.paintInside(p);
    this.sharpen(p);
  }

  /** The inside of the cover with its note, and the first page. */
  private paintInside(p: Placement) {
    const { stage } = this.host;
    const k = stage.tier === 'full' ? 1.5 : 1;
    drawInside(this.insideCanvas, { theme: stage.theme, id: p.book.id, note: this.host.noteFor(p), scale: k });
    this.insideTex?.dispose();
    const tex = new CanvasTexture(this.insideCanvas);
    tex.generateMipmaps = true; tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter;
    this.insideTex = tex;
    this.model.setInside(tex, rgb(stage.theme.paper));
    void INSIDE;
  }
  /** A book held close needs a sharper skin than a book on a shelf: paint one from the large cover when it comes. */
  private sharpen(p: Placement) {
    const { stage, pictures } = this.host;
    const most = stage.tier === 'full' ? 2.6 : 1.8, ticket = ++this.sharp;
    const paint = (cover: (CanvasImageSource & { width: number }) | null) => {
      if (ticket !== this.sharp || this.book !== p) return;
      // as many skin pixels as the cover has, and no more
      const scale = cover ? Math.min(most, Math.max(1, cover.width / SKIN.front.w)) : most;
      drawSkin(this.skinCanvas, { look: p.look, theme: stage.theme, cover, scale, aspect: p.dims.w / p.dims.h });
      this.skinTex?.dispose();
      const tex = new CanvasTexture(this.skinCanvas);
      tex.generateMipmaps = true; tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter;
      tex.anisotropy = Math.min(8, stage.renderer.capabilities.getMaxAnisotropy());
      this.skinTex = tex;
      this.model.setSkin(tex, p.flat);
      stage.loop.invalidate();
    };
    const url = p.look.state === 'ready' ? p.book.coverUrl || p.book.coverThumbUrl : undefined;
    if (!url) { paint(null); return; }
    pictures.load(url, Math.round(SKIN.front.w * most), -1).then(paint, () => { if (!p.texture) paint(null); });
  }

  private tick(dt: number): boolean {
    if (!this.busy) return false;
    this.step(dt);
    return this.busy;
  }
  private step(dt: number) {
    const dir = this.state === 'returning' ? -1 : 1;
    this.time = clamp(this.time + dir * dt * this.rate, 0, this.tl.duration);
    if (this.still) this.time = dir > 0 ? this.tl.duration : 0;
    this.apply();
    if (this.state === 'taking') {
      if (!this.landed && this.time >= LAND_AT) { this.landed = true; this.onLand?.(); }
      if (this.time >= this.tl.duration) { this.state = 'held'; const end = this.onEnd; this.onEnd = null; end?.(); }
    } else if (this.state === 'returning' && this.time <= 0) {
      const end = this.onEnd; this.onEnd = null;
      this.release();
      end?.();
    }
  }

  /** The pose of everything at the current time. */
  private apply() {
    const p = this.tl.at(this.time), g = this.model.group;
    // off the shelf: straight out of the bookcase, standing up as it comes
    this.pos.copy(this.p0).addScaledVector(this.outDir, 0.26 * p.out);
    this.pos.y += 0.02 * p.out;
    this.quat.copy(this.q0).slerp(this.qUp, p.out);
    // to the reader: a low arc, turning about its spine so the spine shows on the way
    this.pos.lerp(this.holdPos, p.fly);
    this.pos.y += Math.sin(Math.PI * p.fly) * 0.05;
    this.quat.slerp(this.holdQuat, p.fly);
    this.swing.setFromAxisAngle(UP, Math.sin(Math.PI * p.fly) * 0.62);
    this.quat.multiply(this.swing);
    g.position.copy(this.pos); g.quaternion.copy(this.quat);
    this.model.setOpen(p.open);
    this.model.setFan(p.fan);
    this.host.setDive(p.dive, this.divePos, this.diveQuat);
  }

  /** Colours or fonts changed while a book is held. */
  retheme() { if (this.book) { this.paintInside(this.book); this.sharpen(this.book); } }

  dispose() {
    this.offTick();
    this.host.stage.scene.remove(this.model.group);
    this.model.dispose(); this.skinTex?.dispose(); this.insideTex?.dispose();
  }
}
const UP = new Vector3(0, 1, 0);
/** About how many pixels across the publisher's cover pictures are. */
const COVER_PX = 300;
