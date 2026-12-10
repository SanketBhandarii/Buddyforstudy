import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'concave-mirror',
  title: 'Images in a concave mirror',
  subject: 'Physics',
  level: 'Class 10',
  blurb: 'Three rays leave a candle flame, fold back from a concave mirror and meet to make an image. Move the candle and the image moves, grows, turns over, and at last stands behind the mirror.',
  source: { book: 'Science, Class 10 (NCERT)', where: 'Light – Reflection and Refraction, Figure 9.7', url: '/diagrams/jesc1-09-007-f1', figureId: 'jesc1-09-007-f1' },
  match: ['concave mirror', 'concave spherical mirror', 'converging mirror', 'image formation by a concave mirror', 'image formed by a concave mirror', 'mirror formula', 'अवतल दर्पण', 'दर्पण सूत्र'],
  size: 0.5,
  loopSeconds: 12,
  posterStep: 2,
  controls: [{ id: 'u', label: 'Candle to mirror', min: 2.5, max: 26, step: 0.5, init: 22, unit: 'cm' }],
  steps: [
    { id: 'focus', title: 'The principal focus', say: 'A concave mirror curves inwards, like the inside of a spoon. Rays parallel to its principal axis are reflected and meet at the principal focus F. C is twice as far.' },
    { id: 'rays', title: 'Three rays', say: 'From the flame: a ray parallel to the axis is reflected through F. A ray through F is reflected parallel to the axis. A ray to the pole P leaves at an equal angle.' },
    { id: 'beyond', title: 'Beyond C', say: 'The image forms where the reflected rays meet. With the candle beyond C, the image lies between C and F. It is real, upside down and smaller.' },
    { id: 'between', title: 'Between C and F', say: 'Slide the candle nearer. At C the image is as large as the candle. Between C and F the image is beyond C: real, upside down and larger than the candle.' },
    { id: 'inside', title: 'Inside F', say: 'Inside F the reflected rays spread out and never meet. Traced back, they seem to come from a large upright image behind the mirror: a virtual image.' },
    { id: 'try', title: 'Try it', say: 'Move the slider and watch the image. Its place obeys the mirror formula 1/v + 1/u = 1/f. Here f is −8 cm: distances in front of the mirror are negative.' },
  ],
};
