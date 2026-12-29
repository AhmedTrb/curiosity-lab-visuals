import type { FlatPage, Pixels, Quad, Spot } from './types';

/** A 3 by 3 matrix, row by row. */
export type Homography = readonly [number, number, number, number, number, number, number, number, number];

/** Below this, a pair of sides counts as parallel and the tilt says nothing about the proportions. */
const PARALLEL = 0.015;
/** Focal lengths a real camera could have, compared with the photo's longest side. */
const FOCAL_RANGE = [0.35, 5] as const;
const MAX_SAMPLES = 4;

const distance = (a: Spot, b: Spot): number => Math.hypot(b.x - a.x, b.y - a.y);

export function rectangle(width: number, height: number): Quad {
  return [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
}

export function scaleQuad(quad: Quad, by: number): Quad {
  const scale = ({ x, y }: Spot): Spot => ({ x: x * by, y: y * by });
  return [scale(quad[0]), scale(quad[1]), scale(quad[2]), scale(quad[3])];
}

function multiply(a: Homography, b: Homography): Homography {
  const cell = (row: number, column: number): number =>
    a[row * 3]! * b[column]! + a[row * 3 + 1]! * b[column + 3]! + a[row * 3 + 2]! * b[column + 6]!;
  return [cell(0, 0), cell(0, 1), cell(0, 2), cell(1, 0), cell(1, 1), cell(1, 2), cell(2, 0), cell(2, 1), cell(2, 2)];
}

/** The map that goes the other way. */
export function invert(h: Homography): Homography {
  const [a, b, c, d, e, f, g, i, j] = h;
  const size = a * (e * j - f * i) - b * (d * j - f * g) + c * (d * i - e * g);
  return [
    (e * j - f * i) / size, (c * i - b * j) / size, (b * f - c * e) / size,
    (f * g - d * j) / size, (a * j - c * g) / size, (c * d - a * f) / size,
    (d * i - e * g) / size, (b * g - a * i) / size, (a * e - b * d) / size,
  ];
}

/** Sends the square from (0, 0) to (1, 1) onto the four corners. */
function fromUnitSquare([p, q, r, s]: Quad): Homography {
  const sumX = p.x - q.x + r.x - s.x;
  const sumY = p.y - q.y + r.y - s.y;
  const [ax, ay, bx, by] = [q.x - r.x, q.y - r.y, s.x - r.x, s.y - r.y];
  const size = ax * by - bx * ay;
  const g = (sumX * by - bx * sumY) / size;
  const h = (ax * sumY - sumX * ay) / size;
  return [q.x - p.x + g * q.x, s.x - p.x + h * s.x, p.x, q.y - p.y + g * q.y, s.y - p.y + h * s.y, p.y, g, h, 1];
}

/** The one map between two views of a flat surface that sends each corner of `from` to the same corner of `to`. */
export function homographyBetween(from: Quad, to: Quad): Homography {
  return multiply(fromUnitSquare(to), invert(fromUnitSquare(from)));
}

export function applyHomography(h: Homography, { x, y }: Spot): Spot {
  const depth = h[6] * x + h[7] * y + h[8];
  return { x: (h[0] * x + h[1] * y + h[2]) / depth, y: (h[3] * x + h[4] * y + h[5]) / depth };
}

/** Adds the colour at (x, y), blended from the four nearest pixels, to `sum`. */
function addSample({ width, height, data }: Pixels, x: number, y: number, sum: Float64Array): void {
  const px = Math.min(Math.max(x - 0.5, 0), width - 1);
  const py = Math.min(Math.max(y - 0.5, 0), height - 1);
  const left = Math.floor(px);
  const top = Math.floor(py);
  const tx = px - left;
  const ty = py - top;
  const a = (top * width + left) * 4;
  const b = left + 1 < width ? a + 4 : a;
  const down = top + 1 < height ? width * 4 : 0;
  for (let i = 0; i < 3; i++) {
    const upper = data[a + i]! * (1 - tx) + data[b + i]! * tx;
    const lower = data[a + down + i]! * (1 - tx) + data[b + down + i]! * tx;
    sum[i]! += upper * (1 - ty) + lower * ty;
  }
}

/** Fills a page by asking, for each of its pixels, where in the photo to look. */
function resample(
  photo: Pixels,
  quad: Quad,
  width: number,
  height: number,
  /** Writes the place in the photo to `at`. */
  look: (x: number, y: number, at: Float64Array) => void,
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  // When the page shrinks, one look per pixel would skip photo pixels, so take the average of several.
  const shrink = Math.max(distance(quad[0], quad[1]) / width, distance(quad[2], quad[3]) / width,
    distance(quad[1], quad[2]) / height, distance(quad[3], quad[0]) / height);
  const samples = Math.min(MAX_SAMPLES, Math.max(1, Math.round(shrink)));
  const at = new Float64Array(2);
  const sum = new Float64Array(3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      sum.fill(0);
      for (let i = 0; i < samples * samples; i++) {
        look(x + ((i % samples) + 0.5) / samples, y + (Math.floor(i / samples) + 0.5) / samples, at);
        addSample(photo, at[0]!, at[1]!, sum);
      }
      const to = (y * width + x) * 4;
      for (let i = 0; i < 3; i++) data[to + i] = sum[i]! / (samples * samples);
      data[to + 3] = 255;
    }
  }
  return { width, height, data };
}

