/** The pair that was just found goes to its place in the finished puzzle, and the other pieces appear around it. */
import { layoutOf, type Choices } from './choices-drawing';
import { apply, between, combine, during, placed, undo } from './moves';
import { boundsOf, drawPiece, faded, middleOf, PIECE_STYLES, ringOf, SPACE } from './piece-drawing';
import type { Look, Move, Piece, Point, Puzzle } from './types';

const MARGIN = 14;

interface Board { readonly move: Move; readonly middles: readonly Point[] }
const boards = new WeakMap<Puzzle, Board>();

/** Brings the finished puzzle upright into the 480 by 360 space. Call it early, because the first time takes a few milliseconds. */
export function boardOf(puzzle: Puzzle): Board {
  const known = boards.get(puzzle);
  if (known) return known;
  const upright = placed([0, 0], [0, 0], puzzle.upright, 1);
  const { left, top, right, bottom } = boundsOf(puzzle, upright);
  const scale = Math.min((SPACE.width - 2 * MARGIN) / (right - left), (SPACE.height - 2 * MARGIN) / (bottom - top));
  const toMiddle = placed([(left + right) / 2, (top + bottom) / 2], [SPACE.width / 2, SPACE.height / 2], 0, scale);
  const move = combine(toMiddle, upright);
  const middles = puzzle.pieces.map(({ sides, place }) => apply(combine(move, place), middleOf(ringOf(sides))));
  const board = { move, middles };
  boards.set(puzzle, board);
  return board;
}

/** `hero` and `partner` are numbers of pieces, and the partner is candidate `right` of `choices`. */
export function drawWholePuzzle(ctx: CanvasRenderingContext2D, puzzle: Puzzle, choices: Choices, pair: { hero: number; partner: number; right: number }, progress: number, look: Look) {
  const { move, middles } = boardOf(puzzle);
  const { docked } = layoutOf(choices);
  const [x, y] = middles[pair.hero]!;
  const t = during(progress, 0, 0.45);
  const style = { ...PIECE_STYLES.looped, width: 1 };
  const reach = Math.hypot(SPACE.width, SPACE.height);
  puzzle.pieces.forEach(({ sides, place }, i) => {
    if (i === pair.hero || i === pair.partner) return;
    // The further away from the pair, the later.
    const start = 0.34 + (0.46 * Math.hypot(middles[i]![0] - x, middles[i]![1] - y)) / reach;
    faded(ctx, during(progress, start, start + 0.18), () => drawPiece(ctx, sides, combine(move, place), look, style));
  });
  // The two stay together on the way, and the partner ends at its own place.
  const [hero, partner] = [puzzle.pieces[pair.hero]!, puzzle.pieces[pair.partner]!];
  const middleOfPiece = (piece: Piece) => middleOf(ringOf(piece.sides));
  const heroMove = between(docked, combine(move, hero.place), middleOfPiece(hero), t);
  const beside = between(choices.candidates[pair.right]!.fit, combine(undo(hero.place), partner.place), middleOfPiece(partner), t);
  const partnerMove = combine(heroMove, beside);
  drawPiece(ctx, partner.sides, partnerMove, look, style);
  drawPiece(ctx, hero.sides, heroMove, look, PIECE_STYLES.followed);
}
