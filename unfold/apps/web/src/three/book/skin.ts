// Painting a book's skin on a canvas: the real cover (a picture) or a cover we draw, a spine that matches it, the page
// edges, and the mark of a book that is not here yet. Everything we letter ourselves uses the
// product's fonts and colours (theme.ts). No three.js in this file.
import { contrast, cssOf, luminance, mixRgb, rgb, type Rgb, type Theme } from '../theme';
import { dots, drawLines, fitText, hatch, seeded, strokeIcon, wobblyLine, wobblyPath, wobblyRect, type Ctx } from '../pencil';
import { INSIDE, SKIN, type BookLook, type BookPattern } from './layout';

type Box = { x: number; y: number; w: number; h: number };
const scaled = (r: Box, k: number): Box => ({ x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k });

/** The paper under each of our patterns, and the ink that reads on it. */
function patternColors(p: BookPattern, t: Theme): { bg: string; ink: string } {
  switch (p) {
    case 'bands': case 'bubbles': return { bg: t.pen, ink: t.white };
    case 'grid': return { bg: t.marker, ink: t.white };
    case 'stripes': return { bg: t.postit, ink: t.pencil };
    case 'dots': return { bg: t.paperDeep, ink: t.pencil };
    default: return { bg: t.white, ink: t.pencil };
  }
}

/** One of the subject patterns over a box (the same patterns as the plain shelves, see books.css). */
export function paintPattern(ctx: Ctx, r: Box, p: BookPattern, t: Theme, k: number) {
  const { bg } = patternColors(p, t);
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.fillStyle = bg; ctx.fillRect(r.x, r.y, r.w, r.h);
  const white = (a: number) => cssOf(rgb(t.white), a), pencil = (a: number) => cssOf(rgb(t.pencil), a), pen = (a: number) => cssOf(rgb(t.pen), a);
  if (p === 'bands') {
    ctx.fillStyle = white(0.22);
    for (let y = r.y + 12 * k; y < r.y + r.h; y += 14 * k) ctx.fillRect(r.x, y, r.w, 2 * k);
  } else if (p === 'bubbles') {
    ctx.strokeStyle = white(0.3); ctx.lineWidth = 1.5 * k;
    for (let y = r.y + 7 * k; y < r.y + r.h + 7 * k; y += 14 * k) for (let x = r.x + 7 * k; x < r.x + r.w + 7 * k; x += 14 * k) { ctx.beginPath(); ctx.arc(x, y, 3.8 * k, 0, Math.PI * 2); ctx.stroke(); }
  } else if (p === 'grid') {
    ctx.fillStyle = white(0.24);
    for (let y = r.y; y < r.y + r.h; y += 12 * k) ctx.fillRect(r.x, y, r.w, 1.5 * k);
    for (let x = r.x; x < r.x + r.w; x += 12 * k) ctx.fillRect(x, r.y, 1.5 * k, r.h);
  } else if (p === 'stripes') {
    ctx.strokeStyle = pencil(0.13); ctx.lineWidth = 3 * k;
    for (let d = -r.h; d < r.w + r.h; d += 11 * k) { ctx.beginPath(); ctx.moveTo(r.x + d, r.y + r.h); ctx.lineTo(r.x + d + r.h, r.y); ctx.stroke(); }
  } else if (p === 'dots') {
    ctx.fillStyle = cssOf(rgb(t.pencilFaint, t.paperDeep)); dots(ctx, r.x, r.y, r.w, r.h, 8 * k, 1.3 * k);
  } else if (p === 'waves') {
    ctx.fillStyle = pen(0.26);
    for (let y = r.y; y < r.y + r.h; y += 12 * k) for (let x = r.x - 6 * k; x < r.x + r.w; x += 12 * k) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 6 * k, y + 6 * k); ctx.lineTo(x + 12 * k, y); ctx.lineTo(x + 12 * k, y + 3 * k); ctx.lineTo(x + 6 * k, y + 9 * k); ctx.lineTo(x, y + 3 * k); ctx.fill(); }
  } else {
    ctx.strokeStyle = pen(0.2); ctx.lineWidth = 2 * k;
    for (let d = -r.h; d < r.w + r.h; d += 9 * k) {
      ctx.beginPath(); ctx.moveTo(r.x + d, r.y + r.h); ctx.lineTo(r.x + d + r.h, r.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r.x + d, r.y); ctx.lineTo(r.x + d + r.h, r.y + r.h); ctx.stroke();
    }
  }
  ctx.restore();
}

