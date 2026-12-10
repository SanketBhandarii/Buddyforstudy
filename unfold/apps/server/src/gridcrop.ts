// The main figure of a page, cut out and overlaid with a labelled grid in the figure's own units, so the model that
// builds the lesson reads coordinates off the picture instead of guessing them.
//
// The grid is drawn for the exact size of the cut-out. It used to be drawn for the size the box asked for, and a box
// that reached past the page edge (or a rounding of one pixel) made a grid larger than the picture: the overlay
// failed, and about one lesson in twenty was built without this picture.
import sharp from 'sharp';

export type GriddedFigure = {
  jpeg: Buffer;
  /** the size of the figure's box in page pixels: the units the grid is labelled in */
  bw: number; bh: number;
  /** the size of the picture in pixels */
  w: number; h: number;
};

/** `box` is [x0, y0, x1, y1] in pixels of the page image. Null when the box does not lie on the page at all. */
export async function griddedFigure(pageJpeg: Buffer, page: { w: number; h: number }, box: readonly number[]): Promise<GriddedFigure | null> {
  const [x0, y0, x1, y1] = box.map((v) => Math.round(Number(v) || 0)) as [number, number, number, number];
  const bw = Math.max(40, x1 - x0), bh = Math.max(40, y1 - y0);
  // the part of the box that is on the page
  const left = Math.min(Math.max(0, x0), page.w - 1), top = Math.min(Math.max(0, y0), page.h - 1);
  const ew = Math.min(page.w - left, x0 + bw - left), eh = Math.min(page.h - top, y0 + bh - top);
  if (ew < 8 || eh < 8) return null;
  const scale = Math.min(2, 900 / Math.max(bw, bh));
  const w = Math.max(1, Math.round(ew * scale)), h = Math.max(1, Math.round(eh * scale));
  const crop = await sharp(pageJpeg).extract({ left, top, width: ew, height: eh }).resize({ width: w, height: h, fit: 'fill' }).png().toBuffer();
  // a grid line every tenth of the box, at its place in the picture (the picture starts later than the box when the
  // box began off the page)
  const ox = left - x0, oy = top - y0;
  let g = '';
  for (let i = 0; i <= 10; i++) {
    const ux = (bw * i) / 10, uy = (bh * i) / 10;
    const gx = Math.round((ux - ox) * scale), gy = Math.round((uy - oy) * scale);
    if (gx >= 0 && gx <= w) {
      g += `<line x1="${gx}" y1="0" x2="${gx}" y2="${h}" stroke="#ff2d55" stroke-width="1" stroke-opacity="0.7"/>`;
      if (i < 10) g += `<text x="${gx + 3}" y="14" font-size="13" font-family="sans-serif" fill="#ff2d55">${Math.round(ux)}</text>`;
    }
    if (gy >= 0 && gy <= h) {
      g += `<line x1="0" y1="${gy}" x2="${w}" y2="${gy}" stroke="#ff2d55" stroke-width="1" stroke-opacity="0.7"/>`;
      if (i < 10) g += `<text x="3" y="${gy + 15}" font-size="13" font-family="sans-serif" fill="#ff2d55">${Math.round(uy)}</text>`;
    }
  }
  const grid = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${g}</svg>`);
  const jpeg = await sharp(crop).composite([{ input: grid, top: 0, left: 0 }]).jpeg({ quality: 85 }).toBuffer();
  return { jpeg, bw, bh, w, h };
}
