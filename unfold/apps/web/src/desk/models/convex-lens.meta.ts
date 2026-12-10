import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'convex-lens',
  title: 'Images made by a convex lens',
  subject: 'Physics',
  level: 'Class 10',
  blurb: 'Three rays leave a candle flame, bend in a convex lens and meet again to make an image. Move the candle and the image moves, grows, turns over, and at last becomes virtual.',
  source: { book: 'Science, Class 10 (NCERT)', where: 'Light – Reflection and Refraction, Figure 9.16', url: '/diagrams/jesc1-09-022-f1', figureId: 'jesc1-09-022-f1' },
  match: ['convex lens', 'converging lens', 'double convex lens', 'image formed by a convex lens', 'image formation by lenses', 'lens formula', 'उत्तल लेंस', 'लेंस सूत्र'],
  size: 0.5,
  loopSeconds: 12,
  posterStep: 2,
  controls: [{ id: 'u', label: 'Candle to lens', min: 2.5, max: 18, step: 0.5, init: 15, unit: 'cm' }],
  steps: [
    { id: 'focus', title: 'The principal focus', say: 'A convex lens is thick in the middle. Rays parallel to its principal axis bend in it and meet at one point: the principal focus F. 2F is twice as far.' },
    { id: 'rays', title: 'Three rays', say: 'From the flame: a ray parallel to the axis bends through F. A ray through the centre O goes straight on. A ray through F comes out parallel to the axis.' },
    { id: 'beyond', title: 'Beyond 2F', say: 'The image forms where the rays meet again. With the candle beyond 2F, the image is real, upside down and smaller. A screen there catches it.' },
    { id: 'between', title: 'Between F and 2F', say: 'Slide the candle nearer. At 2F the image is as large as the candle. Between 2F and F it is larger than the candle and far from the lens.' },
    { id: 'inside', title: 'Inside F', say: 'Inside F the rays spread out after the lens and never meet. Traced back, they seem to come from a large upright image behind the candle: a virtual image.' },
    { id: 'try', title: 'Try it', say: 'Move the slider and watch the image. Its place obeys the lens formula 1/v − 1/u = 1/f. Here f is 6 cm, and u is negative: the candle is on the left.' },
  ],
};
