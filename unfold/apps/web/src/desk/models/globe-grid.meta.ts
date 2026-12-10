import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'globe-grid',
  title: 'Latitudes and longitudes',
  subject: 'Geography',
  level: 'Class 6',
  blurb: 'A turning globe with the Equator, the Tropics, the polar circles and the meridians. Light up one family of lines at a time, then find a place by its latitude and its longitude.',
  source: { book: 'Exploring Society: India and Beyond, Class 6 (NCERT)', where: 'Locating Places on the Earth, Fig. 1.3', url: '/diagrams/fees1-01-015-f1', figureId: 'fees1-01-015-f1' },
  match: ['latitude and longitude', 'latitudes and longitudes', 'parallels of latitude', 'parallels of latitudes', 'meridians of longitude', 'meridians of longitudes', 'prime meridian', 'अक्षांश', 'देशांतर', 'देशान्तर'],
  size: 0.42,
  loopSeconds: 16,
  controls: [
    { id: 'lat', label: 'Latitude', min: 0, max: 90, step: 1, init: 29, unit: '°N' },
    { id: 'lon', label: 'Longitude', min: 0, max: 180, step: 1, init: 77, unit: '°E' },
  ],
  steps: [
    { id: 'grid', title: 'A net of lines', say: 'A globe is a small model of the Earth. A net of lines is drawn on it. With these lines we can say exactly where any place is.' },
    { id: 'equator', title: 'The Equator', say: 'The Equator is a circle halfway between the two poles. It divides the Earth into a northern half and a southern half. Its latitude is 0°.' },
    { id: 'parallels', title: 'Parallels of latitude', say: 'Circles parallel to the Equator are parallels of latitude. They grow smaller towards the poles, which are at 90°. Move the latitude slider.' },
    { id: 'meridians', title: 'Meridians of longitude', say: 'Half circles from pole to pole are meridians of longitude. The Prime Meridian, through Greenwich, is 0°. We count east and west from it, up to 180°.' },
    { id: 'place', title: 'Find a place', say: 'A parallel and a meridian cross at one point. Delhi is near 29°N and 77°E. Move the two sliders to find other places.' },
  ],
};
