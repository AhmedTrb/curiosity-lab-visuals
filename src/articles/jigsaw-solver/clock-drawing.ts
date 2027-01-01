import { paintAgain, type Paint } from './big-puzzle-stamps';
import { looseAngle, shuffled, viewOf } from './growth-plan';
import { between, combine, during, placed, sizeOf } from './moves';
import { drawPiece, drawText, KIND_COLOURS, middleOf, PIECE_STYLES, RIGHT_COLOUR, ringOf, type PieceStyle } from './piece-drawing';
import type { Look, Move, Point, Puzzle, SideId } from './types';

/** One of the two puzzles on the clock, with its own half of the drawing. */
export interface Racer {
  readonly puzzle: Puzzle;
  /** The middle of its half. */
  readonly x: number;
  readonly loose: readonly Move[];
  readonly goal: readonly Move[];
  /** Real pairs that light up while the clock runs: a tab, then one of its best candidates. */
  readonly pairs: readonly (readonly [SideId, SideId])[];
}

export interface RaceMoment {
  /** What the clock says. */
  readonly seconds: number;
  /** How long the pieces take to slide together, in the same seconds. */
  readonly snap: number;
}

const HALVES = [118, 362] as const;
/** The room for a puzzle, and for the bar below it. */
const ROOM = { width: 216, height: 204, middle: 132 };
const CLOCK_Y = 264;
const BAR = { y: 289, height: 12, width: 212 };
const WORDS_Y = 324;
/** Clock seconds that a pair stays lit. */
const PAIR_SECONDS = 1;
/** The part for putting together would be too thin to see otherwise. */
const THINNEST_PART = 2.5;

/** A piece whose outline isn't known yet, and one whose outline is. */
const UNKNOWN: PieceStyle = { fill: 'sea', strength: 1, edge: 'sea', width: 0 };
const KNOWN: PieceStyle = { ...PIECE_STYLES.loose, width: 0.9 };
const DONE: PieceStyle = { ...PIECE_STYLES.looped, width: 0.9 };
const LIT = { strength: 1, edge: 'ink', width: 1.5 } as const;

/** When each part of the work is finished. */
function partsOf({ seconds: { outlines, trim, matching, assembly, positions } }: Puzzle) {
  const measured = outlines + trim + matching;
  return { outlines, measured, together: measured + assembly, end: measured + assembly + positions };
}

export function planRace(small: Puzzle, large: Puzzle): readonly Racer[] {
  return [small, large].map((puzzle, half) => {
    const x = HALVES[half]!;
    const count = puzzle.pieces.length;
    const view = viewOf(puzzle, ROOM, [x, ROOM.middle]);
    const columns = Math.ceil(Math.sqrt((count * ROOM.width) / ROOM.height));
    const rows = Math.ceil(count / columns);
    const slots = shuffled(count);
    const loose = puzzle.pieces.map(({ sides }, i) => {
      const [column, row] = [slots[i]! % columns, Math.floor(slots[i]! / columns)];
      const spot: Point = [x + ROOM.width * ((column + 0.5) / columns - 0.5), ROOM.middle + ROOM.height * ((row + 0.5) / rows - 0.5)];
      return placed(middleOf(ringOf(sides)), spot, looseAngle(i), sizeOf(view) * 0.86);
    });
    const tabs = puzzle.pieces.flatMap(({ kinds }, i) => kinds.flatMap((kind, side) => (kind === 'tab' ? [4 * i + side] : [])));
    const order = shuffled(tabs.length);
    const pairs = order.flatMap((i) => puzzle.partners[tabs[i]!]!.map(({ side }) => [tabs[i]!, side] as const));
    return { puzzle, x, loose, goal: puzzle.pieces.map(({ place }) => combine(view, place)), pairs };
  });
}

/** Both puzzles on the same clock. `paint` can keep pictures of the pieces, to draw them faster. */
export function drawRace(ctx: CanvasRenderingContext2D, racers: readonly Racer[], moment: RaceMoment, look: Look, paint: Paint = paintAgain) {
  const longest = Math.max(...racers.map(({ puzzle }) => partsOf(puzzle).end));
  for (const racer of racers) {
    drawPieces(ctx, racer, moment, look, paint);
    drawClock(ctx, racer, moment.seconds, longest, look);
  }
}

function drawPieces(ctx: CanvasRenderingContext2D, { puzzle, loose, goal, pairs }: Racer, { seconds, snap }: RaceMoment, look: Look, paint: Paint) {
  const { outlines, measured } = partsOf(puzzle);
  const count = puzzle.pieces.length;
  const isMeasuring = seconds >= outlines && seconds < measured;
  const [tab, blank] = isMeasuring ? pairs[Math.floor((seconds - outlines) / PAIR_SECONDS) % pairs.length]! : [undefined, undefined];
  const lit = new Map<number | undefined, string>([[tab, KIND_COLOURS.tab], [blank, KIND_COLOURS.blank]].map(([side, colour]) => [side === undefined ? undefined : (side as number) >> 2, colour as string]));
  const snapped = during(seconds, measured, measured + snap);

  puzzle.pieces.forEach(({ sides }, i) => {
    const move = between(loose[i]!, goal[i]!, middleOf(ringOf(sides)), snapped);
    const colour = lit.get(i);
    const known = seconds >= (outlines * (i + 1)) / count;
    const style = colour ? { ...LIT, fill: colour } : snapped === 1 ? DONE : known ? KNOWN : UNKNOWN;
    paint(ctx, sides, move, `race ${style.fill}`, (on, at) => drawPiece(on, sides, at, look, style));
  });
}

function drawClock(ctx: CanvasRenderingContext2D, { puzzle, x }: Racer, seconds: number, longest: number, look: Look) {
  const { outlines, measured, end } = partsOf(puzzle);
  const isDone = seconds >= end;
  drawText(ctx, `${puzzle.pieces.length} pieces`, [x, 14], look, { bold: true });
  drawText(ctx, `${Math.min(seconds, end).toFixed(1)} s`, [x, CLOCK_Y], look, { size: 32, bold: true, colour: isDone ? RIGHT_COLOUR : 'ink' });

  // Both bars have the same scale, so their lengths can be compared.
  const left = x - BAR.width / 2;
  const spot = (time: number) => left + (Math.min(time, seconds) / longest) * BAR.width;
  const part = (colour: string, from: number, to: number, y = BAR.y, height: number = BAR.height) => {
    if (to <= from) return;
    ctx.fillStyle = look.colour(colour);
    ctx.fillRect(from, y, to - from, height);
  };
  part('sea', left, left + (end / longest) * BAR.width);
  part('ink-soft', left, spot(outlines));
  // A tab against a blank.
  part(KIND_COLOURS.tab, spot(outlines), spot(measured), BAR.y, BAR.height / 2);
  part(KIND_COLOURS.blank, spot(outlines), spot(measured), BAR.y + BAR.height / 2, BAR.height / 2);
  if (seconds >= measured) part(RIGHT_COLOUR, spot(measured), Math.max(spot(end), spot(measured) + THINNEST_PART), BAR.y - 5, BAR.height + 10);

  const words = seconds < outlines ? 'finding the outlines' : seconds < measured ? 'measuring the gaps' : `put together in ${puzzle.seconds.assembly.toFixed(2)} s`;
  drawText(ctx, words, [x, WORDS_Y], look, { colour: isDone ? RIGHT_COLOUR : 'ink-soft' });
}
