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
    { id: 'loop', title: 'A closed loop', say: 'When the switch closes, it completes a path through the resistor and back to the battery. Current can now flow around the loop.' },
    { id: 'way', title: 'Current and electrons', say: 'We draw current from the positive terminal to the negative one through the wire. The electrons actually move the other way.' },
    { id: 'ammeter', title: 'The ammeter', say: 'The ammeter sits in the path of the current, so it measures how much charge passes through each second.' },
    { id: 'voltmeter', title: 'The voltmeter', say: 'The voltmeter connects to both ends of the resistor. It measures the difference in voltage between those two points.' },
    { id: 'cells', title: 'Adding cells', say: 'Adding another cell increases the voltage. Since the resistor stays the same, more current flows through it.' },
    { id: 'ohm', title: 'Ohm’s law', say: 'Divide the voltage by the current and you’ll get five ohms every time. That’s the resistance of this particular resistor.' },
  ],
};
