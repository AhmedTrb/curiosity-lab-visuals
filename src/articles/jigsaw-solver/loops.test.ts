import { describe, expect, test } from 'vitest';
import { bestOf, nextSide, previousSide, ringFrom } from './loops';
import { hasPuzzle, loadPuzzle } from './puzzle-data';

test('sides are numbered round their piece', () => {
  expect([0, 1, 2, 3].map((side) => nextSide(4 * 5 + side))).toEqual([21, 22, 23, 20]);
  expect([0, 1, 2, 3].map((side) => previousSide(4 * 5 + side))).toEqual([23, 20, 21, 22]);
});

test('a ring that meets a flat side stops there', () => {
  expect(ringFrom(0, { 0: 5 })).toEqual({ joins: [[0, 5]], closes: false });
});

test('two pieces that only choose each other are not a ring of four', () => {
  // 0-4, 5-1, then 2-6, 7-3: it comes back to the start, but with two pieces.
  expect(ringFrom(0, { 0: 4, 5: 1, 2: 6, 7: 3 }).closes).toBe(false);
});

describe.skipIf(!hasPuzzle('small'))('the rings in the article (needs puzzles/small.json)', async () => {
  const small = hasPuzzle('small') ? await loadPuzzle('small') : ({} as never);

  test('on the clean scans, the ring closes', () => {
    expect(ringFrom(81, bestOf(small))).toEqual({ joins: [[81, 65], [66, 78], [79, 71], [68, 80]], closes: true });
  });

  test('on the rough outlines, a blank ends up against a blank', () => {
    const ring = ringFrom(81, small.rough.best);
    expect(ring).toEqual({ joins: [[81, 29], [30, 22], [23, 3], [0, 80]], closes: false });
    const kinds = ring.joins[3]!.map((side) => small.pieces[side >> 2]!.kinds[side % 4]);
    expect(kinds).toEqual(['blank', 'blank']);
  });
});
