import { describe, expect, test } from 'vitest';
import { blocksAfter, joinedAt, pileAround, posesAt } from './growth';
import { apply, between } from './moves';
import { middleOf, ringOf } from './piece-drawing';
import { hasPuzzle, loadPuzzle } from './puzzle-data';
import type { Merge } from './types';

const MERGES: readonly Merge[] = [
  { moving: [1], onto: [0], joins: [[4, 2]] },
  { moving: [3], onto: [2], joins: [[12, 10]] },
  { moving: [2, 3], onto: [0, 1], joins: [[8, 6]] },
];
/** The answer key of the scans. It is kept next to them, outside this project. */
const [loadAnswers] = Object.values(import.meta.glob<{ default: Record<string, { joins: [number, number][] }> }>('../../../../jigsaw-puzzle-solver/datasets/ground_truth.json'));
const NAMES = { small: 'angry-birds-24', large: 'horses-104-back' } as const;

test('blocks join in the order of the merges', () => {
  expect(blocksAfter(MERGES, 0)).toEqual([[0], [1], [2], [3]]);
  expect(blocksAfter(MERGES, 2)).toEqual([[0, 1], [2, 3]]);
  expect(blocksAfter(MERGES, 3)).toEqual([[0, 1, 2, 3]]);
  expect([...joinedAt(MERGES)]).toEqual([[1, 0], [0, 0], [3, 1], [2, 1]]);
});

describe.each(['small', 'large'] as const)('the %s puzzle (needs its file in puzzles/)', (name) => {
  const available = hasPuzzle(name);
  const load = () => (name === 'small' ? loadPuzzle('small') : loadPuzzle('large'));

  test.skipIf(!available)('grows into one block, and no piece is ever lost or doubled', async () => {
    const { merges, pieces } = await load();
    const all = pieces.map((_, piece) => piece);
    for (let count = 0; count <= merges.length; count++) {
      const blocks = blocksAfter(merges, count);
      expect(blocks).toHaveLength(pieces.length - count);
      expect(blocks.flat().sort((a, b) => a - b)).toEqual(all);
    }
    if (name === 'small') expect(blocksAfter(merges, 3)).toContainEqual([16, 17, 19, 20]);
  });

  test.skipIf(!available)('ends with every piece in its place', async () => {
    const { merges, pieces } = await load();
    expect(posesAt(await load(), merges.length)).toEqual(pieces.map(({ place }) => place));
  });

  test.skipIf(!available)('keeps the pieces of a block together, and the block of the main piece still', async () => {
    const puzzle = await load();
    const loose = pileAround(puzzle);
    for (const step of [1, 7, 15, 22]) {
      const poses = posesAt(puzzle, step, { loose, main: 16 });
      for (const block of blocksAfter(puzzle.merges, step)) {
        const shifts = block.map((piece) => [poses[piece]!.x - puzzle.pieces[piece]!.place.x, poses[piece]!.y - puzzle.pieces[piece]!.place.y]);
        if (block.length === 1) expect(poses[block[0]!]).toEqual(loose[block[0]!]);
        else shifts.forEach((shift) => shift.forEach((value, axis) => expect(value).toBeCloseTo(shifts[0]![axis]!)));
        if (block.length > 1 && block.includes(16)) expect(shifts[0]).toEqual([0, 0]);
      }
    }
  });

  test.skipIf(!available)('can stop halfway through a merge', async () => {
    const puzzle = await load();
    const [before, half, after] = [3, 3.5, 4].map((step) => posesAt(puzzle, step));
    puzzle.pieces.forEach((piece, i) => {
      expect(half![i]).toEqual(between(before![i]!, after![i]!, middleOf(ringOf(piece.sides)), 0.5));
    });
  });

  test.skipIf(!available)('the pile lies around the finished puzzle, not on it', async () => {
    const puzzle = await load();
    const middles = (poses: readonly { a: number; b: number; x: number; y: number }[]) => puzzle.pieces.map((piece, i) => apply(poses[i]!, middleOf(ringOf(piece.sides))));
    const finished = middles(puzzle.pieces.map(({ place }) => place));
    const [xs, ys] = [finished.map(([x]) => x), finished.map(([, y]) => y)];
    for (const [x, y] of middles(pileAround(puzzle))) {
      expect(x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys)).toBe(false);
    }
  });

  test.skipIf(!available || !loadAnswers)('has exactly the joins of the answer key', async () => {
    const { merges } = await load();
    const key = (await loadAnswers!()).default[NAMES[name]]!.joins;
    const sorted = (joins: readonly (readonly [number, number])[]) => joins.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`).sort();
    const found = sorted(merges.flatMap(({ joins }) => joins));
    expect(found).toHaveLength(name === 'small' ? 38 : 187);
    expect(found).toEqual(sorted(key));
  });
});
