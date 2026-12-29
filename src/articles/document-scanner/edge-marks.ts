import type { EdgeMap, Spot } from './types';

/** Half the length of the stroke that stands for one edge pixel, a little over half a pixel so neighbours join up. */
const HALF_STROKE = 0.72;

/** Draws every edge pixel in `dots` as a short stroke along its edge, so edges stay sharp at any size. */
export function strokeEdges(ctx: CanvasRenderingContext2D, dots: Uint8Array, { width, angle }: EdgeMap, scale: number): void {
  ctx.beginPath();
  for (let i = 0; i < dots.length; i++) {
    if (!dots[i]) continue;
    const x = (i % width) + 0.5;
    const y = Math.floor(i / width) + 0.5;
    const across = -Math.sin(angle[i]!) * HALF_STROKE;
    const down = Math.cos(angle[i]!) * HALF_STROKE;
    ctx.moveTo((x - across) * scale, (y - down) * scale);
    ctx.lineTo((x + across) * scale, (y + down) * scale);
  }
  ctx.stroke();
}

/** An empty canvas for a picture of `width` by `height` CSS pixels, already scaled for dense screens. */
export function layerFor(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * devicePixelRatio));
  canvas.height = Math.max(1, Math.round(height * devicePixelRatio));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw on a canvas.');
  ctx.scale(devicePixelRatio, devicePixelRatio);
  return ctx;
}

/** How much of an element is on screen, compared with the most that could be. */
export function shareOnScreen(element: Element): number {
  const { top, bottom, height } = element.getBoundingClientRect();
  return (Math.min(bottom, innerHeight) - Math.max(top, 0)) / Math.max(1, Math.min(height, innerHeight));
}

export const mix = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
