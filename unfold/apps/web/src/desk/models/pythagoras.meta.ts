import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'pythagoras',
  title: 'The Pythagoras theorem',
  subject: 'Mathematics',
  level: 'Class 8',
  blurb: 'A right triangle has a square tray on each side. The sand from the two small trays fills the tray on the longest side exactly.',
  source: { book: 'Ganita Prakash, Part II (NCERT Mathematics, Class 8)', where: 'The Baudhāyana-Pythagoras Theorem, the squares on the sides of a right-angled triangle', url: '/diagrams/hegp2-02-014-f1', figureId: 'hegp2-02-014-f1' },
  match: ['pythagoras theorem', 'pythagorean theorem', 'pythagoras property', 'baudhāyana-pythagoras theorem', 'baudhayana-pythagoras theorem', 'baudhāyana’s theorem', 'baudhayana theorem', 'square on the hypotenuse', 'पाइथागोरस प्रमेय', 'बौधायन प्रमेय'],
  size: 0.46,
  loopSeconds: 16,
  posterStep: 3,
  controls: [{ id: 'triangle', label: 'Triangle', min: 1, max: 3, step: 1, init: 1 }],
  steps: [
    { id: 'triangle', title: 'A right triangle', say: 'A right triangle has one square corner. The two short sides are a and b. The longest side, opposite the right angle, is c: the hypotenuse.' },
    { id: 'squares', title: 'A square on each side', say: 'Build a square on each side, as a shallow tray. The two small trays are full of sand, to the same depth. The big tray is empty.' },
    { id: 'fill', title: 'Fill the big square', say: 'Pour both small trays into the big one. The sand fills the big tray exactly, to the same depth. Nothing is left over and no gap stays.' },
    { id: 'formula', title: 'a² + b² = c²', say: 'The depth is the same, so the areas add up. The squares on the two short sides together equal the square on the longest side: a² + b² = c².' },
    { id: 'another', title: 'Try another triangle', say: 'Move the slider to change the triangle. The numbers change, but the two small squares always fill the big one, as long as the corner is a right angle.' },
  ],
};
