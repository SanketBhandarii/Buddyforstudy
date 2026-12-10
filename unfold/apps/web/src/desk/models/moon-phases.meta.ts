import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'moon-phases',
  title: 'Phases of the Moon',
  subject: 'Astronomy',
  level: 'Class 8',
  blurb: 'The Moon goes round the Earth with one half always lit by the Sun. See why we see a crescent, a half Moon and a full Moon.',
  match: ["phases of the moon", "phases of moon", "moon phases", "new moon", "full moon", "crescent moon", "gibbous", "waxing", "waning", "चंद्रमा की कलाएँ", "अमावस्या", "पूर्णिमा"],
  source: { book: 'Curiosity, Class 8 (NCERT)', where: 'Keeping Time with the Skies, Fig. 11.5', url: '/diagrams/hecu1-11-007-f1', figureId: 'hecu1-11-007-f1' },
  size: 0.45,
  loopSeconds: 16,
  steps: [
    { id: 'orbit', title: 'Round the Earth', say: 'The Moon goes round the Earth in about a month. The Sun always lights the half that faces it. Sizes and distances are not to scale.' },
    { id: 'new', title: 'New Moon', say: 'The Moon is between the Earth and the Sun. Its lit half faces away from us, so we see no Moon in the sky.' },
    { id: 'crescent', title: 'Crescent', say: 'The Moon has moved a little way round. From the Earth we now see a thin edge of its lit half: a crescent.' },
    { id: 'half', title: 'Half Moon', say: 'A quarter of the way round, we see half of the lit half. The Moon looks like half a circle.' },
    { id: 'gibbous', title: 'Gibbous', say: 'Now most of the lit half faces the Earth. This shape, more than half but not yet full, is called gibbous.' },
    { id: 'full', title: 'Full Moon', say: 'The Earth is between the Sun and the Moon. The whole lit half faces us. After this, the part we see shrinks again.' },
  ],
};
