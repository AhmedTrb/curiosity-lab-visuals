import type { Step } from '../../lib/step-scene';
import { aboutSeconds, FACTS } from './facts';
import type { Seconds } from './types';

/** How many times faster than in reality the clock runs. */
export const RACE_SPEEDS = { fast: 5, real: 1 } as const;
export type RaceSpeed = keyof typeof RACE_SPEEDS;

/** Seconds that the pieces take to slide together, at any speed. The computer doesn't slide them at all. */
export const SNAP_SECONDS = 0.8;

export const totalOf = ({ outlines, trim, matching, assembly, positions }: Seconds) => outlines + trim + matching + assembly + positions;

/** How far the clock runs until the last picture, in its own seconds. */
export const raceLength = (slowest: Seconds, speed: number) => totalOf(slowest) + SNAP_SECONDS * speed;

/** The steps. The clock times are only known once the puzzle has been loaded. `slowest` belongs to the large puzzle. */
export function stepsFor(slowest?: Seconds): readonly Step[] {
  const assembly = slowest ? `about ${aboutSeconds(slowest.assembly)}` : 'almost no time';
  return [
    { sentence: `Does it still work with ${FACTS.largePieces} pieces? Now there are ${FACTS.largePairs.toLocaleString('en')} pairs to measure.`, seconds: 4.5 },
    { sentence: `Same steps, in slow motion: ${FACTS.largeMerges} merges, in the real order.`, seconds: 15 },
    { sentence: 'If each piece only followed its neighbour, tiny errors would add up. So they all shift together until all the joins fit as well as they can.', seconds: 8 },
    {
      sentence: `The real clock, ${RACE_SPEEDS.fast} times faster. Most of it is measuring. Putting the pieces together takes ${assembly}.`,
      seconds: slowest ? raceLength(slowest, RACE_SPEEDS.fast) / RACE_SPEEDS.fast : 10,
    },
  ];
}

/** What the reader is told after choosing a speed. */
export function aboutSpeed(speed: RaceSpeed, slowest: Seconds, isStill: boolean): string {
  const wait = `about ${aboutSeconds(totalOf(slowest) / RACE_SPEEDS[speed])}`;
  const name = speed === 'real' ? 'At real speed' : `${RACE_SPEEDS.fast} times faster`;
  if (isStill) return `${name}, the clock runs for ${wait}. You asked for less motion, so this is its last picture.`;
  return `${name}, you wait ${wait}. Almost to the end, not one piece moves.`;
}
