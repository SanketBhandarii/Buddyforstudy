import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'galvanic-cell',
  title: 'The Daniell cell',
  subject: 'Chemistry',
  level: 'Class 12',
  blurb: 'A zinc rod and a copper rod stand in two beakers joined by a salt bridge. Electrons run through the wire from zinc to copper while the zinc rod gets thinner and the copper rod thicker.',
  source: { book: 'Chemistry Part I, Class 12 (NCERT)', where: 'Electrochemistry, Fig. 2.1', url: '/diagrams/lech1-02-002-f1', figureId: 'lech1-02-002-f1' },
  match: ['daniell cell', 'daniel cell', 'galvanic cell', 'voltaic cell', 'electrochemical cell', 'electrochemical cells', 'salt bridge', 'डेनियल सेल', 'गैल्वेनी सेल', 'लवण सेतु'],
  size: 0.42,
  loopSeconds: 16,
  posterStep: 4,
  steps: [
    { id: 'halves', title: 'Two half cells', say: 'A zinc rod stands in zinc sulphate solution and a copper rod in copper sulphate solution. A wire and a salt bridge join the two beakers.' },
    { id: 'anode', title: 'Oxidation at zinc', say: 'Zinc atoms leave the rod as zinc ions, and each leaves two electrons behind. The zinc rod, the anode, gets thinner (far faster here than in a real cell).' },
    { id: 'cathode', title: 'Reduction at copper', say: 'The electrons run through the wire to the copper rod. There, copper ions take them and settle on the rod as copper. This rod, the cathode, gets thicker.' },
    { id: 'bridge', title: 'The salt bridge', say: 'Ions move through the salt bridge: negative ions to the zinc side, positive ions to the copper side. Both solutions stay neutral and the circuit is complete.' },
    { id: 'volts', title: '1.1 volts', say: 'The voltmeter reads 1.1 volts. Electrons flow from zinc to copper. By convention the current flows the other way, from copper to zinc.' },
  ],
};
