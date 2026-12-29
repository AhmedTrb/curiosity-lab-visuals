import type { EdgeMap, Quad, Spot } from './types';

/** An edge this close to the page's outline, in pixels, and running along it, belongs to the border. */
const NEAR = 2;
const SAME_WAY = Math.cos((22 * Math.PI) / 180);
/** At a corner two edges blur into each other, so the outline is not checked there. */
const CORNER_GAP = 3;
/** Edges at least this far inside the outline count as printed on the page. */
const INSIDE = 5;

/** One place on the page's outline, about a pixel from the next. (cos, sin) points across the outline. */
export interface Place extends Spot {
  readonly side: number;
  readonly cos: number;
  readonly sin: number;
}

/** Walks round the page's outline. */
export function outlineOf(quad: Quad): Place[] {
  return quad.flatMap((from, side) => {
    const to = quad[(side + 1) % 4]!;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const [across, down] = [(to.x - from.x) / length, (to.y - from.y) / length];
    return Array.from({ length: Math.max(0, Math.floor(length - 2 * CORNER_GAP)) }, (_, i): Place => {
      const t = CORNER_GAP + i + 0.5;
      return { side, x: from.x + across * t, y: from.y + down * t, cos: -down, sin: across };
    });
  });
}

/** For each place on the outline, 1 when there is an edge under it that runs the same way. */
export function edgeUnder(places: readonly Place[], dots: Uint8Array, { width, height, angle }: EdgeMap): Uint8Array {
  return Uint8Array.from(places, ({ x, y, cos, sin }) => {
    for (let away = -NEAR; away <= NEAR; away += 0.5) {
      const px = Math.floor(x + cos * away);
      const py = Math.floor(y + sin * away);
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const i = py * width + px;
      if (dots[i] && Math.abs(Math.cos(angle[i]!) * cos + Math.sin(angle[i]!) * sin) >= SAME_WAY) return 1;
    }
    return 0;
  });
}

/** 1 for every pixel well inside the page. */
export function insideOf(quad: Quad, width: number, height: number): Uint8Array {
  const sides = quad.map((from, i) => {
    const to = quad[(i + 1) % 4]!;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    return { from, cos: -(to.y - from.y) / length, sin: (to.x - from.x) / length };
  });
  return Uint8Array.from({ length: width * height }, (_, i) => {
    const x = (i % width) + 0.5;
    const y = Math.floor(i / width) + 0.5;
    return sides.every(({ from, cos, sin }) => (x - from.x) * cos + (y - from.y) * sin >= INSIDE) ? 1 : 0;
  });
}

/** How many dots are on, in all or only where `where` is 1. */
export function countDots(dots: Uint8Array, where?: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < dots.length; i++) if (dots[i] && (!where || where[i])) count++;
  return count;
}

export const shareOf = (held: Uint8Array): number => (held.length === 0 ? 0 : countDots(held) / held.length);
