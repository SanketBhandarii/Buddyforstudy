// An NCERT book's real front cover: NCERT serves it at https://ncert.nic.in/textbook/pdf/<id>cc.jpg (about 292 x 418,
// colour). The first prelims page, which the ingestion drew before, is often a white title page.
//
//   _raw/ncert-covers/<id>cc.jpg    the copy, downloaded once (one plain request, nothing fetched again while it is there)
//   _raw/ncert-covers/<id>cc.none   NCERT had no cover for this book when we asked: not asked again
//
// The library's books/<id>/cover.jpg is set from the copy whenever it differs, and the derived thumbnail and colours
// beside it are removed so they are made again from the real cover.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { coverColorsRel, coverThumbRel } from '../covers.js';
import { libFiles } from '../files.js';
import { RAW, rel } from './paths.js';
import { log } from './status.js';

export const ncertCoverPaths = {
  dir: path.join(RAW, 'ncert-covers'),
  jpg: (id: string) => path.join(RAW, 'ncert-covers', `${id}cc.jpg`),
  none: (id: string) => path.join(RAW, 'ncert-covers', `${id}cc.none`),
  url: (id: string) => `https://ncert.nic.in/textbook/pdf/${encodeURIComponent(id)}cc.jpg`,
};
const MAX_BYTES = 5 * 1024 * 1024;

/** Is this a JPEG picture of a sensible size? (decoded by sharp: the bytes are never used without it) */
async function isCoverJpeg(bytes: Buffer): Promise<boolean> {
  if (bytes.length < 1000 || bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  const m = await sharp(bytes).metadata().catch(() => null);
  return !!m && m.format === 'jpeg' && (m.width ?? 0) >= 100 && (m.height ?? 0) >= 100 && (m.width ?? 0) <= 4000 && (m.height ?? 0) <= 4000;
}

/** The kept copy of the book's NCERT cover, downloading it once when there is none. Null when NCERT has none. */
export async function ncertCoverFile(id: string): Promise<string | null> {
  const file = ncertCoverPaths.jpg(id);
  if (fs.existsSync(file)) return (await isCoverJpeg(fs.readFileSync(file))) ? file : null;
  if (fs.existsSync(ncertCoverPaths.none(id))) return null;
  fs.mkdirSync(ncertCoverPaths.dir, { recursive: true });
  try {
    const r = await fetch(ncertCoverPaths.url(id), { headers: { 'User-Agent': 'LivingTextbook-library/1.0 (textbook covers)' }, redirect: 'follow', signal: AbortSignal.timeout(60_000) });
    const bytes = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    if (!bytes || !(await isCoverJpeg(bytes))) {
      // a clear "not there" is remembered; a network failure is not, so the next run asks again
      if (r.status === 404 || r.status === 410 || bytes) fs.writeFileSync(ncertCoverPaths.none(id), `${r.status} ${new Date().toISOString()}\n`);
      return null;
    }
    fs.writeFileSync(`${file}.part`, bytes);
    fs.renameSync(`${file}.part`, file);
    log(`${id}: NCERT cover downloaded (${Math.round(bytes.length / 1024)} KB)`);
    return file;
  } catch (e: any) {
    log(`${id}: NCERT cover not fetched: ${String(e?.message || e).slice(0, 120)}`);
    return null;
  }
}

/** Puts the real cover in place as books/<id>/cover.jpg. True when the book has it; false when NCERT has none
 *  (the caller then falls back to the prelims page). */
export async function placeNcertCover(id: string): Promise<boolean> {
  const file = await ncertCoverFile(id);
  if (!file) return false;
  const want = fs.readFileSync(file);
  const have = await libFiles.read(rel.cover(id)).catch(() => null);
  if (have && Buffer.compare(have, want) === 0) return true;
  await libFiles.write(rel.cover(id), want);
  for (const r of [coverThumbRel(id), coverColorsRel(id)]) await fs.promises.rm(path.join(libFiles.home, r), { force: true });
  return true;
}
