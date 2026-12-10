// The desk models ("On your desk", /ar): what each one is, for page titles, share previews and the sitemap. The list is
// written next to the web app when the models' stored files are made (apps/web/public/models/index.json).
import fs from 'node:fs';
import path from 'node:path';

export type DeskFacts = {
  id: string; title: string; blurb: string; subject: string; level: string;
  /** the library figure whose page shows the model (/diagrams/<figureId>?3d=1) */
  figureId?: string;
  /** the short lesson and the sliders: what the live tutor is told about the model */
  steps: { title: string; say: string }[];
  controls: { id: string; label: string; min: number; max: number; step: number; unit?: string }[];
};

let cache: { at: number; mtime: number; list: DeskFacts[] } | null = null;
let forTest: DeskFacts[] | null = null;
/** tests give their own list */
export function setDeskModels(list: DeskFacts[] | null) { forTest = list; }

export function deskModels(): DeskFacts[] {
  if (forTest) return forTest;
  const file = path.join(process.env.WEB_DIST || path.resolve(process.cwd(), '../web/dist'), 'models', 'index.json');
  if (cache && Date.now() - cache.at < 30_000) return cache.list;
  try {
    const mtime = fs.statSync(file).mtimeMs;
    if (cache && cache.mtime === mtime) { cache.at = Date.now(); return cache.list; }
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = (Array.isArray(raw) ? raw : []).filter((m) => m && /^[a-z0-9-]{1,40}$/.test(String(m.id)) && typeof m.title === 'string')
      .map((m) => ({
        id: String(m.id), title: String(m.title).slice(0, 120), blurb: String(m.blurb ?? '').slice(0, 300), subject: String(m.subject ?? '').slice(0, 40), level: String(m.level ?? '').slice(0, 40),
        ...(typeof m.figureId === 'string' && /^[a-z0-9-]{3,80}$/.test(m.figureId) ? { figureId: m.figureId } : {}),
        steps: (Array.isArray(m.steps) ? m.steps : []).slice(0, 8).map((x: any) => ({ title: String(x?.title ?? '').slice(0, 60), say: String(x?.say ?? '').slice(0, 300) })),
        controls: (Array.isArray(m.controls) ? m.controls : []).slice(0, 4).filter((c: any) => c && typeof c.id === 'string' && [c.min, c.max, c.step].every((n) => Number.isFinite(Number(n))))
          .map((c: any) => ({ id: String(c.id).slice(0, 40), label: String(c.label ?? c.id).slice(0, 60), min: Number(c.min), max: Number(c.max), step: Number(c.step), ...(c.unit ? { unit: String(c.unit).slice(0, 20) } : {}) })),
      }));
    cache = { at: Date.now(), mtime, list };
    return list;
  } catch { cache = { at: Date.now(), mtime: 0, list: [] }; return []; }
}
