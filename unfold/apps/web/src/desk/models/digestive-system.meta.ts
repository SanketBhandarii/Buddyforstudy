import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'digestive-system',
  title: 'The journey of food',
  subject: 'Biology',
  level: 'Class 7',
  blurb: 'The food canal stands on your desk. A ball of food is squeezed down the food pipe, churned in the stomach, taken into the blood in the small intestine, and the waste leaves at the end.',
  match: ['human digestive system', 'alimentary canal', 'human alimentary canal', 'peristalsis', 'movement of food in the food pipe', 'oesophagus', 'small intestine', 'large intestine', 'मानव पाचन तंत्र', 'आहार नाल'],
  source: { book: 'Curiosity (NCERT Science, Class 7)', where: 'Life Processes in Animals, Fig. 9.1', url: '/diagrams/gecu1-09-002-f1', figureId: 'gecu1-09-002-f1' },
  size: 0.4,
  loopSeconds: 24,
  steps: [
    { id: 'canal', title: 'The food canal', say: 'Food travels through one long tube, from the mouth to the anus. On the way it is broken down and taken into the blood. This model is not to scale.' },
    { id: 'pipe', title: 'Mouth and food pipe', say: 'Teeth crush the food and saliva wets it. Then the walls of the food pipe squeeze in a wave behind the food and push it down to the stomach.' },
    { id: 'stomach', title: 'Stomach', say: 'The walls of the stomach churn the food and mix it with digestive juice and acid. The food becomes a half-liquid mass.' },
    { id: 'small', title: 'Small intestine', say: 'Bile from the liver and juice from the pancreas help to finish digestion here. The digested food passes through the wall into the blood.' },
    { id: 'large', title: 'Large intestine', say: 'The large intestine takes water and some salts from what is left. The waste then leaves the body through the anus.' },
  ],
};
