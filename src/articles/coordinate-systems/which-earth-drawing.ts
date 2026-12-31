import { drawPath, label, line, meridian, parallel, type Spot } from './earth-marks';
import { during, mix } from './earth-shape';
import type { EarthView } from './types';
import { sizeToFit, textWidth } from './which-earth-fit';

/** CSS colours, and the size of the words. */
export interface Look {
  /** WGS 84, the model of today. */
  readonly today: string;
  /** The model of 1927, and everything that is written. */
  readonly ink: string;
  readonly soft: string;
  readonly paper: string;
  readonly touch: string;
  readonly size: number;
}

export const NUMBERS = '69.2198, −51.0986';

export function faded(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  draw();
  ctx.restore();
}

const PIN_HEIGHT = 40;

/** A map pin whose point is at `tip`. `lift` holds it above the ground, in pixels, and its shadow shows where it will land. */
export function drawPin(ctx: CanvasRenderingContext2D, tip: Spot, colour: string, paper: string, scale = 1, lift = 0) {
  faded(ctx, 0.45, () => {
    ctx.beginPath();
    ctx.ellipse(tip.x, tip.y, (4 + lift * 0.04) * scale, (2 + lift * 0.02) * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = paper;
    ctx.fill();
  });
  const [x, y] = [tip.x, tip.y - lift];
  const head = 13 * scale;
  const middle = y - (PIN_HEIGHT - 13) * scale;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x - 6 * scale, y - 12 * scale, x - head, y - 18 * scale, x - head, middle);
  ctx.arc(x, middle, head, Math.PI, 0);
  ctx.bezierCurveTo(x + head, y - 18 * scale, x + 6 * scale, y - 12 * scale, x, y);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.strokeStyle = paper;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, middle, 5 * scale, 0, Math.PI * 2);
  ctx.fillStyle = paper;
  ctx.fill();
}

export const BUBBLE = { top: 10, height: 34 };

/** The message with the numbers, at the top of the drawing. */
export function drawBubble(ctx: CanvasRenderingContext2D, x: number, { ink, paper, size }: Look) {
  const { top, height } = BUBBLE;
  const half = textWidth(ctx, NUMBERS, size * 1.1, true) / 2 + 14;
  ctx.beginPath();
  ctx.roundRect(x - half, top, half * 2, height, 10);
  ctx.fillStyle = ink;
  ctx.fill();
  // The little corner that points at who sent it.
  ctx.beginPath();
  ctx.moveTo(x - half + 10, top + height - 2);
  ctx.lineTo(x - half - 4, top + height + 7);
  ctx.lineTo(x - half + 24, top + height - 2);
  ctx.closePath();
  ctx.fill();
  label(ctx, NUMBERS, { x, y: top + height / 2 }, { colour: paper, halo: ink, size: size * 1.1, bold: true });
}

/** The 1927 model: a see-through globe of lines, as large as the Earth but not in the same place. */
export function drawOldModel(ctx: CanvasRenderingContext2D, view: EarthView, { ink }: Look) {
  const { centre, radius } = view;
  faded(ctx, 0.55, () => {
    for (let lng = 0; lng < 360; lng += 30) drawPath(ctx, view, meridian(lng), { colour: ink, width: 1 });
    for (let lat = -60; lat <= 60; lat += 30) drawPath(ctx, view, parallel(lat), { colour: ink, width: 1 });
  });
  drawRing(ctx, centre, radius, ink, [8, 6]);
}

export function drawRing(ctx: CanvasRenderingContext2D, { x, y }: Spot, radius: number, colour: string, dash: readonly number[] = []) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.setLineDash([...dash]);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

export function drawScaleBar(ctx: CanvasRenderingContext2D, height: number, pixelsPerMetre: number, { ink, paper, size }: Look) {
  const [x, y, length] = [14, height - 16, 100 * pixelsPerMetre];
  line(ctx, [{ x, y: y - 5 }, { x, y }, { x: x + length, y }, { x: x + length, y: y - 5 }], { colour: ink, width: 2 });
  label(ctx, '100 m', { x: x + length / 2, y: y - size }, { colour: ink, halo: paper, size });
}

