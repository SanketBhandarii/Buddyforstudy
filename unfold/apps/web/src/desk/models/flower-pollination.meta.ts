import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'flower-pollination',
  title: 'How a flower is pollinated',
  subject: 'Biology',
  level: 'Class 9',
  blurb: 'A large flower stands on your desk, cut open. A bee brings pollen from a second flower to its stigma, a pollen tube grows down to an ovule, and the ovule becomes a seed.',
  match: ['insect pollination', 'cross-pollination', 'pollen tube', 'germination of pollen on stigma', 'parts of a flower', 'longitudinal section of a flower', 'stamen', 'pistil', 'पराग नलिका', 'पुंकेसर'],
  source: { book: 'Exploration (NCERT Science, Class 9)', where: 'Reproduction: How Life Continues, Fig. 11.10', url: '/diagrams/iesc1-11-007-f1', figureId: 'iesc1-11-007-f1' },
  size: 0.46,
  loopSeconds: 20,
  posterStep: 2,
  steps: [
    { id: 'parts', title: 'Parts of a flower', say: 'This flower is cut open. Each stamen, a filament with an anther, is a male part. The pistil in the middle, with stigma, style and ovary, is the female part.' },
    { id: 'pollen', title: 'Pollen and ovules', say: 'The anthers make pollen grains, which carry the male gametes. The ovary holds ovules, and each ovule has an egg cell, the female gamete.' },
    { id: 'pollination', title: 'Pollination', say: 'A bee picks up sticky pollen in one flower and leaves some on the stigma of another. This transfer of pollen from anther to stigma is pollination.' },
    { id: 'tube', title: 'The pollen tube', say: 'A pollen grain on the stigma grows a pollen tube. The tube grows down through the style into the ovary, until it reaches an ovule.' },
    { id: 'seed', title: 'Fertilisation and seed', say: 'The male gamete moves down the tube and fuses with the egg cell. This is fertilisation. The ovule becomes a seed, and the ovary grows into a fruit.' },
  ],
};
