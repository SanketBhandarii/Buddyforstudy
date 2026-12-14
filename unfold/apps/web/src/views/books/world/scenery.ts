// Everything in the hall that is not a book: the walls and the floor, the bookcases with their shelves and bookends,
// the hanging lamps, and the lettering (a sign over every bookcase, a banner for every wing, the subject on every
// bookend). All of it is built in code from the hall plan and drawn in a handful of draw calls.
import { CanvasTexture, CircleGeometry, Color, ConeGeometry, Float32BufferAttribute, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh } from 'three';
import { BoxBatch } from '../../../three/boxes';
import { LabelBatch, LabelSheet, labelFrame } from '../../../three/labels';
import { PATTERN, paperMaterial } from '../../../three/paper';
import { drawLines, fitText, makeCanvas, seeded, strokeIcon, wobblyLine, wobblyPath, type Ctx } from '../../../three/pencil';
import type { Stage } from '../../../three/stage';
import { cssOf, earthOf, mixRgb, rgb, type Theme } from '../../../three/theme';
import { DIM, type HallPlan, type Segment } from './hall';

export type Palette = ReturnType<typeof paletteOf>;
export function paletteOf(t: Theme) {
  const paper = rgb(t.paper), deep = rgb(t.paperDeep), pencil = rgb(t.pencil), earth = earthOf(t);
  if (t.highContrast) {
    return {
      paper, deep, pencil, earth,
      wall: paper, wood: deep, woodLight: paper, woodDark: pencil,
      back: deep, floor: paper, postit: rgb(t.postit), marker: rgb(t.marker), white: rgb(t.white),
    };
  }
  const studioCool = rgb('#dbe4f5');
  const studioSlate = rgb('#c2d0ea');
  const cobaltTint = rgb('#d4e0fa');
  const floorSlate = rgb('#ecefe3');
  return {
    paper, deep, pencil, earth,
    wall: mixRgb(paper, studioCool, 0.42),
    wood: mixRgb(paper, studioSlate, 0.56),
    woodLight: mixRgb(paper, studioCool, 0.34),
    woodDark: mixRgb(pencil, studioSlate, 0.32),
    // deep blueprint backing so textbook covers stand out sharply in 3D
    back: mixRgb(rgb('#1b2e5a'), cobaltTint, 0.42),
    floor: floorSlate,
    postit: rgb('#f0d7ff'),
    marker: rgb('#0041ca'),
    white: rgb(t.white),
  };
}

/** The frame of a wall: its origin on the floor at the middle of the wall, x along the wall (to the right as the
 *  reader faces it), y up, z into the room. */
export function wallFrame(hall: HallPlan, seg: Pick<Segment, 'angle'>, out = new Matrix4()): Matrix4 {
  out.makeRotationY(-seg.angle);
  out.setPosition(Math.sin(seg.angle) * hall.R, 0, -Math.cos(seg.angle) * hall.R);
  return out;
}

export type Scenery = {
  group: Group;
  /** the frame of every wall, by segment index */
  frames: Matrix4[];
  /** paint the lettering (needs the fonts); call again when the theme or the fonts change */
  letter(): void;
  retheme(): void;
  dispose(): void;
};

/** Pixels per metre of the lettering, by how close the reader gets to it. */
const INK = { end: 1000, sign: 640, banner: 520 };

