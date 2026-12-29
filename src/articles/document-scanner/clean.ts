import type { CleanPage, Pixels } from './types';

/** About this many cells along the longest side. */
const CELLS = 66;
const MIN_CELL = 6;
/** The brightest part of each cell counts as bare paper. */
const PAPER_SHARE = 0.25;
/** Cells with no paper in them, such as in a logo, borrow their light from this far around. */
const CLOSE_REACH = 3;
/** From Zhang and He: how the last bit of grey is pushed to white. */
const CURVE_POWER = 0.75;
const MIN_LIGHT = 8;

/** A small grid of colours: three numbers per cell. */
interface Grid {
  readonly columns: number;
  readonly rows: number;
  readonly colours: Float32Array;
}

/** The average colour of the brightest quarter of each cell. */
function paperColours({ width, height, data }: Pixels): Grid {
  const cell = Math.max(MIN_CELL, Math.max(width, height) / CELLS);
  const columns = Math.max(1, Math.round(width / cell));
  const rows = Math.max(1, Math.round(height / cell));
  const colours = new Float32Array(columns * rows * 3);
  const counts = new Uint32Array(256);
  const sums = new Float64Array(256 * 3);
  for (let i = 0; i < columns * rows; i++) {
    const column = i % columns;
    const row = Math.floor(i / columns);
    const [left, right] = [Math.floor((column * width) / columns), Math.floor(((column + 1) * width) / columns)];
    const [top, bottom] = [Math.floor((row * height) / rows), Math.floor(((row + 1) * height) / rows)];
    counts.fill(0);
    sums.fill(0);
    for (let y = top; y < bottom; y++) {
      for (let at = (y * width + left) * 4; at < (y * width + right) * 4; at += 4) {
        const level = (data[at]! * 77 + data[at + 1]! * 150 + data[at + 2]! * 29) >> 8;
        counts[level]!++;
        for (let c = 0; c < 3; c++) sums[level * 3 + c]! += data[at + c]!;
      }
    }
    const wanted = Math.max(1, (right - left) * (bottom - top) * PAPER_SHARE);
    let taken = 0;
    for (let level = 255; level >= 0 && taken < wanted; level--) {
      taken += counts[level]!;
      for (let c = 0; c < 3; c++) colours[i * 3 + c]! += sums[level * 3 + c]!;
    }
    for (let c = 0; c < 3; c++) colours[i * 3 + c]! /= Math.max(1, taken);
  }
  return { columns, rows, colours };
}

/** Replaces each cell by a mix of the cells along one direction. `mix` gets the numbers in order. */
function alongLines(grid: Grid, reach: number, isAcross: boolean, mix: (values: number[]) => number): Grid {
  const { columns, rows } = grid;
  const colours = new Float32Array(grid.colours.length);
  const values: number[] = [];
  for (let i = 0; i < colours.length; i++) {
    const c = i % 3;
    const column = Math.floor(i / 3) % columns;
    const row = Math.floor(i / 3 / columns);
    values.length = 0;
    for (let step = -reach; step <= reach; step++) {
      const x = isAcross ? Math.min(columns - 1, Math.max(0, column + step)) : column;
      const y = isAcross ? row : Math.min(rows - 1, Math.max(0, row + step));
      values.push(grid.colours[(y * columns + x) * 3 + c]!);
    }
    colours[i] = mix(values);
  }
  return { columns, rows, colours };
}

const both = (grid: Grid, reach: number, mix: (values: number[]) => number): Grid =>
  alongLines(alongLines(grid, reach, true, mix), reach, false, mix);

/** The light on the paper, without the ink: the paper's colour in each cell, with holes filled, then smoothed. */
function findLight(pixels: Pixels): Pixels {
  const { width, height } = pixels;
  const raw = paperColours(pixels);
  // Growing the bright cells and shrinking them again fills dark holes and leaves shadow edges in place.
  const filled = both(both(raw, CLOSE_REACH, (v) => Math.max(...v)), CLOSE_REACH, (v) => Math.min(...v));
  const { columns, rows, colours } = both(filled, 1, ([a, b, c]) => (a! + 2 * b! + c!) / 4);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(Math.max(((y + 0.5) * rows) / height - 0.5, 0), rows - 1);
    const top = Math.floor(gy);
    const ty = gy - top;
    const down = top + 1 < rows ? columns * 3 : 0;
    for (let x = 0; x < width; x++) {
      const gx = Math.min(Math.max(((x + 0.5) * columns) / width - 0.5, 0), columns - 1);
      const left = Math.floor(gx);
      const tx = gx - left;
      const a = (top * columns + left) * 3;
      const b = left + 1 < columns ? a + 3 : a;
      const to = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const upper = colours[a + c]! * (1 - tx) + colours[b + c]! * tx;
        const lower = colours[a + down + c]! * (1 - tx) + colours[b + down + c]! * tx;
        data[to + c] = upper * (1 - ty) + lower * ty;
      }
      data[to + 3] = 255;
    }
  }
  return { width, height, data };
}

/** An S-curve from 0 to 1 that pushes nearly white to white. */
export const sCurve = (value: number): number => 0.5 - 0.5 * Math.cos(Math.PI * value ** CURVE_POWER);

const CURVE_STEPS = 1024;
const CURVE = Uint8ClampedArray.from({ length: CURVE_STEPS + 1 }, (_, i) => 255 * sCurve(i / CURVE_STEPS));

/** Photo = light × paper, so dividing by the light leaves the paper. */
export function cleanUp(pixels: Pixels): CleanPage {
  const light = findLight(pixels);
  const data = new Uint8ClampedArray(pixels.data.length);
  for (let i = 0; i < data.length; i++) {
    data[i] = i % 4 === 3
      ? 255
      : CURVE[Math.round(Math.min(1, pixels.data[i]! / Math.max(MIN_LIGHT, light.data[i]!)) * CURVE_STEPS)]!;
  }
  return { light, page: { width: pixels.width, height: pixels.height, data } };
}

/** The wrong way: everything darker than the cut-off (0 to 255) turns black, the rest white. */
export function blackOrWhite({ width, height, data }: Pixels, cutoff: number): Pixels {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const brightness = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    out.fill(brightness < cutoff ? 0 : 255, i, i + 3);
    out[i + 3] = 255;
  }
  return { width, height, data: out };
}
