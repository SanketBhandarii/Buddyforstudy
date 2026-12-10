import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'human-eye',
  title: 'The human eye',
  subject: 'Biology',
  level: 'Class 10',
  blurb: 'An eyeball cut open. Light from an object bends at the cornea and the lens and meets on the retina as a small upside-down image. The lens gets fatter for near things.',
  source: { book: 'Science, Class 10 (NCERT)', where: 'The Human Eye and the Colourful World, Figure 10.1', url: '/diagrams/jesc1-10-001-f1', figureId: 'jesc1-10-001-f1' },
  match: ['human eye', 'structure of the eye', 'structure of human eye', 'power of accommodation', 'ciliary muscles', 'ciliary muscle', 'retina', 'cornea', 'मानव नेत्र', 'समंजन क्षमता'],
  size: 0.48,
  loopSeconds: 8,
  posterStep: 1,
  controls: [{ id: 'far', label: 'Object from the eye', min: 25, max: 200, step: 5, init: 100, unit: 'cm' }],
  steps: [
    { id: 'parts', title: 'Inside the eye', say: 'This eyeball is cut open. Light enters through the clear cornea, passes through the pupil and the lens, and falls on the retina at the back.' },
    { id: 'image', title: 'An upside-down image', say: 'The cornea bends the light most and the lens a little more. The rays meet on the retina in a small upside-down image. The optic nerve signals the brain.' },
    { id: 'focus', title: 'Near and far', say: 'For a near object the ciliary muscles tighten and the lens gets fatter, so it bends light more. For a far object they relax and the lens gets thin.' },
    { id: 'pupil', title: 'The pupil', say: 'The pupil is the opening in the iris. In bright light the iris makes it small. In dim light the iris opens it wide to let in more light.' },
    { id: 'scale', title: 'Not to scale', say: 'A real eyeball is only about 2.3 cm across, and the things we look at are much farther away than drawn here. Move the slider and watch the lens.' },
  ],
};
