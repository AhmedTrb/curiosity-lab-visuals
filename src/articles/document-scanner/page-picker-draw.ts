import type { EdgeMap, Quad, Spot } from './types';
import type { Outline, Piece } from './page-picker-outline';
import type { Box } from './pictures';

type Ctx = CanvasRenderingContext2D;
export type Colours = (name: 'paper' | 'ink' | 'sphere' | 'ellipsoid' | 'touch') => string;

const CIRCLE = Math.PI * 2;
export const HANDLE_RADIUS = 11;

export const between = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The edges the scanner used, as a see-through picture `scale` times as big as the small copy. */
export function drawEdges({ width, height }: EdgeMap, on: Uint8Array, colour: string, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = colour;
  on.forEach((isOn, i) => {
    if (isOn) ctx.fillRect((i % width) * scale, Math.floor(i / width) * scale, scale, scale);
  });
  return canvas;
}

function stroke(ctx: Ctx, from: Spot, to: Spot, colour: string, width: number, dash: readonly number[] = []) {
  ctx.setLineDash([...dash]);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** The part of the outline the dot has passed: solid where there is edge, dashed where there isn't. Returns where the dot is. */
export function drawOutline(ctx: Ctx, quad: Quad, outline: Outline, progress: number, colours: Colours): Spot {
  const total = outline.sides.reduce((sum, { length }) => sum + length, 0) || 1;
  let left = progress * total;
  let tip: Spot = quad[0];
  const solid: [Spot, Spot][] = [];
  ctx.lineCap = 'butt';
  outline.sides.forEach(({ length, pieces }, i) => {
    const [from, to] = [quad[i]!, quad[(i + 1) % 4]!];
    const reach = Math.max(0, Math.min(1, left / (length || 1)));
    if (left > 0) tip = between(from, to, reach);
    left -= length;
    if (reach === 0) return;
    stroke(ctx, from, between(from, to, reach), colours('paper'), 7);
    const cut = (piece: Piece): [Spot, Spot] => [between(from, to, piece.from), between(from, to, Math.min(piece.to, reach))];
    pieces.filter((piece) => piece.from < reach).forEach((piece) => {
      if (piece.hasEdge) solid.push(cut(piece));
      else stroke(ctx, ...cut(piece), colours('ellipsoid'), 2.5, [6, 7]);
    });
  });
  solid.forEach(([from, to]) => stroke(ctx, from, to, colours('ellipsoid'), 5));
  return tip;
}

export function drawDot(ctx: Ctx, { x, y }: Spot, colours: Colours) {
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, CIRCLE);
  ctx.fillStyle = colours('ink');
  ctx.fill();
  ctx.strokeStyle = colours('paper');
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** Writes beside the middle of a side, outside the shape and inside the photo. */
export function labelSide(ctx: Ctx, quad: Quad, side: number, text: string, frame: Box, font: string, colours: Colours) {
  const [from, to] = [quad[side]!, quad[(side + 1) % 4]!];
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const middle = between(from, to, 0.5);
  const x = middle.x + ((to.y - from.y) / length) * 30;
  const y = middle.y - ((to.x - from.x) / length) * 20;
  ctx.font = `600 18px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = colours('paper');
  ctx.lineWidth = 6;
  ctx.fillStyle = colours('ink');
  const [safeX, safeY] = [
    Math.max(frame.x + 24, Math.min(frame.x + frame.width - 24, x)),
    Math.max(frame.y + 14, Math.min(frame.y + frame.height - 14, y)),
  ];
  ctx.strokeText(text, safeX, safeY);
  ctx.fillText(text, safeX, safeY);
}

/** An open ring, so the corner itself stays visible. */
export function drawHandle(ctx: Ctx, { x, y }: Spot, isChosen: boolean, colours: Colours) {
  const ring = (radius: number, colour: string, width: number) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, CIRCLE);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ring(HANDLE_RADIUS, colours('paper'), 9);
  ring(HANDLE_RADIUS, colours('touch'), 5);
  if (isChosen) ring(HANDLE_RADIUS + 7, colours('ink'), 3);
}

interface Lens {
  readonly photo: HTMLCanvasElement;
  readonly frame: Box;
  readonly quad: Quad;
  readonly corner: number;
  /** Where the lens is, and how much it enlarges the picture on the screen. */
  readonly at: Spot;
  readonly radius: number;
  readonly zoom: number;
}

export function drawLens(ctx: Ctx, { photo, frame, quad, corner, at, radius, zoom }: Lens, colours: Colours) {
  const spot = quad[corner]!;
  const enlarge = ({ x, y }: Spot): Spot => ({ x: at.x + (x - spot.x) * zoom, y: at.y + (y - spot.y) * zoom });
  const topLeft = enlarge(frame);
  ctx.save();
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, CIRCLE);
  ctx.fillStyle = colours('paper');
  ctx.fill();
  ctx.clip();
  ctx.drawImage(photo, topLeft.x, topLeft.y, frame.width * zoom, frame.height * zoom);
  [quad[(corner + 3) % 4]!, quad[(corner + 1) % 4]!].forEach((other) => stroke(ctx, at, enlarge(other), colours('ellipsoid'), 2));
  ctx.restore();
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, CIRCLE);
  ctx.strokeStyle = colours('paper');
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = colours('ink');
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(at.x, at.y, 4, 0, CIRCLE);
  ctx.fillStyle = colours('touch');
  ctx.fill();
}
