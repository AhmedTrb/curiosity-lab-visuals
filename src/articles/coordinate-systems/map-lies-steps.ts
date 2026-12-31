import { MIDDLES } from './facts';
import type { Step } from './types';

export const STEPS: readonly Step[] = [
  { sentence: 'On a normal web map, Greenland is drawn 12 times bigger than Algeria.', seconds: 2.5 },
  { sentence: 'Slide Greenland down to Algeria, without changing its real size, and it shrinks.', seconds: 5.5 },
  { sentence: 'Back on the round Earth, you can see why: they were about the same size all along.', seconds: 6 },
];

/**
 * How far north and south the reader can move Greenland. North ends at home: further up, its outline would
 * go over the pole. The slider moves in whole degrees from the south, so home has to be a whole number of steps away.
 */
export const NORTHMOST = MIDDLES.Greenland.lat;
export const SOUTHMOST = -25.2;

/** From here on, the difference can be seen. */
const VISIBLE = 1.05;

const timesInWords = (times: number): string => (times >= 10 ? String(Math.round(times)) : times.toFixed(1));

/** The words next to Greenland on the map. */
export const labelForSize = (times: number): string => (times < VISIBLE ? 'its real size' : `${timesInWords(times)} × its real size`);

/** What the reader is told about the place where they left Greenland. */
export function describeSize(isOnGlobe: boolean, times: number): string {
  if (isOnGlobe) return 'On the globe, Greenland keeps its size wherever you put it.';
  if (times < VISIBLE) return 'Near the Equator, the map draws Greenland at its real size.';
  return `Here, the map draws Greenland ${timesInWords(times)} times too big.`;
}
