import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'solenoid',
  title: 'The field of a solenoid',
  subject: 'Physics',
  level: 'Class 10',
  blurb: 'Current runs round the turns of a coil of wire. Field lines go straight through the inside and loop round outside, as for a bar magnet. An iron core makes it an electromagnet.',
  source: { book: 'Science, Class 10 (NCERT)', where: 'Magnetic Effects of Electric Current, Figure 12.10', url: '/diagrams/jesc1-12-007-f2', figureId: 'jesc1-12-007-f2' },
  match: ['solenoid', 'current carrying solenoid', 'current-carrying solenoid', 'finite solenoid', 'electromagnet', 'solenoid coil', 'परिनालिका', 'विद्युत चुंबक'],
  size: 0.44,
  loopSeconds: 12,
  posterStep: 2,
  controls: [{ id: 'i', label: 'Current', min: 1, max: 3, step: 1, init: 2, unit: 'A' }],
  steps: [
    { id: 'coil', title: 'A coil of wire', say: 'A solenoid is a coil of many turns of wire, wound like a cylinder. The battery sends a current through it. The beads show the current going round every turn.' },
    { id: 'field', title: 'Its magnetic field', say: 'Inside the coil the field lines are straight, parallel and close together. The field there is strong, and the same at every point. Outside, the lines loop round.' },
    { id: 'poles', title: 'Like a bar magnet', say: 'The field is like the field of a bar magnet. The lines leave one end of the coil, its north pole, and come back into the other end, its south pole.' },
    { id: 'rule', title: 'Which end is north?', say: 'Curl the fingers of your right hand the way the current goes round. Your thumb points to the north end. Seen from that end, the current runs anticlockwise.' },
    { id: 'current', title: 'More current', say: 'A larger current makes a stronger field. Move the slider: more beads run in the wire and the field lines grow thicker.' },
    { id: 'core', title: 'An iron core', say: 'Slide a rod of soft iron into the coil. The iron becomes a magnet too and the field grows much stronger. This is an electromagnet: it works while the current flows.' },
  ],
};
