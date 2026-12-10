import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'seasons',
  title: 'Why we have seasons',
  subject: 'Geography',
  level: 'Class 6',
  blurb: 'The Earth goes round the Sun on a tilted axis. See which half leans to the Sun in June and in December.',
  match: ["revolution of the earth", "revolving around the sun", "earth around the sun", "summer solstice", "winter solstice", "tilted earth", "tilt of the earth", "earths axis", "seasons on the earth", "why we have seasons", "ऋतु परिवर्तन", "पृथ्वी का परिक्रमण"],
  source: { book: 'Curiosity, Class 7 (NCERT)', where: 'Earth, Moon, and the Sun, Fig. 12.9', url: '/diagrams/gecu1-12-009-f1', figureId: 'gecu1-12-009-f1' },
  size: 0.46,
  loopSeconds: 16,
  posterStep: 2,
  steps: [
    { id: 'orbit', title: 'Round the Sun', say: 'The Earth spins like a top, once a day. At the same time it travels round the Sun, once a year.' },
    { id: 'tilt', title: 'A tilted axis', say: 'The axis of the Earth is tilted. It points the same way all year, wherever the Earth is on its path.' },
    { id: 'june', title: 'June', say: 'In June the north leans to the Sun. The north has long days and summer. The south has winter.' },
    { id: 'december', title: 'December', say: 'In December the north leans away from the Sun. Now the north has winter and the south has summer.' },
    { id: 'equal', title: 'March and September', say: 'Halfway between, neither half leans to the Sun. Day and night are equal everywhere.' },
  ],
};
