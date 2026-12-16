// Other books' pages for the homepage's later parts (any book, the library): real library pages with their stored
// lessons. Kept apart from lesson.ts so the first screen's code does not carry them.
import type { LessonPage } from './lesson';
import { apiUrl } from '../../lib/net';

/** Other books' pages, for "any book" and the library. On a phone each one plays a short recording of its lesson
 *  (scripts/home-clips records the real renderer on a computer and makes the small mp4). Each lesson was made ahead of time for the library; the
 *  figure boxes are the lessons' own (record.quick.figures). Chosen because their first seconds move clearly. */
const clip = (name: string) => ({ src: `/home/clips/${name}.mp4` });

export const PAGES: Record<'physics' | 'timezones' | 'eclipse' | 'parabola', LessonPage> = {
  physics: {
    lesson: '5136aac3-6822-4eae-9cf9-5bf970541dc9', pageId: 'openstax-physics-05-028',
    image: apiUrl('/api/files/5136aac3-6822-4eae-9cf9-5bf970541dc9/page.jpg'), w: 1000, h: 1294,
    figure: [235, 97, 775, 433], tag: 'Physics, an open college book, page 178', short: 'Physics, page 178',
    about: 'Projectiles: a ball flies along its curve, and its height, time and range are counted as it goes.',
    clip: clip('physics'),
  },
  timezones: {
    lesson: 'a3e22b0d-815a-4112-bbff-44a4fb266400', pageId: 'fees1-01-020',
    image: apiUrl('/api/files/a3e22b0d-815a-4112-bbff-44a4fb266400/page.jpg'), w: 1000, h: 1319,
    figure: [138, 508, 862, 1082], tag: 'Social science, class 6, page 20', short: 'Social science, class 6',
    about: 'Time zones: the sun moves across the map of longitudes, and the clock changes one hour for every 15 degrees.',
    clip: clip('timezones'),
  },
  eclipse: {
    lesson: '954284b0-52a2-425d-9e0d-453b4a51b2a1', pageId: 'gecu1-12-013',
    image: apiUrl('/api/files/954284b0-52a2-425d-9e0d-453b4a51b2a1/page.jpg'), w: 1000, h: 1322,
    figure: [114, 139, 735, 427], tag: 'Science, class 7, page 181', short: 'Science, class 7',
    about: "A solar eclipse: the Moon moves between the Sun and the Earth, and its shadow travels across the Earth.",
    clip: clip('eclipse'),
  },
  parabola: {
    lesson: 'e54b9d55-4668-4591-8bb9-223c7ede4657', pageId: 'jemh1-02-004',
    image: apiUrl('/api/files/e54b9d55-4668-4591-8bb9-223c7ede4657/page.jpg'), w: 1000, h: 1462,
    figure: [412, 399, 903, 1104], tag: 'Mathematics, class 10, page 13', short: 'Mathematics, page 13',
    about: 'A parabola: each pair from the table becomes a point, and a dot runs along the curve to where it crosses the x-axis.',
    clip: clip('parabola'),
  },
};