export function buildScenery(stage: Stage, hall: HallPlan, opts: { extras: boolean; ink: number }): Scenery {
  const group = new Group();
  const frames = hall.segments.map((s) => wallFrame(hall, s));
  let pal = paletteOf(stage.theme);
  const disposers: (() => void)[] = [];

  // ---- boards: walls, bookcases, bookends
  type Built = ReturnType<BoxBatch['build']>;
  let boxes: Built | null = null, sheets: Built | null = null, lamps: { mesh: InstancedMesh; dispose(): void } | null = null;
  let floor: Mesh | null = null, rug: { mesh: Mesh; dispose(): void } | null = null;

  function furnish() {
    const b = new BoxBatch(stage.shared), flat = new BoxBatch(stage.shared, { flat: true, transparent: true, shaded: false });
    const wallW = (s: Segment) => 2 * hall.R * Math.tan(s.half);
    hall.segments.forEach((s, i) => {
      const f = frames[i]!, w = wallW(s);
      b.add({ frame: f, at: [0, hall.wallH / 2, -0.03], size: [w + 0.02, hall.wallH, 0.06], color: pal.wall, style: PATTERN.dots });
      b.add({ frame: f, at: [0, 0.04, 0.008], size: [w, 0.08, 0.016], color: pal.woodDark, style: PATTERN.grain });
      b.add({ frame: f, at: [0, hall.wallH - 0.03, 0.012], size: [w, 0.06, 0.03], color: pal.wood, style: PATTERN.grain });
      // a post where this wall meets the next one
      const corner = s.angle + s.half, r = hall.R / Math.cos(s.half) - 0.02;
      b.add({ at: [Math.sin(corner) * r, hall.wallH / 2, -Math.cos(corner) * r], size: [0.075, hall.wallH, 0.075], ry: -corner, color: pal.woodLight, style: PATTERN.grain });
      if (!s.cas) return;
      const c = s.cas, W = c.outer, H = c.height, D = DIM.depth;
      // the hard shadow of the bookcase on the wall: a dark slab that shows to its right and under its crown
      b.add({ frame: f, at: [W / 2 + 0.02, (H - 0.05) / 2, D / 2 - 0.02], size: [0.04, H - 0.05, D - 0.04], color: pal.pencil });
      b.add({ frame: f, at: [0, H / 2, DIM.back / 2], size: [W - 0.012, H - 0.02, DIM.back], color: pal.back, style: PATTERN.planks });
      for (const side of [-1, 1]) b.add({ frame: f, at: [side * (W / 2 - DIM.side / 2), (H - DIM.crown) / 2, D / 2], size: [DIM.side, H - DIM.crown, D], color: pal.wood, style: PATTERN.grain });
      b.add({ frame: f, at: [0, H - DIM.crown / 2, (D + 0.025) / 2], size: [W + 0.05, DIM.crown, D + 0.025], color: pal.wood, style: PATTERN.grain });
      b.add({ frame: f, at: [0, DIM.plinth / 2, D / 2 - 0.006], size: [W - 0.014, DIM.plinth, D - 0.012], color: pal.woodDark, style: PATTERN.grain });
      // the soft shadow the bookcase lays on the floor around its foot
      flat.add({ frame: f, at: [0.02, 0.0035, D / 2 + 0.04], size: [W + 0.3, D + 0.36, 1], rx: -Math.PI / 2, color: pal.pencil, style: PATTERN.soft });
      c.rows.forEach((row, r) => {
        const y = c.standY[r]!;
        b.add({ frame: f, at: [0, y - DIM.board / 2, D / 2 + 0.002], size: [c.inner, DIM.board, D], color: pal.woodLight, style: PATTERN.grain });
        // the shade under the shelf above (or under the crown), hatched on the back of the case
        const top = y + DIM.pitch - DIM.board;
        flat.add({ frame: f, at: [0, top - 0.035, DIM.back + 0.0015], size: [c.inner, 0.07, 1], color: pal.pencil, style: PATTERN.shade });
        for (const slot of row) {
          if (slot.kind !== 'end') continue;
          b.add({ frame: f, at: [slot.x + slot.w / 2 - c.inner / 2, y + END_H / 2, END_Z], size: [slot.w, END_H, END_D], color: pal.pencil, style: PATTERN.inset });
        }
      });
    });
    // lamps: a cord from above for every other bookcase, and the light it throws on the floor
    const lampAt: [number, number, number][] = [];
    if (opts.extras) hall.cases.forEach((s, k) => {
      if (k % 2) return;
      const r = hall.R - 0.95, x = Math.sin(s.angle) * r, z = -Math.cos(s.angle) * r, y = hall.wallH - 0.28;
      lampAt.push([x, y, z]);
      b.add({ at: [x, y + 3.05, z], size: [0.008, 6, 0.008], color: pal.pencil });
      flat.add({ at: [x, 0.004, z], size: [2.1, 2.1, 1], rx: -Math.PI / 2, color: pal.white, style: PATTERN.glow });
    });
    boxes = b.build(); sheets = flat.build();
    sheets.mesh.renderOrder = 1;
    group.add(boxes.mesh, sheets.mesh);

    if (lampAt.length) {
      const cone = new ConeGeometry(0.16, 0.14, 24, 1, true);
      const mat = paperMaterial({ shared: stage.shared, side: 'double' });
      const mesh = new InstancedMesh(cone, mat, lampAt.length);
      const m = new Matrix4(), col = new Color().setRGB(pal.white[0], pal.white[1], pal.white[2]);
      lampAt.forEach((p, i) => { m.makeTranslation(p[0], p[1], p[2]); mesh.setMatrixAt(i, m); mesh.setColorAt(i, col); });
      mesh.frustumCulled = false;
      lamps = { mesh, dispose: () => { cone.dispose(); mat.dispose(); mesh.dispose(); } };
      group.add(mesh);
    }

    // the floor: boards, and a round rug in the middle
    const reach = hall.R / Math.cos(Math.max(...hall.segments.map((s) => s.half))) + 0.3;
    const disc = new CircleGeometry(reach, 64);
    disc.rotateX(-Math.PI / 2);
    disc.setAttribute('style', new Float32BufferAttribute(new Float32Array(disc.getAttribute('position').count).fill(PATTERN.floor), 1));
    const floorMat = paperMaterial({ shared: stage.shared, color: pal.floor, patterns: true, shaded: false, edges: false });
    floor = new Mesh(disc, floorMat);
    floor.frustumCulled = false;
    group.add(floor);
    disposers.push(() => { disc.dispose(); floorMat.dispose(); });
    rug = buildRug(stage, hall.R * 0.46, pal);
    group.add(rug.mesh);
  }

  // ---- lettering
  let letters: ReturnType<LabelBatch['build']> | null = null;
  function letter() {
    if (letters) { group.remove(letters.mesh); letters.dispose(); letters = null; }
    const t = stage.theme, k = opts.ink;
    const sheet = new LabelSheet(2048, 2048), batch = new LabelBatch();
    const head = (px: number) => `700 ${px}px ${t.fontHead}`, body = (px: number) => `400 ${px}px ${t.fontBody}`;
    hall.segments.forEach((s, i) => {
      const f = frames[i]!, rnd = seeded(`sign-${s.index}`);
      if (s.kind === 'banner' && s.wing) {
        const w = Math.min(1.05, 2 * hall.R * Math.tan(s.half) - 0.16), h = w * 0.64, px = INK.banner * k;
        const wing = s.wing;
        const cell = sheet.add(w * px, h * px, (ctx, x, y, cw, ch) => {
          const u = cw / 100;
          note(ctx, x, y, cw, ch, t.white, t, rnd, u * 0.9);
          ctx.fillStyle = cssOf(rgb(t.pencil), 0.2); ctx.fillRect(x + cw / 2 - 11 * u, y + 0.2 * u, 22 * u, 5.5 * u); // a strip of tape
          const title = fitText(ctx, wing.title, cw - 18 * u, 2, [11 * u, 10 * u, 9 * u], head);
          const titleHeight = title.size * (1 + (title.lines.length - 1) * 1.12);
          const titleTop = y + 9 * u;
          ctx.fillStyle = t.pencil; ctx.font = head(title.size);
          drawLines(ctx, title.lines, x + cw / 2, titleTop + titleHeight / 2, title.size, 1.12);
          // Follow the final title line, including wrapped headings, instead of crossing it at a fixed height.
          const underlineY = titleTop + titleHeight + 2.2 * u;
          const underlineWidth = Math.min(cw - 22 * u, ctx.measureText(title.lines.at(-1) || '').width);
          ctx.strokeStyle = t.marker; ctx.lineWidth = 0.9 * u; ctx.lineCap = 'round';
          wobblyLine(ctx, x + (cw - underlineWidth) / 2, underlineY, x + (cw + underlineWidth) / 2, underlineY, rnd, 0.18 * u);
          const blurb = fitText(ctx, wing.blurb || 'Take a book. Open any page.', cw - 20 * u, 3, [5.4 * u, 4.8 * u], body);
          const blurbHeight = blurb.size * (1 + (blurb.lines.length - 1) * 1.2);
          ctx.fillStyle = cssOf(rgb(t.pencilSoft, t.white)); ctx.font = body(blurb.size);
          drawLines(ctx, blurb.lines, x + cw / 2, underlineY + 3 * u + blurbHeight / 2, blurb.size, 1.2);
          const tag = wing.licence || wing.credit || '';
          if (tag) { ctx.font = head(5 * u); ctx.fillStyle = t.pen; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tag, x + cw / 2, y + ch * 0.85, cw - 20 * u); }
        });
        batch.add(labelFrame(f, 0, Math.min(1.45, hall.wallH * 0.55), 0.03, (rnd() - 0.5) * 0.03), w, h, cell);
        return;
      }
      if (!s.cas) return;
      const c = s.cas, px = INK.sign * k;
      // the sign over the bookcase
      const label = c.place.label, signW = Math.min(c.outer + 0.1, Math.max(0.3, 0.04 * label.length + 0.11)), signH = DIM.signH;
      const cell = sheet.add(signW * px, signH * px, (ctx, x, y, cw, ch) => {
        const u = ch / 100;
        note(ctx, x, y, cw, ch, t.postit, t, rnd, u * 2.2);
        const fit = fitText(ctx, label, cw - 30 * u, 1, [60 * u, 50 * u, 42 * u, 34 * u], head);
        ctx.fillStyle = t.pencil; ctx.font = head(fit.size);
        drawLines(ctx, fit.lines, x + cw / 2 - 2 * u, y + ch / 2 + 3 * u, fit.size);
        ctx.beginPath(); ctx.arc(x + cw / 2, y + 12 * u, 6.5 * u, 0, Math.PI * 2); ctx.fillStyle = t.marker; ctx.fill(); ctx.strokeStyle = t.pencil; ctx.lineWidth = 2 * u; ctx.stroke(); // the tack
      });
      batch.add(labelFrame(f, 0, c.height + DIM.signGap + signH / 2, 0.035, (rnd() - 0.5) * 0.05), signW, signH, cell);
      // the subject on each bookend, reading upwards as on the plain shelves
      const epx = INK.end * k;
      c.rows.forEach((row, r) => row.forEach((slot) => {
        if (slot.kind !== 'end') return;
        const lw = slot.w * 0.86, lh = END_H * 0.9;
        const ecell = sheet.add(lw * epx, lh * epx, (ctx, x, y, cw, ch) => {
          ctx.save();
          ctx.translate(x + cw / 2, y + ch / 2); ctx.rotate(-Math.PI / 2);
          const fit = fitText(ctx, slot.label, ch - cw * 0.3, 1, [cw * 0.62, cw * 0.54, cw * 0.46, cw * 0.4], head);
          ctx.fillStyle = t.paper; ctx.font = head(fit.size);
          drawLines(ctx, fit.lines, 0, cw * 0.03, fit.size);
          ctx.restore();
        });
        batch.add(labelFrame(f, slot.x + slot.w / 2 - c.inner / 2, c.standY[r]! + END_H / 2, END_Z + END_D / 2 + 0.0012), lw, lh, ecell);
      }));
    });
    letters = batch.build(sheet, stage.shared, Math.min(4, stage.renderer.capabilities.getMaxAnisotropy()));
    group.add(letters.mesh);
    stage.loop.invalidate();
  }

  furnish();

  function clearFurniture() {
    for (const built of [boxes, sheets]) if (built) { group.remove(built.mesh); built.dispose(); }
    if (lamps) { group.remove(lamps.mesh); lamps.dispose(); lamps = null; }
    if (floor) group.remove(floor);
    if (rug) { group.remove(rug.mesh); rug.dispose(); rug = null; }
    for (const d of disposers.splice(0)) d();
    boxes = sheets = null; floor = null;
  }
  return {
    group, frames, letter,
    retheme() { pal = paletteOf(stage.theme); clearFurniture(); furnish(); if (letters) letter(); },
    dispose() { clearFurniture(); if (letters) { group.remove(letters.mesh); letters.dispose(); letters = null; } },
  };
}

