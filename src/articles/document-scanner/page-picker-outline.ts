import type { EdgeMap, Quad, Spot } from './types';

/**
 * Where an outline has real edge under it. The scanner keeps only the share per side, so this looks
 * again in the same way: an edge dot counts when it is this close and its brightness changes across the side.
 */
const NEAR = 2;
const SAME_WAY = Math.cos((22 * Math.PI) / 180);
/** Around a corner the two edges blur into each other. The scanner doesn't count these pixels. */
const CORNER_GAP = 3;
/** A page is usually brighter than the table, so a dark one has to be this much better. */
const DARK_PAGE_PENALTY = 0.2;

/** Gaps and dots of edge shorter than this, in pixels, are too small to see. They count in the share, but aren't pieces. */
const SHORTEST_PIECE = 4;

/** A piece of a side, from 0 at its start to 1 at its end. */
export interface Piece {
  readonly from: number;
  readonly to: number;
  readonly hasEdge: boolean;
}

export interface TracedSide {
  readonly length: number;
  /** 0 to 1: how much of the side has edge under it. */
  readonly share: number;
  readonly pieces: readonly Piece[];
}

/** An outline from the top left corner, clockwise. */
export interface Outline {
  readonly sides: readonly [TracedSide, TracedSide, TracedSide, TracedSide];
  readonly score: number;
}

type Places = readonly boolean[];

/** For each pixel along a side: is there edge that gets brighter towards the inside, and is there edge that gets darker? */
function lookUnder(edges: EdgeMap, on: Uint8Array, from: Spot, to: Spot): { length: number; bright: Places; dark: Places } {
  const { width, height, angle } = edges;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const along = { x: (to.x - from.x) / (length || 1), y: (to.y - from.y) / (length || 1) };
  const inwards = { x: -along.y, y: along.x };
  const inwardsAngle = Math.atan2(inwards.y, inwards.x);
  const bright: boolean[] = [];
  const dark: boolean[] = [];
  for (let place = 0; place < Math.round(length); place++) {
    let [isBright, isDark] = [false, false];
    for (let off = -NEAR; off <= NEAR; off++) {
      const x = Math.floor(from.x + along.x * (place + 0.5) + inwards.x * off);
      const y = Math.floor(from.y + along.y * (place + 0.5) + inwards.y * off);
      if (x < 0 || y < 0 || x >= width || y >= height || !on[y * width + x]) continue;
      const way = Math.cos(angle[y * width + x]! - inwardsAngle);
      isBright ||= way >= SAME_WAY;
      isDark ||= way <= -SAME_WAY;
    }
    bright.push(isBright);
    dark.push(isDark);
  }
  return { length, bright, dark };
}

/** Where edge starts and stops, without the bits that are too short to see. */
function findChanges(places: Places): { start: number; hasEdge: boolean }[] {
  const runs = places.flatMap((hasEdge, i) => (i === 0 || hasEdge !== places[i - 1] ? [{ start: i, hasEdge }] : []));
  const isLong = ({ start }: { start: number }, i: number): boolean => (runs[i + 1]?.start ?? places.length) - start >= SHORTEST_PIECE;
  const long = runs.filter(isLong);
  return (long.length > 0 ? long : runs.slice(0, 1)).filter(({ hasEdge }, i, all) => i === 0 || hasEdge !== all[i - 1]!.hasEdge);
}

/** Leaves out the corners, which take over what is next to them. */
function toSide(places: Places, length: number): TracedSide {
  const counted = places.slice(CORNER_GAP, Math.max(CORNER_GAP + 1, places.length - CORNER_GAP));
  const share = counted.length === 0 ? 0 : counted.filter(Boolean).length / counted.length;
  const changes = findChanges(counted);
  const pieces = changes.map(({ start, hasEdge }, i): Piece => {
    const end = changes[i + 1]?.start;
    return {
      from: i === 0 ? 0 : (start + CORNER_GAP) / places.length,
      to: end === undefined ? 1 : (end + CORNER_GAP) / places.length,
      hasEdge,
    };
  });
  return { length, share, pieces };
}

const scoreOf = (sides: readonly TracedSide[]): number => {
  const total = sides.reduce((sum, { length }) => sum + length, 0) || 1;
  return sides.reduce((sum, { length, share }) => sum + length * share, 0) / total;
};

/** Looks under an outline. `on` has a 1 for each edge pixel, as `edgesAbove` gives it. */
export function traceOutline(edges: EdgeMap, on: Uint8Array, quad: Quad): Outline {
  const look = (i: 0 | 1 | 2 | 3) => lookUnder(edges, on, quad[i], quad[((i + 1) % 4) as 0 | 1 | 2 | 3]);
  const found = [look(0), look(1), look(2), look(3)] as const;
  const outline = (kind: 'bright' | 'dark'): Outline => {
    const side = (i: 0 | 1 | 2 | 3): TracedSide => toSide(found[i][kind], found[i].length);
    const sides = [side(0), side(1), side(2), side(3)] as const;
    return { sides, score: scoreOf(sides) };
  };
  const [bright, dark] = [outline('bright'), outline('dark')];
  return dark.score - DARK_PAGE_PENALTY > bright.score ? dark : bright;
}

/** The whole outline as one strip from 0 to 1, starting at the top left corner and going clockwise. */
export function unroll({ sides }: Outline): Piece[] {
  const total = sides.reduce((sum, { length }) => sum + length, 0) || 1;
  return sides.flatMap(({ length, pieces }, i) => {
    const start = sides.slice(0, i).reduce((sum, side) => sum + side.length, 0);
    const place = (part: number): number => (start + part * length) / total;
    return pieces.map(({ from, to, hasEdge }) => ({ from: place(from), to: place(to), hasEdge }));
  });
}

/** How much edge the dot has met on the first part of the strip, as a share of the whole strip. */
export const edgeUpTo = (strip: readonly Piece[], end: number): number =>
  strip.reduce((sum, { from, to, hasEdge }) => sum + (hasEdge ? Math.max(0, Math.min(to, end) - from) : 0), 0);
