import { apply } from './moves';
import { ringOf, type Sides } from './piece-drawing';
import type { Move } from './types';

/** Draws something that belongs to one piece. `name` says what: the same name must always mean the same picture. */
export type Paint = (ctx: CanvasRenderingContext2D, sides: Sides, move: Move, name: string, draw: (ctx: CanvasRenderingContext2D, move: Move) => void) => void;

/** Draws it every time. */
export const paintAgain: Paint = (ctx, _sides, move, _name, draw) => draw(ctx, move);

/** Room around a piece for its edge, in canvas pixels. */
const EDGE = 4;

interface Stamp {
  readonly a: number;
  readonly b: number;
  readonly scale: number;
  readonly picture?: { readonly canvas: HTMLCanvasElement; readonly left: number; readonly top: number };
}

/**
 * Draws each piece once and then copies it, for as long as it isn't turned or resized. Copying takes much less time.
 * Only for a canvas that isn't turned itself.
 */
export function createStamps(): Paint {
  const known = new WeakMap<Sides, Map<string, Stamp>>();

  return (ctx, sides, move, name, draw) => {
    const view = ctx.getTransform();
    const { a, b, x, y } = move;
    const own = known.get(sides) ?? new Map<string, Stamp>();
    known.set(sides, own);
    const last = own.get(name);
    if (!last || last.a !== a || last.b !== b || last.scale !== view.a) {
      // It may be turning, so a copy wouldn't be used again.
      own.set(name, { a, b, scale: view.a });
      draw(ctx, move);
      return;
    }
    const stamp = last.picture ? last : { ...last, picture: pictureOf(sides, last, draw) };
    own.set(name, stamp);
    const { canvas, left, top } = stamp.picture!;
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(canvas, Math.round(view.e + x * view.a + left), Math.round(view.f + y * view.a + top));
    ctx.restore();
  };
}

function pictureOf(sides: Sides, { a, b, scale }: Stamp, draw: Parameters<Paint>[4]): Stamp['picture'] {
  const move: Move = { a, b, x: 0, y: 0 };
  const points = ringOf(sides).map((point) => apply(move, point));
  const [xs, ys] = [points.map(([x]) => x * scale), points.map(([, y]) => y * scale)];
  const [left, top] = [Math.floor(Math.min(...xs)) - EDGE, Math.floor(Math.min(...ys)) - EDGE];
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(Math.max(...xs)) + EDGE - left;
  canvas.height = Math.ceil(Math.max(...ys)) + EDGE - top;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser has no canvas to draw a piece on');
  ctx.setTransform(scale, 0, 0, scale, -left, -top);
  draw(ctx, move);
  return { canvas, left, top };
}
