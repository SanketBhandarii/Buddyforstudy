import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'day-night',
  title: 'Day and night',
  subject: 'Geography',
  level: 'Class 7',
  blurb: 'The Earth spins in the light of the Sun. Follow a flag on India from night through sunrise, noon and sunset, and see why the Sun seems to cross the sky.',
  source: { book: 'Curiosity, Class 7 (NCERT)', where: 'Earth, Moon, and the Sun, Fig. 12.5', url: '/diagrams/gecu1-12-004-f2', figureId: 'gecu1-12-004-f2' },
  match: ['rotation of the earth', 'rotation of earth', 'earths rotation', 'earth rotation', 'earth rotates', 'causes day and night', 'day and night demonstration', 'sunlight falls on half', 'circle of illumination', 'पृथ्वी का घूर्णन'],
  size: 0.47,
  loopSeconds: 12,
  posterStep: 1,
  steps: [
    { id: 'spin', title: 'The Earth spins', say: 'The Earth spins like a top on its axis, a line through its two poles. It turns from west to east. This is called rotation.' },
    { id: 'halves', title: 'Day and night', say: 'The Sun lights only the half of the Earth that faces it. That half has day. The other half is dark and has night. The real Sun is far bigger and much farther away.' },
    { id: 'sunrise', title: 'Sunrise in the east', say: 'Watch the flag on India. The turning Earth carries it out of the dark, and the Sun comes into view in the east. That is sunrise.' },
    { id: 'hours', title: 'One turn, 24 hours', say: 'The Earth takes 24 hours for one full turn. So every place passes through sunrise, noon, sunset and midnight once each day.' },
    { id: 'sky', title: 'Sun across the sky', say: 'The Sun stays where it is. We turn with the Earth, so to us the Sun seems to cross the sky from east to west.' },
  ],
};
