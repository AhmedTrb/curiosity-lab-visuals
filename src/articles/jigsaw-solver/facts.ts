/**
 * Every number that the sentences use, for the scans in `puzzles/`. The tests compare them with those files,
 * so after a new export they name each number that has changed. Seconds aren't here, because they differ from
 * run to run: read them from `puzzle.seconds`, and put them into words with `aboutSeconds`.
 */
export const FACTS = {
  smallPieces: 24,
  smallJoins: 38,
  smallMerges: 23,
  smallPairs: 658,
  /** Sides that aren't flat. */
  smallSides: 76,
  largePieces: 104,
  largeJoins: 187,
  largeMerges: 103,
  largePairs: 19349,
  /** What a side of the large puzzle chooses from. */
  largeCandidates: 187,
  /** In trillions of trillions of trillions: 24 places, and 4 ways to turn each piece. */
  smallWays: 175,

  cutoff: 78,
  /** Brightness of two neighbours at the edge, and how far between them the line passes. */
  brighter: 112,
  darker: 49,
  crossing: 0.53,
  outlinePoints: 2228,
  arm: 40,
  bends: 10,
  /** Degrees: the corner and the other bend that the article compares. */
  cornerAngle: 107,
  otherAngle: 100,
  sets: 210,
  bestScore: 0.46,
  secondScore: -0.14,

  /** Percent of its length that a side goes outwards, inwards, or hardly at all. */
  tabHeight: 35,
  blankHeight: 22,
  /** Pixels taken off every outline. */
  trim: 0.5,

  wrongByLength: 68,
  /** Pixels, from corner to corner. */
  tabLength: 196,
  partnerLength: 195,
  lookAlikeLength: 196,
  partnerOverlay: 0.68,
  lookAlikeOverlay: 2.24,
  partnerGap: 0.3,
  lookAlikeGap: 1.5,
  /** How many times bigger the gap of the look-alike is. */
  gapTimes: 5,
  wrongByFit: 0,

  /** Pixels of wobble. What it does to the small puzzle, and to the large one. */
  wobble: 1.5,
  wobbledWrongSides: 8,
  wobbledJoins: 25,
  wobbledWrongJoins: 0,
  largeWobbledWrongJoins: 4,
  loops: 52,
  trueLoops: 15,

  /** Pixels between the two worst corners that should meet, when pieces are chained and when all are placed together. */
  chainedMiss: 19,
  togetherMiss: 6,

  /** The first side of "Your turn": its best gap and the next one. */
  turnBest: 0.3,
  turnSecond: 0.8,
} as const;

const PARTS: readonly (readonly [number, string])[] = [
  [0.0075, 'a few thousandths of a second'],
  [0.015, 'a hundredth of a second'],
  [0.075, 'a few hundredths of a second'],
  [0.15, 'a tenth of a second'],
  [0.225, 'a fifth of a second'],
  [0.29, 'a quarter of a second'],
  [0.42, 'a third of a second'],
  [0.75, 'half a second'],
  [1.5, 'a second'],
];

/** Seconds in words, to go after "about": "a tenth of a second", "16 seconds". */
export function aboutSeconds(seconds: number): string {
  return PARTS.find(([below]) => seconds < below)?.[1] ?? `${Math.round(seconds)} seconds`;
}