/** The colours a book wears beyond its cover: the spine, the lettering on it, the cut edge of its boards, and a flat
 *  colour that stands in for the cover until its picture has arrived. */
export function skinColors(look: BookLook, t: Theme): { spine: string; ink: string; board: string; flat: Rgb; patterned: boolean } {
  const pat = patternColors(look.pattern ?? 'bands', t);
  if (look.state === 'soon') return { spine: t.paper, ink: t.pencilSoft, board: t.pencilFaint, flat: mixRgb(rgb(t.paper), rgb(t.paperDeep), 0.5), patterned: false };
  if (look.state === 'ready' && look.colors) {
    const main = rgb(look.colors.main), dark = rgb(look.colors.dark), white = rgb(t.white);
    // the lettering is whichever of white and the cover's own dark colour reads better on the spine
    const ink = contrast(white, main) >= contrast(dark, main) ? t.white : look.colors.dark;
    // until the picture is there the cover wears a wash of its own main colour (never a white block)
    return { spine: look.colors.main, ink, board: look.colors.dark, flat: mixRgb(rgb(look.colors.light), main, luminance(main) > 0.6 ? 0.5 : 0.42), patterned: false };
  }
  // (before its cover comes, a book shows its subject's colour, never a white block)
  return { spine: pat.bg, ink: pat.ink, board: t.pencil, flat: mixRgb(rgb(t.white), rgb(pat.bg), 0.62), patterned: true };
}

export type SkinInput = {
  look: BookLook;
  theme: Theme;
  /** the real cover, when the book has one and it has loaded */
  cover?: CanvasImageSource | null;
  /** canvas pixels per skin unit: 1 for a shelf, 2 to 3 for a book held close */
  scale?: number;
  /** width over height of the book's front face: the cover is drawn to that shape, never stretched */
  aspect?: number;
};

/** Paint the whole skin. The canvas is sized here. */
export function drawSkin(canvas: HTMLCanvasElement, { look, theme: t, cover, scale: k = 1, aspect }: SkinInput) {
  canvas.width = Math.round(SKIN.W * k); canvas.height = Math.round(SKIN.H * k);
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const c = skinColors(look, t), rnd = seeded(look.id);
  const front = scaled(SKIN.front, k), spine = scaled(SKIN.spine, k);
  // a little of each face's own colour around it, so nothing dark creeps in at its border when drawn small
  const bleed = (r: Box, fill: string) => { ctx.fillStyle = fill; ctx.fillRect(r.x - 2 * k, r.y - 2 * k, r.w + 4 * k, r.h + 4 * k); };

  const real = look.state === 'ready' && cover ? (cover as Sized) : null;
  const strip = real ? spineStrip(real) : 0;
  if (look.state === 'soon') {
    ghostCover(ctx, front, look, t, k, rnd);
    ghostSpine(ctx, spine, look, t, k, rnd);
  } else {
    if (real) { bleed(front, cssOf(c.flat)); realCover(ctx, front, real, t, k, strip, aspect ?? SKIN.front.w / SKIN.front.h); }
    else { bleed(front, t.white); drawnCover(ctx, front, look, t, k, rnd); }
    bleed(spine, c.spine);
    // the cover carries its own spine: wear it, with the same roundness as a spine we paint
    if (real && strip) { ctx.imageSmoothingQuality = 'high'; ctx.drawImage(real, 0, 0, real.width * strip * 0.92, real.height, spine.x, spine.y, spine.w, spine.h); spineRound(ctx, spine, t); }
    else paintSpine(ctx, spine, look, t, k, c, rnd);
  }

  // page edges: thin pencil lines across the thickness
  const edge = scaled(SKIN.edge, k), paper = cssOf(mixRgb(rgb(t.white), rgb(t.paperDeep), look.state === 'soon' ? 0.5 : 0.22));
  bleed(edge, paper);
  ctx.fillStyle = cssOf(rgb(t.pencil), look.state === 'soon' ? 0.18 : 0.3);
  for (let y = edge.y + 2.2 * k; y < edge.y + edge.h; y += 4.3 * k) ctx.fillRect(edge.x - 2 * k, y, edge.w + 4 * k, Math.max(1, 0.9 * k));
  bleed(scaled(SKIN.board, k), look.state === 'soon' ? cssOf(rgb(t.pencilFaint, t.paper)) : c.board);
  bleed(scaled(SKIN.back, k), look.state === 'soon' ? cssOf(c.flat) : c.spine);
}

