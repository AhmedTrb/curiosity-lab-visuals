import { describe, expect, test } from 'vitest';
import { addVote, castVotes, cellOf, emptyBoard, findLines, fromMiddle, lineEnds, voteAt } from './hough';

const WIDTH = 200;
const HEIGHT = 260;

/** Dots along x·cos + y·sin = distance, measured from the middle. */
function row(angle: number, distance: number, from = -80, to = 80): Uint8Array {
  const dots = new Uint8Array(WIDTH * HEIGHT);
  for (let t = from; t <= to; t++) {
    const x = Math.floor(WIDTH / 2 + distance * Math.cos(angle) - t * Math.sin(angle));
    const y = Math.floor(HEIGHT / 2 + distance * Math.sin(angle) + t * Math.cos(angle));
    if (x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT) dots[y * WIDTH + x] = 1;
  }
  return dots;
}

describe('votes', () => {
  test.each([
    [0, 40],
    [Math.PI / 2, -55],
    [0.6, 30],
    [2.4, -20],
  ])('one straight row of dots makes one peak at angle %f and distance %f', (angle, distance) => {
    const lines = findLines(castVotes(row(angle, distance), WIDTH, HEIGHT), 5);
    expect(Math.abs(lines[0]!.angle - angle)).toBeLessThan(0.03);
    expect(Math.abs(lines[0]!.distance - distance)).toBeLessThan(1.6);
    expect(lines[0]!.votes).toBeGreaterThan(70);
    expect(lines[1]?.votes ?? 0).toBeLessThan(lines[0]!.votes * 0.6);
  });

  test('a row with a gap still wins', () => {
    const dots = row(0.3, 25, -80, -15);
    row(0.3, 25, 20, 80).forEach((on, i) => (dots[i]! |= on));
    const [best] = findLines(castVotes(dots, WIDTH, HEIGHT), 1);
    expect(Math.abs(best!.angle - 0.3)).toBeLessThan(0.03);
  });

  test('one dot votes once per angle, along its curve', () => {
    const board = emptyBoard(WIDTH, HEIGHT);
    const spot = fromMiddle({ x: 150, y: 90 }, WIDTH, HEIGHT);
    addVote(board, spot);
    expect(board.votes.reduce((sum, v) => sum + v, 0)).toBe(board.angles);
    const curve = voteAt(board, spot);
    expect(curve[0]).toBeCloseTo(board.reach + 50, 5);
    curve.forEach((at, column) => expect(board.votes[Math.round(at) * board.angles + column]).toBe(1));
  });

  test('finds the cell of a line, and the part of it inside the picture', () => {
    const board = emptyBoard(WIDTH, HEIGHT);
    const line = { angle: 0, distance: 30, votes: 0 };
    expect(cellOf(board, line)).toEqual({ column: 0, row: board.reach + 30 });
    const ends = lineEnds(line, WIDTH, HEIGHT)!;
    expect(ends.map(({ x }) => Math.round(x))).toEqual([130, 130]);
    expect(ends.map(({ y }) => Math.round(y)).sort((a, b) => a - b)).toEqual([0, HEIGHT]);
    expect(lineEnds({ angle: 0, distance: 150, votes: 0 }, WIDTH, HEIGHT)).toBeUndefined();
  });
});
