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
    { id: 'parts', title: 'Inside the motor', say: 'The battery sends current through the coil between the two magnetic poles. That’s what starts the coil turning.' },
    { id: 'forces', title: 'A turning force', say: 'Current runs in opposite directions along the two sides of the coil. The magnetic field pushes one side up and the other down.' },
    { id: 'half', title: 'Half a turn', say: 'After half a turn, the yellow and purple sides have switched places. The current needs to reverse so the coil keeps turning the same way.' },
    { id: 'ring', title: 'The split ring', say: 'The split ring does that job. Each half of the ring touches the opposite brush, reversing the current through the coil.' },
    { id: 'turning', title: 'Continuous rotation', say: 'The current reverses every half turn, so the turning force keeps acting in the same direction. That’s how the motor keeps spinning.' },
  ],
};
