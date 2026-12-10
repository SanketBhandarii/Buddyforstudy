// The homepage's samples: the lessons and stories that may be indexed although readers made them. A copy of the lists
// in showcase.ts (which does not export them); keep the two in step until it does.
export const SHOWCASE_LESSONS = new Set([
  '9aee2e9b-606b-4086-bb15-1f872b687149', // Motion and Time
  '26361c93-7794-401c-99a7-9c4c6c9d30c9', // Resistors in Series
  '376abcca-c784-459a-96d6-549b598a7314',
  '82071d9a-f9c4-449a-9ac4-0dc0e98f9db3',
  '582d7438-5ac7-4ed5-a8c6-2d8bd3a60e5b',
  'd9f920c7-a321-43dd-9410-57ae8c618b15',
]);

export const showcaseStories = () => new Set((process.env.SHOWCASE_STORIES || [
  '1c80f669-d6ff-470f-8a9d-8843b57ad02c',
  '1bdf54fc-5f20-4ff2-b24f-d481675c0a60',
  '9c405f17-094a-41cc-96e0-81c4468afc39',
  '2d34f1b6-6f43-4ffc-b6e6-8ac88c836a04',
  'f19b0659-9163-4f1a-b4eb-5bd5331fb03f',
].join(',')).split(',').filter(Boolean));

/** Lessons made for a page of the library are shared by everyone and contain no reader's photo. */
export { LIBRARY_OWNER } from '../library/lessons.js';
