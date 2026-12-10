import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'eclipses',
  title: 'Eclipses of the Sun and the Moon',
  subject: 'Astronomy',
  level: 'Class 7',
  blurb: 'The Sun, the Earth and the Moon with their shadows. See the shadow of the Moon touch the Earth, the Moon go dark in the shadow of the Earth, and why this is rare.',
  source: { book: 'Curiosity, Class 7 (NCERT)', where: 'Earth, Moon, and the Sun, Fig. 12.13', url: '/diagrams/gecu1-12-013-f1', figureId: 'gecu1-12-013-f1' },
  match: ['solar eclipse', 'lunar eclipse', 'eclipse of the sun', 'eclipse of the moon', 'सूर्य ग्रहण', 'चंद्र ग्रहण', 'सूर्यग्रहण', 'चंद्रग्रहण', 'चन्द्र ग्रहण'],
  size: 0.47,
  loopSeconds: 12,
  posterStep: 1,
  steps: [
    { id: 'shadows', title: 'Two shadows', say: 'The Earth and the Moon each throw a shadow, away from the Sun. An eclipse happens when one goes into the shadow of the other. Sizes are not to scale.' },
    { id: 'solar', title: 'Solar eclipse', say: 'The Moon comes between the Sun and the Earth. Its shadow falls on a small part of the Earth. People there see the Moon hide the Sun.' },
    { id: 'total', title: 'Total and partial', say: 'In the dark middle of the shadow the Sun is fully hidden: a total eclipse. In the lighter shadow round it, a part is hidden. Never look straight at the Sun.' },
    { id: 'lunar', title: 'Lunar eclipse', say: 'The Earth comes between the Sun and the Moon. The full Moon moves into the shadow of the Earth and turns dark, often a dull red.' },
    { id: 'tilt', title: 'Not every month', say: 'The path of the Moon is tilted (drawn steeper here). In most months the Moon passes above or below the line, and the shadows miss.' },
  ],
};
