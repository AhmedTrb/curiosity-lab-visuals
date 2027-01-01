import { describe, expect, test } from 'vitest';
import { quickFit } from './best-fit';
import { crossing } from './contour';
import { bends, rankSets } from './corners';
import { aboutSeconds, FACTS } from './facts';
import { bestOf } from './loops';
import { hasPuzzle, loadPuzzle } from './puzzle-data';
import type { LargePuzzle, Point, Puzzle, SideId, SmallPuzzle } from './types';

const isReady = hasPuzzle('small') && hasPuzzle('large');

const rounded = (value: number, decimals = 0) => Number(value.toFixed(decimals));
const sideOf = ({ pieces }: Puzzle, side: SideId) => pieces[side >> 2]!.sides[side % 4]!;
const lengthOf = (side: readonly Point[]) => Math.hypot(side.at(-1)![0] - side[0]![0], side.at(-1)![1] - side[0]![1]);
const joinsOf = ({ merges }: Puzzle) => merges.flatMap(({ joins }) => joins);
const kindCount = ({ pieces }: Puzzle, kind: string) => pieces.flatMap(({ kinds }) => kinds).filter((one) => one === kind).length;
const gapOf = ({ partners }: Puzzle, side: SideId, partner: SideId) => partners[side]!.find((one) => one.side === partner)!.gap;

/** Percent of the corner-to-corner line that the side goes away from it. */
function heightOf(side: readonly Point[]): number {
  const [[x, y], [endX, endY]] = [side[0]!, side.at(-1)!];
  const length = lengthOf(side);
  const heights = side.map(([u, v]) => Math.abs((endX - x) * (v - y) - (endY - y) * (u - x)) / length);
  return (100 * Math.max(...heights)) / length;
}

/** The two neighbours in the patch that the article looks between, one above the other or side by side. */
function neighbours({ theory }: SmallPuzzle): readonly [number, number] {
  const { rows } = theory.patch;
  const pairs = rows.flatMap((row, y) => row.flatMap((value, x) => [[value, row[x + 1]], [value, rows[y + 1]?.[x]]]));
  const pair = pairs.find(([a, b]) => a === FACTS.brighter && b === FACTS.darker);
  return [pair?.[0] ?? NaN, pair?.[1] ?? NaN];
}

const ways = (pieces: number) => Array.from({ length: pieces }, (_, i) => 4 * (i + 1)).reduce((product, value) => product * value, 1);
const anglesOf = ({ theory }: SmallPuzzle) => bends(theory.outline, theory.arm);
const scoreAt = ({ theory }: SmallPuzzle, place: number) => rankSets(theory.outline, theory.arm)[place]!;
const amber = (small: SmallPuzzle, kind: string) => {
  const piece = small.pieces[small.story.tab >> 2]!;
  return piece.sides.filter((_, k) => piece.kinds[k] === kind).map(heightOf);
};

