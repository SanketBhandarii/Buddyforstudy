import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'projectile',
  title: 'The path of a thrown ball',
  subject: 'Physics',
  level: 'Class 11',
  blurb: 'A launcher throws a ball over the desk. Two arrows on the ball show its sideways velocity, which stays the same, and its up-and-down velocity, which changes.',
  match: ["projectile", "projectile motion", "प्रक्षेप्य"],
  source: { book: 'Physics Part I, Class 11 (NCERT)', where: 'Fig. 3.17', url: '/diagrams/keph1-03-013-f2', figureId: 'keph1-03-013-f2' },
  size: 0.44,
  loopSeconds: 4.4,
  controls: [{ id: 'angle', label: 'Launch angle', min: 15, max: 75, step: 1, init: 60, unit: '°' }],
  steps: [
    { id: 'path', title: 'The path', say: 'The launcher throws the ball at an angle. Gravity pulls it down all the way, so its path is a curve: a parabola. Here it is in slow motion.' },
    { id: 'across', title: 'Sideways: steady', say: 'No force acts sideways, so the horizontal velocity never changes. Each fifth of a second the ball moves the same distance across.' },
    { id: 'updown', title: 'Up and down: changing', say: 'Gravity changes the vertical velocity at a steady rate. It shrinks on the way up, is zero at the top, then grows downward.' },
    { id: 'top', title: 'The highest point', say: 'At the top the ball does not rise or fall for an instant. It still moves sideways, so it does not stop.' },
    { id: 'range', title: 'The best angle', say: 'Change the angle. At the same speed, 45° sends the ball farthest. 30° and 60° land at the same place.' },
  ],
};
