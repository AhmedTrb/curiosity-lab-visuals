import type { EdgeMap, Gray, Pixels } from './types';

/** How far the picture is smoothed before looking for edges, in pixels. */
export const SMOOTHING = 1.2;
/** Weak edges count from this share of the cut-off, when they are joined to a strong one. */
export const WEAK_SHARE = 0.5;
/** Smoothing spreads a step out. This turns its steepest slope back into the size of the step. */
export const SLOPE_TO_JUMP = Math.sqrt(2 * Math.PI) * Math.hypot(SMOOTHING, 0.75);
/** This share of all ridges, from the faintest up, is taken to be grain and specks. */
const GRAIN_SHARE = 0.3;
const ABOVE_GRAIN = 4;
const LOWEST_CUTOFF = 14;
const HIGHEST_CUTOFF = 90;

export function toGray({ width, height, data }: Pixels): Gray {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
  }
  return { width, height, data: gray };
}

/** For each of `from` pixels in a row: the first of `to` pixels it lies in, and how much of it lies there. */
function shareOut(from: number, to: number): { first: Int32Array; share: Float64Array } {
  const first = Int32Array.from({ length: from }, (_, i) => Math.min(to - 1, Math.floor((i * to) / from)));
  const share = Float64Array.from({ length: from }, (_, i) => {
    const isLast = first[i] === to - 1;
    return isLast ? 1 : Math.min(1, ((first[i]! + 1) * from) / to - i);
  });
  return { first, share };
}

/** A smaller copy whose longest side is at most `longest`. Each pixel is the average of the ones it covers. */
export function shrink(pixels: Pixels, longest: number): Pixels {
  const by = Math.min(1, longest / Math.max(pixels.width, pixels.height));
  if (by === 1) return pixels;
  const width = Math.max(1, Math.round(pixels.width * by));
  const height = Math.max(1, Math.round(pixels.height * by));
  const sums = new Float64Array(width * height * 3);
  // Each photo pixel is shared between the one or two small pixels it lies in, across and down.
  const columns = shareOut(pixels.width, width);
  const rows = shareOut(pixels.height, height);
  const row = new Float64Array((width + 1) * 3);
  for (let y = 0; y < pixels.height; y++) {
    row.fill(0);
    for (let x = 0; x < pixels.width; x++) {
      const from = (y * pixels.width + x) * 4;
      const to = columns.first[x]! * 3;
      const share = columns.share[x]!;
      for (let c = 0; c < 3; c++) {
        const value = pixels.data[from + c]!;
        row[to + c]! += value * share;
        row[to + 3 + c]! += value * (1 - share);
      }
    }
    const to = rows.first[y]! * width * 3;
    const share = rows.share[y]!;
    for (let i = 0; i < width * 3; i++) {
      sums[to + i]! += row[i]! * share;
      if (share < 1) sums[to + width * 3 + i]! += row[i]! * (1 - share);
    }
  }
  const area = (pixels.width / width) * (pixels.height / height);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = sums[i * 3 + c]! / area;
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

/** Gaussian smoothing, first along rows and then along columns. */
export function blur({ width, height, data }: Gray, sigma: number): Gray {
  const reach = Math.ceil(sigma * 3);
  const weights = Float32Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  const pass = (from: Float32Array, length: number, lines: number, step: number, nextLine: number): Float32Array => {
    const out = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      for (let i = 0; i < length; i++) {
        let sum = 0;
        if (i >= reach && i < length - reach) {
          let at = line * nextLine + (i - reach) * step;
          for (let k = 0; k <= reach * 2; k++, at += step) sum += from[at]! * weights[k]!;
          out[line * nextLine + i * step] = sum / total;
          continue;
        }
        // Past the border the picture goes on with its last pixel.
        for (let k = -reach; k <= reach; k++) {
          const at = i + k < 0 ? 0 : i + k >= length ? length - 1 : i + k;
          sum += from[line * nextLine + at * step]! * weights[k + reach]!;
        }
        out[line * nextLine + i * step] = sum / total;
      }
    }
    return out;
  };
  return { width, height, data: pass(pass(data, width, height, 1, width), height, width, width, 1) };
}

/** Canny's first steps: smooth, measure how fast brightness changes, and keep only the ridge of each edge. */
export function findEdges(gray: Gray): EdgeMap {
  const { width, height } = gray;
  const { data } = blur(gray, SMOOTHING);
  const slopeX = new Float32Array(data.length);
  const slopeY = new Float32Array(data.length);
  const slope = new Float32Array(data.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const [a, b, c] = [data[i - width - 1]!, data[i - width]!, data[i - width + 1]!];
      const [d, f] = [data[i - 1]!, data[i + 1]!];
      const [g, h, k] = [data[i + width - 1]!, data[i + width]!, data[i + width + 1]!];
      slopeX[i] = (c + 2 * f + k - a - 2 * d - g) / 8;
      slopeY[i] = (g + 2 * h + k - a - 2 * b - c) / 8;
      slope[i] = Math.hypot(slopeX[i]!, slopeY[i]!);
    }
  }
  const strength = new Float32Array(data.length);
  const angle = new Float32Array(data.length);
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x;
      const here = slope[i]!;
      if (here < 0.01) continue;
      // Compare with the slope one step ahead and one step back, blended between neighbours.
      const [sx, sy] = [slopeX[i]!, slopeY[i]!];
      const isSteep = Math.abs(sy) > Math.abs(sx);
      const along = isSteep ? Math.sign(sy) * width : Math.sign(sx);
      const aside = isSteep ? Math.sign(sx) : Math.sign(sy) * width;
      const t = isSteep ? Math.abs(sx / sy) : Math.abs(sy / sx);
      const ahead = slope[i + along]! * (1 - t) + slope[i + along + aside]! * t;
      const back = slope[i - along]! * (1 - t) + slope[i - along - aside]! * t;
      if (here > ahead && here >= back) {
        strength[i] = here * SLOPE_TO_JUMP;
        angle[i] = Math.atan2(sy, sx);
      }
    }
  }
  return { width, height, strength, angle };
}

/** 1 for each pixel that counts as an edge: the strong ones, and weaker ones joined to them. */
export function edgesAbove({ width, height, strength }: EdgeMap, cutoff: number): Uint8Array {
  const on = new Uint8Array(strength.length);
  const weak = Math.max(cutoff * WEAK_SHARE, Number.MIN_VALUE);
  const queue: number[] = [];
  for (let i = 0; i < strength.length; i++) {
    if (strength[i]! >= cutoff && strength[i]! > 0) {
      on[i] = 1;
      queue.push(i);
    }
  }
  while (queue.length > 0) {
    const i = queue.pop()!;
    const x = i % width;
    const y = (i - x) / width;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
        const next = ny * width + nx;
        if (on[next] || strength[next]! < weak) continue;
        on[next] = 1;
        queue.push(next);
      }
    }
  }
  return on;
}

/** A cut-off that fits this picture: well above its usual specks and grain. */
export function pickCutoff({ strength }: EdgeMap): number {
  const ridges = strength.filter((value) => value > 0).sort();
  if (ridges.length === 0) return LOWEST_CUTOFF;
  const usual = ridges[Math.floor(ridges.length * GRAIN_SHARE)]!;
  return Math.round(Math.min(HIGHEST_CUTOFF, Math.max(LOWEST_CUTOFF, usual * ABOVE_GRAIN)));
}
