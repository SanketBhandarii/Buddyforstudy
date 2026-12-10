import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'human-ear',
  title: 'How we hear',
  subject: 'Physics',
  level: 'Class 9',
  blurb: 'A human ear stands cut open on your desk. Sound waves run down the canal, the eardrum shakes, three tiny bones pass the shake on, the liquid in the cochlea moves and a signal runs to the brain.',
  match: ['human ear', 'structure of the human ear', 'schematic diagram of human ear', 'eardrum', 'ear drum', 'cochlea', 'hammer anvil and stirrup', 'मानव कर्ण', 'कर्णपटह', 'कर्ण पटह'],
  source: { book: 'Exploration (NCERT Science, Class 9)', where: 'Sound Waves: Characteristics and Applications, Fig. 10.24', url: '/diagrams/iesc1-10-016-f1', figureId: 'iesc1-10-016-f1' },
  size: 0.46,
  loopSeconds: 4,
  posterStep: 2,
  steps: [
    { id: 'outer', title: 'The outer ear', say: 'The outer ear collects sound waves and sends them down the ear canal. This is an ear cut open and drawn much larger than life.' },
    { id: 'drum', title: 'The eardrum', say: 'At the end of the canal is the eardrum, a thin skin stretched tight. The sound waves hit it and make it shake back and forth.' },
    { id: 'bones', title: 'Three tiny bones', say: 'Three tiny bones, the hammer, the anvil and the stirrup, pass the shake from the eardrum to the inner ear and make it stronger.' },
    { id: 'cochlea', title: 'The cochlea', say: 'The stirrup pushes on the cochlea, a tube coiled like a snail shell. The cochlea is filled with liquid, and the liquid starts to move.' },
    { id: 'brain', title: 'To the brain', say: 'The cochlea turns these movements into electrical signals. A nerve carries the signals to the brain, and the brain hears them as sound.' },
  ],
};
