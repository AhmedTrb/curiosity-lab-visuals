/** One piece with up to four candidates beside it. Each can slide over, and a magnifier then shows the gap that is left. */
import { angleOf, apply, between, clamp, combine, during, placed, undo } from './moves';
import {
  drawDot, drawLine, drawPiece, drawText, drawVerdict, faded, GAP_COLOUR, KIND_COLOURS, middleOf, PIECE_STYLES, RIGHT_COLOUR, ringOf, SPACE, type Sides,
} from './piece-drawing';
import type { Look, Move, Point, Puzzle, SideId, SideKind } from './types';

export const LETTERS = ['A', 'B', 'C', 'D'] as const;

/** The candidates begin here. What has slid over stays to the left of it. */
const DIVIDE = 236;
const LARGEST_SCALE = 0.42;
/** Centre, width and height of the room for the piece with a candidate on it. */
const PAIR = { x: 117, y: 92, width: 216, height: 168 };
const ROWS = [{ y: 82, height: 148 }, { y: 256, height: 148 }] as const;
/** Between two candidates, and at the right edge. */
const SPACING = 12;
const LENS = { x: 68, y: 284, radius: 62 } as const;
/** How many times bigger the magnifier shows the seam than the picture above it. */
const LENS_POWER = 10;
/** The ends of a side aren't magnified, because the corners there are rounded. */
const ENDS = 0.06;
/** How many pieces a curve between two points is cut into, so that it looks round in the magnifier. */
const FINER = 4;

export interface Candidate {
  readonly letter: string;
  readonly sides: Sides;
  /** Which of its four sides is the one to fit. */
  readonly side: number;
  /** Lays it onto the piece, in the pixels of the piece. */
  readonly fit: Move;
  readonly gap: number;
}

export interface Choices {
  readonly hero: Sides;
  readonly heroSide: number;
  readonly heroKind: SideKind;
  readonly candidates: readonly Candidate[];
}

/** What the picture shows. Everything that is left out is a still picture without numbers. */
export interface ChoicesState {
  /** 0 to 1: the pieces come in. */
  readonly arrived?: number;
  /** Where the pieces come from. Without it they appear near their places. */
  readonly from?: { readonly hero: Move; readonly candidates: readonly Move[] };
  /** 0 to 1: the coloured lines along the sides to compare, and then the letters. */
  readonly marked?: number;
  /** The letters are amber, because a tap on them does something. */
  readonly isOpen?: boolean;
  /** For each candidate, how far it has slid over, 0 to 1. */
  readonly slid?: readonly number[];
  /** For each candidate, how clearly its gap is written below it, 0 to 1. */
  readonly numbered?: readonly number[];
  /** The candidate that belongs here. It turns green when it has arrived. */
  readonly right?: number;
  /** A candidate that gets a cross, because somebody chose it and was wrong. */
  readonly crossed?: number;
}

export interface ChoicesLayout {
  /** The piece while nothing lies on it, and while there is a candidate on it. */
  readonly alone: Move;
  readonly docked: Move;
  readonly homes: readonly Move[];
  /** The middle of each candidate at home, and the lowest point of it. */
  readonly spots: readonly Point[];
  readonly bottoms: readonly number[];
  readonly scale: number;
}

/** Puts the data of a puzzle together for the drawing. `options` are the sides A, B, C and D. */
export function choicesFor(puzzle: Puzzle, side: SideId, options: readonly SideId[]): Choices {
  const { sides, kinds } = puzzle.pieces[side >> 2]!;
  const heroKind = kinds[side % 4]!;
  const candidates = options.map((option, i): Candidate => {
    const found = puzzle.fits.find(({ tab, blank }) => (tab === side && blank === option) || (tab === option && blank === side));
    if (!found) throw new Error(`There is no fit for the sides ${side} and ${option}`);
    const fit = found.tab === side ? found.move : undo(found.move);
    return { letter: LETTERS[i]!, sides: puzzle.pieces[option >> 2]!.sides, side: option % 4, fit, gap: found.gap };
  });
  return { hero: sides, heroSide: side % 4, heroKind, candidates };
}

/** The gap as it is written in the picture and in the sentences. */
export const gapWords = (gap: number) => gap.toFixed(1);

