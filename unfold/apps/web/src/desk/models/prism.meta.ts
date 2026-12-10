import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'prism',
  title: 'Light through a prism',
  subject: 'Physics',
  level: 'Class 10',
  blurb: 'A narrow beam of white light goes through a glass prism and comes out as a band of seven colours on a screen.',
  match: ["dispersion of white light", "dispersion of light", "glass prism", "spectrum of white light", "vibgyor", "वर्ण विक्षेपण"],
  source: { book: 'Science, Class 10 (NCERT)', where: 'The Human Eye and the Colourful World, Figure 10.5', url: '/diagrams/jesc1-10-007-f1', figureId: 'jesc1-10-007-f1' },
  size: 0.44,
  loopSeconds: 8.75,
  steps: [
    { id: 'arrives', title: 'White light arrives', say: 'A narrow beam of white light falls on a glass prism. Colours come out on the other side and land on the screen.' },
    { id: 'enters', title: 'It bends going in', say: 'Light travels slower in glass than in air. So the beam bends as it enters the prism. This bending is called refraction.' },
    { id: 'spreads', title: 'The colours spread', say: 'The beam bends again as it leaves, and the colours fan out. This splitting of white light into its colours is called dispersion.' },
    { id: 'spectrum', title: 'The spectrum', say: 'The band of colours is a spectrum: violet, indigo, blue, green, yellow, orange and red. Remember it as VIBGYOR.' },
    { id: 'why', title: 'Why it splits', say: 'White light is a mix of colours. In glass each colour bends by a different amount: red the least, violet the most. The spread is drawn larger than real.' },
  ],
};
