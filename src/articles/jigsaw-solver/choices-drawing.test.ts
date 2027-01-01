import { expect, test } from 'vitest';
import { candidateAt, choicesFor, layoutOf, spaceAt } from './choices-drawing';
import { gapAt } from './best-fit';
import { apply, combine, NO_MOVE } from './moves';
import { ringOf, SPACE } from './piece-drawing';
import { hasPuzzle, loadPuzzle } from './puzzle-data';
import type { Move, Point, Puzzle } from './types';

const boxOf = (points: readonly Point[]) => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};
const expectInside = (points: readonly Point[], right: number = SPACE.width) => {
  const box = boxOf(points);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(right);
  expect(box.bottom).toBeLessThanOrEqual(SPACE.height);
};

test('a tap lands in the same place on a canvas of any shape', () => {
  expect(spaceAt({ left: 10, top: 20, width: 960, height: 720 }, { clientX: 490, clientY: 380 })).toEqual([240, 180]);
  expect(spaceAt({ left: 0, top: 0, width: 340, height: 180 }, { clientX: 50, clientY: 0 })).toEqual([0, 0]);
});

async function questions() {
  const [small, large] = [await loadPuzzle('small'), await loadPuzzle('large')];
  const inLarge = large.rounds.map((side) => choicesFor(large, side, large.partners[side]!.map((partner) => partner.side)));
  return [choicesFor(small, small.story.tab, small.story.choices), ...inLarge];
}

const hasBoth = hasPuzzle('small') && hasPuzzle('large');

test('a pair without a fit gives a clear error', () => {
  const puzzle = { pieces: [{ sides: [[], [], [], []], kinds: ['tab', 'blank', 'tab', 'flat'], place: NO_MOVE }], fits: [] } as unknown as Puzzle;
  expect(() => choicesFor(puzzle, 0, [1])).toThrow('no fit');
});

test.skipIf(!hasBoth)('every candidate lies on the side when it has slid over, whichever of the two is the tab', async () => {
  for (const { hero, heroSide, candidates } of await questions()) {
    for (const { sides, side, fit, gap } of candidates) {
      // The solver's score also counts corners that don't meet. A fit the wrong way round would be off by tens of pixels.
      expect(Math.abs(gapAt(hero[heroSide]!, sides[side]!, fit) - gap)).toBeLessThan(0.7);
    }
  }
});

test.skipIf(!hasBoth)('nothing leaves the drawing, and candidates do not touch each other or the pair', async () => {
  for (const choices of await questions()) {
    const { homes, alone, docked } = layoutOf(choices);
    const moved = (sides: Parameters<typeof ringOf>[0], move: Move) => ringOf(sides).map((point) => apply(move, point));
    const boxes = choices.candidates.map(({ sides }, i) => boxOf(moved(sides, homes[i]!)));
    choices.candidates.forEach(({ sides, fit }, i) => {
      expectInside(moved(sides, homes[i]!));
      expectInside(moved(sides, combine(docked, fit)), Math.min(...boxes.map(({ left }) => left)));
    });
    expectInside(moved(choices.hero, alone));
    expect(boxes[0]!.right).toBeLessThan(boxes[1]!.left);
    expect(boxes[2]!.right).toBeLessThan(boxes[3]!.left);
    expect(Math.max(boxes[0]!.bottom, boxes[1]!.bottom)).toBeLessThan(Math.min(boxes[2]!.top, boxes[3]!.top));
  }
});

test.skipIf(!hasBoth)('a tap finds the candidate under it, and nothing beside them', async () => {
  const [choices] = await questions();
  const { spots } = layoutOf(choices!);
  spots.forEach((spot, i) => expect(candidateAt(choices!, spot)).toBe(i));
  expect(candidateAt(choices!, [60, 180])).toBeUndefined();
});
