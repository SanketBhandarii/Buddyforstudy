import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'stomata',
  title: 'How a stoma opens and closes',
  subject: 'Biology',
  level: 'Class 10',
  blurb: 'A piece of the skin of a leaf stands on your desk with one pore made large. Two guard cells swell with water and open it, gases pass through, and the cells shrink and close it.',
  match: ['stomata', 'stoma', 'stomatal pore', 'guard cells', 'guard cell', 'stomatal apparatus', 'opening and closing of stomata', 'रंध्र छिद्र', 'द्वार कोशिका', 'द्वार कोशिकाएँ'],
  source: { book: 'Science, Class 10 (NCERT)', where: 'Life Processes, Figure 5.3', url: '/diagrams/jesc1-05-005-f1', figureId: 'jesc1-05-005-f1' },
  size: 0.44,
  loopSeconds: 10,
  steps: [
    { id: 'guard', title: 'Guard cells', say: 'This is a tiny piece of the skin of a leaf, drawn far larger than life. Two bean-shaped guard cells lie around a small pore, a stoma.' },
    { id: 'open', title: 'The pore opens', say: 'Water flows into the guard cells. They swell and bend apart, and the pore between them opens.' },
    { id: 'closed', title: 'The pore closes', say: 'When the guard cells lose water they shrink and straighten. The gap between them shuts, and the pore is closed.' },
    { id: 'gases', title: 'Gases in and out', say: 'Through the open pore, carbon dioxide enters the leaf for photosynthesis. Oxygen and water vapour pass out into the air.' },
    { id: 'save', title: 'Saving water', say: 'A leaf loses a lot of water through its open pores. The plant closes them when it does not need carbon dioxide, and so it saves water.' },
  ],
};
