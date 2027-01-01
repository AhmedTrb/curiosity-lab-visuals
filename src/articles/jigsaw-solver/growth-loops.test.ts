import { describe, expect, test } from 'vitest';
import { closingOf, loopsOf, readingOrder } from './growth-loops';
import { placed } from './moves';
import { FACTS } from './facts';
import { hasPuzzle, loadPuzzle } from './puzzle-data';

describe.skipIf(!hasPuzzle('small') || !hasPuzzle('large'))('loops in the finished puzzles (needs the files in puzzles/)', () => {
  test('there is one around every point where four pieces meet', async () => {
    const [small, large] = [await loadPuzzle('small'), await loadPuzzle('large')];
    expect(loopsOf(small)).toHaveLength(FACTS.trueLoops);
    expect(loopsOf(small)).toHaveLength(small.measured.trueLoops);
    expect(loopsOf(large)).toHaveLength(large.measured.trueLoops);
  });

  test('the first loop closes with the third merge, and the last one with the last merge', async () => {
    const small = await loadPuzzle('small');
    const closings = loopsOf(small).map(({ closedAt }) => closedAt);
    expect(closings[0]).toBe(2);
    expect(closings.at(-1)).toBe(FACTS.smallMerges - 1);
    expect(closings).toEqual([...closings].sort((a, b) => a - b));
  });

  test.each(['small', 'large'] as const)('every piece of the %s puzzle ends up in a loop', async (name) => {
    const puzzle = await (name === 'small' ? loadPuzzle('small') : loadPuzzle('large'));
    expect(closingOf(puzzle).size).toBe(puzzle.pieces.length);
  });

  test('reads the pieces row by row, from the top left', async () => {
    const small = await loadPuzzle('small');
    const order = readingOrder(small);
    expect([...order].sort((a, b) => a - b)).toEqual(small.pieces.map((_, piece) => piece));
    // The numbers are in the picture only, so these two corners were read by eye: 1 is at the top left, 24 at the bottom right.
    const turned = placed([0, 0], [0, 0], small.upright, 1);
    const at = (piece: number) => {
      const { x, y } = small.pieces[piece]!.place;
      return turned.a * x - turned.b * y + (turned.b * x + turned.a * y);
    };
    expect(at(order[0]!)).toBeLessThan(at(order.at(-1)!));
  });
});
