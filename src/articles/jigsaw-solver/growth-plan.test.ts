import { describe, expect, test } from 'vitest';
import { growthAt, planGrowth, slotsAround, viewOf } from './growth-plan';
import { apply, combine } from './moves';
import { middleOf, ringOf, SPACE } from './piece-drawing';
import { hasPuzzle, loadPuzzle } from './puzzle-data';

describe('slotsAround', () => {
  const box = { left: 90, top: 80, right: 390, bottom: 280 };

  test.each([1, 7, 24, 60])('finds room for %i pieces beside the box, and never uses a spot twice', (count) => {
    const slots = slotsAround(count, 30, box);
    expect(slots).toHaveLength(count);
    expect(new Set(slots.map(String)).size).toBe(count);
    for (const [x, y] of slots) {
      expect(x > box.left && x < box.right && y > box.top && y < box.bottom).toBe(false);
      expect(x >= 30 && x <= SPACE.width - 30 && y >= 30 && y <= SPACE.height - 30).toBe(true);
    }
  });

  test('fills the whole space when there is no box', () => {
    const slots = slotsAround(104, 20);
    expect(Math.min(...slots.map(([x]) => x))).toBe(20);
    expect(Math.max(...slots.map(([x]) => x))).toBe(SPACE.width - 20);
  });
});

describe.each(['small', 'large'] as const)('growing the %s puzzle (needs its file in puzzles/)', (name) => {
  const available = hasPuzzle(name);
  const plan = async () => {
    const puzzle = await (name === 'small' ? loadPuzzle('small') : loadPuzzle('large'));
    return planGrowth(puzzle, viewOf(puzzle, { width: 300, height: 200 }), 30);
  };

  test.skipIf(!available)('begins with every piece in its slot and ends with every piece in its place', async () => {
    const growth = await plan();
    const { pieces, merges } = growth.puzzle;
    const [begin, end] = [0, 1].map((progress) => growthAt(growth, { from: 0, to: merges.length, progress, overlap: 3 }));
    pieces.forEach(({ sides, place }, i) => {
      const middle = middleOf(ringOf(sides));
      apply(begin!.poses[i]!, middle).forEach((value, axis) => expect(value).toBeCloseTo(growth.slots[i]![axis]!));
      const goal = combine(growth.view, place);
      (['a', 'b', 'x', 'y'] as const).forEach((key) => expect(end!.poses[i]![key]).toBeCloseTo(goal[key], 4));
    });
  });

  test.skipIf(!available)('gives the same picture where one stretch ends and the next begins', async () => {
    const growth = await plan();
    const before = growthAt(growth, { from: 0, to: 9, progress: 1, overlap: 1 });
    const after = growthAt(growth, { from: 9, to: 20, progress: 0, overlap: 2.5 });
    before.poses.forEach((pose, i) => (['a', 'b', 'x', 'y'] as const).forEach((key) => expect(after.poses[i]![key]).toBeCloseTo(pose[key], 6)));
  });
});
