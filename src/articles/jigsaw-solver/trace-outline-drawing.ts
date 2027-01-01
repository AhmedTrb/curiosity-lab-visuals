import { apply, clamp, mix, placed } from './moves';
import { drawDot, drawText } from './piece-drawing';
import { distanceToLines } from './trace-outline-steps';
import type { Look, Move, Point } from './types';

/** Every position is on a drawing of this size, which grows and shrinks with the canvas. */
export const SPACE = { width: 480, height: 400 } as const;
/** How large a dot of the scan is when its number can be read. */
export const SQUARE = 50;
/** The number beside a point in the close-up, and the numbers in the squares there. */
const LARGEST_NUMBER = 30;
/** Brightness goes from 0 to 255. */
const BRIGHTEST = 255;
/** Where the brightness scale lies. */
const BAR = { left: 15, width: 300, top: 373, height: 14 } as const;

/** Squares between a number and a line that doesn't touch it, and how far a number can move inside its square. */
const FREE_OF_LINE = 0.45;
const MOST_SHIFT = 0.3;

type Rows = readonly (readonly number[])[];

/** Part of the way between two colours such as `#62c8ff`. */
export function blend(from: string, to: string, amount: number): string {
  const channel = (colour: string, k: number) => parseInt(colour.slice(1 + 2 * k, 3 + 2 * k), 16);
  return `rgb(${[0, 1, 2].map((k) => Math.round(mix(channel(from, k), channel(to, k), amount))).join(' ')})`;
}

export interface Squares {
  readonly rows: Rows;
  /** Brings a column and a row onto the drawing. */
  readonly move: Move;
  readonly cutoff: number;
  /** 0: as bright as in the scan. 1: only piece or background. Differs per square while they take sides. */
  readonly sides: (value: number) => number;
  /** How much of a square stays, by its column and row. */
  readonly alpha?: (x: number, y: number) => number;
  /** How far the number moves away from the middle, in squares. */
  readonly shift?: (x: number, y: number) => Point;
}

/** The dots of the scan as squares, each with its brightness. */
export function drawSquares(ctx: CanvasRenderingContext2D, { rows, move, cutoff, sides, alpha = () => 1, shift = () => [0, 0] }: Squares, look: Look) {
  const [paper, ink] = [look.colour('paper'), look.colour('ink')];
  const size = move.a;
  const before = ctx.globalAlpha;
  rows.forEach((row, y) =>
    row.forEach((value, x) => {
      const isPiece = value > cutoff;
      const strength = mix(value / BRIGHTEST, isPiece ? 0.92 : 0.1, sides(value));
      const [left, top] = apply(move, [x - 0.5, y - 0.5]);
      ctx.globalAlpha = before * alpha(x, y);
      ctx.fillStyle = blend(paper, ink, strength);
      // The thin gap shows that these are separate dots.
      ctx.fillRect(left + 0.5, top + 0.5, size - 1, size - 1);
      ctx.fillStyle = strength > 0.45 ? paper : ink;
      ctx.font = `600 ${Math.min(LARGEST_NUMBER, size * 0.46)}px ${look.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const [right, down] = shift(x, y);
      ctx.fillText(String(value), left + size * (0.5 + right), top + size * (0.52 + down));
    }),
  );
  ctx.globalAlpha = before;
}

/**
 * Keeps the numbers readable where a line runs through their squares: bright ones move up, and dark ones down.
 * `amount` from 0 to 1 lets them go there slowly.
 */
export function besideLines(rows: Rows, cutoff: number, lines: readonly (readonly Point[])[], amount: number): (x: number, y: number) => Point {
  return (x, y) => {
    const room = FREE_OF_LINE - distanceToLines([x, y], lines);
    if (room <= 0) return [0, 0];
    const far = (amount * MOST_SHIFT * room) / FREE_OF_LINE;
    return [0, rows[y]![x]! > cutoff ? -far : far];
  };
}

/** A line with a dark edge, so that it stands out on bright and on dark squares. */
export function drawCased(ctx: CanvasRenderingContext2D, lines: readonly (readonly Point[])[], look: Look, colour: string, width: number) {
  ctx.save();
  ctx.beginPath();
  for (const line of lines) line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = look.colour('paper');
  ctx.lineWidth = width + 4;
  ctx.stroke();
  ctx.strokeStyle = look.colour(colour);
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

export function drawPoint(ctx: CanvasRenderingContext2D, at: Point, look: Look, radius = 5.5) {
  drawDot(ctx, at, radius + 2, look, 'paper');
  drawDot(ctx, at, radius, look, 'sphere');
}

/** All brightnesses from dark to bright, with a mark at the cut-off. */
export function drawBar(ctx: CanvasRenderingContext2D, cutoff: number, words: string, look: Look) {
  const { left, width, top, height } = BAR;
  const shades = ctx.createLinearGradient(left, 0, left + width, 0);
  shades.addColorStop(0, look.colour('paper'));
  shades.addColorStop(1, look.colour('ink'));
  ctx.fillStyle = shades;
  ctx.fillRect(left, top, width, height);
  ctx.strokeStyle = look.colour('ink-soft');
  ctx.lineWidth = 1;
  ctx.strokeRect(left, top, width, height);
  const x = left + width * clamp(cutoff / BRIGHTEST);
  drawCased(ctx, [[[x, top - 5], [x, top + height + 5]]], look, 'sphere', 4);
  drawText(ctx, words, [left + width + 16, top + height / 2], look, { align: 'left', bold: true, colour: 'sphere' });
}

/** The camera on the way from one place to another. What it looks at goes along a straight line, and sizes grow evenly. */
export function dive(focus: Point, from: { readonly at: Point; readonly size: number }, to: { readonly at: Point; readonly size: number }, amount: number): Move {
  const size = Math.exp(mix(Math.log(from.size), Math.log(to.size), amount));
  return placed(focus, [mix(from.at[0], to.at[0], amount), mix(from.at[1], to.at[1], amount)], 0, size);
}
