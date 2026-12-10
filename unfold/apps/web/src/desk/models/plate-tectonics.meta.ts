import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'plate-tectonics',
  title: 'Moving plates of the Earth',
  subject: 'Geography',
  level: 'Class 11',
  blurb: 'Plates of crust ride on the hot, soft mantle. See them move apart at a ridge, collide so that one sinks under the other, and slide past each other along a fault.',
  source: { book: 'Fundamentals of Physical Geography (NCERT, Class 11)', where: 'Distribution of Oceans and Continents, Figure 4.3', url: '/diagrams/kegy2-04-005-f1', figureId: 'kegy2-04-005-f1' },
  match: ['plate tectonics', 'tectonic plates', 'plate boundaries', 'sea floor spreading', 'subduction zone', 'convergent boundary', 'divergent boundary', 'transform boundary', 'plate movement', 'प्लेट विवर्तनिकी'],
  size: 0.45,
  loopSeconds: 15,
  posterStep: 2,
  steps: [
    { id: 'float', title: 'Plates on the mantle', say: 'The hard outer shell of the Earth is broken into big plates. They ride on the hot, soft rock of the mantle, which turns over very slowly and carries them along.' },
    { id: 'apart', title: 'Moving apart', say: 'Here two plates move apart. Magma rises into the gap, cools and becomes new crust. This builds a long ridge on the floor of the ocean.' },
    { id: 'meet', title: 'Coming together', say: 'Here two plates collide. The heavier plate bends and sinks into the mantle. A deep trench forms, and volcanoes and mountains rise on the other plate.' },
    { id: 'slide', title: 'Sliding past', say: 'Here two plates slide past each other along a fault. No crust is made or lost, but the plates stick and slip, and that causes earthquakes.' },
    { id: 'all', title: 'Three kinds of edge', say: 'Real plates move only a few centimetres a year, as fast as your nails grow, and are far thinner than drawn. Most earthquakes and volcanoes lie along their edges.' },
  ],
};
