import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'mitosis',
  title: 'Mitosis: one cell becomes two',
  subject: 'Biology',
  level: 'Class 11',
  blurb: 'A see-through cell with four chromosomes divides on your desk. The chromosomes appear, line up in the middle and are pulled apart, and the cell pinches into two cells that have the same chromosomes.',
  match: ["mitosis", "stages in mitosis", "stages of mitosis", "mitotic division", "equational division", "समसूत्री विभाजन", "समसूत्रण"],
  source: { book: 'Biology, Class 11 (NCERT)', where: 'Cell Cycle and Cell Division, Figure 10.2', url: '/diagrams/kebo1-10-004-f1', figureId: 'kebo1-10-004-f1' },
  size: 0.42,
  loopSeconds: 20,
  posterStep: 2,
  steps: [
    { id: 'whole', title: 'One cell, two cells', say: 'In mitosis one cell divides into two cells with the same chromosomes. This cell has four chromosomes. Watch the stages follow one another.' },
    { id: 'prophase', title: 'Prophase', say: 'The chromosomes shorten and thicken until they can be seen. Each is made of two chromatids joined at the centromere. The nuclear envelope breaks down.' },
    { id: 'metaphase', title: 'Metaphase', say: 'Spindle fibres from the two poles attach to each chromosome. The chromosomes line up at the middle of the cell, the equator.' },
    { id: 'anaphase', title: 'Anaphase', say: 'Each centromere splits. The spindle fibres pull the two chromatids of every chromosome apart, to the opposite poles of the cell.' },
    { id: 'telophase', title: 'Telophase', say: 'The chromosomes gather at the two poles and a nuclear envelope forms round each group. Then the cell itself pinches in two.' },
    { id: 'two', title: 'Two daughter cells', say: 'Each daughter cell has the same four chromosomes as the parent cell. Before it divides again, a cell grows and copies its chromosomes.' },
  ],
};
