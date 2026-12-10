import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'ac-generator',
  title: 'An AC generator',
  subject: 'Physics',
  level: 'Class 12',
  blurb: 'A handle turns a coil between the poles of a magnet. Beads of current run one way, stop, and run back; a needle swings to both sides and a curve of the current is drawn.',
  source: { book: 'Physics Part I, Class 12 (NCERT)', where: 'Electromagnetic Induction, Figure 6.13', url: '/diagrams/leph1-06-017-f1', figureId: 'leph1-06-017-f1' },
  match: ['ac generator', 'a.c. generator', 'electric generator', 'alternating current generator', 'alternating emf', 'slip rings', 'dynamo', 'विद्युत जनित्र', 'प्रत्यावर्ती धारा जनित्र'],
  size: 0.46,
  loopSeconds: 5,
  posterStep: 1,
  controls: [{ id: 'speed', label: 'Speed of turning', min: 0.5, max: 1.5, step: 0.25, init: 1, unit: '×' }],
  steps: [
    { id: 'parts', title: 'The parts', say: 'A handle turns a coil between the poles of a magnet. Each end of the coil is joined to its own slip ring. Two brushes lead the current out to a meter.' },
    { id: 'cuts', title: 'Cutting the field', say: 'As the coil turns, its two long arms cut across the magnetic field. This drives a current along the wire. Fleming\'s right-hand rule gives its direction.' },
    { id: 'half', title: 'Every half turn', say: 'After half a turn the arm that went up comes down. It cuts the field the other way, so the current in it turns round. The needle swings to the other side.' },
    { id: 'ac', title: 'Alternating current', say: 'The current grows, falls to nothing, flows the other way and falls again, once in every turn. A current that keeps changing direction is alternating current: AC.' },
    { id: 'rings', title: 'Two slip rings', say: 'Each end of the coil keeps its own slip ring and brush, so the current comes out alternating. A split ring, as in a motor, would turn it into a one-way current.' },
    { id: 'faster', title: 'Turn it faster', say: 'Move the slider to turn the handle faster. The arms cut the field faster, so the current is larger, and it changes direction more often.' },
  ],
};
