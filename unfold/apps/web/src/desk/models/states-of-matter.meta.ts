import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'states-of-matter',
  title: 'Solid, liquid and gas',
  subject: 'Chemistry',
  level: 'Class 8',
  blurb: 'Three boxes hold the same kind of particles: packed and trembling in a solid, sliding in a liquid, flying in a gas. Heat them and watch.',
  source: { book: 'Curiosity, Class 8 (NCERT)', where: 'Particulate Nature of Matter, Fig. 7.12', url: '/diagrams/hecu1-07-012-f1', figureId: 'hecu1-07-012-f1' },
  match: ['states of matter', 'three states of matter', 'interparticle spacing', 'solid liquid and gas', 'solid liquid and gaseous state', 'particulate nature of matter', 'arrangement of particles in solid', 'पदार्थ की अवस्थाएँ', 'ठोस द्रव और गैस'],
  size: 0.44,
  loopSeconds: 16,
  controls: [{ id: 'heat', label: 'Heat', min: 1, max: 5, step: 1, init: 2 }],
  steps: [
    { id: 'solid', title: 'Solid', say: 'In a solid the particles are packed close together in neat rows. They cannot leave their places. They only tremble. So a solid keeps its shape.' },
    { id: 'liquid', title: 'Liquid', say: 'In a liquid the particles are still close, but they slide past each other. So a liquid flows and takes the shape of its container.' },
    { id: 'gas', title: 'Gas', say: 'In a gas the particles are far apart. They fly fast in all directions and bounce off the walls. So a gas fills all the space it gets.' },
    { id: 'heat', title: 'Hotter means faster', say: 'Heat gives the particles more energy, so they move faster. Move the slider to heat or cool all three boxes.' },
    { id: 'change', title: 'Melting and boiling', say: 'Heat a solid enough and its particles break out of their rows: it melts. Heat the liquid more and the particles fly apart: it boils into a gas.' },
  ],
};
