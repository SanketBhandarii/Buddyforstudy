// Single-weight line icons (24-unit grid, 2.5 px marker stroke). One visual language across the app; no emoji anywhere.
import type { SVGProps } from 'react';

const PATHS: Record<string, string> = {
  back: 'M15 5l-7 7 7 7',
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  replay: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5',
  next: 'M9 5l7 7-7 7',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  stop: 'M7 7h10v10H7z',
  sound: 'M4 10v4h4l5 4V6l-5 4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  soundOff: 'M4 10v4h4l5 4V6l-5 4H4zM17 9l4 6M21 9l-4 6',
  layers: 'M12 4l9 5-9 5-9-5 9-5zM3 14l9 5 9-5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M6 6l12 12M18 6L6 18',
  question: 'M9.5 9a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.1 1-1.1 1.7v.5M12 17h.01',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  upload: 'M12 16V5M7 10l5-5 5 5M5 19h14',
  library: 'M4 5h4v14H4zM10 5h4v14h-4zM16.5 5.5l3.5 1-3 13-3.5-1z',
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M5 7h14M9 7V4h6v3M8 7l1 13h6l1-13',
  knob: 'M4 12h16M8 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  film: 'M4 5h16v14H4zM4 9h16M4 15h16M8 5v14M16 5v14',
  plus: 'M12 5v14M5 12h14',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  chart: 'M5 19V10M12 19V5M19 19v-6M3 19h18',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1.4-3.6 4.2-5.5 7.5-5.5s6.1 1.9 7.5 5.5',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  key: 'M8 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 12h9M17.5 12v3M21 12v2.5',
  code: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5L21 21',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  bookOpen: 'M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13',
  pages: 'M8 4h11v14H8zM5 7v13h11',
  access: 'M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM4 9c5 1.5 11 1.5 16 0M12 10v5M12 15l-3.5 6M12 15l3.5 6',
  eye: 'M2 12c2.5-4.5 6-7 10-7s7.5 2.5 10 7c-2.5 4.5-6 7-10 7s-7.5-2.5-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  contrast: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M12 7l5 2M12 12h8.5M12 17l5-2',
  motion: 'M3 8h10M3 12h14M3 16h8M17 8l4 4-4 4',
  captions: 'M4 6h16v12H4zM8 11h3M8 14h8M14 11h2',
  ear: 'M7 10a5 5 0 1 1 9.5 2.2c-.8 1.5-2.5 2-2.5 4.3a3 3 0 0 1-5.6 1.5M10 10a2 2 0 1 1 3.6 1.2',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  filter: 'M4 5h16l-6 8v6l-4-2v-4z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  bookmark: 'M7 4h10v16l-5-4-5 4z',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
  flag: 'M6 21V4M6 5h11l-2 4 2 4H6',
  star: 'M12 4l2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  zoomIn: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5L21 21M8 11h6M11 8v6',
  zoomOut: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5L21 21M8 11h6',
  school: 'M2 9l10-5 10 5-10 5zM6 11.5V16c1.5 1.5 3.5 2.2 6 2.2s4.5-.7 6-2.2v-4.5M22 9v5',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  shield: 'M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6z',
  send: 'M4 12l16-8-6 16-3-6z',
  ruler: 'M3 15L15 3l6 6L9 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  shapes: 'M12 3l4 7H8zM4 14h7v7H4zM17.5 21a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  graph: 'M4 4v16h16M7 15l4-5 3 3 5-7',
};

/** `name` picks an icon from the set above. A part of the app that needs an icon of its own passes its path as `d`
 *  (same 24-unit grid, stroke only) and keeps that path in its own file, so this set stays small and shared. */
export function Icon({ name = '', d: own, size = 22, ...rest }: { name?: keyof typeof PATHS | string; d?: string; size?: number } & Omit<SVGProps<SVGSVGElement>, 'd'>) {
  const d = own ?? PATHS[name] ?? PATHS.question!;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      <path d={d} />
    </svg>
  );
}
