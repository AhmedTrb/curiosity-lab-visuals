import type { Step } from '../../lib/step-scene';
import { FACTS } from './facts';

const { gapTimes, partnerGap, smallPairs, smallSides, wrongByLength } = FACTS;
const TIMES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

export const STEPS: readonly Step[] = [
  {
    sentence: `Which blank fits this tab? Comparing lengths, corner to corner, picks the wrong one for ${wrongByLength} of the ${smallSides} sides.`,
    seconds: 5,
  },
  { sentence: 'So use the whole curve. Lay the blank over the tab, then turn and slide it until the gap is as small as it gets.', seconds: 5.5 },
  { sentence: `For the real partner, ${partnerGap} pixels of gap are left, on a side about 200 pixels long.`, seconds: 5 },
  { sentence: `The look-alike was just as long. But its gap is ${TIMES[gapTimes] ?? gapTimes} times bigger.`, seconds: 6 },
  { sentence: `Do this for every pair that could fit, ${smallPairs} of them. On these clean scans, the smallest gap is right every time.`, seconds: 5.5 },
];

/** The blanks that the reader can lay over the tab. */
export type BlankName = 'partner' | 'lookAlike';
export const BLANK_NAMES: Readonly<Record<BlankName, string>> = { partner: 'real partner', lookAlike: 'look-alike' };

export const YOUR_TURN = 'Now you. Drag the blank sideways onto the tab and turn it, until the gap is as small as you can make it.';

export const inPixels = (gap: number) => gap.toFixed(1);

/** After "Best fit". `reached` is the smallest gap that the reader got by hand. */
export function remarkOnBest(blank: BlankName, gap: number, reached: number | undefined): string {
  const best = blank === 'partner'
    ? `Best fit for the real partner: ${inPixels(gap)} pixels of gap.`
    : `Even the best fit leaves the look-alike with ${inPixels(gap)} pixels of gap.`;
  if (reached === undefined) return best;
  return inPixels(reached) === inPixels(gap) ? `${best} And you found it by hand!` : `${best} You got it down to ${inPixels(reached)}.`;
}

export const OTHER_SENTENCES = [YOUR_TURN, remarkOnBest('partner', 0, 99), remarkOnBest('partner', 0, 0), remarkOnBest('lookAlike', 0, 99), remarkOnBest('lookAlike', 0, 0)];