type Sized = CanvasImageSource & { width: number; height: number };
const strips = new WeakMap<object, number>();
/** Many publisher's covers are a scan of the whole jacket: a strip of spine runs down their left edge, ending at a
 *  fold. Where is that fold, as a share of the width (0: there is none)? A fold is a column where the colour changes
 *  sharply on most rows while the columns a little to each side do not: busy pictures change everywhere, so they do
 *  not count. Looked at on a small copy, once per picture. */
export function spineStrip(pic: Sized): number {
  const known = strips.get(pic);
  if (known !== undefined) return known;
  let found = 0;
  try {
    const W = 120, H = 172, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(pic, 0, 0, W, H);
    const d = g.getImageData(0, 0, Math.ceil(W * 0.22), H).data, row = Math.ceil(W * 0.22) * 4;
    const y0 = Math.floor(H * 0.03), y1 = Math.ceil(H * 0.97);
    const hit = (x: number) => {
      let n = 0;
      for (let y = y0; y < y1; y++) {
        const a = y * row + (x - 1) * 4, b = y * row + (x + 1) * 4;
        if (Math.abs(d[a]! - d[b]!) + Math.abs(d[a + 1]! - d[b + 1]!) + Math.abs(d[a + 2]! - d[b + 2]!) > 36) n++;
      }
      return n / (y1 - y0);
    };
    const hs: number[] = [];
    for (let x = 1; x < Math.floor(W * 0.2); x++) hs[x] = hit(x);
    let best = 0, at = 0;
    for (let x = 5; x < Math.floor(W * 0.16); x++) {
      const s = hs[x]! - Math.max(hs[x - 3]!, hs[x + 3]!, hs[x - 4]!, hs[x + 4]!);
      if (s > best) { best = s; at = x; }
    }
    if (best > 0.3) found = (at + 1) / W;
  } catch { /* a picture we may not read: no strip */ }
  strips.set(pic, found);
  return found;
}

/** The part of a cover picture that is its front: past the spine strip, and cut to the face's shape (stretched by
 *  a few per cent rather than cut, so a title near the edge is never lost). */
function frontOf(cover: Sized, strip: number, aspect: number) {
  let sx = cover.width * strip, sw = cover.width - sx, sy = 0, sh = cover.height;
  const have = sw / sh, want = Math.min(have * 1.07, Math.max(have / 1.07, aspect));
  if (want < have) { const w = sh * want; sx += (sw - w) / 2; sw = w; } else if (want > have) { const h = sw / want; sy += (sh - h) / 2; sh = h; }
  return { sx, sy, sw, sh };
}

/** The book's own cover, with the crease of its hinge and a little light from the top left. */
function realCover(ctx: Ctx, r: Box, cover: CanvasImageSource, t: Theme, k: number, strip: number, aspect: number) {
  ctx.imageSmoothingQuality = 'high';
  const s = frontOf(cover as Sized, strip, aspect);
  ctx.drawImage(cover, s.sx, s.sy, s.sw, s.sh, r.x, r.y, r.w, r.h);
  const light = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
  light.addColorStop(0, 'rgba(255,255,255,0.08)'); light.addColorStop(0.5, 'rgba(255,255,255,0)'); light.addColorStop(1, cssOf(rgb(t.pencil), 0.07));
  ctx.fillStyle = light; ctx.fillRect(r.x, r.y, r.w, r.h);
  const hinge = ctx.createLinearGradient(r.x, 0, r.x + r.w * 0.09, 0);
  hinge.addColorStop(0, cssOf(rgb(t.pencil), 0.2)); hinge.addColorStop(0.42, cssOf(rgb(t.pencil), 0.03)); hinge.addColorStop(0.55, cssOf(rgb(t.pencil), 0.16)); hinge.addColorStop(0.7, 'rgba(255,255,255,0.12)'); hinge.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hinge; ctx.fillRect(r.x, r.y, r.w * 0.09, r.h);
}

/** A cover we draw: the pattern on a band and on a strip by the spine, the series, the title in marker, a glyph, the
 *  class in a circle. */
