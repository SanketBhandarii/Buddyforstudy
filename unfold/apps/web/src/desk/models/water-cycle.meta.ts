import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'water-cycle',
  title: 'The water cycle',
  subject: 'Geography',
  level: 'Class 7',
  blurb: 'A small sea, a hill, a river and a cloud. Watch water rise from the sea, gather in the cloud, fall as rain and run back to the sea.',
  match: ["water cycle", "hydrological cycle", "evaporation and condensation", "जल चक्र"],
  source: { book: 'Curiosity, Class 7 (NCERT)', where: 'Heat Transfer in Nature, Fig. 7.9', url: '/diagrams/gecu1-07-010-f1', figureId: 'gecu1-07-010-f1' },
  size: 0.44,
  loopSeconds: 12,
  steps: [
    { id: 'cycle', title: 'Round and round', say: 'Water never stops moving. It goes from the sea to the sky, falls on the land and runs back to the sea. This is the water cycle.' },
    { id: 'evaporation', title: 'Evaporation', say: 'The Sun heats the sea. Some water turns into water vapour, a gas we cannot see, and rises. Plants give out water vapour too.' },
    { id: 'condensation', title: 'Condensation', say: 'High up, the air is cold. The vapour cools and turns back into tiny drops of water. Millions of these drops make a cloud.' },
    { id: 'precipitation', title: 'Precipitation', say: 'The drops in the cloud join and grow heavy. They fall as rain. On cold mountain tops they fall as snow.' },
    { id: 'collection', title: 'Collection', say: 'Rain water runs down the hill in streams and rivers, and some soaks into the ground. It collects in the sea again.' },
  ],
};
