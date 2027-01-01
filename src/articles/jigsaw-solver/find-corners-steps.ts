import type { Step } from '../../lib/step-scene';
import { FLATTEST_BEND } from './corners';
import { FACTS } from './facts';

const { arm, bends, bestScore, cornerAngle, otherAngle, secondScore, sets } = FACTS;

/** A score with two decimals and a real minus sign. */
export const scoreText = (score: number) => score.toFixed(2).replace('-', '−');

export const STEPS: readonly Step[] = [
  {
    sentence: `Stand on a point of the outline. Look ${arm} points back and ${arm} points ahead. What angle do the two arms make?`,
    seconds: 4,
  },
  { sentence: 'Walk all the way round. On a straight stretch the arms make 180°. At a corner they close to about 90°.', seconds: 8 },
  { sentence: `Keep the sharpest spot of each bend below ${FLATTEST_BEND}°. That leaves ${bends}. But only 4 are corners.`, seconds: 4 },
  {
    sentence: `The angle alone can't decide: a real corner has ${cornerAngle}°, and a spot beside a blank has ${otherAngle}°.`,
    seconds: 4,
  },
  { sentence: `So try every set of four: ${sets} of them. Each gets a score for how much it looks like a piece.`, seconds: 8 },
  {
    sentence: `The winner gets ${scoreText(bestScore)}. The next best gets ${scoreText(secondScore)}. These are the corners.`,
    seconds: 3.5,
  },
];
