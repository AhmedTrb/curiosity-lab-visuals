/** Small drawing helpers shared by the canvas visuals. */

export interface Spot {
  readonly x: number;
  readonly y: number;
}

export function line(ctx: CanvasRenderingContext2D, spots: readonly Spot[], colour: string, width: number) {
  if (spots.length < 2) return;
  ctx.beginPath();
  spots.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

export function dot(ctx: CanvasRenderingContext2D, { x, y }: Spot, radius: number, colour: string, ring: string) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.strokeStyle = ring;
  ctx.lineWidth = 2;
  ctx.stroke();
}

interface LabelOptions {
  readonly colour: string;
  /** Colour painted behind the letters so that lines don't cut through them. */
  readonly halo: string;
  readonly align?: CanvasTextAlign;
  readonly size?: number;
  readonly bold?: boolean;
}

export function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  { x, y }: Spot,
  { colour, halo, align = 'center', size = 15, bold = false }: LabelOptions,
) {
  ctx.font = `${bold ? 600 : 400} ${size}px ${getComputedStyle(ctx.canvas).fontFamily}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = halo;
  ctx.lineWidth = 5;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}
