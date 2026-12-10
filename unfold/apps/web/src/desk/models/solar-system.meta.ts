import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'solar-system',
  title: 'The Solar System',
  subject: 'Astronomy',
  level: 'Class 6',
  blurb: 'The Sun and its eight planets, each going round at its own speed. See the small rocky planets, the giants, and why a year is longer far from the Sun.',
  source: { book: 'Curiosity, Class 6 (NCERT)', where: 'Beyond Earth, Fig. 12.7', url: '/diagrams/fecu1-12-011-f1', figureId: 'fecu1-12-011-f1' },
  match: ['solar system', 'eight planets', 'planets of the solar system', 'inner planets', 'outer planets', 'asteroid belt', 'सौर मंडल', 'सौरमंडल', 'सौर परिवार'],
  size: 0.5,
  loopSeconds: 36,
  steps: [
    { id: 'family', title: 'Round the Sun', say: 'Eight planets go round the Sun. Each keeps to its own path, called its orbit. A moon goes round a planet, as our Moon goes round the Earth.' },
    { id: 'rocky', title: 'Rocky planets', say: 'The four planets nearest the Sun are small and made of rock: Mercury, Venus, Earth and Mars. Past Mars lies a belt of small rocky asteroids.' },
    { id: 'giants', title: 'Gas giants', say: 'Jupiter, Saturn, Uranus and Neptune are giants made mostly of gas, with no solid ground. All four have rings. The rings of Saturn are the widest.' },
    { id: 'year', title: 'A longer year', say: 'A planet far from the Sun has a longer path and moves more slowly along it. Mercury goes round in 88 days. Neptune takes 165 years.' },
    { id: 'scale', title: 'Not to scale', say: 'This model is not to scale. Beside the real Sun, Jupiter is a bead and the Earth a speck, and the planets lie much farther apart than here.' },
  ],
};
