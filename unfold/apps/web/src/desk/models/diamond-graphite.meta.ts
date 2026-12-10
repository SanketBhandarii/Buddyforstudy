import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'diamond-graphite',
  title: 'Diamond and graphite',
  subject: 'Chemistry',
  level: 'Class 10',
  blurb: 'The same carbon atoms, joined in two ways: a rigid network in diamond, and flat sheets that slide over each other in graphite.',
  source: { book: 'Science, Class 10 (NCERT)', where: 'Carbon and its Compounds, the structure of diamond and of graphite', url: '/diagrams/jesc1-04-004-f2', figureId: 'jesc1-04-004-f2' },
  match: ['diamond and graphite', 'structure of diamond', 'structure of graphite', 'allotropes of carbon', 'allotropes', 'hexagonal layers', 'हीरा और ग्रेफाइट', 'कार्बन के अपररूप'],
  size: 0.5,
  loopSeconds: 16,
  posterStep: 3,
  steps: [
    { id: 'four', title: 'Four bonds', say: 'Diamond is pure carbon. Each carbon atom joins four others with strong bonds, and the same pattern goes on in every direction.' },
    { id: 'hard', title: 'Why diamond is hard', say: 'The bonds make one rigid network. It has no weak place where it can give way. That is why diamond is the hardest natural substance known.' },
    { id: 'sheets', title: 'Sheets of hexagons', say: 'Graphite is pure carbon too. Here each atom joins only three others, in flat sheets of hexagons that lie one over the other.' },
    { id: 'slide', title: 'Slippery sheets', say: 'The sheets are far apart and hold each other weakly, so they slide. Graphite feels slippery, and a pencil leaves sheets of it on paper.' },
    { id: 'conduct', title: 'Graphite conducts', say: 'In graphite each atom has one electron that is free. These electrons move along the sheets, so graphite conducts electricity. Diamond does not.' },
  ],
};
