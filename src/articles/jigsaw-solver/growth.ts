import { apply, between, placed } from './moves';
import { middleOf, ringOf } from './piece-drawing';
import type { Merge, Move, Point, Puzzle } from './types';

/** How a half-finished puzzle is laid out. The solver has no such layout: only the order and the joins are its own. */
export interface Arrangement {
  /** Where each piece lies before it has joined anything. */
  readonly loose: readonly Move[];
  /** The block with this piece lies still, where it ends up. */
  readonly main: number;
  /** How far the other blocks are pushed away from it, as a share of their distance to it. */
  readonly apart?: number;
}

const APART = 0.2;
/** How far the pile reaches, compared with the middles of the finished pieces. */
const PILE_REACH = 1.3;
/** Spreads any number of things evenly, without a visible pattern. */
const GOLDEN = 0.6180339887;

const averageOf = (points: readonly Point[]): Point => {
  const sum = points.reduce(([x, y], point) => [x + point[0], y + point[1]] as const, [0, 0] as const);
  return [sum[0] / points.length, sum[1] / points.length];
};

/** The blocks after the first `count` merges. A piece on its own is a block too. Pieces are in order, and so are blocks by their first piece. */
export function blocksAfter(merges: readonly Merge[], count: number): readonly (readonly number[])[] {
  const pieces = [...new Set(merges.flatMap(({ moving, onto }) => [...moving, ...onto]))];
  const block = new Map(pieces.map((piece) => [piece, [piece]]));
  for (const { moving, onto } of merges.slice(0, count)) {
    const joined = [...moving, ...onto].sort((a, b) => a - b);
    for (const piece of joined) block.set(piece, joined);
  }
  return [...new Set(block.values())].sort((a, b) => a[0]! - b[0]!);
}

/** For each piece, the merge that first joined it to another one, counted from 0. */
export function joinedAt(merges: readonly Merge[]): ReadonlyMap<number, number> {
  const first = new Map<number, number>();
  merges.forEach(({ moving, onto }, i) => [...moving, ...onto].forEach((piece) => first.has(piece) || first.set(piece, i)));
  return first;
}

const finishedMiddles = new WeakMap<Puzzle['pieces'], readonly Point[]>();

/** The middle of each piece, once it is in its place. */
function middlesOf({ pieces }: Puzzle): readonly Point[] {
  const known = finishedMiddles.get(pieces);
  if (known) return known;
  const middles = pieces.map(({ sides, place }) => apply(place, middleOf(ringOf(sides))));
  finishedMiddles.set(pieces, middles);
  return middles;
}

/** Loose pieces in an oval around the finished puzzle, each turned another way. Always the same for the same puzzle. */
export function pileAround(puzzle: Puzzle): readonly Move[] {
  const middles = middlesOf(puzzle);
  const [xs, ys] = [middles.map(([x]) => x), middles.map(([, y]) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return puzzle.pieces.map(({ sides }, i) => {
    const angle = 2 * Math.PI * ((i * GOLDEN) % 1);
    // The square root of 2 takes the oval past the corners of the puzzle.
    const reach = Math.SQRT1_2 * PILE_REACH * (1 + 0.12 * (i % 3));
    const to: Point = [(left + right) / 2 + (right - left) * reach * Math.cos(angle), (top + bottom) / 2 + (bottom - top) * reach * Math.sin(angle)];
    return placed(middleOf(ringOf(sides)), to, 2 * Math.PI * ((i * GOLDEN * GOLDEN * 7) % 1), 1);
  });
}

/** Where every piece lies after a whole number of merges. */
function posesAfter(puzzle: Puzzle, count: number, { loose, main, apart = APART }: Arrangement): readonly Move[] {
  const poses = [...loose];
  const middles = middlesOf(puzzle);
  const blocks = blocksAfter(puzzle.merges, count);
  const middleOfBlock = (block: readonly number[]) => averageOf(block.map((piece) => middles[piece]!));
  const centre = middleOfBlock(blocks.find((block) => block.includes(main)) ?? [main]);
  for (const block of blocks.filter(({ length }) => length > 1)) {
    const middle = middleOfBlock(block);
    const [x, y] = [(middle[0] - centre[0]) * apart, (middle[1] - centre[1]) * apart];
    for (const piece of block) {
      const { place } = puzzle.pieces[piece]!;
      poses[piece] = { ...place, x: place.x + x, y: place.y + y };
    }
  }
  return poses;
}

/**
 * Where every piece lies after `step` merges, in the pixels of the finished puzzle. Halfway values are halfway moves,
 * so 3.5 is the middle of the fourth merge. After the last merge each piece is at its `place`.
 */
export function posesAt(puzzle: Puzzle, step: number, arrangement: Arrangement = { loose: pileAround(puzzle), main: puzzle.merges[0]!.onto[0]! }): readonly Move[] {
  const done = Math.max(0, Math.min(puzzle.merges.length, Math.floor(step)));
  const poses = posesAfter(puzzle, done, arrangement);
  if (step <= done || done === puzzle.merges.length) return poses;
  const next = posesAfter(puzzle, done + 1, arrangement);
  return poses.map((pose, i) => between(pose, next[i]!, middleOf(ringOf(puzzle.pieces[i]!.sides)), step - done));
}
