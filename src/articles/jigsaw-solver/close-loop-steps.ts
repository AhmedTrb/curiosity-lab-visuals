import type { Step } from '../../lib/step-scene';
import { FACTS } from './facts';

export const STEPS: readonly Step[] = [
  {
    sentence: `But make the outlines a little rough, like a worse photo, and ${FACTS.wobbledWrongSides} of ${FACTS.smallSides} sides choose wrong. Here the look-alike wins.`,
    seconds: 5.5,
  },
  { sentence: 'So don’t believe it yet. Go around the corner, and add the best partner each time.', seconds: 7 },
  { sentence: 'The fourth piece has to fit the first one too. It doesn’t, so something in this ring is wrong.', seconds: 4 },
  {
    sentence: 'With the real partner, on the clean scan, all four sides fit and you are back where you started. That is a loop.',
    seconds: 7,
  },
];

/** Said when the reader swaps the first piece. Both rings have the wobble, so only that piece makes the difference. */
export const CHOSEN = {
  lookAlike: 'With the wobble, the look-alike has the smaller gap. But its ring ends with a blank against a blank.',
  partner: 'The real partner has the bigger gap. But its ring closes, even with the wobble.',
} as const;
