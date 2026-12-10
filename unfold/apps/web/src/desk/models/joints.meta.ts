import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'joints',
  title: 'Hinge and ball and socket joints',
  subject: 'Biology',
  level: 'Class 9',
  blurb: 'Two joints move side by side on your desk. The elbow bends one way only, like a door on its hinge. The shoulder lets the arm swing forward, back, sideways and round in a circle.',
  match: ['types of joints', 'hinge joint', 'hinge joints', 'ball and socket joint', 'ball and socket joints', 'ball and socket', 'joints of the body', 'हिंज संधि', 'कंदुक-खल्लिका संधि'],
  source: { book: 'Exploration (NCERT Science, Class 9)', where: 'Tissues in Action, Fig. 3.16', url: '/diagrams/iesc1-03-013-f1', figureId: 'iesc1-03-013-f1' },
  size: 0.46,
  loopSeconds: 12,
  steps: [
    { id: 'meet', title: 'Where bones meet', say: 'A joint is a place where two bones meet. Different joints let the bones move in different ways. Here are two kinds, drawn as simple shapes.' },
    { id: 'hinge', title: 'The hinge joint', say: 'The elbow is a hinge joint. It bends and straightens in one direction only, like a door on its hinge. It cannot bend backwards or sideways.' },
    { id: 'ball', title: 'Ball and socket', say: 'In the shoulder, the round top of the arm bone fits into a hollow of the shoulder bone. The arm can swing forward, back, sideways and round in a circle.' },
    { id: 'compare', title: 'Which moves more?', say: 'The hinge moves its bone along one arc only. The ball and socket lets its bone move in every direction, so it gives much freer movement.' },
    { id: 'body', title: 'In your body', say: 'Your elbows and knees are hinge joints. Your shoulders and hips are ball and socket joints. Move each of them now and feel the difference.' },
  ],
};
