import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'circuit',
  title: 'A circuit and Ohm\'s law',
  subject: 'Physics',
  level: 'Class 10',
  blurb: 'Cells push electrons round a loop through a resistor and two meters. Add cells and see the volts and the amperes rise together.',
  match: ["ohms law", "ohm law", "ammeter", "voltmeter", "ओम का नियम"],
  source: { book: 'Science, Class 10 (NCERT)', where: 'Figure 11.2', url: '/diagrams/jesc1-11-005-f2', figureId: 'jesc1-11-005-f2' },
  size: 0.44,
  loopSeconds: 8,
  controls: [{ id: 'cells', label: 'Cells', min: 1, max: 4, step: 1, init: 2 }],
  steps: [
    { id: 'loop', title: 'A closed loop', say: 'Cells, a switch, a resistor and an ammeter stand in one loop. Charge flows only while the switch is closed.' },
    { id: 'way', title: 'Which way?', say: 'We say the current flows from the + end of the cells, round the loop, to the − end. The electrons move the other way.' },
    { id: 'ammeter', title: 'The ammeter', say: 'The ammeter stands in the loop, in series. All the current passes through it. It reads the current in amperes.' },
    { id: 'voltmeter', title: 'The voltmeter', say: 'The voltmeter joins the two ends of the resistor, in parallel. It reads the potential difference in volts.' },
    { id: 'cells', title: 'Add cells', say: 'Move the slider to add cells. More cells give more volts. The electrons move faster and the current grows.' },
    { id: 'ohm', title: 'Ohm\'s law', say: 'Divide the volts by the amperes. The answer is always 5 ohms: the resistance. V is proportional to I. This is Ohm\'s law.' },
  ],
};
