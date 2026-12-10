import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'dna',
  title: 'The DNA double helix',
  subject: 'Biology',
  level: 'Class 12',
  blurb: 'Two strands wind round each other like a twisted ladder. See how the bases pair, and how the helix unzips to be copied.',
  match: ["double helix", "structure of dna", "dna structure", "dna double helix", "base pairs", "polynucleotide"],
  source: { book: 'Biology, Class 12 (NCERT)', where: 'Molecular Basis of Inheritance, Figure 5.3', url: '/diagrams/lebo1-05-004-f2', figureId: 'lebo1-05-004-f2' },
  size: 0.42,
  loopSeconds: 16,
  steps: [
    { id: 'strands', title: 'Two strands', say: 'DNA has two long strands. Each has a backbone of sugar and phosphate. They wind round each other in a double helix.' },
    { id: 'rungs', title: 'The rungs', say: 'Bases join the two strands, like the rungs of a ladder. Each rung is a pair of bases, one from each strand.' },
    { id: 'pairing', title: 'The pairing rule', say: 'There are four bases. A always pairs with T, and G always pairs with C. So one strand tells you the other.' },
    { id: 'antiparallel', title: 'Opposite directions', say: 'The two strands run in opposite directions. One runs from its 5′ end to its 3′ end going up, the other going down.' },
    { id: 'unzip', title: 'Unzip to copy', say: 'To make a copy, the two strands move apart like a zip. Each strand is then the pattern for building a new partner.' },
  ],
};