/** What the label says about the numbers. */
const ANSWERS = [
  ['Which Earth?', 'WGS 84, used by GPS'],
  ['Where is zero?', 'Equator, Greenwich'],
  ['Which unit?', 'degrees'],
  ['Flattened how?', 'not at all'],
] as const;

export interface TagState {
  readonly code: string;
  readonly colour: string;
  /** 0 before it is tied on, 1 when it hangs still. */
  readonly tied: number;
  /** How many of the lines can be read, 0 to 1. */
  readonly read: number;
  /** 1 is large, with all lines on it. 0 is small, with only the code. */
  readonly open: number;
}

const HOLE = 11;
const PADDING = 12;
const COLUMN_GAP = 12;

/** A luggage label, tied to the message with the numbers. */
export function drawTag(ctx: CanvasRenderingContext2D, width: number, height: number, state: TagState, look: Look) {
  const { ink, soft, paper, size } = look;
  const { code, colour, tied, read, open } = state;
  if (tied <= 0) return;
  const top = BUBBLE.top + BUBBLE.height + 14;
  const large = { half: Math.min(width - 24, 460) / 2, height: Math.min(height - top - 14, 280) };
  const small = { half: textWidth(ctx, code, size * 1.1, true) / 2 + PADDING, height: 26 + size * 1.7 };
  const half = mix(small.half, large.half, open);
  const tall = mix(small.height, large.height, open);
  const x = width / 2;
  const cut = 14;

  ctx.save();
  ctx.globalAlpha *= during(tied, 0, 0.3);
  // It swings on its string, less and less.
  ctx.translate(x, BUBBLE.top + BUBBLE.height);
  ctx.rotate(Math.sin(tied * Math.PI * 3) * (1 - tied) * mix(0.16, 0.06, open));
  ctx.translate(-x, -BUBBLE.top - BUBBLE.height + mix(-10, 0, during(tied, 0, 0.4)));
  ctx.beginPath();
  ctx.moveTo(x - half + cut, top);
  ctx.lineTo(x + half - cut, top);
  ctx.lineTo(x + half, top + cut);
  ctx.lineTo(x + half, top + tall);
  ctx.lineTo(x - half, top + tall);
  ctx.lineTo(x - half, top + cut);
  ctx.closePath();
  ctx.fillStyle = paper;
  ctx.fill();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  line(ctx, [{ x, y: BUBBLE.top + BUBBLE.height }, { x, y: top + HOLE }], { colour: ink, width: 1.5 });
  ctx.beginPath();
  ctx.arc(x, top + HOLE, 4, 0, Math.PI * 2);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.stroke();

  const codeSize = mix(size * 1.1, Math.min(size * 2.1, 32), open);
  const codeY = top + HOLE * 1.7 + codeSize * 0.75;
  label(ctx, code, { x, y: codeY }, { colour, halo: paper, size: codeSize, bold: true });

  const first = codeY + codeSize * 0.6;
  const row = (top + tall - first - 6) / ANSWERS.length;
  // Two columns, as wide as their longest words, in the middle of the label.
  const columnsAt = (letters: number) => [0, 1].map((column) => Math.max(...ANSWERS.map((words) => textWidth(ctx, words[column]!, letters)))) as [number, number];
  const totalAt = (letters: number) => columnsAt(letters).reduce((sum, column) => sum + column, COLUMN_GAP);
  const letters = sizeToFit(size, 2 * (large.half - PADDING), totalAt);
  const middle = x - totalAt(letters) / 2 + columnsAt(letters)[0] + COLUMN_GAP / 2;
  ANSWERS.forEach(([question, answer], i) => {
    const y = first + row * (i + 0.5);
    faded(ctx, during(read, i / 4, (i + 1) / 4) * during(open, 0.85, 1), () => {
      label(ctx, question, { x: middle - COLUMN_GAP / 2, y }, { colour: soft, halo: paper, size: letters, align: 'right' });
      label(ctx, answer, { x: middle + COLUMN_GAP / 2, y }, { colour: ink, halo: paper, size: letters, align: 'left' });
    });
  });
  ctx.restore();
}
