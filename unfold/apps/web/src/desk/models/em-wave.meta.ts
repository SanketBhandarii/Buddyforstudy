import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'em-wave',
  title: 'An electromagnetic wave',
  subject: 'Physics',
  level: 'Class 12',
  blurb: 'A wave of light moves along a rod. Red arrows are its electric field, swinging up and down; blue arrows are its magnetic field, swinging side to side.',
  match: ["electromagnetic wave", "electromagnetic waves", "विद्युत चुंबकीय तरंग"],
  source: { book: 'Physics Part I, Class 12 (NCERT)', where: 'Figure 8.3', url: '/diagrams/leph1-08-006-f2', figureId: 'leph1-08-006-f2' },
  size: 0.44,
  loopSeconds: 6,
  steps: [
    { id: 'wave', title: 'Two fields, one wave', say: 'Light is an electromagnetic wave: an electric field and a magnetic field that travel together. A real light wave is far too small to see.' },
    { id: 'electric', title: 'The electric field', say: 'The red arrows show the electric field E. At each point it swings up and down as the wave passes.' },
    { id: 'magnetic', title: 'The magnetic field', say: 'The blue arrows show the magnetic field B. It swings from side to side as the wave passes.' },
    { id: 'angles', title: 'At right angles', say: 'E, B and the direction of travel are all at right angles to each other. So this is a transverse wave.' },
    { id: 'step', title: 'In step', say: 'E and B rise and fall together. Where E is largest, B is largest. Where E is zero, B is zero.' },
    { id: 'travel', title: 'Which way it goes', say: 'Curl the fingers of your right hand from E to B. Your thumb points the way the wave travels: the direction of E × B.' },
  ],
};
