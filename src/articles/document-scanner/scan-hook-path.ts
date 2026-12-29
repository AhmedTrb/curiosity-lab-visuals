import type { Homography } from './homography';
import { fitInside, type Box } from './pictures';
import type { Quad, Spot } from './types';

/** Parts of the movement, as [start, end] in seconds. */
export const SNAP = [0, 0.65] as const;
export const FLIGHT = [0.95, 2.45] as const;
export const CLEANING = [2.6, 3.6] as const;
export const PAGE_LANDED = FLIGHT[1];
export const ALL_DONE = CLEANING[1];

/** Narrower than this, the page lands on top of its photo instead of beside it. */
const BESIDE_FROM = 560;
const GAP = 40;
/** How much of the photo the landed page may cover on a narrow screen. */
const COVER = 0.92;
/** How much bigger the page looks halfway, as if it came towards the reader. */
const LIFT = 0.07;

export interface Plan {
  /** The photo before and after the scan. */
  readonly before: Box;
  readonly after: Box;
  /** Where the flat page ends up. */
  readonly landing: Box;
  readonly isBeside: boolean;
}

export const phase = (time: number, [from, to]: readonly [number, number]): number =>
  Math.min(1, Math.max(0, (time - from) / (to - from)));

export const smooth = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Runs a little past 1 before settling, which reads as a snap. */
export const snap = (t: number): number => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export const mixBox = (a: Box, b: Box, t: number): Box => ({
  x: mix(a.x, b.x, t),
  y: mix(a.y, b.y, t),
  width: mix(a.width, b.width, t),
  height: mix(a.height, b.height, t),
});

export const quadOf = ({ x, y, width, height }: Box): Quad => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];

export function mixQuad(a: Quad, b: Quad, t: number): Quad {
  const corner = (i: 0 | 1 | 2 | 3): Spot => ({ x: mix(a[i].x, b[i].x, t), y: mix(a[i].y, b[i].y, t) });
  return [corner(0), corner(1), corner(2), corner(3)];
}

export function layOut(width: number, height: number, photo: { width: number; height: number }, ratio: number): Plan {
  const all: Box = { x: 0, y: 0, width, height };
  const before = fitInside(photo, all);
  if (width < BESIDE_FROM) {
    const [w, h] = [before.width * COVER, before.height * COVER];
    const room: Box = { x: before.x + (before.width - w) / 2, y: before.y + (before.height - h) / 2, width: w, height: h };
    return { before, after: before, landing: fitInside({ width: ratio, height: 1 }, room), isBeside: false };
  }
  const shape = photo.width / photo.height;
  const tall = Math.min(height, (width - GAP) / (shape + ratio));
  const wide = tall * (shape + ratio);
  const y = (height - tall) / 2;
  const x = (width - wide - GAP) / 2;
  return {
    before,
    after: { x, y, width: tall * shape, height: tall },
    landing: { x: x + tall * shape + GAP, y, width: tall * ratio, height: tall },
    isBeside: true,
  };
}

/** The page's corners on its way from the photo (0) to its landing place (1). */
export function pageAt(start: Quad, landing: Box, along: number): Quad {
  const quad = mixQuad(start, quadOf(landing), along);
  const middle = { x: quad.reduce((sum, { x }) => sum + x, 0) / 4, y: quad.reduce((sum, { y }) => sum + y, 0) / 4 };
  const by = 1 + LIFT * Math.sin(Math.PI * along);
  if (along <= 0 || along >= 1) return quad;
  const lift = ({ x, y }: Spot): Spot => ({ x: mix(middle.x, x, by), y: mix(middle.y, y, by) });
  return [lift(quad[0]), lift(quad[1]), lift(quad[2]), lift(quad[3])];
}

/** The same map, written for CSS: 4 by 4, column by column, with depth left alone. */
export const cssTransform = ([a, b, c, d, e, f, g, h, i]: Homography): string =>
  `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, i].join(',')})`;
