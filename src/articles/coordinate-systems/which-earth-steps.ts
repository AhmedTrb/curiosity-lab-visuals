import type { Step } from './types';

export const STEPS: readonly Step[] = [
  { sentence: 'You get these numbers in a message, and drop a pin.', seconds: 2.5 },
  { sentence: 'But in 1927, map makers had placed their model of the Earth a little differently from the one GPS uses.', seconds: 5.5 },
  { sentence: 'Same numbers, different model: the pin lands 248 m away.', seconds: 5 },
  { sentence: 'So numbers need a label that says how to read them. EPSG:4326 is one of those labels.', seconds: 5 },
];

/** What the reader is told after choosing a label. */
export const ANSWERS = {
  today: 'Labelled EPSG:4326, the numbers belong to WGS 84. The pin is where the sender meant it to be.',
  old: 'Labelled EPSG:4194, the same numbers belong to the 1927 model. The pin is 248 m away, in the water.',
} as const;

export type Reading = keyof typeof ANSWERS;
