import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'plant-cell',
  title: 'Inside a plant cell',
  subject: 'Biology',
  level: 'Class 9',
  blurb: 'A plant cell stands on your desk with one corner cut away. Look inside at the wall, the membrane, the vacuole, the nucleus and the small parts that drift in the cytoplasm.',
  match: ["plant cell", "typical plant cell", "animal cell and a plant cell", "plant cell and animal cell", "cell wall", "cell organelles", "पादप कोशिका", "कोशिका भित्ति"],
  source: { book: 'Exploration (NCERT Science, Class 9)', where: 'Cell: The Building Block of Life, Fig. 2.10', url: '/diagrams/iesc1-02-007-f1', figureId: 'iesc1-02-007-f1' },
  size: 0.42,
  loopSeconds: 24,
  steps: [
    { id: 'whole', title: 'A plant cell', say: 'This is one plant cell with a corner cut away. It is drawn far larger than life, and its parts are not to scale. Each part has its own job.' },
    { id: 'wall', title: 'Wall and membrane', say: 'The stiff cell wall gives the cell its shape and strength. Just inside it, the thin cell membrane controls what enters and leaves the cell.' },
    { id: 'nucleus', title: 'The nucleus', say: 'The nucleus controls what the cell does. It holds the chromosomes, which carry the instructions of the cell. The dark spot in it is the nucleolus.' },
    { id: 'vacuole', title: 'Vacuole and cytoplasm', say: 'The large vacuole stores water and wastes and keeps the cell firm. Around it is the jelly-like cytoplasm, in which the small parts drift.' },
    { id: 'energy', title: 'Food and energy', say: 'Green chloroplasts use sunlight to make food. Mitochondria release the energy of that food for the cell to use.' },
    { id: 'animal', title: 'Not in animal cells', say: 'An animal cell has no cell wall, no chloroplasts and no large vacuole. It does have a cell membrane, a nucleus, cytoplasm and mitochondria.' },
  ],
};
