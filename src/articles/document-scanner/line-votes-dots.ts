import { edgeUnder, outlineOf } from './edge-count';
import { fromMiddle, lineEnds, voteAt } from './hough';
import type { EdgeMap, Finding, Spot, VoteBoard } from './types';

/** Curves this close, in rows, count as going through the same point. */
export const SAME_POINT = 1.6;
/** Where along a border the first dots sit. */
const START_AT = [0.08, 0.36, 0.64, 0.92] as const;
const START_WINDOW = 0.05;

/** The nearest edge dot, or undefined when there is none within `within` pixels. Dots sit in the middle of their pixel. */
export function nearestDot(dots: Uint8Array, width: number, spot: Spot, within: number, accepts?: (dot: Spot) => boolean): Spot | undefined {
  let best: Spot | undefined;
  let closest = within;
  // Only pixels that can be near enough are looked at, because this runs for every place on a border.
  const height = dots.length / width;
  const [left, right] = [Math.max(0, Math.floor(spot.x - within)), Math.min(width, Math.ceil(spot.x + within))];
  const [top, bottom] = [Math.max(0, Math.floor(spot.y - within)), Math.min(height, Math.ceil(spot.y + within))];
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      if (!dots[y * width + x]) continue;
      const dot = { x: x + 0.5, y: y + 0.5 };
      const away = Math.hypot(dot.x - spot.x, dot.y - spot.y);
      if (away > closest || (accepts && !accepts(dot))) continue;
      closest = away;
      best = dot;
    }
  }
  return best;
}

/** The next edge dot about `step` pixels away in a direction, for the arrow keys. */
export function dotTowards(dots: Uint8Array, width: number, from: Spot, way: Spot, step: number): Spot | undefined {
  const target = { x: from.x + way.x * step, y: from.y + way.y * step };
  const isAhead = (dot: Spot): boolean => (dot.x - from.x) * way.x + (dot.y - from.y) * way.y >= 1;
  return nearestDot(dots, width, target, Infinity, isAhead);
}

export interface Agreement {
  readonly column: number;
  /** Not rounded. */
  readonly row: number;
  readonly count: number;
}

/** The point of the board where the most curves meet, and of those the one where they meet best. */
export function whereCurvesMeet(curves: readonly Float32Array[]): Agreement | undefined {
  let best: Agreement | undefined;
  let tightest = Infinity;
  for (let column = 0; column < (curves[0]?.length ?? 0); column++) {
    for (const curve of curves) {
      const rows = curves.map((other) => other[column]!).filter((row) => Math.abs(row - curve[column]!) <= SAME_POINT);
      const spread = Math.max(...rows) - Math.min(...rows);
      if (best && (rows.length < best.count || (rows.length === best.count && spread >= tightest))) continue;
      best = { column, row: rows.reduce((sum, row) => sum + row, 0) / rows.length, count: rows.length };
      tightest = spread;
    }
  }
  return best;
}

export const curveOf = (board: VoteBoard, dot: Spot, { width, height }: EdgeMap): Float32Array =>
  voteAt(board, fromMiddle(dot, width, height));

/** Edge dots near the given parts of a straight stretch, each as close to the stretch as possible. */
function dotsAlong(from: Spot, to: Spot, dots: Uint8Array, edges: EdgeMap): Spot[] {
  // The outline there and back again: only its first side is used.
  const places = outlineOf([from, to, to, from]).filter(({ side }) => side === 0);
  const held = edgeUnder(places, dots, edges);
  return START_AT.flatMap((at) => {
    const near = places
      .filter((_, i) => held[i] && Math.abs(i / places.length - at) <= START_WINDOW)
      .map((place) => ({ place, dot: nearestDot(dots, edges.width, place, 2) }))
      .flatMap(({ place, dot }) =>
        dot ? [{ dot, off: Math.abs((dot.x - place.x) * place.cos + (dot.y - place.y) * place.sin) }] : [],
      )
      .sort((a, b) => a.off - b.off);
    return near[0] ? [near[0].dot] : [];
  });
}

/**
 * A few dots on one border of the page, to start with. Takes the side whose curves meet nearest the
 * middle of the board and spread out most, which is a long side that runs across the photo.
 */
export function startingDots({ candidates, lines, edges }: Finding, dots: Uint8Array): Spot[] {
  const quad = candidates[0]?.quad;
  const sides = quad?.map((from, i) => [from, quad[(i + 1) % 4]!] as const) ?? [];
  const across = [...sides].sort(([a, b], [c, d]) => Math.abs(d.x - c.x) - Math.abs(b.x - a.x));
  const strongest = lines[0] && lineEnds(lines[0], edges.width, edges.height);
  const found = [...across, ...(strongest ? [strongest] : [])].map(([from, to]) => dotsAlong(from, to, dots, edges));
  return found.find(({ length }) => length >= 3) ?? found.sort((a, b) => b.length - a.length)[0] ?? [];
}
