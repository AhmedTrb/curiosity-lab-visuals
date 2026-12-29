import type { Pixels } from './types';

const canvases = new WeakMap<Pixels, HTMLCanvasElement>();

/** Pixels as something `drawImage` accepts. Made once per picture. */
export function asCanvas(pixels: Pixels): HTMLCanvasElement {
  const known = canvases.get(pixels);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  canvas.getContext('2d')?.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
  canvases.set(pixels, canvas);
  return canvas;
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The largest place inside `box` for a picture, centred and without changing its shape. */
export function fitInside(picture: { readonly width: number; readonly height: number }, box: Box): Box {
  const scale = Math.min(box.width / picture.width, box.height / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}
