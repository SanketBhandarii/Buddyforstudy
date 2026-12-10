import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'magnet',
  title: 'The field of a bar magnet',
  subject: 'Physics',
  level: 'Class 10',
  blurb: 'A bar magnet with its field lines on every side of it, not only flat on paper. Beads run along the lines and compass needles turn to follow them.',
  match: ["magnetic field lines", "bar magnet", "field of a bar magnet", "compass needle", "चुंबकीय क्षेत्र रेखाएँ", "छड़ चुंबक"],
  source: { book: 'Science, Class 10 (NCERT)', where: 'Figure 12.4', url: '/diagrams/jesc1-12-003-f2', figureId: 'jesc1-12-003-f2' },
  size: 0.4,
  loopSeconds: 20,
  steps: [
    { id: 'lines', title: 'North to south', say: 'Field lines leave the north pole of the magnet, curve round and enter the south pole. The beads show which way.' },
    { id: 'around', title: 'On every side', say: 'A book draws the lines flat on paper. In fact they go round the magnet on every side: above, below, in front and behind.' },
    { id: 'compass', title: 'Compass needles', say: 'A compass needle is a small magnet. Its red north end points along the field. The needles turn as the magnet turns.' },
    { id: 'strong', title: 'Strong and weak', say: 'Near the poles the lines crowd together: the field is strong there. Far from the magnet they spread out: the field is weak.' },
    { id: 'loops', title: 'Closed loops', say: 'Inside the magnet the lines run from the south pole back to the north pole. So every field line is a closed loop.' },
  ],
};
