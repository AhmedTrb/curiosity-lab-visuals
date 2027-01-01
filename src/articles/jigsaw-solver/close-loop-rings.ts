import { bestOf, pieceOf, previousSide, ringFrom, type Ring } from './loops';
import { apply, combine, NO_MOVE, undo } from './moves';
import { middleOf, ringOf, type Sides } from './piece-drawing';
import type { Fit, Move, Point, SideId, SmallPuzzle } from './types';

const PIECES_IN_RING = 4;

export interface LaidPiece {
  readonly piece: number;
  readonly sides: Sides;
  /** Brings the piece to its neighbours. The first piece of the ring stays where it was scanned. */
  readonly move: Move;
}

/** Four pieces round one corner, laid next to each other by the fits of their joins. */
export interface LaidRing {
  readonly pieces: readonly LaidPiece[];
  /** The gap of every join that is a tab on a blank: four when the ring closes, otherwise three. */
  readonly gaps: readonly number[];
  readonly closes: boolean;
  /** What the first piece that was added is called. */
  readonly name: string;
  readonly isRough: boolean;
  /** Where the four pieces meet. */
  readonly corner: Point;
  /** The two sides of every join, where they lie now. The last two are the test. */
  readonly seams: readonly (readonly [readonly Point[], readonly Point[]])[];
}

export interface LoopStory {
  /** The side that looks for a partner, and the same side with the wobble. */
  readonly tab: { readonly clean: readonly Point[]; readonly rough: readonly Point[] };
  /** The first two were made with the wobble, and differ only in the first piece that is added. */
  readonly rings: { readonly lookAlike: LaidRing; readonly partner: LaidRing; readonly clean: LaidRing };
}

type SidesOf = (piece: number) => Sides | undefined;

function fitOf(fits: readonly Fit[], from: SideId, to: SideId): { readonly gap: number; readonly move: Move } {
  const fit = fits.find(({ tab, blank }) => (tab === from && blank === to) || (tab === to && blank === from));
  if (!fit) throw new Error(`There is no fit for sides ${from} and ${to}`);
  // A fit moves the blank. When the tab is the side that gets added, it goes the other way.
  return { gap: fit.gap, move: fit.tab === from ? fit.move : undo(fit.move) };
}

/** Lays the pieces of a ring next to each other, one join after another. */
export function layRing({ joins, closes }: Ring, sidesOf: SidesOf, fits: readonly Fit[], isRough: boolean, name: string): LaidRing {
  if (joins.length !== PIECES_IN_RING) throw new Error(`The ring stops after ${joins.length} of ${PIECES_IN_RING} joins`);
  const added = joins.slice(0, -1).map(([from, to]) => ({ piece: pieceOf(to), ...fitOf(fits, from, to) }));
  const moves = added.reduce<readonly Move[]>((all, { move }) => [...all, combine(all.at(-1)!, move)], [NO_MOVE]);
  const pieces = [pieceOf(joins[0]![0]), ...added.map(({ piece }) => piece)].map((piece, i) => {
    const sides = sidesOf(piece);
    if (!sides) throw new Error(`There are no outlines for piece ${piece}`);
    return { piece, sides, move: moves[i]! };
  });
  const lineOf = (side: SideId, at: number) => pieces[at]!.sides[side % 4]!.map((point) => apply(pieces[at]!.move, point));
  const lastGap = closes ? [fitOf(fits, ...joins.at(-1)!).gap] : [];
  return {
    pieces,
    gaps: [...added.map(({ gap }) => gap), ...lastGap],
    closes,
    name,
    isRough,
    corner: pieces[0]!.sides[joins[0]![0] % 4]![0]!,
    seams: joins.map(([from, to], i) => [lineOf(from, i), lineOf(to, (i + 1) % PIECES_IN_RING)]),
  };
}

export function loopStory(puzzle: SmallPuzzle): LoopStory {
  const { rough, story, pieces, fits } = puzzle;
  const { tab, partner, lookAlike } = story;
  const roughSides: SidesOf = (piece) => rough.pieces[piece];
  const roughRing = (first: SideId, name: string) => layRing(ringFrom(tab, { ...rough.best, [tab]: first }), roughSides, rough.fits, true, name);
  const sideIn = (sides: Sides | undefined) => {
    if (!sides) throw new Error('There are no rough outlines for the first piece');
    return sides[tab % 4]!;
  };
  return {
    tab: { clean: sideIn(pieces[pieceOf(tab)]!.sides), rough: sideIn(roughSides(pieceOf(tab))) },
    rings: {
      lookAlike: roughRing(lookAlike, 'look-alike'),
      partner: roughRing(partner, 'real partner'),
      clean: layRing(ringFrom(tab, bestOf(puzzle)), (piece) => pieces[piece]?.sides, fits, false, 'real partner'),
    },
  };
}

/** The directions from the shared corner to the four pieces, and back to the first one, without a jump of a whole turn. */
export function walkAngles({ pieces, corner }: LaidRing): readonly number[] {
  const angles = pieces.map(({ sides, move }) => {
    const [x, y] = apply(move, middleOf(ringOf(sides)));
    return Math.atan2(y - corner[1], x - corner[0]);
  });
  return [...angles.slice(1), angles[0]!].reduce<readonly number[]>((all, angle) => {
    const turn = angle - all.at(-1)!;
    return [...all, all.at(-1)! + turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))];
  }, [angles[0]!]);
}
