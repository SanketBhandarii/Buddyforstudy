import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'cube-net',
  title: 'The net of a cube',
  subject: 'Mathematics',
  level: 'Class 8',
  blurb: 'A flat cross of six squares lies on your desk, folds up into a dice and opens again. Try three different nets, count faces, edges and corners, and see a shape that does not close.',
  match: ["net of a cube", "nets of a cube", "net of cube", "nets of cube", "cube net", "net of a dice", "net of a die", "घन का जाल"],
  source: { book: 'Ganita Prakash, Part II (NCERT Mathematics, Class 8)', where: 'Exploring Some Geometric Themes, Fig. 4.1', url: '/diagrams/hegp2-04-011-f1', figureId: 'hegp2-04-011-f1' },
  size: 0.46,
  loopSeconds: 12,
  posterStep: 1,
  controls: [{ id: 'net', label: 'Which net', min: 1, max: 3, step: 1, init: 1 }],
  steps: [
    { id: 'net', title: 'A net of a cube', say: 'This flat shape is made of six squares joined edge to edge. It is a net of a cube: cut it out, fold along the joins, and it closes into a cube.' },
    { id: 'fold', title: 'Folding', say: 'Each square folds up along the edge that joins it to the next, and the six squares become the faces of a dice. The slider folds two other nets of the same cube.' },
    { id: 'count', title: 'Faces, edges, corners', say: 'A cube has 6 square faces, 12 edges and 8 corners. On a dice, the dots on opposite faces add up to 7. Check it as the cube turns.' },
    { id: 'not', title: 'Not every shape', say: 'Not every shape of six squares is a net of a cube. Here two squares land on the same face and one side stays open. A cube has just 11 different nets.' },
  ],
};
