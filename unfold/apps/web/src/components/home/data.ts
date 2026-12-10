// Engineering showcase metadata defaults until live server counts arrive from /api/showcase and /api/books.

export type StoryItem = { id: string; title: string; book?: string; poster?: string; score?: number };
export type Showcase = { stories: StoryItem[]; lessons?: number };

export const FALLBACK: Showcase = {
  stories: [
    { id: 'peterson-davie-networks', title: 'TCP Three-Way Handshake & Congestion Control', book: 'Computer Networks' },
    { id: 'hailperin-operating-systems', title: 'Virtual Memory & Process Scheduling', book: 'Operating Systems' },
    { id: 'openstax-mechanics-thermo', title: 'Rotational Kinetic Energy & Moment of Inertia', book: 'Engineering Mechanics' },
    { id: 'johnson-ee-fundamentals', title: 'RLC Phasor Analysis & Impedance', book: 'Electrical Engineering' },
  ],
};

export const LESSONS_READY_FALLBACK = 12;

export const MODEL_COUNT = Object.keys(import.meta.glob(['../../desk/models/*.ts', '!../../desk/models/*.meta.ts'])).length;
