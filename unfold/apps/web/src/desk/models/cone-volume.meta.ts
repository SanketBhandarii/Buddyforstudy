import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'cone-volume',
  title: 'Volume of a cone',
  subject: 'Mathematics',
  level: 'Class 9',
  blurb: 'A cone and a cylinder have the same base and height. Pour sand from the cone three times and the cylinder is full.',
  match: ["volume of a cone", "volume of cone", "volume of the cone", "cone and cylinder", "शंकु का आयतन"],
  source: { book: 'Ganita Manjari, Part II (NCERT Mathematics, Class 9)', where: 'Surface Area and Volume, Fig. 14.10', url: '/diagrams/iemh2-06-010-f1', figureId: 'iemh2-06-010-f1' },
  size: 0.44,
  loopSeconds: 20,
  steps: [
    { id: 'same', title: 'Same base and height', say: 'A cone and a cylinder stand side by side. They have the same round base and the same height.' },
    { id: 'first', title: 'The first pour', say: 'Fill the cone with sand to the brim and pour it into the cylinder. The sand fills one third of the cylinder.' },
    { id: 'second', title: 'The second pour', say: 'Fill the cone again and pour. Now the cylinder is two thirds full.' },
    { id: 'third', title: 'The third pour', say: 'The third cone of sand fills the cylinder to the top. Three cones fill one cylinder exactly.' },
    { id: 'formula', title: 'The formula', say: 'The volume of the cylinder is π r² h. The cone holds one third of that, so the volume of a cone is V = 1/3 π r² h.' },
  ],
};
