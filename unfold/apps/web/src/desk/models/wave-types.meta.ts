import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'wave-types',
  title: 'Transverse and longitudinal waves',
  subject: 'Physics',
  level: 'Class 9',
  blurb: 'A wave runs along two rows of beads. In one row the beads move up and down, in the other they move back and forth and make bunches and gaps, as air does in a sound wave.',
  source: { book: 'Exploration (NCERT Science, Class 9)', where: 'Sound Waves: Characteristics and Applications, Fig. 10.12', url: '/diagrams/iesc1-10-007-f3', figureId: 'iesc1-10-007-f3' },
  match: ['longitudinal wave', 'longitudinal waves', 'transverse wave', 'transverse waves', 'compressions and rarefactions', 'compression and rarefaction', 'अनुप्रस्थ तरंग', 'अनुप्रस्थ तरंगें', 'अनुदैर्घ्य तरंग', 'अनुदैर्घ्य तरंगें'],
  size: 0.47,
  loopSeconds: 5,
  posterStep: 0,
  steps: [
    { id: 'two', title: 'Two kinds of wave', say: 'A wave travels along each row of beads, from left to right. But the beads of the two rows do not move in the same way.' },
    { id: 'transverse', title: 'Transverse', say: 'Here each bead moves up and down, across the way the wave travels. The high points are crests and the low points are troughs. A wave on a rope is like this.' },
    { id: 'longitudinal', title: 'Longitudinal', say: 'Here each bead moves back and forth, along the way the wave travels. The beads bunch up in compressions and spread out in rarefactions. Sound is like this.' },
    { id: 'stay', title: 'The beads stay', say: 'Watch the red beads. Each one only moves about its own place. It is the pattern that travels along the row, and it carries energy with it.' },
    { id: 'wavelength', title: 'Wavelength', say: 'The wavelength is the distance from one crest to the next, or from one compression to the next. These two waves have the same wavelength.' },
  ],
};
