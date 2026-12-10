import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'electrolysis',
  title: 'Splitting water with electricity',
  subject: 'Chemistry',
  level: 'Class 10',
  blurb: 'A battery sends a current through water. Bubbles of hydrogen and oxygen rise into two test tubes, twice as much hydrogen as oxygen.',
  source: { book: 'Science, Class 10 (NCERT)', where: 'Chemical Reactions and Equations, Figure 1.6', url: '/diagrams/jesc1-01-009-f1', figureId: 'jesc1-01-009-f1' },
  match: ['electrolysis of water', 'electrolysis', 'passing electricity through water', 'passing current through water', 'decomposition of water', 'जल का विद्युत अपघटन', 'विद्युत अपघटन'],
  size: 0.42,
  loopSeconds: 16,
  posterStep: 4,
  steps: [
    { id: 'setup', title: 'The set-up', say: 'Two graphite rods stand in water that has a few drops of acid in it. A test tube full of water covers each rod. Wires join the rods to a battery.' },
    { id: 'current', title: 'The current flows', say: 'The battery sends a current through the water, from one rod to the other. Pure water conducts badly. The few drops of acid help it.' },
    { id: 'hydrogen', title: 'Hydrogen', say: 'Bubbles of hydrogen form on the rod joined to the negative end of the battery: the cathode. They rise and push the water down the tube.' },
    { id: 'oxygen', title: 'Oxygen', say: 'Bubbles of oxygen form on the rod joined to the positive end: the anode. Fewer bubbles rise here, so this tube fills with gas more slowly.' },
    { id: 'ratio', title: 'Two volumes to one', say: 'At every moment there is twice as much hydrogen as oxygen. Water is H₂O: it has two atoms of hydrogen for every atom of oxygen.' },
  ],
};
