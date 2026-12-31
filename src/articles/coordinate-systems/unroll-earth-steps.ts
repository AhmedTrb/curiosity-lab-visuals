import type { Step } from './types';

export const STEPS: readonly Step[] = [
  { sentence: 'A screen is flat. To flatten the Earth, every circle round it is pulled as long as the Equator.', seconds: 4.5 },
  { sentence: 'Cut it and unroll it. Greenland is now far too wide.', seconds: 4.5 },
  { sentence: 'Want the right shape? Stretch it upwards just as much. Now it is 16 times too big.', seconds: 4.5 },
  { sentence: 'Good for: web maps. The world is one square that splits into smaller squares each time you zoom.', seconds: 5 },
  { sentence: 'Want the right size? Press it down instead. Now the shape is wrong.', seconds: 5 },
  { sentence: 'Good for: measuring. Count the squares of forest or ice, and you get the true area.', seconds: 6 },
];

/** What the switch protects. */
export type Kept = 'shape' | 'size';

export const KEPT_SENTENCES: Readonly<Record<Kept, string>> = {
  shape: 'Keep the shape, and Greenland is drawn 16 times too big.',
  size: 'Keep the size, and Greenland is squashed.',
};