/** A bookend: how tall and deep it is, and how far from the back of the case its middle stands. */
export const END_H = 0.175, END_D = 0.08, END_Z = 0.092;

/** A paper note with the product's hard offset shadow and wobbly outline, filling the given box. */
function note(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string, t: Theme, rnd: () => number, u: number) {
  const off = 3 * u, pad = 2 * u;
  ctx.fillStyle = t.pencil;
  wobblyPath(ctx, x + pad + off, y + pad + off, w - 2 * pad - off, h - 2 * pad - off, 7 * u, seeded(1), 0);
  ctx.fill();
  wobblyPath(ctx, x + pad, y + pad, w - 2 * pad - off, h - 2 * pad - off, 7 * u, rnd, 0.7 * u);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = t.pencil; ctx.lineWidth = Math.max(1.5, 1.8 * u); ctx.lineJoin = 'round'; ctx.stroke();
}

/** Architectural blueprint studio floor disc: clean compass rings, degree ticks, and the Unfold emblem. */
function buildRug(stage: Stage, radius: number, pal: Palette): { mesh: Mesh; dispose(): void } {
  const t = stage.theme, S = stage.tier === 'full' ? 512 : 256;
  const canvas = makeCanvas(S, S), ctx = canvas.getContext('2d')!, c = S / 2;
  const ring = (r: number, width: number, color: string, dash?: number[]) => {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  };
  ctx.clearRect(0, 0, S, S);
  ctx.beginPath(); ctx.arc(c, c, S * 0.485, 0, Math.PI * 2); ctx.fillStyle = '#ffffeb'; ctx.fill();
  ring(S * 0.48, S * 0.012, t.pencil);
  ring(S * 0.435, S * 0.006, '#0041ca', [S * 0.025, S * 0.018]);
  ring(S * 0.31, S * 0.008, '#0041ca');
  // architectural compass ticks around perimeter
  ctx.strokeStyle = cssOf(rgb(t.pencil), 0.35);
  ctx.lineWidth = S * 0.005;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r0 = i % 6 === 0 ? S * 0.39 : S * 0.415;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * S * 0.455, c + Math.sin(a) * S * 0.455);
    ctx.stroke();
  }
  // Unfold double-page emblem in the center
  const pw = S * 0.14, ph = S * 0.18, gap = S * 0.02;
  ctx.fillStyle = '#f0d7ff';
  ctx.beginPath(); ctx.roundRect(c - pw * 1.4, c - ph * 0.65, pw * 2.8, ph * 1.3, S * 0.08); ctx.fill();
  ctx.strokeStyle = t.pencil; ctx.lineWidth = S * 0.01; ctx.stroke();
  ctx.fillStyle = '#0041ca';
  ctx.beginPath(); ctx.roundRect(c - pw - gap * 0.5, c - ph * 0.42, pw, ph * 0.84, S * 0.02); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.roundRect(c + gap * 0.5, c - ph * 0.42, pw, ph * 0.84, S * 0.02); ctx.fill();
  ctx.stroke();
  const texture = new CanvasTexture(canvas);
  texture.generateMipmaps = true; texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter; texture.anisotropy = Math.min(8, stage.renderer.capabilities.getMaxAnisotropy());
  const geo = new CircleGeometry(radius, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = paperMaterial({ shared: stage.shared, map: texture, transparent: true, shaded: false, edges: false, depthWrite: false });
  const mesh = new Mesh(geo, mat);
  mesh.position.y = 0.003; mesh.renderOrder = 1; mesh.frustumCulled = false;
  return { mesh, dispose: () => { geo.dispose(); mat.dispose(); texture.dispose(); } };
}
