import { describe, expect, test } from 'vitest';
import { edgesAbove, shrink } from './edges';
import { addVote, emptyBoard, fromMiddle } from './hough';
import { curveOf, dotTowards, nearestDot, startingDots, whereCurvesMeet } from './line-votes-dots';
import { findPage } from './quads';
import { takeExamplePhoto } from './sample-photo';
import type { EdgeMap } from './types';

const EDGES: EdgeMap = { width: 200, height: 260, strength: new Float32Array(0), angle: new Float32Array(0) };
const board = emptyBoard(200, 260);

test('curves of dots in one row meet at their line', () => {
  // The row y = x + 10 leans at 135 degrees, and is 40 / √2 from the middle (100, 130).
  const curves = [20, 60, 110, 150].map((x) => curveOf(board, { x, y: x + 10 }, EDGES));
  const meet = whereCurvesMeet(curves)!;
  expect(meet).toMatchObject({ column: 135, count: 4 });
  expect(meet.row - board.reach).toBeCloseTo(-20 / Math.SQRT2, 3);
});

test('a dot off the row does not hide where the others meet', () => {
  const curves = [20, 60, 110].map((x) => curveOf(board, { x, y: 40 }, EDGES));
  expect(whereCurvesMeet([...curves, curveOf(board, { x: 90, y: 170 }, EDGES)])).toMatchObject({ column: 90, count: 3 });
  expect(whereCurvesMeet([])).toBeUndefined();
});

describe('finding dots', () => {
  const dots = new Uint8Array(200 * 260);
  [[10, 10], [30, 10], [30, 50]].forEach(([x, y]) => (dots[y! * 200 + x!] = 1));
  test('takes the nearest, if it is near enough', () => {
    expect(nearestDot(dots, 200, { x: 27, y: 14 }, 20)).toEqual({ x: 30.5, y: 10.5 });
    expect(nearestDot(dots, 200, { x: 150, y: 200 }, 20)).toBeUndefined();
  });
  test('steps only in the asked direction', () => {
    const at = { x: 30.5, y: 10.5 };
    expect(dotTowards(dots, 200, at, { x: 0, y: 1 }, 8)).toEqual({ x: 30.5, y: 50.5 });
    expect(dotTowards(dots, 200, at, { x: 1, y: 0 }, 8)).toBeUndefined();
  });
});

describe('the example', () => {
  const finding = findPage(shrink(takeExamplePhoto().photo, 500));
  const { edges, cutoff, candidates } = finding;
  const dots = edgesAbove(edges, cutoff);

  test('starts on four dots of the bottom border, whose curves meet in its line', () => {
    const start = startingDots(finding, dots);
    const meet = whereCurvesMeet(start.map((dot) => curveOf(finding.board, dot, edges)))!;
    const [, , right, left] = candidates[0]!.quad;
    const lean = (Math.atan2(right.y - left.y, right.x - left.x) * 180) / Math.PI + 90;
    expect(start).toHaveLength(4);
    expect(meet.count).toBe(4);
    expect(Math.abs(meet.column - lean)).toBeLessThan(2);
  });

  test('dots voting one by one end up at the board the scanner used', () => {
    const own = emptyBoard(edges.width, edges.height);
    dots.forEach((on, i) => {
      if (on) addVote(own, fromMiddle({ x: (i % edges.width) + 0.5, y: Math.floor(i / edges.width) + 0.5 }, edges.width, edges.height));
    });
    const most = own.votes.reduce((sum, votes, i) => sum + Math.abs(votes - finding.board.votes[i]!), 0);
    // Rounding may put a vote exactly between two rows on either side.
    expect(most / (dots.length || 1)).toBeLessThan(0.01);
    expect(Math.max(...own.votes)).toBe(Math.max(...finding.board.votes));
  });
});
