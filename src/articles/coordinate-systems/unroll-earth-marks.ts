import type { Spot } from './earth-marks';

/** An outline in its true size and shape, drawn beside the stretched one. `radius` is the Earth's, in pixels. */
export function drawRealSize(
  ctx: CanvasRenderingContext2D,
  shapes: readonly (readonly Spot[])[],
  at: Spot,
  radius: number,
  look: { readonly fill: string; readonly line: string },
) {
  ctx.beginPath();
  for (const shape of shapes) {
    shape.forEach(({ x, y }, i) => {
      const [across, down] = [at.x + x * radius, at.y - y * radius];
      if (i === 0) ctx.moveTo(across, down);
      else ctx.lineTo(across, down);
    });
    ctx.closePath();
  }
  ctx.fillStyle = look.fill;
  ctx.fill();
  ctx.strokeStyle = look.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** Draws something half see-through, and nothing at all when it can't be seen. */
export function faded(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  draw();
  ctx.restore();
}
