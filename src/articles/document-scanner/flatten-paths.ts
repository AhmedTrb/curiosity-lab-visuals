import { applyHomography, homographyBetween, rectangle, stretchSpot } from './homography';
import type { Box } from './pictures';
import type { Quad, Spot } from './types';

/** Where a spot of the real page is drawn. `across` and `down` go from 0 to 1. */
export type Pose = (across: number, down: number) => Spot;

export interface Grid {
  readonly columns: number;
  readonly rows: number;
}

const UNIT = rectangle(1, 1);
const MAX_STEPS = 20;
const LONG_SIDE = { min: 8, max: 12 } as const;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const between = (a: Spot, b: Spot, t: number): Spot => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });

/** `stretchSpot` backwards: which share across and down it puts at `spot`. Newton's method, so it closes in quickly. */
export function stretchedPlace(quad: Quad, spot: Spot): Spot {
  const [p, q, r, s] = quad;
  let [across, down] = [0.5, 0.5];
  for (let step = 0; step < MAX_STEPS; step++) {
    const at = stretchSpot(quad, across, down);
    const [offX, offY] = [spot.x - at.x, spot.y - at.y];
    if (Math.abs(offX) + Math.abs(offY) < 1e-9) break;
    const [acrossX, acrossY] = [mix(q.x - p.x, r.x - s.x, down), mix(q.y - p.y, r.y - s.y, down)];
    const [downX, downY] = [mix(s.x - p.x, r.x - q.x, across), mix(s.y - p.y, r.y - q.y, across)];
    const size = acrossX * downY - acrossY * downX;
    if (size === 0) break;
    across += (offX * downY - offY * downX) / size;
    down += (acrossX * offY - acrossY * offX) / size;
  }
  return { x: across, y: down };
}

/** The page part of the way from the photo (0) to its flat place (1), done the right way and the wrong way. */
export function posesBetween(inPhoto: Quad, landed: Quad, t: number): { undo: Pose; stretched: Pose } {
  const now: Quad = [
    between(inPhoto[0], landed[0], t),
    between(inPhoto[1], landed[1], t),
    between(inPhoto[2], landed[2], t),
    between(inPhoto[3], landed[3], t),
  ];
  const toNow = homographyBetween(UNIT, now);
  const toPhoto = homographyBetween(UNIT, inPhoto);
  return {
    undo: (across, down) => applyHomography(toNow, { x: across, y: down }),
    stretched: (across, down) => {
      const place = stretchedPlace(inPhoto, applyHomography(toPhoto, { x: across, y: down }));
      return stretchSpot(now, place.x, place.y);
    },
  };
}

/** How tall each row and how wide each column of the page comes out when it is stretched. 1 is right. */
export function lineSizes(quad: Quad, { columns, rows }: Grid): { rows: number[]; columns: number[] } {
  const toPhoto = homographyBetween(UNIT, quad);
  const place = (across: number, down: number): Spot =>
    stretchedPlace(quad, applyHomography(toPhoto, { x: across, y: down }));
  return {
    rows: Array.from({ length: rows }, (_, i) => (place(0.5, (i + 1) / rows).y - place(0.5, i / rows).y) * rows),
    columns: Array.from(
      { length: columns },
      (_, i) => (place((i + 1) / columns, 0.5).x - place(i / columns, 0.5).x) * columns,
    ),
  };
}

/** A grid whose cells are as close to square as whole numbers allow. `ratio` is the page's width / height. */
export function gridFor(ratio: number): Grid {
  let best: Grid = { columns: LONG_SIDE.min, rows: LONG_SIDE.min };
  let bestMiss = Infinity;
  for (let long = LONG_SIDE.min; long <= LONG_SIDE.max; long++) {
    const short = Math.max(1, Math.round(long * Math.min(ratio, 1 / ratio)));
    const grid = ratio < 1 ? { columns: short, rows: long } : { columns: long, rows: short };
    const miss = Math.abs(Math.log(grid.columns / grid.rows / ratio));
    // A finer grid has to be clearly better, because more lines hide more of the text.
    if (miss < bestMiss - 0.005) [best, bestMiss] = [grid, miss];
  }
  return best;
}

export function cropBox(quad: Quad): Box {
  const xs = quad.map(({ x }) => x);
  const ys = quad.map(({ y }) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