export function drawnCover(ctx: Ctx, r: Box, look: BookLook, t: Theme, k: number, rnd: () => number) {
  const u = r.w / 100; // one hundredth of the cover's width
  const pattern = look.pattern ?? 'bands';
  ctx.fillStyle = t.white; ctx.fillRect(r.x, r.y, r.w, r.h);
  paintPattern(ctx, { x: r.x, y: r.y, w: 8 * u, h: r.h }, pattern, t, k);
  paintPattern(ctx, { x: r.x + 8 * u, y: r.y, w: r.w - 8 * u, h: r.h * 0.18 }, pattern, t, k);
  ctx.strokeStyle = t.pencil; ctx.lineWidth = Math.max(1.5, 1.6 * u); ctx.lineCap = 'round';
  wobblyLine(ctx, r.x + 8 * u, r.y, r.x + 8 * u, r.y + r.h, rnd, 0.5 * u);
  wobblyLine(ctx, r.x + 8 * u, r.y + r.h * 0.18, r.x + r.w, r.y + r.h * 0.18, rnd, 0.5 * u);

  const left = r.x + 15 * u, textW = r.w - 15 * u - 8 * u;
  let y = r.y + r.h * 0.18 + 9 * u;
  const series = look.series || look.imprint;
  if (series) {
    ctx.fillStyle = t.pen; ctx.font = `400 ${7.6 * u}px ${t.fontBody}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(series, left, y, textW);
    y += 10 * u;
  }
  const head = (px: number) => `700 ${px}px ${t.fontHead}`;
  const fit = fitText(ctx, look.title, textW, 4, [11.5 * u, 10 * u, 8.8 * u, 7.6 * u], head);
  ctx.fillStyle = t.pencil; ctx.font = head(fit.size); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  fit.lines.forEach((line, i) => ctx.fillText(line, left, y + i * fit.size * 1.08));

  if (look.glyph) {
    ctx.save();
    ctx.translate(r.x + r.w - 34 * u, r.y + r.h * 0.6); ctx.rotate(-0.14);
    ctx.strokeStyle = cssOf(rgb(t.marker), 0.9);
    strokeIcon(ctx, look.glyph, 0, 0, 26 * u, 2.2);
    ctx.restore();
  }
  if (look.badge) {
    const d = 24 * u, cx = left + d / 2, cy = r.y + r.h - 8 * u - d / 2;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(-0.1);
    wobblyPath(ctx, -d / 2, -d / 2, d, d, d / 2, rnd, 0.4 * u);
    ctx.fillStyle = t.postit; ctx.fill(); ctx.strokeStyle = t.pencil; ctx.lineWidth = Math.max(1.5, 1.5 * u); ctx.stroke();
    ctx.fillStyle = t.pencil; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (look.badgeLabel) { ctx.font = `400 ${4.8 * u}px ${t.fontBody}`; ctx.fillText(look.badgeLabel, 0, -6.2 * u); }
    ctx.font = head((look.badge.length > 2 ? 7.5 : 10.5) * u); ctx.fillText(look.badge, 0, look.badgeLabel ? 2.6 * u : 0.5 * u);
    ctx.restore();
  }
  if (look.subjectLabel) {
    ctx.fillStyle = cssOf(rgb(t.pencilSoft, t.white)); ctx.font = `400 ${6.2 * u}px ${t.fontBody}`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(look.subjectLabel, r.x + r.w - 7 * u, r.y + r.h - 7 * u, r.w * 0.5);
  }
}

/** A book that is not here yet: pencilled in. A dashed outline, light hatching, the title in plain handwriting. */
function ghostCover(ctx: Ctx, r: Box, look: BookLook, t: Theme, k: number, rnd: () => number) {
  const u = r.w / 100;
  ctx.fillStyle = cssOf(mixRgb(rgb(t.paper), rgb(t.paperDeep), 0.3), 0.72); ctx.fillRect(r.x - 2 * k, r.y - 2 * k, r.w + 4 * k, r.h + 4 * k);
  ctx.strokeStyle = cssOf(rgb(t.pencil), 0.1); ctx.lineWidth = Math.max(1, 0.8 * u);
  hatch(ctx, r.x, r.y, r.w, r.h, 120, 7 * u, rnd, 0.4 * u);
  ctx.save();
  ctx.strokeStyle = cssOf(rgb(t.pencil), t.highContrast ? 0.9 : 0.5); ctx.lineWidth = Math.max(1.5, 1.7 * u); ctx.setLineDash([6 * u, 4.5 * u]); ctx.lineCap = 'round';
  wobblyRect(ctx, r.x + 2.5 * u, r.y + 2.5 * u, r.w - 5 * u, r.h - 5 * u, rnd, 0.6 * u);
  ctx.restore();
  const body = (px: number) => `400 ${px}px ${t.fontBody}`;
  const fit = fitText(ctx, look.title, r.w - 20 * u, 4, [13 * u, 11.5 * u, 10 * u, 8.6 * u], body);
  ctx.fillStyle = cssOf(rgb(t.pencilSoft, t.paper)); ctx.font = body(fit.size);
  drawLines(ctx, fit.lines, r.x + r.w / 2, r.y + r.h * 0.4, fit.size, 1.1);
  if (look.subjectLabel) { ctx.font = body(7 * u); ctx.fillStyle = cssOf(rgb(t.pencil), 0.5); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(look.subjectLabel, r.x + r.w / 2, r.y + r.h * 0.16, r.w - 16 * u); }
  const label = look.stateLabel || 'Coming soon';
  ctx.font = body(8 * u);
  const tw = ctx.measureText(label).width + 8 * u, th = 12.5 * u;
  ctx.save();
  ctx.translate(r.x + r.w / 2, r.y + r.h * 0.8); ctx.rotate(-0.06);
  wobblyPath(ctx, -tw / 2, -th / 2, tw, th, 5 * u, rnd, 0.3 * u);
  ctx.fillStyle = cssOf(rgb(t.paper), 0.9); ctx.fill();
  ctx.strokeStyle = cssOf(rgb(t.pencil), 0.55); ctx.lineWidth = Math.max(1, 1.1 * u); ctx.setLineDash([3.5 * u, 2.8 * u]); ctx.stroke();
  ctx.fillStyle = cssOf(rgb(t.pencilSoft, t.paper)); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 0, 0.6 * u);
  ctx.restore();
}
function ghostSpine(ctx: Ctx, r: Box, look: BookLook, t: Theme, k: number, rnd: () => number) {
  ctx.fillStyle = cssOf(mixRgb(rgb(t.paper), rgb(t.paperDeep), 0.3), 0.72); ctx.fillRect(r.x - 2 * k, r.y - 2 * k, r.w + 4 * k, r.h + 4 * k);
  ctx.strokeStyle = cssOf(rgb(t.pencil), 0.1); ctx.lineWidth = Math.max(1, k);
  hatch(ctx, r.x, r.y, r.w, r.h, 120, 7 * k, rnd, 0.4 * k);
  spineTitle(ctx, r, look.spineTitle || look.title, cssOf(rgb(t.pencilSoft, t.paper)), t, k, false);
}

/** The spine: the cover's main colour (or our pattern), rules near the top and the foot, the title running down,
 *  the class at the foot. */
function paintSpine(ctx: Ctx, r: Box, look: BookLook, t: Theme, k: number, c: ReturnType<typeof skinColors>, rnd: () => number) {
  if (c.patterned) paintPattern(ctx, r, look.pattern ?? 'bands', t, k);
  else {
    ctx.fillStyle = c.spine; ctx.fillRect(r.x, r.y, r.w, r.h);
    spineRound(ctx, r, t);
  }
  const ink = c.ink, top = r.y + r.h * 0.13, foot = r.y + r.h * 0.86;
  ctx.strokeStyle = cssOf(rgb(ink), 0.7); ctx.lineWidth = Math.max(1, 1.4 * k); ctx.lineCap = 'round';
  wobblyLine(ctx, r.x, top, r.x + r.w, top, rnd, 0.4 * k);
  wobblyLine(ctx, r.x, foot, r.x + r.w, foot, rnd, 0.4 * k);
  if (look.glyph) { ctx.strokeStyle = ink; strokeIcon(ctx, look.glyph, r.x + r.w / 2 - 9 * k, r.y + r.h * 0.065 - 9 * k, 18 * k, 2.4); }
  spineTitle(ctx, { x: r.x, y: top, w: r.w, h: foot - top }, look.spineTitle || look.title, ink, t, k, true);
  const mark = look.badge || look.imprint;
  if (mark) {
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${(mark.length > 3 ? 11 : mark.length > 2 ? 14 : 19) * k}px ${t.fontHead}`;
    ctx.fillText(mark, r.x + r.w / 2, r.y + r.h * 0.935, r.w - 4 * k);
  }
}

