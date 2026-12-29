import { blur, SLOPE_TO_JUMP, SMOOTHING, toGray } from './edges';
import type { Finding, Gray, Quad, Spot } from './types';

/** Sobel's weights add up to 8 times the change per pixel. Divided by 8, this turns them back into the size of the jump. */
export const SOBEL_TO_JUMP = SLOPE_TO_JUMP / 8;
/** How far from the middle of a side to look for its edge, in pixels. */
const NEAR_SIDE = 4;
/** Letters and bare paper are looked for in the middle part of the page. */
const MIDDLE_PART = 0.75;

/** Nine brightness values, row by row, as whole numbers. */
export type Patch = readonly [number, number, number, number, number, number, number, number, number];

export interface SobelSum {
  readonly right: number;
  readonly left: number;
  readonly below: number;
  readonly above: number;
  /** right - left and below - above */
  readonly across: number;
  readonly down: number;
  readonly together: number;
  readonly jump: number;
}

/** The brightness the scanner measures edges in: smoothed, so that grain doesn't count. */
export const smoothed = (finding: Finding): Gray => blur(toGray(finding.small), SMOOTHING);

export function patchAt({ width, data }: Gray, x: number, y: number): Patch {
  const at = (dx: number, dy: number): number => Math.round(data[(y + dy) * width + x + dx]!);
  return [at(-1, -1), at(0, -1), at(1, -1), at(-1, 0), at(0, 0), at(1, 0), at(-1, 1), at(0, 1), at(1, 1)];
}

export function sobel([a, b, c, d, , f, g, h, k]: Patch): SobelSum {
  const right = c + 2 * f + k;
  const left = a + 2 * d + g;
  const below = g + 2 * h + k;
  const above = a + 2 * b + c;
  const together = Math.hypot(right - left, below - above);
  return { right, left, below, above, across: right - left, down: below - above, together, jump: together * SOBEL_TO_JUMP };
}

export interface Places {
  readonly border: Spot;
  readonly letter: Spot;
  readonly paper: Spot;
}

/** Corners go round clockwise on screen. */
export const isInside = (quad: Quad, { x, y }: Spot): boolean =>
  quad.every((from, i) => {
    const to = quad[(i + 1) % 4]!;
    return (to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x) > 0;
  });

/** Three pixels worth comparing: on the page's left border, on the sharpest edge inside the page, and on bare paper. */
export function pickPlaces({ edges, small }: Finding, gray: Gray, corners: Quad): Places {
  const { width, height } = small;
  const [topLeft, , , bottomLeft] = corners;
  const side = { x: (topLeft.x + bottomLeft.x) / 2, y: (topLeft.y + bottomLeft.y) / 2 };
  const middle = { x: corners.reduce((sum, { x }) => sum + x, 0) / 4, y: corners.reduce((sum, { y }) => sum + y, 0) / 4 };
  const inner = corners.map(({ x, y }) => ({
    x: middle.x + (x - middle.x) * MIDDLE_PART,
    y: middle.y + (y - middle.y) * MIDDLE_PART,
  })) as unknown as Quad;

  const best = { border: -1, letter: -1, paper: Infinity };
  const start = { x: Math.floor(middle.x), y: Math.floor(middle.y) };
  let places: Places = { border: { x: Math.floor(side.x), y: Math.floor(side.y) }, letter: start, paper: start };
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const strength = edges.strength[y * width + x]!;
      const spot = { x: x + 0.5, y: y + 0.5 };
      if (Math.hypot(spot.x - side.x, spot.y - side.y) <= NEAR_SIDE && strength > best.border) {
        best.border = strength;
        places = { ...places, border: { x, y } };
      }
      if (!isInside(inner, spot)) continue;
      if (strength > best.letter) {
        best.letter = strength;
        places = { ...places, letter: { x, y } };
      }
      // Flat and bright: solid ink is flat too, so brightness counts a little.
      const roughness = sobel(patchAt(gray, x, y)).together - gray.data[y * width + x]! / 4;
      if (roughness < best.paper) {
        best.paper = roughness;
        places = { ...places, paper: { x, y } };
      }
    }
  }
  const keepIn = ({ x, y }: Spot): Spot => ({ x: Math.min(width - 2, Math.max(1, x)), y: Math.min(height - 2, Math.max(1, y)) });
  return { border: keepIn(places.border), letter: keepIn(places.letter), paper: keepIn(places.paper) };
}
