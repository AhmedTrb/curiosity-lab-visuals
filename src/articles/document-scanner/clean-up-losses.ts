import type { Pixels } from './types';

/** On the clean page, darker than this is ink and lighter than `PAPER` is bare paper. In between are soft borders. */
const INK = 235;
const PAPER = 250;
/** Losing less than this share is hard to see. */
const SPECK = 0.01;
const LEVELS = 256;
/** A sliver of table can remain along the page's border, so that much of it doesn't count. */
const BORDER_SHARE = 0.02;

export interface Losses {
  /** The share of the ink, 0 to 1, that turns white at this cut-off. */
  readonly inkGone: (cutoff: number) => number;
  /** The share of the bare paper that turns black at this cut-off. */
  readonly paperGone: (cutoff: number) => number;
  /** From this cut-off up, (almost) no ink vanishes. */
  readonly keepsInkFrom: number;
  /** Up to this cut-off, (almost) no paper turns black. */
  readonly keepsPaperTo: number;
}

const brightness = (data: Uint8ClampedArray, at: number): number =>
  0.299 * data[at]! + 0.587 * data[at + 1]! + 0.114 * data[at + 2]!;

/** Entry c is the share of counted pixels darker than c. */
function shareBelow(counts: Uint32Array): Float64Array {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const shares = new Float64Array(LEVELS + 1);
  counts.forEach((count, level) => {
    shares[level + 1] = shares[level]! + count / Math.max(1, total);
  });
  return shares;
}

/** Tries every cut-off on the photographed page at once. The clean page, of the same size, tells ink from paper. */
export function findLosses(photographed: Pixels, clean: Pixels): Losses {
  const { width, height } = clean;
  const ink = new Uint32Array(LEVELS);
  const paper = new Uint32Array(LEVELS);
  const shades = Float32Array.from({ length: width * height }, (_, i) => brightness(clean.data, i * 4));
  // The soft border of a letter is lighter than its ink, so only the darkest line along each stroke counts.
  const isCore = (i: number): boolean =>
    (shades[i]! <= shades[i - 1]! && shades[i]! <= shades[i + 1]!) ||
    (shades[i]! <= shades[i - width]! && shades[i]! <= shades[i + width]!);
  const border = Math.max(1, Math.round(Math.min(width, height) * BORDER_SHARE));
  for (let y = border; y < height - border; y++) {
    for (let x = border; x < width - border; x++) {
      const i = y * width + x;
      const level = Math.floor(brightness(photographed.data, i * 4));
      if (shades[i]! > PAPER) paper[level]!++;
      else if (shades[i]! < INK && isCore(i)) ink[level]!++;
    }
  }
  const inkBelow = shareBelow(ink);
  const paperBelow = shareBelow(paper);
  const hasInk = ink.some((count) => count > 0);
  const at = (shares: Float64Array, cutoff: number): number => shares[Math.min(LEVELS, Math.max(0, Math.round(cutoff)))]!;
  const inkGone = (cutoff: number): number => (hasInk ? 1 - at(inkBelow, cutoff) : 0);
  const paperGone = (cutoff: number): number => at(paperBelow, cutoff);
  let keepsInkFrom = 0;
  while (keepsInkFrom < LEVELS && inkGone(keepsInkFrom) > SPECK) keepsInkFrom++;
  let keepsPaperTo = LEVELS;
  while (keepsPaperTo > 0 && paperGone(keepsPaperTo) > SPECK) keepsPaperTo--;
  return { inkGone, paperGone, keepsInkFrom, keepsPaperTo };
}
