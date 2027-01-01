/** Working pixels: a side is about 230 from corner to corner. y points down. */
export type Point = readonly [x: number, y: number];

/** A point z = x + iy moves to (a + ib) * z + (x + iy). */
export interface Move { readonly a: number; readonly b: number; readonly x: number; readonly y: number }

/** 4 * piece + side, with side 0 to 3 = top, right, bottom, left as scanned. */
export type SideId = number;
export type SideKind = 'tab' | 'blank' | 'flat';

export interface Piece {
  /** Clockwise. The last point of a side is the first of the next. */
  readonly sides: readonly [readonly Point[], readonly Point[], readonly Point[], readonly Point[]];
  readonly kinds: readonly [SideKind, SideKind, SideKind, SideKind];
  /** Where the piece lies in the finished puzzle. */
  readonly place: Move;
}

/** The blank, moved by `move`, lies on the tab. `gap` is the solver's own score in pixels. */
export interface Fit { readonly tab: SideId; readonly blank: SideId; readonly move: Move; readonly gap: number }

/** One step of the assembly, in the solver's order. All pieces of `moving` join the block of `onto`. */
export interface Merge {
  readonly moving: readonly number[];
  readonly onto: readonly number[];
  readonly joins: readonly (readonly [SideId, SideId])[];
}

/** One piece as the scanner saw it, in the same pixels as its sides. */
export interface ScannedPiece {
  readonly piece: number;
  /** Data URL. */
  readonly photo: string;
  readonly width: number;
  readonly height: number;
  /** A dot brighter than this, 0 to 255, is piece. */
  readonly cutoff: number;
  readonly outline: readonly Point[];
  readonly bends: readonly Point[];
  readonly corners: readonly [Point, Point, Point, Point];
}

/** Outline and corner finding for the amber piece, in scan pixels (not working pixels). */
export interface PieceTheory {
  readonly cutoff: number;
  /** Brightness around one stretch of the edge. Rows from top to bottom. `corner` is the place of its first number, in the same pixels as `outline`. */
  readonly patch: { readonly corner: Point; readonly rows: readonly (readonly number[])[] };
  /** All points of the smoothed outline, three decimals. */
  readonly outline: readonly Point[];
  /** How many points each arm spans. */
  readonly arm: number;
}

/** Seconds of each stage, from one run. */
export interface Seconds {
  readonly outlines: number;
  readonly trim: number;
  readonly matching: number;
  readonly assembly: number;
  readonly positions: number;
}

/** What the solver does on this puzzle, counted over all sides or joins. */
export interface Measured {
  /** Pixels that were taken off every outline, as a number below zero. */
  readonly trim: number;
  /** Sides that would get a wrong partner if only the lengths from corner to corner were compared. */
  readonly wrongByLength: number;
  /** Sides that get a wrong partner from the careful fit. */
  readonly wrongByFit: number;
  /** Rings of four that close when every side keeps its 4 best partners, and how many of them are true. */
  readonly loops: number;
  readonly trueLoops: number;
  /** The joins that the solver makes after a wobble of so many pixels was added to every side. */
  readonly wobbled: { readonly wobble: number; readonly right: number; readonly wrong: number };
}

export interface Puzzle {
  readonly name: 'small' | 'large';
  readonly pieces: readonly Piece[];
  readonly merges: readonly Merge[];
  /** Each side's best partners, best first, at most 4. Flat sides have none. */
  readonly partners: Readonly<Record<SideId, readonly { readonly side: SideId; readonly gap: number }[]>>;
  /** Fits for the pairs that the scenes show. */
  readonly fits: readonly Fit[];
  readonly seconds: Seconds;
  readonly pairsCompared: number;
  /** The finished puzzle as scanned, upright. `place` brings picture pixels into the finished puzzle. */
  readonly picture: { readonly src: string; readonly width: number; readonly height: number; readonly place: Move };
  /** Radians, clockwise. Turns the finished puzzle so that the numbers on it stand upright. */
  readonly upright: number;
  readonly measured: Measured;
}

export interface SmallPuzzle extends Puzzle {
  readonly name: 'small';
  readonly scanned: readonly ScannedPiece[];
  readonly theory: PieceTheory;
  readonly story: {
    readonly tab: SideId;
    readonly partner: SideId;
    readonly lookAlike: SideId;
    /** In the order A, B, C, D. */
    readonly choices: readonly [SideId, SideId, SideId, SideId];
    /** The sides in `tab`, `partner` and `lookAlike` at 128 points, for the live fit. */
    readonly fine: Readonly<Record<SideId, readonly Point[]>>;
  };
  /** The outlines with our added wobble, only for the pieces in scene 3. */
  readonly rough: {
    readonly wobble: number;
    readonly pieces: Readonly<Record<number, Piece['sides']>>;
    readonly best: Readonly<Record<SideId, SideId>>;
    readonly fits: readonly Fit[];
    readonly wrongSides: number;
  };
}

export interface LargePuzzle extends Puzzle {
  readonly name: 'large';
  /** Where each piece would lie if joins were only chained. For step 5.3. */
  readonly chained: readonly Move[];
  /** Pixels between the two worst corners that should meet, on the outlines with all their points. */
  readonly misses: { readonly chained: number; readonly together: number };
  /** Sides for "Your turn", from hard to easier. Each has four partners. */
  readonly rounds: readonly SideId[];
}

/** Only what the scene on the home page draws: the small puzzle with fewer points and a lighter picture. */
export type PreviewPuzzle = Pick<Puzzle, 'pieces' | 'merges' | 'picture' | 'upright'>;

/** Colours from global.css, by name. */
export interface Look { readonly colour: (name: string) => string; readonly font: string }
