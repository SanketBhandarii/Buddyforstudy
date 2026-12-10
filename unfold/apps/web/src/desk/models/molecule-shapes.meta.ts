import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'molecule-shapes',
  title: 'Shapes of molecules',
  subject: 'Chemistry',
  level: 'Class 11',
  blurb: 'Electron pairs push each other apart and give a molecule its shape. Turn methane, ammonia, water and carbon dioxide and compare their bond angles.',
  source: { book: 'Chemistry Part I, Class 11 (NCERT)', where: 'Chemical Bonding and Molecular Structure, Fig. 4.6', url: '/diagrams/kech1-04-014-f1', figureId: 'kech1-04-014-f1' },
  match: ['vsepr', 'vsepr theory', 'shapes of molecules', 'molecular geometry', 'molecular shape', 'electron pair repulsion', 'pyramidal geometry', 'bent geometry', 'bond angle distortion', 'अणुओं की आकृति'],
  size: 0.34,
  loopSeconds: 16,
  posterStep: 2,
  controls: [{ id: 'mol', label: 'Molecule', min: 1, max: 4, step: 1, init: 1 }],
  steps: [
    { id: 'push', title: 'Pairs push apart', say: 'The yellow dots are pairs of electrons. Every pair has a negative charge, so the pairs push each other as far apart as they can.' },
    { id: 'tetra', title: 'A tetrahedron', say: 'Methane has four pairs, one in each bond. They are farthest apart at the corners of a tetrahedron. Every angle is 109.5°.' },
    { id: 'lone', title: 'A lone pair', say: 'Ammonia has four pairs too, but one joins no atom: a lone pair. It pushes harder than a bond, so the bonds close to 107°. The shape is a pyramid.' },
    { id: 'bent', title: 'Water is bent', say: 'Water has two lone pairs. They squeeze its two bonds to 104.5°. That is why a water molecule is bent and not straight.' },
    { id: 'line', title: 'A straight line', say: 'In carbon dioxide the carbon atom has no lone pair. Its two double bonds get farthest apart on opposite sides: 180°. The molecule is linear.' },
  ],
};
