import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'pendulum',
  title: 'A simple pendulum',
  subject: 'Physics',
  level: 'Class 7',
  blurb: 'A bob swings on a thread. Change the length and see the time period change. Two bars show its energy going from potential to kinetic and back, while the total stays the same.',
  source: { book: 'Curiosity, Class 7 (NCERT)', where: 'Measurement of Time and Motion, Fig. 8.7', url: '/diagrams/gecu1-08-005-f1', figureId: 'gecu1-08-005-f1' },
  match: ['simple pendulum', 'oscillating pendulum', 'oscillations of a pendulum', 'time period of a pendulum', 'time period of the pendulum', 'length of the pendulum', 'bob of the pendulum', 'सरल लोलक', 'लोलक का आवर्तकाल'],
  size: 0.48,
  loopSeconds: 2.69,
  posterStep: 2,
  controls: [
    { id: 'len', label: 'Length of the thread', min: 6, max: 24, step: 2, init: 20, unit: 'cm' },
    { id: 'angle', label: 'Start angle', min: 10, max: 35, step: 5, init: 30, unit: '°' },
  ],
  steps: [
    { id: 'swing', title: 'One oscillation', say: 'Pull the bob to A and let go. It swings through O to B and comes back to A. One full swing, there and back, is one oscillation.' },
    { id: 'period', title: 'The time period', say: 'The time for one oscillation is the time period. Make the thread longer: the time period grows. You see the swing in slow motion, three times slower than real.' },
    { id: 'energy', title: 'Energy changes form', say: 'At A and B the bob is highest and stops for a moment: all its energy is potential. At O it is lowest and fastest: all its energy is kinetic.' },
    { id: 'total', title: 'The total stays', say: 'Stack the two bars at any moment. The pile is always as tall: the total energy stays the same. Energy is not lost here, it only changes its form.' },
    { id: 'try', title: 'Try it', say: 'A wider start angle lifts the bob higher and gives it more energy, but the time period stays almost the same. Only the length of the thread changes it.' },
  ],
};
