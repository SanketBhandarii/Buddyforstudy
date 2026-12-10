import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'ionic-bond',
  title: 'An ionic bond',
  subject: 'Chemistry',
  level: 'Class 10',
  blurb: 'A sodium atom gives its one outer electron to a chlorine atom. The two atoms become ions with opposite charges and pull together.',
  source: { book: 'Science, Class 10 (NCERT)', where: 'Metals and Non-metals, Figure 3.5', url: '/diagrams/jesc1-03-011-f2', figureId: 'jesc1-03-011-f2' },
  match: ['formation of sodium chloride', 'formation of magnesium chloride', 'ionic bond', 'ionic bonding', 'electrovalent bond', 'transfer of electron', 'transfer of electrons', 'electron transfer', 'आयनिक आबंध', 'आयनिक बंध'],
  size: 0.4,
  loopSeconds: 16,
  posterStep: 1,
  steps: [
    { id: 'outer', title: 'Outer electrons', say: 'A sodium atom has 1 electron in its outer shell. A chlorine atom has 7. With 8 in the outer shell an atom is stable.' },
    { id: 'transfer', title: 'The transfer', say: 'Sodium gives its one outer electron to chlorine. Follow the electron with the yellow ring as it jumps across.' },
    { id: 'ions', title: 'Two ions', say: 'Sodium now has 11 protons but 10 electrons: it is a positive ion, Na⁺, and smaller. Chlorine has one electron extra: it is a negative ion, Cl⁻.' },
    { id: 'attract', title: 'The attraction', say: 'Opposite charges attract. The two ions pull each other close and hold together. This strong pull is an ionic bond.' },
    { id: 'octet', title: 'Full outer shells', say: 'Each ion now has 8 electrons in its outer shell: sodium is 2, 8 and chloride is 2, 8, 8. Together they make sodium chloride, NaCl.' },
  ],
};
