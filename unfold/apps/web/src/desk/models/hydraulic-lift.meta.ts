import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'hydraulic-lift',
  title: 'A hydraulic lift',
  subject: 'Physics',
  level: 'Class 11',
  blurb: 'A small push on a narrow piston lifts a car on a wide one. Equal arrows in the liquid show the same pressure everywhere; the narrow piston moves far and the wide one a little.',
  source: { book: 'Physics Part II, Class 11 (NCERT)', where: 'Mechanical Properties of Fluids, Fig. 9.6 (b)', url: '/diagrams/keph2-02-006-f2', figureId: 'keph2-02-006-f2' },
  match: ['hydraulic lift', 'hydraulic press', 'hydraulic jack', 'hydraulic machines', 'pascals law', 'pascal law', 'pascals principle', 'पास्कल का नियम', 'द्रवचालित लिफ्ट'],
  size: 0.4,
  loopSeconds: 6,
  posterStep: 2,
  controls: [{ id: 'ratio', label: 'Area of the wide piston', min: 2, max: 8, step: 1, init: 5, unit: '× the narrow one' }],
  steps: [
    { id: 'lift', title: 'How the lift works', say: 'As the small piston moves down, it pushes oil into the wider cylinder. The pressure is the same on both sides, but it acts over a larger area on the right.' },
    { id: 'pascal', title: 'Pascal’s law', say: 'The orange arrows show how the extra pressure spreads through the oil. It reaches both pistons equally.' },
    { id: 'force', title: 'Where the extra force comes from', say: 'Each patch of the wider piston feels the same push. Together, those little pushes give us a larger lifting force.' },
    { id: 'area', title: 'Changing the piston area', say: 'If we double the area of the wide piston and keep the same input force, the lifting force doubles too.' },
    { id: 'work', title: 'Force and distance', say: 'The wider piston rises a shorter distance because the same volume of oil has to fill a wider space. That’s the trade-off for gaining force.' },
  ],
};
