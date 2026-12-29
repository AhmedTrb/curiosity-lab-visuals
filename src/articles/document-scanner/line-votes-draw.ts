import { angleOf, lineEnds } from './hough';
import type { Box } from './pictures';
import type { Line, Spot, VoteBoard } from './types';

/** How many columns apart the lines of a fan are. */
export const FAN_STEP = 6;

export interface Colours {
  readonly vote: string;
  readonly touch: string;
  readonly ink: string;
  readonly paper: string;
}

/** Draws in the photo's box, given places in pixels of the small copy. */
export class PhotoPen {
  readonly scale: number;
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly box: Box,
    readonly small: { readonly width: number; readonly height: number },
  ) {
    this.scale = box.width / small.width;
  }

  at({ x, y }: Spot): Spot {
    return { x: this.box.x + x * this.scale, y: this.box.y + y * this.scale };
  }

  line(line: Line, colour: string, width: number, alpha = 1): void {
    const ends = lineEnds(line, this.small.width, this.small.height);
    if (ends) stroke(this.ctx, ends.map((end) => this.at(end)), colour, width, alpha);
  }
}

/** Draws in the board's box, given columns and rows. */
export class BoardPen {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly box: Box,
    readonly board: VoteBoard,
  ) {}

  at(column: number, row: number): Spot {
    const { box, board } = this;
    return { x: box.x + ((column + 0.5) / board.angles) * box.width, y: box.y + ((row + 0.5) / board.distances) * box.height };
  }

  /** A dot's curve as far as `until`, with a point for every line of its fan. */
  curve(curve: Float32Array, until: number, colour: string, width: number, alpha: number, hasPoints: boolean): void {
    const columns = Math.min(curve.length, Math.floor(until) + 1);
    const spots = Array.from({ length: columns }, (_, column) => this.at(column, curve[column]!));
    stroke(this.ctx, spots, colour, width, alpha);
    if (!hasPoints) return;
    spots.forEach((spot, column) => column % FAN_STEP === 0 && disc(this.ctx, spot, 2.6, colour));
  }
}

export function stroke(ctx: CanvasRenderingContext2D, spots: readonly Spot[], colour: string, width: number, alpha = 1): void {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  spots.forEach(({ x, y }) => ctx.lineTo(x, y));
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function disc(ctx: CanvasRenderingContext2D, { x, y }: Spot, radius: number, fill: string, edge?: string, edgeWidth = 2): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (!edge) return;
  ctx.strokeStyle = edge;
  ctx.lineWidth = edgeWidth;
  ctx.stroke();
}

export function ring(ctx: CanvasRenderingContext2D, { x, y }: Spot, radius: number, colour: string, width: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** The line a place on the board stands for, between cells too. */
export const lineFrom = (board: VoteBoard, column: number, row: number): Line => ({
  angle: angleOf(board, column),
  distance: row - board.reach,
  votes: 0,
});
