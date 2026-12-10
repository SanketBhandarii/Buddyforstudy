import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'neuron',
  title: 'How a nerve cell carries a message',
  subject: 'Biology',
  level: 'Class 10',
  blurb: 'A nerve cell lies over your desk. A glowing impulse runs from its dendrites along the axon, crosses the gap to the next cell as a puff of chemicals, and starts again there.',
  match: ["neuron", "structure of neuron", "structure of a neuron", "nerve cell", "synapse", "neuromuscular junction", "nerve impulse", "तंत्रिका कोशिका", "तंत्रिका आवेग"],
  source: { book: 'Science, Class 10 (NCERT)', where: 'Control and Coordination, Figure 6.1', url: '/diagrams/jesc1-06-002-f1', figureId: 'jesc1-06-002-f1' },
  size: 0.5,
  loopSeconds: 6,
  steps: [
    { id: 'parts', title: 'A nerve cell', say: 'This nerve cell (neuron) is drawn far larger than life. It has dendrites, a cell body with a nucleus, one long axon in a fatty myelin sheath, and nerve endings.' },
    { id: 'oneway', title: 'One way only', say: 'A message enters at the dendrites as an electrical impulse. It passes through the cell body and runs along the axon to the nerve endings, never the other way.' },
    { id: 'synapse', title: 'The synapse', say: 'The nerve endings do not touch the next cell. At this gap, the synapse, the impulse sets off the release of chemicals. They cross the gap and start a new impulse.' },
    { id: 'muscle', title: 'To a muscle', say: 'Here the next cell is a muscle fibre. When the chemicals reach it, the muscle fibre shortens. This is how a nerve makes a part of the body move.' },
  ],
};
