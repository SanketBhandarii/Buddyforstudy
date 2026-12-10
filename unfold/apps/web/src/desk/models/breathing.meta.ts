import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'breathing',
  title: 'How we breathe',
  subject: 'Biology',
  level: 'Class 7',
  blurb: 'A see-through chest with two lungs, the ribs and the diaphragm. Watch the ribs lift and the diaphragm flatten as air flows in, and the reverse as it flows out.',
  match: ["mechanism of breathing", "mechanisms of breathing", "breathing model", "inhalation and exhalation", "inhalation", "exhalation", "inspiration and expiration", "diaphragm moves", "अंतःश्वसन", "उच्छ्वसन"],
  source: { book: 'Curiosity (NCERT Science, Class 7)', where: 'Life Processes in Animals, Fig. 9.10', url: '/diagrams/gecu1-09-010-f2', figureId: 'gecu1-09-010-f2' },
  size: 0.36,
  loopSeconds: 6,
  steps: [
    { id: 'parts', title: 'Inside the chest', say: 'Two lungs hang inside the chest, in a cage of ribs. Under them lies the diaphragm, a dome of muscle. This is a simple model, not the real shapes.' },
    { id: 'in', title: 'Breathing in', say: 'When you breathe in, the ribs move up and outwards and the diaphragm flattens and moves down. The chest gets bigger and air is drawn into the lungs.' },
    { id: 'out', title: 'Breathing out', say: 'When you breathe out, the ribs move down and inwards and the diaphragm rises into a dome again. The chest gets smaller and air is forced out.' },
    { id: 'why', title: 'Why air moves', say: 'A bigger chest gives the air in the lungs more room, so its pressure falls and outside air pushes in. A smaller chest presses the air and it flows out.' },
  ],
};
