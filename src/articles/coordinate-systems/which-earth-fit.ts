/** The smallest words that are still easy to read, in pixels. */
export const SMALLEST = 12;
const STEP = 0.25;

/** How wide `label()` draws some words. */
export function textWidth(ctx: CanvasRenderingContext2D, text: string, size: number, isBold = false): number {
  ctx.save();
  ctx.font = `${isBold ? 600 : 400} ${size}px ${getComputedStyle(ctx.canvas).fontFamily}`;
  const { width } = ctx.measureText(text);
  ctx.restore();
  return width;
}

/** The largest size, up to `wanted`, at which something is no wider than `room`. */
export function sizeToFit(wanted: number, room: number, widthAt: (size: number) => number): number {
  let size = wanted;
  while (size > SMALLEST && widthAt(size) > room) size = Math.max(SMALLEST, size - STEP);
  return size;
}
