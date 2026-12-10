import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'salt-crystal',
  title: 'Inside a grain of salt',
  subject: 'Chemistry',
  level: 'Class 9',
  blurb: 'Sodium ions and chloride ions sit in turn on a cube grid. See the six neighbours of one ion and watch the crystal grow.',
  match: ["sodium chloride crystal", "crystal of sodium chloride", "structure of sodium chloride", "nacl crystal", "crystal lattice", "ionic lattice"],
  source: { book: 'Exploration (NCERT Science, Class 9)', where: 'Atomic Foundations of Matter, Fig. 9.14', url: '/diagrams/iesc1-09-012-f3', figureId: 'iesc1-09-012-f3' },
  size: 0.42,
  loopSeconds: 16,
  steps: [
    { id: 'ions', title: 'Two kinds of ions', say: 'Common salt is sodium chloride. It is made of small sodium ions with a positive charge and larger chloride ions with a negative charge.' },
    { id: 'six', title: 'Six neighbours', say: 'Opposite charges pull together. Each sodium ion has six chloride ions around it, and each chloride ion has six sodium ions.' },
    { id: 'repeat', title: 'The pattern repeats', say: 'The same pattern goes on in every direction. In real salt the ions touch each other. The rods here only show which ions are neighbours.' },
    { id: 'cube', title: 'Why salt is cubes', say: 'Because the ions stack in this square pattern, a salt crystal grows as a cube. Look at grains of salt through a magnifying glass.' },
  ],
};
