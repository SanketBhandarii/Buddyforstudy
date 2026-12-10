import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'sphere-volume',
  title: 'Volume of a sphere',
  subject: 'Mathematics',
  level: 'Class 9',
  blurb: 'A glass ball just fits inside a cylinder. It opens into two bowls of water, and the two bowls fill two thirds of the cylinder.',
  source: { book: 'Ganita Manjari, Part II (NCERT Mathematics, Class 9)', where: 'Surface Area and Volume, Visualising Volume Formula', url: '/diagrams/iemh2-06-016-f1', figureId: 'iemh2-06-016-f1' },
  match: ['volume of a sphere', 'volume of sphere', 'volume of the sphere', 'volume of a hemisphere', 'volume of hemisphere', 'sphere and cylinder', 'गोले का आयतन'],
  size: 0.42,
  loopSeconds: 24,
  posterStep: 3,
  steps: [
    { id: 'fit', title: 'It just fits', say: 'A hollow ball goes into a cylinder and just fits. The cylinder has the same radius r as the ball, and its height is 2r, the width of the ball.' },
    { id: 'halves', title: 'Two halves', say: 'The ball opens into two halves. Each half is a bowl, a hemisphere. Two bowls full of water are as much as the whole ball holds.' },
    { id: 'first', title: 'The first bowl', say: 'Fill the first bowl to the brim and pour it into the cylinder. The water rises to one third of the height.' },
    { id: 'second', title: 'The second bowl', say: 'Pour the second bowl. Now the water stands at two thirds. A sphere holds two thirds of what its cylinder holds.' },
    { id: 'formula', title: 'The formula', say: 'The cylinder holds π r² × 2r = 2π r³. Two thirds of that is the volume of the sphere: V = 4/3 π r³.' },
  ],
};
