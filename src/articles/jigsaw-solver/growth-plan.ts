import { joinedAt, posesAt } from './growth';
import { closingOf, loopsOf, type ClosedLoop } from './growth-loops';
import { angleOf, apply, clamp, combine, during, placed, sizeOf, undo } from './moves';
import { boundsOf, middleOf, ringOf, SPACE } from './piece-drawing';
import type { Move, Point, PreviewPuzzle, Puzzle } from './types';

/** How far a block that grows on its own stays away from the main one, as a share of their distance. */
const APART = 0.12;
/** Spreads the pieces over the slots and turns them, without a visible pattern. */
const GOLDEN = 0.6180339887;
const WHOLE_TURN = 2 * Math.PI;

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Everything about one puzzle growing that stays the same from picture to picture. */
export interface GrowthPlan {
  readonly puzzle: PreviewPuzzle;
  /** Brings the finished puzzle into the drawing, with its numbers upright. */
  readonly view: Move;
  /** Where the loose pieces wait. */
  readonly slots: readonly Point[];
  /** The middle of every piece after each number of merges. */
  readonly middles: readonly (readonly Point[])[];
  /** Radians: how each piece lies while it is loose, and how far it turns to fit. */
  readonly loose: readonly number[];
  readonly turns: readonly number[];
  readonly joined: ReadonlyMap<number, number>;
  /** For each piece, the merge that closes its first loop. */
  readonly closing: ReadonlyMap<number, number>;
  readonly loops: readonly ClosedLoop[];
}

/** A part of the growth: from so many finished merges to so many. */
export interface Stretch {
  readonly from: number;
  readonly to: number;
  /** 0 to 1. */
  readonly progress: number;
  /** How many merges are on their way at once. With 1, each waits for the one before. */
  readonly overlap: number;
}

export interface Growth {
  readonly poses: readonly Move[];
  /** How far a merge is, from 0 to 1. */
  readonly shareOf: (merge: number) => number;
  /** How many merges ago it was finished. Below 0 while it isn't. */
  readonly sinceOf: (merge: number) => number;
}

/** `boundsOf` and `posesAt` ask for a whole puzzle, but read only the pieces and the merges. */
const asWhole = (puzzle: PreviewPuzzle) => puzzle as Puzzle;

/** Fits the finished puzzle, upright, into a box around a point of the drawing. */
export function viewOf(puzzle: PreviewPuzzle, box: { readonly width: number; readonly height: number }, middle: Point = [SPACE.width / 2, SPACE.height / 2]): Move {
  const turned = placed([0, 0], [0, 0], puzzle.upright, 1);
  const { left, top, right, bottom } = boundsOf(asWhole(puzzle), turned);
  const size = Math.min(box.width / (right - left), box.height / (bottom - top));
  return combine(placed([(left + right) / 2, (top + bottom) / 2], middle, 0, size), turned);
}

const evenly = (from: number, to: number, count: number) => Array.from({ length: count }, (_, i) => (count === 1 ? (from + to) / 2 : from + ((to - from) * i) / (count - 1)));

/** Evenly spread places in the drawing, as far apart as possible, at least `margin` from its edge and beside `box`. */
export function slotsAround(count: number, margin: number, box?: Box): readonly Point[] {
  const [width, height] = [SPACE.width - 2 * margin, SPACE.height - 2 * margin];
  for (let distance = height; distance > 1; distance -= 0.5) {
    const xs = evenly(margin, SPACE.width - margin, Math.floor(width / distance) + 1);
    const ys = evenly(margin, SPACE.height - margin, Math.floor(height / distance) + 1);
    const room = distance * 0.45;
    const isFree = ([x, y]: Point) => !box || x < box.left - room || x > box.right + room || y < box.top - room || y > box.bottom + room;
    const free = ys.flatMap((y) => xs.map((x): Point => [x, y])).filter(isFree);
    if (free.length >= count) return Array.from({ length: count }, (_, i) => free[Math.floor((i * free.length) / count)]!);
  }
  throw new Error(`There is no room for ${count} pieces`);
}

/** Numbers from 0 to `count`, each once, in an order that looks like chance and is always the same. */
export function shuffled(count: number): readonly number[] {
  const keys = Array.from({ length: count }, (_, i) => ((i + 1) * GOLDEN * 7.3) % 1);
  return keys.map((_, i) => i).sort((a, b) => keys[a]! - keys[b]!);
}

/** An angle for a loose piece. Always the same for the same number. */
export const looseAngle = (i: number) => WHOLE_TURN * (((i + 1) * GOLDEN * GOLDEN * 7) % 1);

/** `margin` is the room that a loose piece needs between its middle and the edge of the drawing. */
export function planGrowth(puzzle: PreviewPuzzle, view: Move, margin: number): GrowthPlan {
  const { pieces, merges } = puzzle;
  const places = slotsAround(pieces.length, margin, boundsOf(asWhole(puzzle), view));
  const slots = shuffled(pieces.length).map((slot) => places[slot]!);
  const ownMiddles = pieces.map(({ sides }) => middleOf(ringOf(sides)));
  const loose = pieces.map((_, i) => looseAngle(i));
  const back = undo(view);
  const arrangement = { loose: ownMiddles.map((middle, i) => combine(back, placed(middle, slots[i]!, loose[i]!, sizeOf(view)))), main: merges[0]!.onto[0]!, apart: APART };
  const middles = Array.from({ length: merges.length + 1 }, (_, done) => posesAt(asWhole(puzzle), done, arrangement).map((pose, i) => apply(combine(view, pose), ownMiddles[i]!)));
  const turns = pieces.map(({ place }, i) => {
    const turn = angleOf(combine(view, place)) - loose[i]!;
    return turn - WHOLE_TURN * Math.round(turn / WHOLE_TURN);
  });
  return { puzzle, view, slots, middles, loose, turns, joined: joinedAt(merges), closing: closingOf(puzzle), loops: loopsOf(puzzle) };
}

/** Where every piece lies at any moment of a stretch. Merges may overlap, and each moves gently on its own. */
export function growthAt({ puzzle, view, middles, loose, turns, joined }: GrowthPlan, { from, to, progress, overlap }: Stretch): Growth {
  const now = from + clamp(progress) * (to - from - 1 + overlap);
  const sinceOf = (merge: number) => (merge < from ? Infinity : merge >= to ? -Infinity : now - merge - overlap);
  const shareOf = (merge: number) => {
    const since = sinceOf(merge);
    return since > -1e-9 ? 1 : during(since, -overlap, 0);
  };
  const moving = Array.from({ length: to - from }, (_, i) => from + i).filter((merge) => shareOf(merge) > 0 && shareOf(merge) < 1);
  const done = moving[0] ?? Array.from({ length: to - from }, (_, i) => from + i).filter((merge) => shareOf(merge) === 1).length + from;
  const shares = moving.map((merge) => [merge, shareOf(merge)] as const);

  const poses = puzzle.pieces.map(({ sides, place }, i) => {
    const turned = shareOf(joined.get(i) ?? Infinity);
    const start = middles[done]![i]!;
    const [x, y] = shares.reduce<Point>(([x, y], [merge, share]) => {
      const [before, after] = [middles[merge]![i]!, middles[merge + 1]![i]!];
      return [x + (after[0] - before[0]) * share, y + (after[1] - before[1]) * share];
    }, start);
    const angle = turned === 1 ? angleOf(combine(view, place)) : loose[i]! + turns[i]! * turned;
    return placed(middleOf(ringOf(sides)), [x, y], angle, sizeOf(view));
  });
  return { poses, shareOf, sinceOf };
}
