import { toGray } from './edges';
import { findPage } from './quads';
import type { Line, Pixels, Quad, Spot } from './types';
import { findByCorners, type CornerFinding } from './corner-sets';
import { measureSlopes } from './harris';

/** A thumb over the photo, in pixels of the small copy. */
export interface Cover extends Spot {
  readonly radius: number;
}

export interface Request {
  readonly id: number;
  readonly small: Pixels;
  readonly cover?: Cover;
}

export interface Comparison {
  readonly cover?: Cover;
  readonly byLines: { readonly quad?: Quad; readonly lines: readonly Line[] };
  readonly byCorners: { readonly quad?: Quad; readonly finding: CornerFinding };
}

export type Reply =
  | { readonly id: number; readonly comparison: Comparison }
  | { readonly id: number; readonly comparison?: undefined };

const THUMB = [196, 146, 118] as const;

function withThumb(small: Pixels, { x, y, radius }: Cover): Pixels {
  const data = new Uint8ClampedArray(small.data);
  for (let i = 0; i < small.width * small.height; i++) {
    const away = Math.hypot((i % small.width) + 0.5 - x, Math.floor(i / small.width) + 0.5 - y);
    if (away < radius) data.set(THUMB, i * 4);
  }
  return { ...small, data };
}

function compare(small: Pixels, cover?: Cover): Comparison {
  const picture = cover ? withThumb(small, cover) : small;
  const page = findPage(picture);
  const finding = findByCorners(page.edges, measureSlopes(toGray(picture)));
  return {
    cover,
    byLines: { quad: page.candidates[0]?.quad, lines: page.lines },
    byCorners: { quad: finding.sets[0]?.corners, finding },
  };
}

self.addEventListener('message', ({ data: { id, small, cover } }: MessageEvent<Request>) => {
  const reply = (message: Reply): void => self.postMessage(message);
  try {
    reply({ id, comparison: compare(small, cover) });
  } catch (error) {
    console.error('The comparison failed.', error);
    reply({ id });
  }
});
