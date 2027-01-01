import { apply, mix, placed } from './moves';
import { drawDot, drawLine, drawText, faded } from './piece-drawing';
import type { Look, Move, Point } from './types';

/** Every position is on a drawing of this size, which grows and shrinks with the canvas. */
export const SPACE = { width: 480, height: 400 } as const;
const STILL: Move = { a: 1, b: 0, x: 0, y: 0 };
/** Single points show when they are at least this far apart. */
const POINTS_APART = 3;

/** A round window with a part of the outline in it. */
export interface Lens {
  readonly at: Point;
  readonly radius: number;
  /** How much larger than in the scan. */
  readonly size: number;
}

/** What is known about the outline. */
export interface Walk {
  readonly outline: readonly Point[];
  readonly path: Path2D;
  readonly arm: number;
  readonly angles: readonly number[];
}

export const pointAt = ({ outline }: Walk, index: number): Point => outline[((Math.round(index) % outline.length) + outline.length) % outline.length]!;
export const angleOn = ({ angles }: Walk, index: number): number => angles[((Math.round(index) % angles.length) + angles.length) % angles.length]!;

/** Part of the way from one place of the piece to another. */
export const betweenPlaces = (from: Move, to: Move, t: number): Move => ({ a: mix(from.a, to.a, t), b: 0, x: mix(from.x, to.x, t), y: mix(from.y, to.y, t) });

/** The piece with its outline. */
export function drawOutline(ctx: CanvasRenderingContext2D, { path }: Walk, { a, x, y }: Move, look: Look, width = 2.5) {
  ctx.save();
  ctx.transform(a, 0, 0, a, x, y);
  faded(ctx, 0.13, () => {
    ctx.fillStyle = look.colour('ink');
    ctx.fill(path);
  });
  ctx.strokeStyle = look.colour('sphere');
  ctx.lineWidth = width / a;
  ctx.stroke(path);
  ctx.restore();
}

/** Makes a stretch of the outline thick and bright. */
export function drawStretch(ctx: CanvasRenderingContext2D, walk: Walk, move: Move, from: number, to: number, look: Look) {
  const points = Array.from({ length: Math.max(0, Math.floor(to) - Math.ceil(from)) + 1 }, (_, k) => pointAt(walk, Math.ceil(from) + k));
  drawLine(ctx, points, move, look, 'ink', 7);
}

/** The direction from `index` along an arm, in radians on the screen. */
function armDirection(walk: Walk, index: number, change: number): number {
  const [[x, y], [u, v]] = [pointAt(walk, index), pointAt(walk, index + change)];
  return Math.atan2(v - y, u - x);
}

/** A spot between the two arms, `distance` away from the point. */
export function betweenArms(walk: Walk, index: number, [x, y]: Point, distance: number): Point {
  const middle = armDirection(walk, index, walk.arm) + (angleOn(walk, index) * Math.PI) / 360;
  return [x + Math.cos(middle) * distance, y + Math.sin(middle) * distance];
}

/** The two arms, and the angle between them as a slice. `reach` from 0 to 1 is how far the arms have grown. */
function drawArms(ctx: CanvasRenderingContext2D, walk: Walk, index: number, move: Move, look: Look, pointColour: string, reach: number, slice: number) {
  const at = apply(move, pointAt(walk, index));
  const ends = [-walk.arm, walk.arm].map((change) => apply(move, pointAt(walk, index + change * reach)));
  if (slice > 0) {
    const ahead = armDirection(walk, index, walk.arm);
    ctx.beginPath();
    ctx.moveTo(...(at as [number, number]));
    ctx.arc(...(at as [number, number]), move.a * walk.arm * 0.42, ahead, ahead + (angleOn(walk, index) * Math.PI * slice) / 180);
    ctx.closePath();
    faded(ctx, 0.3, () => {
      ctx.fillStyle = look.colour('ink');
      ctx.fill();
    });
  }
  for (const end of ends) drawLine(ctx, [at, end], STILL, look, 'ink', 4.5);
  for (const end of ends) drawDot(ctx, end, 5.5, look, 'ink');
  drawDot(ctx, at, 10, look, 'paper');
  drawDot(ctx, at, 8, look, pointColour);
}

export interface LensLook {
  readonly pointColour?: string;
  readonly reach?: number;
  readonly slice?: number;
}

/** A close-up of the outline around one point, with the two arms. */
export function drawLens(ctx: CanvasRenderingContext2D, walk: Walk, index: number, { at, radius, size }: Lens, look: Look, { pointColour = 'ink', reach = 1, slice = 1 }: LensLook = {}) {
  if (radius <= 0) return;
  const move = placed(pointAt(walk, index), at, 0, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(at[0], at[1], radius, 0, 2 * Math.PI);
  ctx.fillStyle = look.colour('paper');
  ctx.fill();
  ctx.save();
  ctx.clip();
  drawOutline(ctx, walk, move, look, 3);
  if (size >= POINTS_APART) {
    for (let k = -2 * walk.arm; k <= 2 * walk.arm; k++) drawDot(ctx, apply(move, pointAt(walk, index + k)), 2.2, look, 'sphere');
  }
  if (reach > 0) drawArms(ctx, walk, index, move, look, pointColour, reach, slice);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(at[0], at[1], radius, 0, 2 * Math.PI);
  ctx.strokeStyle = look.colour('ink-soft');
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** A thin line from a point of the piece to the lens that shows it. */
export function drawLeader(ctx: CanvasRenderingContext2D, from: Point, { at, radius }: Lens, look: Look) {
  const length = Math.hypot(at[0] - from[0], at[1] - from[1]);
  if (length <= radius) return;
  const edge: Point = [mix(at[0], from[0], radius / length), mix(at[1], from[1], radius / length)];
  drawLine(ctx, [from, edge], STILL, look, 'ink-soft', 1.5);
}

/** Four points joined into a shape. */
export function drawSet(ctx: CanvasRenderingContext2D, walk: Walk, move: Move, set: readonly number[], look: Look, colour: string, { fill = 0, dashes = [], width = 3 }: { readonly fill?: number; readonly dashes?: readonly number[]; readonly width?: number } = {}) {
  const points = set.map((index) => apply(move, pointAt(walk, index)));
  if (fill > 0) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    faded(ctx, fill, () => {
      ctx.fillStyle = look.colour(colour);
      ctx.fill();
    });
  }
  drawLine(ctx, [...points, points[0]!], STILL, look, colour, width, dashes);
}

/** A small title with a large number below it. */
export function drawReading(ctx: CanvasRenderingContext2D, [x, y]: Point, title: string, value: string, look: Look, colour = 'ink') {
  drawText(ctx, title, [x, y], look, { align: 'left', colour: colour === 'ink' ? 'ink-soft' : colour });
  drawText(ctx, value, [x, y + 38], look, { align: 'left', bold: true, size: 42, colour });
}