/** A soft roundness on a spine: lighter down the middle, darker at the two hinges. */
function spineRound(ctx: Ctx, r: Box, t: Theme) {
  const round = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
  round.addColorStop(0, cssOf(rgb(t.pencil), 0.14)); round.addColorStop(0.3, 'rgba(255,255,255,0.1)'); round.addColorStop(0.7, 'rgba(255,255,255,0)'); round.addColorStop(1, cssOf(rgb(t.pencil), 0.18));
  ctx.fillStyle = round; ctx.fillRect(r.x, r.y, r.w, r.h);
}

/** A title running down a spine (it reads from the top), on one or two lines, as large as fits. */
function spineTitle(ctx: Ctx, r: Box, title: string, ink: string, t: Theme, k: number, bold: boolean) {
  const font = (px: number) => `${bold ? 700 : 400} ${px}px ${bold ? t.fontHead : t.fontBody}`;
  const pad = 5 * k, len = r.h - 2 * pad;
  let chosen: { lines: string[]; size: number } | null = null;
  // one line at a large size first, then two lines, then smaller
  for (const [lines, size] of [[1, 21], [1, 18], [2, 15.5], [1, 15], [2, 13.5], [2, 12], [2, 10.5]] as const) {
    const fit = fitText(ctx, title, len, lines, [size * k], font);
    const last = fit.lines[fit.lines.length - 1] ?? '';
    if (fit.lines.length <= lines && !last.endsWith('…') && fit.lines.length * size * k * 1.05 <= r.w - 4 * k) { chosen = fit; break; }
    chosen = fit;
  }
  if (!chosen) return;
  ctx.save();
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = ink; ctx.font = font(chosen.size);
  drawLines(ctx, chosen.lines, 0, 0.5 * k, chosen.size, 1.02);
  ctx.restore();
}

