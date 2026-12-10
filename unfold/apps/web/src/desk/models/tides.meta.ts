import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'tides',
  title: 'High tide and low tide',
  subject: 'Geography',
  level: 'Class 9',
  blurb: 'The water of the Earth bulges towards the Moon and away from it. Watch a place on the coast pass through both bulges in a day, and see the Sun make spring and neap tides.',
  source: { book: 'Understanding Society: India and Beyond, Part II (NCERT, Class 9)', where: 'Oceans and Life, Fig. 1.5', url: '/diagrams/iest2-01-006-f1', figureId: 'iest2-01-006-f1' },
  match: ['tides', 'spring tide', 'neap tide', 'spring tides', 'neap tides', 'tidal bulge', 'tide-generating force', 'high tide and low tide', 'ज्वार-भाटा', 'ज्वार भाटा'],
  size: 0.49,
  loopSeconds: 8,
  posterStep: 0,
  steps: [
    { id: 'bulges', title: 'Two bulges', say: 'The Moon pulls on the water of the Earth. The sea bulges out on the side that faces the Moon, and on the far side too. The bulges are drawn far too big.' },
    { id: 'day', title: 'Twice a day', say: 'The Earth turns once a day under the two bulges. So a place on the coast has two high tides and two low tides each day.' },
    { id: 'spring', title: 'Spring tide', say: 'At new Moon and at full Moon, the Sun, the Earth and the Moon are in one line. The pull of the Sun adds to that of the Moon. High tides are at their highest.' },
    { id: 'neap', title: 'Neap tide', say: 'At half Moon, the Sun and the Moon pull at right angles. The bulges are smaller, so the sea rises and falls less than at other times.' },
    { id: 'month', title: 'Through a month', say: 'The Moon goes round the Earth in about a month. Spring tides come twice in that time, at new and at full Moon, with neap tides in between.' },
  ],
};
