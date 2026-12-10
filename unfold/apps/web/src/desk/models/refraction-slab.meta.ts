import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'refraction-slab',
  title: 'Refraction through a glass slab',
  subject: 'Physics',
  level: 'Class 10',
  blurb: 'A ray of light crosses a glass slab on a drawing board. It bends towards the normal going in and away from it coming out, and leaves parallel to its first path but shifted sideways.',
  source: { book: 'Science, Class 10 (NCERT)', where: 'Light – Reflection and Refraction, Figure 9.10', url: '/diagrams/jesc1-09-014-f1', figureId: 'jesc1-09-014-f1' },
  match: ['glass slab', 'rectangular glass slab', 'refraction through a glass slab', 'parallel-sided slab', 'lateral shift', 'lateral displacement', 'emergent ray', 'काँच का स्लैब', 'काँच के आयताकार स्लैब', 'पार्श्विक विस्थापन'],
  size: 0.45,
  loopSeconds: 10,
  posterStep: 3,
  controls: [{ id: 'i', label: 'Angle of incidence', min: 0, max: 70, step: 5, init: 45, unit: '°' }],
  steps: [
    { id: 'slab', title: 'Into the glass', say: 'A ray of light meets a glass slab at a slant. It does not go straight on. It bends where it enters the glass, and again where it leaves. This is refraction.' },
    { id: 'towards', title: 'Towards the normal', say: 'The normal is the line at right angles to the surface. Going from air into glass, the ray bends towards the normal: angle r is smaller than angle i.' },
    { id: 'away', title: 'Away again', say: 'Leaving the glass for the air, the ray bends away from the normal, by just as much. The angle of emergence e is equal to the angle of incidence i.' },
    { id: 'shift', title: 'Parallel, but shifted', say: 'So the ray that comes out is parallel to the ray that went in. It is only shifted sideways. The dashes show where the ray would have gone without the glass.' },
    { id: 'slower', title: 'Slower in glass', say: 'Light travels slower in glass than in air: watch the beads. That is why the ray bends. For this glass, sin i divided by sin r is always 1.5, its refractive index.' },
    { id: 'try', title: 'Try it', say: 'Change the angle of incidence. A ray along the normal goes straight through and does not bend. The more the ray slants, the more it is shifted sideways.' },
  ],
};
