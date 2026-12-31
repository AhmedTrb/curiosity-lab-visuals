import { during } from './earth-shape';
import type { Colour } from './one-strip-map';
import { GRID_CELLS, middleOf, PHOTO, PHOTO_CELLS, SLANT, SOURCES, squaresFilled, type Cell } from './one-strip-photo';

type Context = CanvasRenderingContext2D;

/** Pixels are drawn a little smaller than their place, so that each one can be seen. */
const GAP = 0.06;
const FADED = 0.35;

/** Adds pale light to a ground. Ice starts out almost white. */
const LIGHT = { sea: { ink: 0, more: 0.09 }, land: { ink: 0.14, more: 0.14 }, ice: { ink: 0.76, more: 0.24 } } as const;

/** One pixel of the photo, on a drawing whose unit is one pixel. */
function drawPixel(ctx: Context, colour: Colour, source: Cell, x: number, y: number) {
  const { ground, light } = PHOTO[source.row * PHOTO_CELLS + source.column]!;
  const { ink, more } = LIGHT[ground];
  const alpha = ctx.globalAlpha;
  const square = [x - 0.5 + GAP / 2, y - 0.5 + GAP / 2, 1 - GAP, 1 - GAP] as const;
  ctx.fillStyle = colour(ground === 'land' ? 'land' : 'sea');
  ctx.fillRect(...square);
  ctx.globalAlpha = alpha * (ink + more * light);
  ctx.fillStyle = colour('ink');
  ctx.fillRect(...square);
  ctx.globalAlpha = alpha;
}

function outline(ctx: Context, colour: string, x: number, y: number, size: number, width: number) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.strokeRect(x - size / 2, y - size / 2, size, size);
}

/** Seen from above, with its panels across the track. */
function drawSatellite(ctx: Context, colour: Colour, y: number) {
  ctx.save();
  ctx.translate(0, y);
  ctx.fillStyle = colour('sphere');
  for (const x of [-3.1, 0.95]) ctx.fillRect(x, -0.5, 2.15, 1);
  ctx.strokeStyle = colour('paper');
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  for (const x of [-2.4, -1.65, 1.65, 2.4]) {
    ctx.moveTo(x, -0.5);
    ctx.lineTo(x, 0.5);
  }
  ctx.stroke();
  ctx.fillStyle = colour('ink');
  ctx.fillRect(-1, -0.12, 2, 0.24);
  ctx.fillRect(-0.62, -0.85, 1.24, 1.7);
  ctx.restore();
}

/** Where the satellite is, in pixels from the middle. The photo has all its rows when it passes the last one. */
const trackAt = (scan: number) => -PHOTO_CELLS / 2 - 3 + scan * (PHOTO_CELLS + 7);

/** How far each part of the story is, 0 to 1. */
export interface PhotoMoment {
  /** The satellite flies over, and takes the photo row by row. */
  readonly scan: number;
  /** The upright grid appears. */
  readonly grid: number;
  /** Its squares are filled. */
  readonly refill: number;
}

/** The photo and the grid, around the middle of the drawing. `size` is the width of one pixel. */
export function drawPhoto(ctx: Context, colour: Colour, { x, y }: { x: number; y: number }, size: number, { scan, grid, refill }: PhotoMoment) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  const alpha = ctx.globalAlpha;

  ctx.save();
  ctx.rotate(SLANT);
  ctx.globalAlpha = alpha * (1 - (1 - FADED) * grid);
  const track = trackAt(scan);
  for (let row = 0; row < PHOTO_CELLS; row++) {
    const middle = middleOf(row, PHOTO_CELLS);
    if (middle > track) break;
    for (let column = 0; column < PHOTO_CELLS; column++) drawPixel(ctx, colour, { column, row }, middleOf(column, PHOTO_CELLS), middle);
  }
  ctx.globalAlpha = alpha;
  if (scan > 0 && scan < 1) {
    const half = PHOTO_CELLS / 2;
    if (Math.abs(track) < half) {
      ctx.fillStyle = colour('ink');
      ctx.fillRect(-half, track - 0.12, PHOTO_CELLS, 0.24);
    }
    drawSatellite(ctx, colour, track);
  }
  ctx.restore();

  const filled = squaresFilled(refill);
  for (let i = 0; i < filled; i++) drawPixel(ctx, colour, SOURCES[i]!, middleOf(i % GRID_CELLS, GRID_CELLS), middleOf(Math.floor(i / GRID_CELLS), GRID_CELLS));
  drawEmptyGrid(ctx, colour, alpha * grid, during(refill, 0.6, 1));
  if (filled > 0 && refill < 1) markCopy(ctx, colour, filled - 1);
  ctx.restore();
}

function drawEmptyGrid(ctx: Context, colour: Colour, alpha: number, done: number) {
  if (alpha <= 0) return;
  const before = ctx.globalAlpha;
  const half = GRID_CELLS / 2;
  ctx.strokeStyle = colour('sphere');
  if (done < 1) {
    ctx.globalAlpha = alpha * 0.5 * (1 - done);
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    for (let i = 1 - half; i < half; i++) {
      ctx.moveTo(i, -half);
      ctx.lineTo(i, half);
      ctx.moveTo(-half, i);
      ctx.lineTo(half, i);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  outline(ctx, colour('sphere'), 0, 0, GRID_CELLS, 0.18);
  ctx.globalAlpha = before;
}

/** Rings the square that is being filled, and the old pixel that it copies. */
function markCopy(ctx: Context, colour: Colour, index: number) {
  const source = SOURCES[index]!;
  outline(ctx, colour('sphere'), middleOf(index % GRID_CELLS, GRID_CELLS), middleOf(Math.floor(index / GRID_CELLS), GRID_CELLS), 1, 0.16);
  ctx.save();
  ctx.rotate(SLANT);
  outline(ctx, colour('ink'), middleOf(source.column, PHOTO_CELLS), middleOf(source.row, PHOTO_CELLS), 1, 0.12);
  ctx.restore();
}