interface Box { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

function boxOf(points: readonly Point[]): Box {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
const widthOf = ({ left, right }: Box) => right - left;
const heightOf = ({ top, bottom }: Box) => bottom - top;
const turnedBy = (angle: number): Move => placed([0, 0], [0, 0], angle, 1);

/** Moves the shapes whose turned outlines fill `box` so that the middle of the box is at `to`. */
function centred(box: Box, turn: number, to: Point, scale: number): Move {
  const middle: Point = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  return placed(apply(undo(turnedBy(turn)), middle), to, turn, scale);
}

const layouts = new WeakMap<Choices, ChoicesLayout>();

/** Where everything lies. The side to fit always faces right, and every candidate is already turned the right way. */
export function layoutOf(choices: Choices): ChoicesLayout {
  const known = layouts.get(choices);
  if (known) return known;
  const { hero, heroSide, candidates } = choices;
  const line = hero[heroSide]!;
  const [start, end] = [line[0]!, line.at(-1)!];
  // Pieces are walked clockwise, so a side that runs straight down faces right.
  const heroTurn = Math.PI / 2 - Math.atan2(end[1] - start[1], end[0] - start[0]);
  const turns = candidates.map(({ fit }) => heroTurn + angleOf(fit));
  const moved = (sides: Sides, move: Move) => ringOf(sides).map((point) => apply(move, point));
  const heroBox = boxOf(moved(hero, turnedBy(heroTurn)));
  const boxes = candidates.map(({ sides }, i) => boxOf(moved(sides, turnedBy(turns[i]!))));
  const pairBox = boxOf([...moved(hero, turnedBy(heroTurn)), ...candidates.flatMap(({ sides, fit }) => moved(sides, combine(turnedBy(heroTurn), fit)))]);

  const columns = [0, 1].map((column) => Math.max(...boxes.filter((_, i) => i % 2 === column).map(widthOf), 0));
  const room = SPACE.width - DIVIDE - 2 * SPACING;
  const scale = Math.min(
    LARGEST_SCALE,
    PAIR.width / widthOf(pairBox),
    PAIR.height / heightOf(pairBox),
    ROWS[0].height / Math.max(...boxes.map(heightOf)),
    room / (columns[0]! + columns[1]!),
  );
  const spare = (room - (columns[0]! + columns[1]!) * scale) / 2;
  const xs = [DIVIDE + spare / 2 + (columns[0]! * scale) / 2, SPACE.width - SPACING - spare / 2 - (columns[1]! * scale) / 2];
  const spots = candidates.map((_, i): Point => [xs[i % 2]!, ROWS[i >> 1]!.y]);
  const layout: ChoicesLayout = {
    alone: centred(heroBox, heroTurn, [PAIR.x, SPACE.height / 2], scale),
    docked: centred(pairBox, heroTurn, [PAIR.x, PAIR.y], scale),
    homes: boxes.map((box, i) => centred(box, turns[i]!, spots[i]!, scale)),
    spots,
    bottoms: boxes.map((box, i) => spots[i]![1] + (heightOf(box) * scale) / 2),
    scale,
  };
  layouts.set(choices, layout);
  return layout;
}

/** The candidate at a point of the 480 by 360 space. Its whole quarter counts, so that fingers find it. */
export function candidateAt(choices: Choices, [x, y]: Point): number | undefined {
  if (x < DIVIDE) return undefined;
  const { spots } = layoutOf(choices);
  const distances = spots.map(([spotX, spotY]) => Math.hypot(x - spotX, y - spotY));
  const nearest = distances.indexOf(Math.min(...distances));
  return nearest < 0 ? undefined : nearest;
}

/** Where a tap lands in the 480 by 360 space, which `inSpace` puts in the middle of the canvas. `box` is the canvas on the page. */
export function spaceAt(box: { left: number; top: number; width: number; height: number }, tap: { clientX: number; clientY: number }): Point {
  const scale = Math.min(box.width / SPACE.width, box.height / SPACE.height);
  return [
    (tap.clientX - box.left - (box.width - SPACE.width * scale) / 2) / scale,
    (tap.clientY - box.top - (box.height - SPACE.height * scale) / 2) / scale,
  ];
}

/** A round curve through all the points (Catmull-Rom), so that the magnifier doesn't show straight pieces. */
function finer(line: readonly Point[]): readonly Point[] {
  const at = (i: number) => line[clamp(i, 0, line.length - 1)]!;
  return line.flatMap((point, i) => {
    if (i === line.length - 1) return [point];
    const [before, from, to, after] = [at(i - 1), point, at(i + 1), at(i + 2)];
    return Array.from({ length: FINER }, (_, k): Point => {
      const t = k / FINER;
      const on = (c: 0 | 1) =>
        from[c] + 0.5 * t * (to[c] - before[c] + t * (2 * before[c] - 5 * from[c] + 4 * to[c] - after[c] + t * (3 * (from[c] - to[c]) + after[c] - before[c])));
      return [on(0), on(1)];
    });
  });
}

interface Seam { readonly hero: readonly Point[]; readonly candidate: readonly Point[]; readonly worst: Point }
const seams = new WeakMap<Candidate, Seam>();

/** Both curves in the pixels of the piece, and the place where they are furthest apart. */
function seamOf({ hero: sides, heroSide }: Choices, candidate: Candidate): Seam {
  const known = seams.get(candidate);
  if (known) return known;
  const hero = finer(sides[heroSide]!);
  const other = finer(candidate.sides[candidate.side]!).map((point) => apply(candidate.fit, point));
  const skipped = Math.round(hero.length * ENDS);
  const inner = hero.slice(skipped, hero.length - skipped).map((point) => ({ point, off: Math.min(...other.map(([x, y]) => Math.hypot(x - point[0], y - point[1]))) }));
  const worst = inner.reduce((a, b) => (b.off > a.off ? b : a)).point;
  const seam = { hero, candidate: other, worst };
  seams.set(candidate, seam);
  return seam;
}

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[], move: Move) {
  ctx.beginPath();
  points.forEach((point, i) => {
    const [x, y] = apply(move, point);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
}

/** The magnifier over the worst place of the seam, with the gap in orange and its size beside it. */
function drawLens(ctx: CanvasRenderingContext2D, choices: Choices, candidate: Candidate, isRight: boolean, look: Look) {
  const { docked, scale } = layoutOf(choices);
  const { hero, candidate: other, worst } = seamOf(choices, candidate);
  const { x, y, radius } = LENS;
  const spot = apply(docked, worst);
  const close = placed(worst, [x, y], angleOf(docked), scale * LENS_POWER);
  const small = radius / LENS_POWER;

  ctx.save();
  ctx.strokeStyle = look.colour('ink');
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  // Two straight lines that touch both circles.
  const [dx, dy] = [x - spot[0], y - spot[1]];
  const lean = Math.acos(clamp((radius - small) / Math.hypot(dx, dy), -1, 1));
  for (const angle of [Math.atan2(-dy, -dx) + lean, Math.atan2(-dy, -dx) - lean]) {
    ctx.moveTo(spot[0] + small * Math.cos(angle), spot[1] + small * Math.sin(angle));
    ctx.lineTo(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(spot[0], spot[1], small, 0, 2 * Math.PI);
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = look.colour('paper');
  ctx.fill();
  ctx.clip();
  drawPiece(ctx, choices.hero, close, look, { ...PIECE_STYLES.followed, width: 0 });
  drawPiece(ctx, candidate.sides, combine(close, candidate.fit), look, { ...(isRight ? PIECE_STYLES.looped : PIECE_STYLES.loose), width: 0 });
  trace(ctx, [...hero, ...other], close);
  ctx.closePath();
  ctx.fillStyle = look.colour(GAP_COLOUR);
  ctx.fill('evenodd');
  const [colour, otherColour] = coloursOf(choices);
  drawLine(ctx, hero, close, look, colour, 2);
  drawLine(ctx, other, close, look, otherColour, 2);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.restore();

  const left = x + radius + 12;
  drawText(ctx, 'gap', [left, y - 42], look, { align: 'left', colour: 'ink-soft' });
  drawText(ctx, `${gapWords(candidate.gap)} px`, [left, y - 13], look, { size: 28, bold: true, align: 'left', colour: isRight ? RIGHT_COLOUR : GAP_COLOUR });
  drawVerdict(ctx, [left + 15, y + 26], isRight, look);
}

const coloursOf = ({ heroKind }: Choices) => [KIND_COLOURS[heroKind], KIND_COLOURS[heroKind === 'tab' ? 'blank' : 'tab']] as const;
const partOf = (line: readonly Point[], amount: number) => line.slice(0, Math.max(1, Math.round(line.length * amount)));

function drawLetter(ctx: CanvasRenderingContext2D, letter: string, at: Point, isOpen: boolean, look: Look) {
  if (isOpen) {
    drawDot(ctx, at, 19, look, 'touch');
    drawDot(ctx, at, 16.5, look, 'paper');
  }
  drawText(ctx, letter, [at[0], at[1] + 1], look, { size: 24, bold: true, colour: isOpen ? 'touch' : 'ink' });
}

/** Draws the piece and its candidates in the 480 by 360 space. */
export function drawChoices(ctx: CanvasRenderingContext2D, choices: Choices, state: ChoicesState, look: Look) {
  const { arrived = 1, from, marked = 1, isOpen = false, slid = [], numbered = [], right, crossed } = state;
  const { alone, docked, homes, spots, bottoms } = layoutOf(choices);
  const [colour, otherColour] = coloursOf(choices);
  const slides = choices.candidates.map((_, i) => slid[i] ?? 0);
  const furthest = Math.max(0, ...slides);

  /** Where a piece is while it comes in, and how clearly it shows. */
  const coming = (home: Move, start: Move | undefined, sides: Sides, turn: number): [Move, number] => {
    const t = during(arrived, turn * 0.09, turn * 0.09 + 0.64);
    if (start) return [between(start, home, middleOf(ringOf(sides)), t), 1];
    return [{ ...home, y: home.y + 40 * (1 - t) }, t];
  };

  const [heroHome, heroAlpha] = coming(alone, from?.hero, choices.hero, 0);
  const heroMove = between(heroHome, docked, middleOf(ringOf(choices.hero)), during(furthest, 0, 0.6));
  const lineAt = during(marked, 0, 0.45);
  const othersAt = during(marked, 0.3, 0.75);
  const lettersAt = during(marked, 0.7, 1);

  const drawCandidate = (i: number) => {
    const candidate = choices.candidates[i]!;
    const middle = middleOf(ringOf(candidate.sides));
    const [home, alpha] = coming(homes[i]!, from?.candidates[i], candidate.sides, i + 1);
    const move = between(home, combine(docked, candidate.fit), middle, slides[i]!);
    if (slides[i]! > 0) {
      const ring = ringOf(candidate.sides);
      faded(ctx, 0.5 * slides[i]!, () => drawLine(ctx, [...ring, ring[0]!], homes[i]!, look, 'ink-soft', 1, [3, 5]));
    }
    faded(ctx, alpha * (1 - 0.35 * Math.max(0, furthest - slides[i]!)), () => {
      drawPiece(ctx, candidate.sides, move, look);
      if (i === right) faded(ctx, during(slides[i]!, 0.9, 1), () => drawPiece(ctx, candidate.sides, move, look, PIECE_STYLES.looped));
      if (othersAt > 0) drawLine(ctx, partOf(candidate.sides[candidate.side]!, othersAt), move, look, otherColour, 3.5);
      faded(ctx, lettersAt, () => drawLetter(ctx, candidate.letter, apply(move, middle), isOpen && slides[i] === 0, look));
    });
    faded(ctx, (numbered[i] ?? 0) * (1 - slides[i]!), () => {
      const isRight = i === right;
      const [x, y] = [spots[i]![0], bottoms[i]! + 13];
      drawText(ctx, `${gapWords(candidate.gap)} px`, [x, y], look, { bold: true, colour: isRight ? RIGHT_COLOUR : GAP_COLOUR });
      if (i === crossed) drawVerdict(ctx, [x - 46, y], false, look, 10);
    });
  };

  const atHome = slides.flatMap((slide, i) => (slide === 0 ? [i] : []));
  const sliding = slides.flatMap((slide, i) => (slide > 0 ? [i] : [])).sort((a, b) => slides[a]! - slides[b]!);
  atHome.forEach(drawCandidate);
  faded(ctx, heroAlpha, () => {
    drawPiece(ctx, choices.hero, heroMove, look, PIECE_STYLES.followed);
  });
  sliding.forEach(drawCandidate);
  faded(ctx, heroAlpha, () => {
    if (lineAt > 0) drawLine(ctx, partOf(choices.hero[choices.heroSide]!, lineAt), heroMove, look, colour, furthest > 0 ? 3 : 4.5);
  });
  sliding.forEach((i) => faded(ctx, during(slides[i]!, 0.85, 1), () => drawLens(ctx, choices, choices.candidates[i]!, i === right, look)));
}
