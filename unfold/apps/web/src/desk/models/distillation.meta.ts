import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'distillation',
  title: 'Distillation',
  subject: 'Chemistry',
  level: 'Class 9',
  blurb: 'A mixture of acetone and water boils in a flask. The vapour runs down a cold condenser, turns into drops and collects as pure acetone.',
  source: { book: 'Exploration (NCERT Science, Class 9)', where: 'Exploring Mixtures and their Separation, Fig. 5.12', url: '/diagrams/iesc1-05-009-f2', figureId: 'iesc1-05-009-f2' },
  match: ['distillation', 'simple distillation', 'distillation set-up', 'distillation process', 'distillation flask', 'water condenser', 'distillate', 'separation of two miscible liquids', 'आसवन', 'आसवन विधि'],
  size: 0.46,
  loopSeconds: 20,
  posterStep: 3,
  steps: [
    { id: 'setup', title: 'The set-up', say: 'A flask holds a mixture of acetone and water. A sloping glass tube, the condenser, joins it to a second flask. Cold water runs round the tube.' },
    { id: 'boil', title: 'Heating', say: 'The burner heats the mixture. At 56 °C it starts to boil. Bubbles rise and vapour goes up the neck, past the thermometer.' },
    { id: 'condense', title: 'The condenser', say: 'Cold water goes in at the bottom of the condenser and comes out at the top. It cools the vapour, and the vapour turns back into drops of liquid.' },
    { id: 'distillate', title: 'The distillate', say: 'The drops run down and fall into the conical flask. This liquid is the distillate: pure acetone. The water stays behind in the first flask.' },
    { id: 'why', title: 'Why acetone first', say: 'Acetone boils at 56 °C, water at 100 °C. The liquid that boils at the lower temperature turns to vapour first, so it comes over first.' },
  ],
};
