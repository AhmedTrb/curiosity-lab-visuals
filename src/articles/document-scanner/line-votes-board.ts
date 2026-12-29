import type { VoteBoard } from './types';

type Rgb = readonly [number, number, number];

/** Reads a colour written as #rrggbb. */
function toRgb(hex: string): Rgb {
  const at = (i: number): number => parseInt(hex.slice(i, i + 2), 16);
  return [at(1), at(3), at(5)];
}

const STEPS = 256;
/** Lines with this share of the most votes get the full violet. Above it, they turn white. */
const FULL_VIOLET = 0.6;
/** Fewer rows than this are never needed: a peak is about two rows high. */
const MOST_ROWS = 320;

/** The colours from no votes to the most votes: background, violet, then nearly white. */
function rampOf(none: Rgb, some: Rgb, most: Rgb): Uint32Array {
  return Uint32Array.from({ length: STEPS }, (_, i) => {
    const t = i / (STEPS - 1);
    const [from, to, part] = t < FULL_VIOLET ? [none, some, t / FULL_VIOLET] : [some, most, (t - FULL_VIOLET) / (1 - FULL_VIOLET)];
    const [r, g, b] = [0, 1, 2].map((c) => Math.round(from[c]! + (to[c]! - from[c]!) * part)) as [number, number, number];
    return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  });
}

/** A picture of the board, one pixel for each angle. Several distances share a pixel, and the most votes among them show. */
export class BoardPicture {
  readonly canvas = document.createElement('canvas');
  readonly #ramp: Uint32Array;
  #image?: ImageData;

  constructor(none: string, some: string, most: string) {
    this.#ramp = rampOf(toRgb(none), toRgb(some), toRgb(most));
  }

  /** `most` is the number of votes that gets the brightest colour, and `height` how high the picture will be shown. */
  paint({ angles, distances, votes }: VoteBoard, most: number, height: number) {
    const rows = Math.max(1, Math.min(MOST_ROWS, distances, Math.round(height)));
    if (this.canvas.width !== angles || this.canvas.height !== rows || !this.#image) {
      this.canvas.width = angles;
      this.canvas.height = rows;
      this.#image = new ImageData(angles, rows);
    }
    const best = new Float32Array(angles * rows);
    for (let i = 0; i < votes.length; i++) {
      const row = Math.floor((Math.floor(i / angles) * rows) / distances);
      const to = row * angles + (i % angles);
      if (votes[i]! > best[to]!) best[to] = votes[i]!;
    }
    const cells = new Uint32Array(this.#image.data.buffer);
    best.forEach((count, i) => (cells[i] = this.#ramp[Math.min(STEPS - 1, Math.round((count / most) * (STEPS - 1)))]!));
    this.canvas.getContext('2d')?.putImageData(this.#image, 0, 0);
  }
}
