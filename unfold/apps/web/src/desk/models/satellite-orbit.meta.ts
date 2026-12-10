import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'satellite-orbit',
  title: 'A satellite in orbit',
  subject: 'Physics',
  level: 'Class 11',
  blurb: 'Two satellites go round the turning Earth: a low one that races round, and a far one that takes a whole day and so stays above one place. Arrows show velocity and gravity.',
  source: { book: 'Practical Work in Geography, Part I (NCERT, Class 11)', where: 'Introduction to Remote Sensing, Figure 6.6', url: '/diagrams/kegy3-06-006-f2', figureId: 'kegy3-06-006-f2' },
  match: ['geostationary satellite', 'geostationary satellites', 'geostationary orbit', 'artificial satellite', 'artificial satellites', 'orbital velocity', 'sun-synchronous', 'भू-स्थिर उपग्रह', 'तुल्यकाली उपग्रह', 'कृत्रिम उपग्रह'],
  size: 0.41,
  loopSeconds: 12,
  posterStep: 1,
  steps: [
    { id: 'falling', title: 'Falling round the Earth', say: 'A satellite moves sideways very fast. Without gravity it would fly off along the dotted line. Gravity bends its path, so it falls round and round the Earth.' },
    { id: 'arrows', title: 'Velocity and gravity', say: 'The green arrow is the velocity: it points along the path. The red arrow is gravity: it always points to the centre of the Earth and is weaker far away.' },
    { id: 'low', title: 'A low orbit', say: 'Close to the Earth gravity is strong, so a satellite must be fast: a round in about 90 minutes, quicker than shown. Each time it sees a new strip of the Earth.' },
    { id: 'geo', title: 'A geostationary orbit', say: 'About 36,000 km above the equator, much farther out than drawn here, a satellite moves more slowly and has further to go. One round takes 24 hours.' },
    { id: 'above', title: 'Above one place', say: 'The Earth also turns once in 24 hours, the same way. So this satellite stays above the same place, and a dish on the ground can point at it all the time.' },
  ],
};
