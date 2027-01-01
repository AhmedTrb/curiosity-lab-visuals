import { pieceOf, ringFrom } from './loops';
import { apply, placed } from './moves';
import { middleOf, ringOf } from './piece-drawing';
import type { Point, Puzzle, SideId } from './types';

/** Four pieces around one point of the finished puzzle. */
export interface ClosedLoop {
  readonly pieces: readonly number[];
  /** The point where they meet, in the pixels of the first piece in `pieces`. */
  readonly corner: Point;
  /** The merge that closes it, counted from 0. */
  readonly closedAt: number;
}

/** Less than this share of a piece apart, two pieces are in the same row. */
const SAME_ROW = 0.4;

/** Every loop of the finished puzzle, in the order in which they close. */
export function loopsOf({ pieces, merges }: Pick<Puzzle, 'pieces' | 'merges'>): readonly ClosedLoop[] {
  const joins = merges.flatMap((merge, at) => merge.joins.map(([a, b]) => ({ a, b, at })));
  const partner: Readonly<Record<SideId, SideId>> = Object.fromEntries(joins.flatMap(({ a, b }) => [[a, b], [b, a]]));
  const joinedAt = new Map(joins.flatMap(({ a, b, at }) => [[a, at], [b, at]] as const));

  const loops = new Map<string, ClosedLoop>();
  for (const side of Object.keys(partner).map(Number)) {
    const ring = ringFrom(side, partner);
    if (!ring.closes) continue;
    const around = ring.joins.map(([from]) => pieceOf(from));
    const key = [...around].sort((a, b) => a - b).join();
    if (loops.has(key)) continue;
    loops.set(key, { pieces: around, corner: pieces[pieceOf(side)]!.sides[side % 4]![0]!, closedAt: Math.max(...ring.joins.map(([from]) => joinedAt.get(from)!)) });
  }
  return [...loops.values()].sort((a, b) => a.closedAt - b.closedAt);
}

/** For each piece, the merge that closes its first loop. */
export function closingOf(puzzle: Pick<Puzzle, 'pieces' | 'merges'>): ReadonlyMap<number, number> {
  const first = new Map<number, number>();
  for (const { pieces, closedAt } of loopsOf(puzzle)) for (const piece of pieces) if (!first.has(piece)) first.set(piece, closedAt);
  return first;
}

/** The pieces row by row, as you read the upright puzzle. It knows nothing about the numbers on them. */
export function readingOrder({ pieces, upright }: Pick<Puzzle, 'pieces' | 'upright'>): readonly number[] {
  const turned = placed([0, 0], [0, 0], upright, 1);
  const spots = pieces.map(({ sides, place }, piece) => ({ piece, at: apply(turned, apply(place, middleOf(ringOf(sides)))) }));
  const [first] = pieces;
  const [start, end] = [first!.sides[0][0]!, first!.sides[0].at(-1)!];
  const size = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const rows = spots
    .sort((a, b) => a.at[1] - b.at[1])
    .reduce<(typeof spots)[]>((all, spot) => {
      const row = all.at(-1);
      if (row && spot.at[1] - row.at(-1)!.at[1] < SAME_ROW * size) return [...all.slice(0, -1), [...row, spot]];
      return [...all, [spot]];
    }, []);
  return rows.flatMap((row) => [...row].sort((a, b) => a.at[0] - b.at[0]).map(({ piece }) => piece));
}
