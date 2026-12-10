import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'atom',
  title: 'Inside an atom',
  subject: 'Chemistry',
  level: 'Class 9',
  blurb: 'Protons and neutrons sit in the nucleus and electrons go round it in shells. Pick an element and watch the shells fill.',
  match: ["bohr model", "bohrs model", "structure of an atom", "structure of the atom", "atomic structure", "electron shells", "electronic configuration", "परमाणु की संरचना", "बोर मॉडल"],
  source: { book: 'Exploration (NCERT Science, Class 9)', where: 'Journey Inside the Atom, Fig. 8.11', url: '/diagrams/iesc1-08-012-f1', figureId: 'iesc1-08-012-f1' },
  size: 0.42,
  loopSeconds: 16,
  controls: [{ id: 'z', label: 'Atomic number', min: 1, max: 11, step: 1, init: 11 }],
  steps: [
    { id: 'nucleus', title: 'The nucleus', say: 'At the centre is the nucleus. It holds protons, which have a positive charge, and neutrons, which have no charge. Nearly all the mass is here.' },
    { id: 'shells', title: 'The shells', say: 'Electrons are very light and have a negative charge. They go round the nucleus in fixed paths called shells: K, L and M.' },
    { id: 'fill', title: 'How shells fill', say: 'The shells fill from the inside. The first shell holds 2 electrons and the second holds 8. Move the slider and watch.' },
    { id: 'valence', title: 'Outermost electrons', say: 'The electrons in the outermost shell are the valence electrons. Sodium has only 1. They decide how an atom joins with other atoms.' },
    { id: 'scale', title: 'Mostly empty space', say: 'This model is not to scale. A real nucleus is about 100,000 times smaller than its atom, so an atom is mostly empty space.' },
  ],
};
