import { blur, SMOOTHING } from './edges';
import type { Gray, Spot } from './types';

/** The k in R = det M − k · (trace M)². The value OpenCV's guide uses. */
export const HARRIS_K = 0.04;
/** The window is this many pixels to each side, and the sum is taken twice, which fades it towards its border. */
const WINDOW_REACH = 3;
/** Two peaks are at least this far apart. */
const APART = 3;
/** Peaks weaker than this share of the strongest one are noise. */
const FAINTEST_SHARE = 1e-5;
/** How far around a corner `refine` looks, and how far it may move it. */
const REFINE_REACH = 5;
/** Pixels count less the further they are from the corner. */
const REFINE_WEIGHTS = Array.from({ length: REFINE_REACH + 1 }, (_, away) => Math.exp(-((away / REFINE_REACH) ** 2)));
const REFINE_ROUNDS = 20;
const REFINE_STILL = 0.01;

/** How fast brightness changes across and down, at each pixel. */
export interface Slopes {
  readonly width: number;
  readonly height: number;
  readonly across: Float32Array;
  readonly down: Float32Array;
}

/** The three different numbers in the matrix M, for a window around each pixel. */
export interface WindowSums {
  readonly acrossAcross: Float32Array;
  readonly acrossDown: Float32Array;
  readonly downDown: Float32Array;
}

export interface Peak extends Spot {
  readonly score: number;
}

/** Sobel slopes of the smoothed picture. */
export function measureSlopes(gray: Gray): Slopes {
  const { width, height } = gray;
  const { data } = blur(gray, SMOOTHING);
  const across = new Float32Array(data.length);
  const down = new Float32Array(data.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const falling = data[i + width + 1]! - data[i - width - 1]!;
      const rising = data[i - width + 1]! - data[i + width - 1]!;
      across[i] = (falling + rising + 2 * (data[i + 1]! - data[i - 1]!)) / 8;
      down[i] = (falling - rising + 2 * (data[i + width]! - data[i - width]!)) / 8;
    }
  }
  return { width, height, across, down };
}

/** Adds up a square around each pixel with running sums, so a bigger square costs nothing extra. */
function sumSquares(values: Float32Array, width: number, height: number, reach: number): Float32Array {
  const rows = new Float32Array(values.length);
  for (let y = 0; y < height; y++) {
    const start = y * width;
    let sum = 0;
    for (let x = 0; x < Math.min(reach, width); x++) sum += values[start + x]!;
    for (let x = 0; x < width; x++) {
      if (x + reach < width) sum += values[start + x + reach]!;
      if (x > reach) sum -= values[start + x - reach - 1]!;
      rows[start + x] = sum;
    }
  }
  const out = new Float32Array(values.length);
  const sums = new Float64Array(width);
  for (let y = 0; y < Math.min(reach, height); y++) for (let x = 0; x < width; x++) sums[x]! += rows[y * width + x]!;
  for (let y = 0; y < height; y++) {
    const [to, coming, going] = [y * width, (y + reach) * width, (y - reach - 1) * width];
    if (coming < values.length) for (let x = 0; x < width; x++) sums[x]! += rows[coming + x]!;
    if (going >= 0) for (let x = 0; x < width; x++) sums[x]! -= rows[going + x]!;
    for (let x = 0; x < width; x++) out[to + x] = sums[x]!;
  }
  return out;
}

export function sumWindows({ width, height, across, down }: Slopes): WindowSums {
  const twice = (values: Float32Array): Float32Array =>
    sumSquares(sumSquares(values, width, height, WINDOW_REACH), width, height, WINDOW_REACH);
  return {
    acrossAcross: twice(across.map((value) => value * value)),
    acrossDown: twice(across.map((value, i) => value * down[i]!)),
    downDown: twice(down.map((value) => value * value)),
  };
}

/** R from the three numbers in M: large at a corner, negative on an edge, near zero where nothing changes. */
export const scoreOf = (xx: number, xy: number, yy: number): number => xx * yy - xy * xy - HARRIS_K * (xx + yy) ** 2;

export function cornerScores(slopes: Slopes): Float32Array {
  const { acrossAcross, acrossDown, downDown } = sumWindows(slopes);
  return acrossAcross.map((xx, i) => scoreOf(xx, acrossDown[i]!, downDown[i]!));
}

/** The places that score higher than everything around them, best first. */
export function findPeaks(scores: Float32Array, width: number, height: number, limit: number): Peak[] {
  const lowest = scores.reduce((most, score) => Math.max(most, score), 0) * FAINTEST_SHARE;
  const isPeak = (x: number, y: number, here: number): boolean => {
    for (let ny = Math.max(0, y - APART); ny <= Math.min(height - 1, y + APART); ny++) {
      for (let nx = Math.max(0, x - APART); nx <= Math.min(width - 1, x + APART); nx++) {
        const there = scores[ny * width + nx]!;
        // Of two equal neighbours, the first one counts.
        if (there > here || (there === here && (ny < y || (ny === y && nx < x)))) return false;
      }
    }
    return true;
  };
  const peaks: Peak[] = [];
  for (let y = APART; y < height - APART; y++) {
    for (let x = APART; x < width - APART; x++) {
      const score = scores[y * width + x]!;
      if (score > lowest && isPeak(x, y, score)) peaks.push({ x: x + 0.5, y: y + 0.5, score });
    }
  }
  return peaks.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Where the edges around a corner really meet, between pixels. Every slope near a corner points
 * straight across an edge that runs to it, and this finds the spot that fits all of them best.
 */
export function refine({ width, height, across, down }: Slopes, corner: Spot): Spot {
  let spot: Spot = { x: corner.x, y: corner.y };
  for (let round = 0; round < REFINE_ROUNDS; round++) {
    let [xx, xy, yy, toX, toY] = [0, 0, 0, 0, 0];
    const [middleX, middleY] = [Math.floor(spot.x), Math.floor(spot.y)];
    for (let dy = -REFINE_REACH; dy <= REFINE_REACH; dy++) {
      for (let dx = -REFINE_REACH; dx <= REFINE_REACH; dx++) {
        const x = middleX + dx;
        const y = middleY + dy;
        if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
        const weight = REFINE_WEIGHTS[Math.abs(dx)]! * REFINE_WEIGHTS[Math.abs(dy)]!;
        const sx = across[y * width + x]!;
        const sy = down[y * width + x]!;
        const a = sx * sx * weight;
        const b = sx * sy * weight;
        const c = sy * sy * weight;
        xx += a;
        xy += b;
        yy += c;
        toX += a * (x + 0.5) + b * (y + 0.5);
        toY += b * (x + 0.5) + c * (y + 0.5);
      }
    }
    const size = xx * yy - xy * xy;
    // Only one edge here, or none: the spot could be anywhere along it.
    if (!(size > 1e-6 * (xx + yy) ** 2)) return corner;
    const next = { x: (yy * toX - xy * toY) / size, y: (xx * toY - xy * toX) / size };
    const step = Math.hypot(next.x - spot.x, next.y - spot.y);
    if (Math.hypot(next.x - corner.x, next.y - corner.y) > REFINE_REACH) return corner;
    spot = next;
    if (step < REFINE_STILL) break;
  }
  return spot;
}
