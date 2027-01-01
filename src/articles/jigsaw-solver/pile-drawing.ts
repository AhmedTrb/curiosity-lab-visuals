/** The opening: a heap of pieces, a few of the ways to lay them out, and then one piece with four candidates. */
import { drawChoices, type Choices } from './choices-drawing';
import { FACTS } from './facts';
import { between, clamp, during, placed } from './moves';
import { drawPiece, drawText, faded, middleOf, ringOf, SPACE } from './piece-drawing';
import type { Look, Move, Point, Puzzle } from './types';

const COLUMNS = 6;
const ROWS = 4;
/** Canvas units for each working pixel, in the heap and in the rows. A side is about 230 working pixels. */
const HEAP_SCALE = 0.27;
const ROW_SCALE = 0.225;
/** Distance between two places in the rows, and the middle of the first one. */
const PITCH = 52.5;
const FIRST: Point = [(SPACE.width - PITCH * (COLUMNS - 1)) / 2, 47];

/** When each try starts and how long it takes, as shares of the step. They get faster and faster. */
const TRIES = (() => {
  const lengths = Array.from({ length: 14 }, (_, i) => Math.max(0.35, 1.5 * 0.8 ** i));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  return lengths.map((length, i) => ({ start: lengths.slice(0, i).reduce((sum, before) => sum + before, 0) / total, length: length / total }));
})();
/** The share of the step in which the tries are made. After it, the picture stays. */
const TRYING = 0.94;

export interface Opening {
  readonly puzzle: Puzzle;
  readonly choices: Choices;
  /** The piece in the middle of the last step, and its candidates, as numbers of pieces. */
  readonly hero: number;
  readonly candidates: readonly number[];
}

/** Random numbers from 0 to 1 that are the same every time (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** The numbers below `count` in a random order. */
export function shuffled(count: number, seed: number): readonly number[] {
  const random = randomFrom(seed);
  return Array.from({ length: count }, (_, i) => ({ i, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ i }) => i);
}

const middles = ({ pieces }: Puzzle) => pieces.map(({ sides }) => middleOf(ringOf(sides)));

function heapOf(puzzle: Puzzle): readonly Move[] {
  const random = randomFrom(5);
  const places = shuffled(puzzle.pieces.length, 8);
  return middles(puzzle).map((middle, i) => {
    const [column, row] = [places[i]! % COLUMNS, Math.floor(places[i]! / COLUMNS)];
    const to: Point = [54 + column * 74.5 + (random() - 0.5) * 16, 50 + row * 83 + (random() - 0.5) * 14];
    return placed(middle, to, random() * 2 * Math.PI, HEAP_SCALE);
  });
}

/** One way to lay the pieces out: each gets one of the places, and is turned one of four ways. */
function tryOut(puzzle: Puzzle, seed: number): readonly Move[] {
  const places = shuffled(puzzle.pieces.length, seed);
  const turns = randomFrom(seed + 1000);
  return middles(puzzle).map((middle, i) => {
    const to: Point = [FIRST[0] + (places[i]! % COLUMNS) * PITCH, FIRST[1] + Math.floor(places[i]! / COLUMNS) * PITCH];
    return placed(middle, to, (Math.floor(turns() * 4) * Math.PI) / 2, ROW_SCALE);
  });
}

const layouts = new WeakMap<Puzzle, readonly (readonly Move[])[]>();

/** The heap, and then every way that is tried. */
function layoutsOf(puzzle: Puzzle): readonly (readonly Move[])[] {
  const known = layouts.get(puzzle);
  if (known) return known;
  const all = [heapOf(puzzle), ...TRIES.map((_, i) => tryOut(puzzle, i + 1))];
  layouts.set(puzzle, all);
  return all;
}

/** Step 1: the pieces land on the table, one after another. */
export function drawHeap(ctx: CanvasRenderingContext2D, puzzle: Puzzle, progress: number, look: Look) {
  const heap = layoutsOf(puzzle)[0]!;
  const between0and1 = 0.7 / puzzle.pieces.length;
  puzzle.pieces.forEach(({ sides }, i) => {
    const t = during(progress, i * between0and1, i * between0and1 + 0.3);
    if (t === 0) return;
    const middle = middleOf(ringOf(sides));
    const high: Move = placed(middle, middleAt(heap[i]!, middle, -46), Math.atan2(heap[i]!.b, heap[i]!.a) - 0.7, HEAP_SCALE * 1.5);
    faded(ctx, t * 1.6, () => drawPiece(ctx, sides, between(high, heap[i]!, middle, t), look));
  });
}

/** Where a moved point lies, with `down` added to it. */
const middleAt = ({ a, b, x, y }: Move, [px, py]: Point, down: number): Point => [a * px - b * py + x, b * px + a * py + y + down];

/** "175,000,000, ..." in two lines: the sentence says "trillion" three times, and each has four groups of zeros. */
export function numberLines(): readonly [string, string] {
  const groups = [String(FACTS.smallWays), ...Array.from({ length: 12 }, () => '000')];
  return [`${groups.slice(0, 7).join(',')},`, groups.slice(7).join(',')];
}

/** Step 2: the pieces are laid out in rows again and again, next to the number of ways that there are. */
export function drawWays(ctx: CanvasRenderingContext2D, puzzle: Puzzle, progress: number, look: Look) {
  const now = clamp(progress / TRYING);
  const current = Math.max(0, TRIES.findLastIndex(({ start }) => start <= now));
  const { start, length } = TRIES[current]!;
  // Each try holds still for a moment before the next one begins.
  const t = during(now, start, start + length * 0.78);
  const [before, after] = [layoutsOf(puzzle)[current]!, layoutsOf(puzzle)[current + 1]!];
  puzzle.pieces.forEach(({ sides }, i) => drawPiece(ctx, sides, between(before[i]!, after[i]!, middleOf(ringOf(sides)), t), look));

  const tried = current + (t === 1 ? 1 : 0);
  faded(ctx, during(progress, 0.16, 0.24), () => {
    const words = tried === 1 ? '1 way tried, out of' : `${tried} ways tried, out of`;
    drawText(ctx, words, [SPACE.width / 2, 271], look, { colour: 'ink-soft' });
  });
  const [first, second] = numberLines();
  faded(ctx, during(progress, 0.24, 0.34), () => drawText(ctx, first, [SPACE.width / 2, 302], look, { size: 29, bold: true }));
  faded(ctx, during(progress, 0.3, 0.4), () => drawText(ctx, second, [SPACE.width / 2, 336], look, { size: 29, bold: true }));
}

/** Step 3: five pieces come forward out of the last try, and the rest fades away. */
export function drawQuestion(ctx: CanvasRenderingContext2D, { puzzle, choices, hero, candidates }: Opening, progress: number, look: Look) {
  const last = layoutsOf(puzzle).at(-1)!;
  const chosen = new Set([hero, ...candidates]);
  faded(ctx, 1 - during(progress, 0, 0.25), () => {
    puzzle.pieces.forEach(({ sides }, i) => chosen.has(i) || drawPiece(ctx, sides, last[i]!, look));
  });
  drawChoices(
    ctx,
    choices,
    {
      arrived: during(progress, 0.05, 0.6),
      from: { hero: last[hero]!, candidates: candidates.map((piece) => last[piece]!) },
      marked: clamp((progress - 0.55) / 0.45),
      isOpen: true,
    },
    look,
  );
}