/** Undoes the tilt. `quad` is in pixels of `pixels`. */
export function flatten(pixels: Pixels, quad: Quad, width: number, height: number): Pixels {
  const h = homographyBetween(rectangle(width, height), quad);
  return resample(pixels, quad, width, height, (x, y, at) => {
    const depth = h[6] * x + h[7] * y + h[8];
    at[0] = (h[0] * x + h[1] * y + h[2]) / depth;
    at[1] = (h[3] * x + h[4] * y + h[5]) / depth;
  });
}

/** Where a spot of the page lands when the space between the corners is shared out evenly. */
export function stretchSpot(quad: Quad, across: number, down: number): Spot {
  const [p, q, r, s] = quad;
  const blend = (a: number, b: number, c: number, d: number): number =>
    (a * (1 - across) + b * across) * (1 - down) + (d * (1 - across) + c * across) * down;
  return { x: blend(p.x, q.x, r.x, s.x), y: blend(p.y, q.y, r.y, s.y) };
}

/** The wrong way: the outline comes out right, and the inside is unevenly spaced. */
export function stretch(pixels: Pixels, quad: Quad, width: number, height: number): Pixels {
  return resample(pixels, quad, width, height, (x, y, at) => {
    const spot = stretchSpot(quad, x / width, y / height);
    at[0] = spot.x;
    at[1] = spot.y;
  });
}

/** Draws a flat page tilted into a quad. Changes `target`, and leaves the pixels outside the quad alone. */
export function paintOnto(target: Pixels, page: Pixels, quad: Quad): void {
  const h = homographyBetween(quad, rectangle(page.width, page.height));
  const xs = quad.map(({ x }) => x);
  const ys = quad.map(({ y }) => y);
  const left = Math.max(0, Math.floor(Math.min(...xs)) - 1);
  const right = Math.min(target.width, Math.ceil(Math.max(...xs)) + 1);
  const top = Math.max(0, Math.floor(Math.min(...ys)) - 1);
  const bottom = Math.min(target.height, Math.ceil(Math.max(...ys)) + 1);
  // For each side, how far inside a spot is: a·x + b·y + c.
  const sides = quad.map((from, i) => {
    const to = quad[(i + 1) % 4]!;
    const size = distance(from, to) || 1;
    const a = (from.y - to.y) / size;
    const b = (to.x - from.x) / size;
    return [a, b, -a * from.x - b * from.y] as const;
  });
  const sum = new Float64Array(3);
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      let inside = 1;
      for (const [a, b, c] of sides) inside = Math.min(inside, a * px + b * py + c + 0.5);
      if (inside <= 0) continue;
      const depth = h[6] * px + h[7] * py + h[8];
      sum.fill(0);
      addSample(page, (h[0] * px + h[1] * py + h[2]) / depth, (h[3] * px + h[4] * py + h[5]) / depth, sum);
      const to = (y * target.width + x) * 4;
      for (let i = 0; i < 3; i++) target.data[to + i] = target.data[to + i]! * (1 - inside) + sum[i]! * inside;
      target.data[to + 3] = Math.max(target.data[to + 3]!, inside * 255);
    }
  }
}

