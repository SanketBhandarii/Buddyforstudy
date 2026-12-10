import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'earth-layers',
  title: 'Inside our Earth',
  subject: 'Geography',
  level: 'Class 7',
  blurb: 'A globe with a slice cut out turns on your desk. See the crust, the mantle, the outer core and the inner core, one inside the other.',
  match: ["interior of the earth", "layers of the earth", "structure of the earth", "inner core", "outer core", "crust mantle", "पृथ्वी की आंतरिक संरचना"],
  source: { book: 'Science, Class 8 (NCERT)', where: 'Some Natural Phenomena, Fig. 12.9', url: '/diagrams/hesc1-12-009-f1', figureId: 'hesc1-12-009-f1' },
  size: 0.4,
  loopSeconds: 20,
  steps: [
    { id: 'whole', title: 'Inside the Earth', say: 'If we could cut the Earth open, we would see layers inside it, like the layers of an onion. There are four main layers.' },
    { id: 'crust', title: 'The crust', say: 'We live on the crust, a thin layer of solid rock: about 35 km thick under the land and 5 km under the sea. The model draws it thicker than it is.' },
    { id: 'mantle', title: 'The mantle', say: 'Under the crust is the mantle, the thickest layer. It goes down to about 2,900 km. Its hot rock moves very slowly.' },
    { id: 'outer-core', title: 'The outer core', say: 'Deeper still is the outer core. It is so hot that its iron and nickel have melted: this layer is liquid.' },
    { id: 'inner-core', title: 'The inner core', say: 'At the centre is the inner core, a ball of iron and nickel. It is the hottest part, but the huge pressure keeps it solid.' },
    { id: 'centre', title: 'To the centre', say: 'From the ground to the centre of the Earth is about 6,400 km. The deepest hole ever drilled is about 12 km deep: it is still in the crust.' },
  ],
};
