import type { DeskMeta } from '../types';

export const meta: DeskMeta = {
  id: 'volcano',
  title: 'Inside a volcano',
  subject: 'Geography',
  level: 'Class 7',
  blurb: 'A volcano cut open. Watch magma rise from its chamber up the vent, burst out of the crater as lava, ash and gas, and build the cone layer on layer.',
  source: { book: 'Fundamentals of Physical Geography (NCERT, Class 11)', where: 'Interior of the Earth, Figure 3.4', url: '/diagrams/kegy2-03-007-f2', figureId: 'kegy2-03-007-f2' },
  match: ['volcano', 'volcanoes', 'volcanic eruption', 'volcanic landforms', 'composite volcano', 'shield volcano', 'cinder cone', 'magma chamber', 'magma and lava', 'ज्वालामुखी'],
  size: 0.43,
  loopSeconds: 12,
  steps: [
    { id: 'whole', title: 'Inside a volcano', say: 'A volcano is an opening in the crust of the Earth. Hot molten rock from deep below comes out through it. Here one is cut open.' },
    { id: 'chamber', title: 'Magma chamber', say: 'Deep under the volcano the rock is so hot that it melts. The molten rock is called magma. It collects in a magma chamber.' },
    { id: 'vent', title: 'The vent', say: 'Magma is lighter than the solid rock round it, and the gas in it pushes too. It rises through a pipe called the vent.' },
    { id: 'eruption', title: 'Eruption', say: 'Magma bursts out of the crater at the top. Now it is called lava. It runs down the sides, and ash and gas shoot into the sky.' },
    { id: 'layers', title: 'Layer on layer', say: 'Each eruption leaves a layer of lava and ash, which cools and hardens. Layer on layer, over thousands of years, they build the cone.' },
  ],
};
