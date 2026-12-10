import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'electric-motor',
  title: 'An electric motor',
  subject: 'Physics',
  level: 'Class 10',
  blurb: 'A coil of wire turns between the poles of a magnet. Arrows show the current in its two arms and the force on each, and a split ring turns the current round every half turn.',
  source: { book: 'Physics (OpenStax)', where: 'Magnetism, Figure 20.25', url: '/diagrams/openstax-physics-20-018-f2', figureId: 'openstax-physics-20-018-f2' },
  match: ['electric motor', 'dc motor', 'split ring', 'commutator', 'torque on a current loop', 'विद्युत मोटर', 'दिक्परिवर्तक'],
  size: 0.42,
  loopSeconds: 4,
  posterStep: 1,
  steps: [
    { id: 'parts', title: 'The parts', say: 'A coil of wire sits on an axle between the poles of a magnet. A battery sends current into the coil through two brushes and a split ring.' },
    { id: 'forces', title: 'Two forces', say: 'Near the N pole the current flows to the back; near the S pole it comes to the front. By Fleming\'s left-hand rule one arm is pushed down, the other up.' },
    { id: 'half', title: 'Half a turn', say: 'After half a turn the yellow arm and the purple arm have changed places. Each arm now needs its current the other way, or the coil would turn back.' },
    { id: 'ring', title: 'The split ring', say: 'The split ring is the commutator. Each half turns with its arm and slides to the other brush every half turn. This turns the current in the coil round.' },
    { id: 'turning', title: 'It keeps turning', say: 'So the arm near N is always pushed down and the arm near S is always pushed up. The coil keeps turning the same way. This is an electric motor.' },
  ],
};
