import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'earthquake',
  title: 'How an earthquake spreads',
  subject: 'Geography',
  level: 'Class 8',
  blurb: 'A block of the ground cut open. Rock slips along a fault deep down, waves spread out from the focus, and houses near the epicentre shake more than houses far away.',
  source: { book: 'Science, Class 8 (NCERT)', where: 'Some Natural Phenomena, Fig. 12.14', url: '/diagrams/hesc1-12-011-f2', figureId: 'hesc1-12-011-f2' },
  match: ['earthquake', 'earthquakes', 'epicentre', 'epicenter', 'seismic waves', 'seismograph', 'earthquake waves', 'focus and epicentre', 'भूकंप', 'भूकम्प'],
  size: 0.45,
  loopSeconds: 6,
  posterStep: 1,
  steps: [
    { id: 'fault', title: 'The fault slips', say: 'Deep in the crust, two blocks of rock push against each other along a crack called a fault. They stay stuck, then slip all at once. The ground shakes.' },
    { id: 'focus', title: 'Focus and epicentre', say: 'The place deep down where the rock slips is the focus. The point on the surface straight above it is the epicentre.' },
    { id: 'waves', title: 'The waves spread', say: 'The slip sends out seismic waves. They travel through the rock in all directions and spread over the surface like ripples.' },
    { id: 'distance', title: 'Weaker with distance', say: 'The waves grow weaker as they travel. The house near the epicentre shakes hard. The house far away shakes only a little. Nothing here is drawn to scale.' },
    { id: 'seismograph', title: 'A seismograph', say: 'A seismograph records the waves. Its frame and drum shake with the ground, but the heavy bob stays still, so the pen draws the shaking on the turning drum.' },
  ],
};