const IN_THE_FILES: Readonly<Record<keyof typeof FACTS, (small: SmallPuzzle, large: LargePuzzle) => number>> = {
  smallPieces: ({ pieces }) => pieces.length,
  smallJoins: (small) => joinsOf(small).length,
  smallMerges: ({ merges }) => merges.length,
  smallPairs: ({ pairsCompared }) => pairsCompared,
  smallSides: (small) => kindCount(small, 'tab') + kindCount(small, 'blank'),
  largePieces: (_, { pieces }) => pieces.length,
  largeJoins: (_, large) => joinsOf(large).length,
  largeMerges: (_, { merges }) => merges.length,
  largePairs: (_, { pairsCompared }) => pairsCompared,
  largeCandidates: (_, large) => kindCount(large, 'tab'),
  smallWays: ({ pieces }) => rounded(ways(pieces.length) / 1e36),
  cutoff: ({ theory }) => rounded(theory.cutoff),
  brighter: (small) => neighbours(small)[0],
  darker: (small) => neighbours(small)[1],
  crossing: (small) => rounded(crossing(...neighbours(small), small.theory.cutoff), 2),
  outlinePoints: ({ theory }) => theory.outline.length,
  arm: ({ theory }) => theory.arm,
  bends: (small) => anglesOf(small).length,
  cornerAngle: (small) => rounded(Math.max(...anglesOf(small).filter(({ index }) => scoreAt(small, 0).set.includes(index)).map(({ angle }) => angle))),
  otherAngle: (small) => rounded(Math.min(...anglesOf(small).filter(({ index }) => !scoreAt(small, 0).set.includes(index)).map(({ angle }) => angle))),
  sets: ({ theory }) => rankSets(theory.outline, theory.arm).length,
  bestScore: (small) => rounded(scoreAt(small, 0).score, 2),
  secondScore: (small) => rounded(scoreAt(small, 1).score, 2),
  tabHeight: (small) => rounded(amber(small, 'tab')[0]!),
  blankHeight: (small) => rounded(Math.max(...amber(small, 'blank'))),
  trim: ({ measured }) => -measured.trim,
  wrongByLength: ({ measured }) => measured.wrongByLength,
  tabLength: ({ story }) => rounded(lengthOf(story.fine[story.tab]!)),
  partnerLength: ({ story }) => rounded(lengthOf(story.fine[story.partner]!)),
  lookAlikeLength: ({ story }) => rounded(lengthOf(story.fine[story.lookAlike]!)),
  partnerOverlay: ({ story }) => rounded(quickFit(story.fine[story.tab]!, story.fine[story.partner]!).rms, 2),
  lookAlikeOverlay: ({ story }) => rounded(quickFit(story.fine[story.tab]!, story.fine[story.lookAlike]!).rms, 2),
  partnerGap: (small) => rounded(gapOf(small, small.story.tab, small.story.partner), 1),
  lookAlikeGap: (small) => rounded(gapOf(small, small.story.tab, small.story.lookAlike), 1),
  gapTimes: (small) => rounded(gapOf(small, small.story.tab, small.story.lookAlike) / gapOf(small, small.story.tab, small.story.partner)),
  wrongByFit: ({ measured }, large) => measured.wrongByFit + large.measured.wrongByFit,
  wobble: ({ rough }) => rough.wobble,
  wobbledWrongSides: ({ rough }) => rough.wrongSides,
  wobbledJoins: ({ measured }) => measured.wobbled.right,
  wobbledWrongJoins: ({ measured }) => measured.wobbled.wrong,
  largeWobbledWrongJoins: (_, { measured }) => measured.wobbled.wrong,
  loops: ({ measured }) => measured.loops,
  trueLoops: ({ measured }) => measured.trueLoops,
  chainedMiss: (_, { misses }) => rounded(misses.chained),
  togetherMiss: (_, { misses }) => rounded(misses.together),
  turnBest: (_, { partners, rounds }) => rounded(partners[rounds[0]!]![0]!.gap, 1),
  turnSecond: (_, { partners, rounds }) => rounded(partners[rounds[0]!]![1]!.gap, 1),
};

describe.skipIf(!isReady)('the numbers in the sentences (needs small.json and large.json in puzzles/)', async () => {
  const puzzles = isReady ? ([await loadPuzzle('small'), await loadPuzzle('large')] as const) : undefined;

  test.each(Object.entries(FACTS))('%s is %d', (name, value) => {
    expect(IN_THE_FILES[name as keyof typeof FACTS](...puzzles!)).toBe(value);
  });

  test('the smallest gap is right for every side, in both puzzles', () => {
    for (const puzzle of puzzles!) {
      const best = bestOf(puzzle);
      const joins = joinsOf(puzzle);
      for (const [a, b] of joins) expect([best[a], best[b]]).toEqual([b, a]);
      expect(Object.keys(best)).toHaveLength(2 * joins.length);
    }
  });

  test('the look-alike plays all its parts: closest in length, second in the careful fit, and the winner with the wobble', () => {
    const [small] = puzzles!;
    const { lookAlike, partner, tab } = small.story;
    const blanks = small.pieces.flatMap(({ kinds }, piece) => kinds.flatMap((kind, k) => (kind === 'blank' && piece !== tab >> 2 ? [4 * piece + k] : [])));
    const off = (side: SideId) => Math.abs(lengthOf(sideOf(small, side)) - lengthOf(sideOf(small, tab)));
    expect(blanks.sort((a, b) => off(a) - off(b))[0]).toBe(lookAlike);
    expect(small.partners[tab]!.slice(0, 2).map(({ side }) => side)).toEqual([partner, lookAlike]);
    expect(small.rough.best[tab]).toBe(lookAlike);
  });
});

test.each([
  [0.01, 'a hundredth of a second'],
  [0.13, 'a tenth of a second'],
  [0.23, 'a quarter of a second'],
  [0.5, 'half a second'],
  [15.6, '16 seconds'],
])('%d seconds is about %s', (seconds, words) => {
  expect(aboutSeconds(seconds)).toBe(words);
});
