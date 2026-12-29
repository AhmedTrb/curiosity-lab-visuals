import type { Land } from './land';
import type { Spot } from './canvas-marks';
import { add, cross, dot, scale, toVector, unit, type Vector } from './vectors';

const GRID_STEP = 15;
const GRID_DETAIL = 5;

/** Looks at a ball of radius 1 from far away, so nothing shrinks with distance. */
export interface Camera {
  /** From the ball towards the reader. */
  readonly forward: Vector;
  readonly up: Vector;
  /** The place in the ball that sits at `centre` on the canvas. */
  readonly focus: Vector;
  readonly centre: Spot;
  /** Pixels per radius of the ball. */
  readonly zoom: number;
}

export interface Projected extends Spot {
  /** Above 0 on the reader's side of the ball. */
  readonly depth: number;
}

export type Project = (vector: Vector) => Projected;

export function createProjection({ forward, up, focus, centre, zoom }: Camera): Project {
  const ahead = unit(forward);
  const right = unit(cross(up, ahead), [0, 1, 0]);
  const top = cross(ahead, right);
  return (vector) => {
    const from = add(vector, scale(focus, -1));
    return {
      x: centre.x + dot(from, right) * zoom,
      y: centre.y - dot(from, top) * zoom,
      depth: dot(vector, ahead),
    };
  };
}

const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Lines of latitude and longitude. */
export const GRID: readonly Vector[][] = [
  ...range(-75, 75, GRID_STEP).map((lat) => range(-180, 180, GRID_DETAIL).map((lng) => toVector({ lat, lng }))),
  ...range(-180, 165, GRID_STEP).map((lng) => range(-90, 90, GRID_DETAIL).map((lat) => toVector({ lat, lng }))),
];

export function coastVectors({ coasts }: Pick<Land, 'coasts'>): Vector[][] {
  return coasts.coordinates.map((coast) => coast.map(([lng, lat]) => toVector({ lat, lng })));
}

interface WireStyle {
  readonly colour: string;
  readonly width: number;
  /** Opacity on the near and far sides. */
  readonly near: number;
  readonly far: number;
}

/** Draws lines on a see-through ball, fainter on the far side. */
export function drawWire(
  ctx: CanvasRenderingContext2D,
  lines: readonly (readonly Vector[])[],
  project: Project,
  { colour, width, near, far }: WireStyle,
) {
  const sides = { near: new Path2D(), far: new Path2D() };
  lines.forEach((vectors) => {
    let previous = project(vectors[0]);
    let previousSide: 'near' | 'far' | undefined;
    vectors.slice(1).forEach((vector) => {
      const next = project(vector);
      const side = next.depth + previous.depth > 0 ? 'near' : 'far';
      if (side !== previousSide) sides[side].moveTo(previous.x, previous.y);
      sides[side].lineTo(next.x, next.y);
      previous = next;
      previousSide = side;
    });
  });
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.globalAlpha = far;
  ctx.stroke(sides.far);
  ctx.globalAlpha = near;
  ctx.stroke(sides.near);
  ctx.restore();
}
