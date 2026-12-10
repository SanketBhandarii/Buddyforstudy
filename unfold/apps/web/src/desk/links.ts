// Where a desk model lives and its stored files, without the list of models (so a page can link to one model and stay
// small). catalog.ts re-exports these.
import type { DeskMeta } from './types';

/** the stored files of a model: its picture, and the file for Apple's AR viewer */
export const deskPoster = (id: string) => `/models/${id}.jpg`;
export const deskUsdz = (id: string) => `/models/${id}.usdz`;
/** where a model lives: its figure's page in the diagrams, with the model open */
export const deskUrl = (m: Pick<DeskMeta, 'id' | 'source'>) => (m.source?.figureId ? `/diagrams/${m.source.figureId}?3d=1` : `/ar/${m.id}`);
