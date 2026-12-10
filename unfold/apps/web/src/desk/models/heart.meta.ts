import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'heart',
  title: 'Double circulation',
  subject: 'Biology',
  level: 'Class 10',
  blurb: 'A beating heart with four chambers, the lungs above it and the body below. Follow the blood round its two loops.',
  match: ["double circulation", "human heart", "structure of the heart", "chambers of the heart", "pulmonary", "दोहरा परिसंचरण", "मानव हृदय"],
  source: { book: 'Science, Class 10 (NCERT)', where: 'Life Processes, Figure 5.11', url: '/diagrams/jesc1-05-014-f2', figureId: 'jesc1-05-014-f2' },
  size: 0.46,
  loopSeconds: 12,
  steps: [
    { id: 'loops', title: 'Two loops', say: 'The heart pumps blood round two loops: one to the lungs and one to the rest of the body. This is a plan of the flow, not the real shape.' },
    { id: 'right', title: 'The right side', say: 'Oxygen-poor blood from the body fills the right atrium. The right ventricle then pumps it to the lungs. Seen from the front, the right side is on our left.' },
    { id: 'lungs', title: 'In the lungs', say: 'In the lungs the blood gives up carbon dioxide and takes in oxygen. It changes from oxygen-poor (blue here) to oxygen-rich (red).' },
    { id: 'left', title: 'The left side', say: 'Oxygen-rich blood from the lungs fills the left atrium. The strong left ventricle pumps it through the aorta to the whole body.' },
    { id: 'double', title: 'Double circulation', say: 'Follow the yellow drop. In one full round it goes through the heart twice. That is why this is called double circulation.' },
  ],
};