type Triple = readonly [number, number, number];
const cross = (a: Triple, b: Triple): Triple => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Width / height from the tilt (Zhang and He, 2002), or undefined when the tilt doesn't tell. */
function ratioFromTilt(quad: Quad, width: number, height: number): number | undefined {
  const [m1, m2, m4, m3] = quad.map(({ x, y }): Triple => [x - width / 2, y - height / 2, 1]) as [Triple, Triple, Triple, Triple];
  const diagonal = cross(m1, m4);
  const k2 = dot(diagonal, m3) / dot(cross(m2, m4), m3);
  const k3 = dot(diagonal, m2) / dot(cross(m3, m4), m2);
  if (Math.abs(k2 - 1) < PARALLEL || Math.abs(k3 - 1) < PARALLEL) return undefined;
  const n2: Triple = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1];
  const n3: Triple = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1];
  const focal2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  const longest = Math.max(width, height);
  if (!(focal2 > (FOCAL_RANGE[0] * longest) ** 2 && focal2 < (FOCAL_RANGE[1] * longest) ** 2)) return undefined;
  const length2 = (n: Triple): number => (n[0] ** 2 + n[1] ** 2) / focal2 + n[2] ** 2;
  return Math.sqrt(length2(n2) / length2(n3));
}

/** The page's true width / height. `width` and `height` are the photo's, in the same pixels as `quad`. */
export function pageRatio(quad: Quad, width: number, height: number): { ratio: number; ratioFrom: 'tilt' | 'sides' } {
  const tilt = ratioFromTilt(quad, width, height);
  if (tilt !== undefined) return { ratio: tilt, ratioFrom: 'tilt' };
  const [p, q, r, s] = quad;
  return { ratio: (distance(p, q) + distance(s, r)) / (distance(p, s) + distance(q, r)), ratioFrom: 'sides' };
}

/** Pixels for the flat page: the limit at most, and no more than the photo has to give. */
export function flatSize(quad: Quad, ratio: number, limit: number): { width: number; height: number } {
  const [p, q, r, s] = quad;
  const wide = Math.max(distance(p, q), distance(s, r));
  const tall = Math.max(distance(p, s), distance(q, r));
  const longest = Math.min(limit, Math.max(wide, tall));
  return {
    width: Math.max(1, Math.round(longest * Math.min(1, ratio))),
    height: Math.max(1, Math.round(longest * Math.min(1, 1 / ratio))),
  };
}

/** The page as if seen from straight above, in its true proportions. `quad` is in pixels of `photo`. */
export function flattenPage(photo: Pixels, quad: Quad, limit: number): FlatPage {
  const { ratio, ratioFrom } = pageRatio(quad, photo.width, photo.height);
  const { width, height } = flatSize(quad, ratio, limit);
  return { page: flatten(photo, quad, width, height), ratio, ratioFrom };
}

/** The same place in a bigger or smaller copy of the picture. */
export function moveToCopy(quad: Quad, from: { width: number; height: number }, to: { width: number; height: number }): Quad {
  const move = ({ x, y }: Spot): Spot => ({ x: (x * to.width) / from.width, y: (y * to.height) / from.height });
  return [move(quad[0]), move(quad[1]), move(quad[2]), move(quad[3])];
}
