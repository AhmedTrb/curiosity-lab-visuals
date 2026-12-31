import { RADIANS } from './flat-maps';

/**
 * A made-up satellite photo, and the real way to move it onto an upright grid: every new square copies the nearest old pixel.
 * Distances are in pixels from the middle, x to the right and y down.
 */

/** Pixels along each side of the photo, and squares along each side of the grid. The slanted photo covers the whole grid. */
export const PHOTO_CELLS = 16;
export const GRID_CELLS = 12;
/** Clockwise, because the satellite comes from the upper right. */
export const SLANT = 18 * RADIANS;

export interface Spot {
  readonly x: number;
  readonly y: number;
}
export interface Cell {
  readonly column: number;
  readonly row: number;
}

/** The middle of a column or row, counted from the middle of all of them. */
export const middleOf = (index: number, count: number): number => index + 0.5 - count / 2;

/** Turns a spot clockwise around the middle. */
export function turnPhoto({ x, y }: Spot, angle: number): Spot {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** The photo pixel that lies under the middle of a square of the grid. */
export function nearestPixel(column: number, row: number, slant: number): Cell {
  const { x, y } = turnPhoto({ x: middleOf(column, GRID_CELLS), y: middleOf(row, GRID_CELLS) }, -slant);
  return { column: Math.floor(x + PHOTO_CELLS / 2), row: Math.floor(y + PHOTO_CELLS / 2) };
}

/** The pixel that each square copies, row by row. */
export const SOURCES: readonly Cell[] = Array.from({ length: GRID_CELLS ** 2 }, (_, i) =>
  nearestPixel(i % GRID_CELLS, Math.floor(i / GRID_CELLS), SLANT),
);

/** The first squares come one by one, so that the reader sees what happens. The rest follow quickly. */
export function squaresFilled(progress: number): number {
  return Math.ceil(SOURCES.length * progress ** 2.6);
}

export interface Shade {
  readonly ground: 'sea' | 'land' | 'ice';
  /** How much paler than the ground's own colour, 0 to 1. */
  readonly light: number;
}

const ICEBERGS = [
  { x: -4.7, y: -5, size: 1.5 },
  { x: -2.6, y: -2.2, size: 1.1 },
  { x: -2.9, y: 2.4, size: 0.9 },
  { x: -5.6, y: 3.8, size: 1.5 },
  { x: -6.6, y: -0.6, size: 0.9 },
];

/** What the satellite sees at a spot: a coast with snowy hills, and icebergs in the sea. */
function groundAt({ x, y }: Spot): Shade['ground'] {
  const height = x + 1.7 * Math.sin(y * 0.62 + 0.6) + 0.8 * Math.sin(y * 1.5) - 0.12 * y;
  if (height > 4.6 + 0.9 * Math.sin(y * 1.1)) return 'ice';
  if (height > 0) return 'land';
  return ICEBERGS.some((berg) => Math.hypot(berg.x - x, berg.y - y) < berg.size) ? 'ice' : 'sea';
}

/** No two neighbours are quite the same, as in a real photo. */
const grain = (column: number, row: number) => ((column * 37 + row * 61 + column * row * 7) % 11) / 10;

/** The photo, row by row. */
export const PHOTO: readonly Shade[] = Array.from({ length: PHOTO_CELLS ** 2 }, (_, i) => {
  const [column, row] = [i % PHOTO_CELLS, Math.floor(i / PHOTO_CELLS)];
  const seen = turnPhoto({ x: middleOf(column, PHOTO_CELLS), y: middleOf(row, PHOTO_CELLS) }, SLANT);
  return { ground: groundAt(seen), light: grain(column, row) };
});
