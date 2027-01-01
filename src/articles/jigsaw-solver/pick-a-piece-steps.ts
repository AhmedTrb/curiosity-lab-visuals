import type { Step } from '../../lib/step-scene';
import { FACTS } from './facts';

export const STEPS: readonly Step[] = [
  { sentence: `Here are ${FACTS.smallPieces} real jigsaw pieces, lying face down. Only their shapes can help you.`, seconds: 2.6 },
  { sentence: `It can't just try everything. There are about ${FACTS.smallWays} trillion trillion trillion ways to lay them out.`, seconds: 6 },
  { sentence: 'So it does what you would do: look at the shapes. Which of these four fits onto the blue tab?', seconds: 3.6 },
];

/** A gap of fewer pixels than this looks right until it is magnified. */
const CLOSE = 2;

/** What is said when the reader has tried a candidate. `gap` is in pixels, in words such as "1.5". */
export function remarkOn(letter: string, gap: string, isRight: boolean): string {
  if (isRight) return `Yes, ${letter} fits. Only ${gap} pixels of gap, on a side about 200 pixels long.`;
  return Number(gap) < CLOSE
    ? `${letter} looks right, but it isn't. Magnified, you can see the gap: about ${gap} pixels on average. Try another one.`
    : `Not ${letter}. The orange is empty space or overlap, about ${gap} pixels on average. Try another one.`;
}

/** The longest remarks, so that the page can keep room for them. */
export const LONGEST_REMARKS = [remarkOn('A', '0.0', true), remarkOn('A', '0.0', false), remarkOn('A', '9.9', false)];
