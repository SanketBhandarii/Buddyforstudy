import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'conic-sections',
  title: 'Conic sections',
  subject: 'Mathematics',
  level: 'Class 11',
  blurb: 'A flat sheet cuts two cones that stand tip to tip. Tilt the sheet and the cut changes from a circle to an ellipse, a parabola and a hyperbola.',
  source: { book: 'Mathematics, Class 11 (NCERT)', where: 'Conic Sections, Fig 10.3', url: '/diagrams/kemh1-10-002-f2', figureId: 'kemh1-10-002-f2' },
  match: ['conic sections', 'conic section', 'sections of a cone', 'double napped cone', 'double-napped cone', 'intersecting plane', 'शंकु परिच्छेद'],
  size: 0.3,
  loopSeconds: 16,
  posterStep: 2,
  controls: [{ id: 'tilt', label: 'Tilt of the sheet', min: 0, max: 90, step: 1, init: 30, unit: '°' }],
  steps: [
    { id: 'cut', title: 'Cutting a cone', say: 'Two cones stand tip to tip. A flat sheet cuts them. As the sheet tilts, the edge of the cut changes shape. These curves are the conic sections.' },
    { id: 'circle', title: 'Circle', say: 'Hold the sheet straight across the cone, at a right angle to its axis. The cut is a circle. Move the sheet up or down: it is still a circle.' },
    { id: 'ellipse', title: 'Ellipse', say: 'Tilt the sheet a little. The circle stretches into an ellipse. It is still a closed curve, because the sheet goes right through one cone.' },
    { id: 'parabola', title: 'Parabola', say: 'Tilt until the sheet is parallel to the side of the cone. Now the curve never closes. It is a parabola, open at one end.' },
    { id: 'hyperbola', title: 'Hyperbola', say: 'Tilt more and the sheet cuts both cones. The curve has two separate branches, one on each cone. It is a hyperbola.' },
  ],
};
