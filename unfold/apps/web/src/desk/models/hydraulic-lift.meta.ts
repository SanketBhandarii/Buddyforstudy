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
    { id: 'lift', title: 'A small push', say: 'A narrow cylinder and a wide one are joined by a pipe and filled with oil. A small push on the narrow piston lifts a heavy car on the wide piston.' },
    { id: 'pascal', title: 'Pascal\'s law', say: 'Push on a liquid that is shut in, and its pressure rises by the same amount everywhere in it. The small arrows are all equal. This is Pascal\'s law.' },
    { id: 'force', title: 'A larger force', say: 'Pressure is the force on each unit of area. The wide piston has more area, so the same pressure pushes it with a larger force: F2 = F1 × A2 ÷ A1.' },
    { id: 'area', title: 'Change the area', say: 'Move the slider to make the wide piston wider. More arrows push on it. The lifting force grows by as many times as the area.' },
    { id: 'work', title: 'Nothing for free', say: 'The narrow piston moves far and the car rises only a little. Force times distance is the same on both sides, so the lift does not multiply work.' },
  ],
};