/** The inside of an open book: the inside of its cover (dotted paper, a note stuck on it) and a blank page of the
 *  app's own paper, so the page can become the screen without a seam. */
export function drawInside(canvas: HTMLCanvasElement, { theme: t, note, id, scale: k = 1 }: { theme: Theme; note?: string; id: string; scale?: number }) {
  canvas.width = Math.round(INSIDE.W * k); canvas.height = Math.round(INSIDE.H * k);
  const ctx = canvas.getContext('2d')!, rnd = seeded(`${id}/inside`);
  const end = scaled(INSIDE.endpaper, k), page = scaled(INSIDE.page, k);
  ctx.fillStyle = t.paperDeep; ctx.fillRect(0, 0, canvas.width / 2, canvas.height);
  ctx.fillStyle = cssOf(rgb(t.pencilFaint, t.paperDeep)); dots(ctx, end.x, end.y, end.w, end.h, 14 * k, 1.1 * k);
  if (note) {
    const head = (px: number) => `700 ${px}px ${t.fontHead}`;
    const fit = fitText(ctx, note, end.w * 0.62, 2, [24 * k, 20 * k, 17 * k], head);
    ctx.font = head(fit.size);
    const tw = Math.max(...fit.lines.map((l) => ctx.measureText(l).width)) + 26 * k, th = fit.lines.length * fit.size * 1.15 + 16 * k;
    ctx.save();
    ctx.translate(end.x + end.w / 2, end.y + end.h * 0.52); ctx.rotate(-0.07);
    ctx.fillStyle = cssOf(rgb(t.pencil), 1); ctx.fillRect(-tw / 2 + 4 * k, -th / 2 + 4 * k, tw, th); // a hard shadow, as on every note in the app
    wobblyPath(ctx, -tw / 2, -th / 2, tw, th, 7 * k, rnd, 0.8 * k);
    ctx.fillStyle = t.postit; ctx.fill(); ctx.strokeStyle = t.pencil; ctx.lineWidth = 2.2 * k; ctx.stroke();
    ctx.fillStyle = t.pencil; drawLines(ctx, fit.lines, 0, 1.5 * k, fit.size, 1.15);
    ctx.restore();
  }
  ctx.fillStyle = t.paper; ctx.fillRect(canvas.width / 2, 0, canvas.width / 2, canvas.height);
  ctx.fillStyle = cssOf(rgb(t.paperDeep), 0.9); dots(ctx, page.x, page.y, page.w, page.h, 15 * k, 0.9 * k);
  // the gutter: the page darkens a little towards the spine
  const gutter = ctx.createLinearGradient(page.x, 0, page.x + page.w * 0.12, 0);
  gutter.addColorStop(0, cssOf(rgb(t.pencil), 0.16)); gutter.addColorStop(1, cssOf(rgb(t.pencil), 0));
  ctx.fillStyle = gutter; ctx.fillRect(page.x - 2 * k, page.y - 2 * k, page.w * 0.12, page.h + 4 * k);
}
