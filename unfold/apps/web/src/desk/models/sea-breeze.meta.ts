import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'sea-breeze',
  title: 'Sea breeze and land breeze',
  subject: 'Geography',
  level: 'Class 7',
  blurb: 'A strip of coast by day and by night. The land heats and cools faster than the sea, so the air goes round in a loop: a sea breeze by day, a land breeze by night.',
  source: { book: 'Curiosity, Class 7 (NCERT)', where: 'Heat Transfer in Nature, Fig. 7.7(a)', url: '/diagrams/gecu1-07-007-f1', figureId: 'gecu1-07-007-f1' },
  match: ['sea breeze', 'land breeze', 'land and sea breeze', 'land and sea breezes', 'sea breeze and land breeze', 'sea and land breezes', 'समुद्र समीर', 'समुद्री समीर', 'थल समीर', 'स्थल समीर'],
  size: 0.45,
  loopSeconds: 16,
  posterStep: 2,
  steps: [
    { id: 'day', title: 'The Sun heats both', say: 'The Sun shines on the land and on the sea. Watch the two thermometers: the land heats up much faster than the water.' },
    { id: 'rise', title: 'Warm air rises', say: 'The hot land warms the air above it. Warm air is lighter, so it rises. Over the cooler sea the air is heavier and sinks.' },
    { id: 'sea-breeze', title: 'Sea breeze', say: 'Cool air from the sea flows in to take the place of the air that rose. This wind from the sea to the land is the sea breeze.' },
    { id: 'night', title: 'At night', say: 'After sunset the land loses its heat quickly, but the water cools slowly. Now the sea is warmer than the land.' },
    { id: 'land-breeze', title: 'Land breeze', say: 'Now the air rises over the warmer sea, and cool air flows out from the land to the sea: the land breeze. The real loop of air is far bigger than drawn.' },
  ],
};
