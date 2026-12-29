/** Positions count from the photo's top left corner, so the middle of the first pixel is at (0.5, 0.5). */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Top left, top right, bottom right, bottom left of the page, in pixels of the small copy. */
export type Quad = readonly [Spot, Spot, Spot, Spot];

/** Brightness, 0 to 255. */
export interface Gray {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
}

/** RGBA, like ImageData. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

/**
 * Edges after thinning. `strength` is 0 where there is no ridge, and otherwise about the size of
 * the jump in brightness, 0 to 255. `angle` is the direction brightness grows in.
 */
export interface EdgeMap {
  readonly width: number;
  readonly height: number;
  readonly strength: Float32Array;
  readonly angle: Float32Array;
}

/** x·cos(angle) + y·sin(angle) = distance, measured from the middle of the small copy. */
export interface Line {
  readonly angle: number;
  readonly distance: number;
  readonly votes: number;
}

/** Rows are distances from -reach to reach, columns are angles from 0 to π. */
export interface VoteBoard {
  readonly angles: number;
  readonly distances: number;
  readonly reach: number;
  readonly votes: Float32Array;
}

export interface Candidate {
  readonly quad: Quad;
  /** 0 to 1: how much of the outline has real edge under it. */
  readonly score: number;
  /** The same for the top, right, bottom and left side. */
  readonly sides: readonly [number, number, number, number];
}

export interface Finding {
  readonly small: Pixels;
  readonly edges: EdgeMap;
  /** The cut-off the scanner chose for itself. */
  readonly cutoff: number;
  readonly board: VoteBoard;
  readonly lines: readonly Line[];
  /** Best first, at most 8, clearly different from each other. */
  readonly candidates: readonly Candidate[];
  readonly isSure: boolean;
}

export interface FlatPage {
  readonly page: Pixels;
  /** width / height */
  readonly ratio: number;
  readonly ratioFrom: 'tilt' | 'sides';
}

export interface CleanPage {
  readonly light: Pixels;
  readonly page: Pixels;
}

export type Stage = 'opening' | 'finding' | 'flattening' | 'cleaning' | 'ready';

export interface Scan {
  readonly source: 'example' | 'yours';
  readonly stage: Stage;
  /** What went wrong, in words for the reader. The last good photo stays in place. */
  readonly problem?: string;
  /** The photo at preview size, longest side up to 1000 pixels. For showing, while `finding.small` is for measuring. */
  readonly photo?: Pixels;
  readonly finding?: Finding;
  /** The best candidate, until the reader moves a corner. The whole photo, slightly inset, if nothing was found. */
  readonly corners?: Quad;
  readonly isMoved: boolean;
  /** Preview size, longest side up to 1000 pixels. */
  readonly flat?: FlatPage;
  readonly clean?: CleanPage;
}
