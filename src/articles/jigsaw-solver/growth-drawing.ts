import { paintAgain, type Paint } from './big-puzzle-stamps';
import type { ClosedLoop } from './growth-loops';
import { growthAt, type Growth, type GrowthPlan, type Stretch } from './growth-plan';
import { apply, combine, during, mix } from './moves';
import { drawDot, drawLine, drawPiece, drawScannedPiece, drawText, drawVerdict, faded, GAP_COLOUR, middleOf, PIECE_STYLES, RIGHT_COLOUR, ringOf, type PieceStyle, type Sides } from './piece-drawing';
import type { LargePuzzle, Look, Move, Point, SideId } from './types';

/** In a block, but no loop has confirmed it yet. */
const WAITING: PieceStyle = { fill: 'land', strength: 1, edge: 'ink', width: 1.6 };
/** How strongly the photo of a loose piece shows, so that the block stands out. */
const LOOSE_PHOTO = 0.45;
/** Merges that the ring around a closed loop stays visible. */
const RING_MERGES = 2.2;

export interface GrowthPicture {
  /** What the drawing zooms in on. */
  readonly camera?: Move;
  /** The piece that stays amber. */
  readonly followed?: number;
  /** How thick the edges are, compared with the small puzzle. */
  readonly thin?: number;
  /** The pieces as they were scanned. `shown` says how clearly each one shows, and `edges` how clearly its edge does, from 0 to 1. */
  readonly scans?: { readonly image: CanvasImageSource; readonly shown: (piece: number) => number; readonly edges?: number };
  /** How clearly a ring shows wherever a loop has just closed, from 0 to 1. */
  readonly rings?: number;
  /** Moves loose pieces away from their slots. */
  readonly shift?: (piece: number) => Point;
  /** Can keep pictures of pieces, to draw them faster. Without it, everything is drawn again. */
  readonly paint?: Paint;
}

const NO_CAMERA: Move = { a: 1, b: 0, x: 0, y: 0 };

/** Where the four pieces of a loop meet. */
export function spotOf({ pieces, corner }: ClosedLoop, { poses }: Growth, camera: Move = NO_CAMERA): Point {
  return apply(combine(camera, poses[pieces[0]!]!), corner);
}

/** A puzzle that puts itself together, at any moment. Green means: confirmed by a loop. */
export function drawGrowth(ctx: CanvasRenderingContext2D, plan: GrowthPlan, stretch: Stretch, look: Look, picture: GrowthPicture = {}): Growth {
  const { camera = NO_CAMERA, followed, thin = 1, scans, rings = 0, shift, paint = paintAgain } = picture;
  const growth = growthAt(plan, stretch);
  const { pieces } = plan.puzzle;
  const shareOf = (piece: number) => growth.shareOf(plan.joined.get(piece) ?? Infinity);
  // Loose pieces lie at the bottom, and those on their way fly above everything.
  const layerOf = (piece: number) => (shareOf(piece) === 0 ? 0 : shareOf(piece) === 1 ? 1 : 2);
  const order = pieces.map((_, piece) => piece).sort((a, b) => layerOf(a) - layerOf(b));

  for (const piece of order) {
    const { sides } = pieces[piece]!;
    const [dx, dy] = shift?.(piece) ?? [0, 0];
    const pose = growth.poses[piece]!;
    const move = combine(camera, { ...pose, x: pose.x + dx, y: pose.y + dy });
    const inBlock = shareOf(piece);
    const confirmed = during(growth.shareOf(plan.closing.get(piece) ?? Infinity), 0.75, 1);
    const isFollowed = piece === followed;
    const draw = (style: PieceStyle) =>
      paint(ctx, sides, move, `${style.fill} ${style.edge}`, (on, at) => drawPiece(on, sides, at, look, { ...style, width: style.width * thin }));

    const photo = scans?.shown(piece) ?? 0;
    if (photo < 1) {
      if (isFollowed) draw(PIECE_STYLES.followed);
      else {
        if (confirmed < 1) draw(inBlock > 0.9 ? WAITING : PIECE_STYLES.loose);
        if (confirmed === 1) draw(PIECE_STYLES.looped);
        else if (confirmed > 0) faded(ctx, confirmed, () => draw(PIECE_STYLES.looped));
      }
    }
    if (!scans || photo === 0) continue;
    faded(ctx, photo * mix(LOOSE_PHOTO, 1, inBlock), () =>
      paint(ctx, sides, move, 'scan', (on, at) => drawScannedPiece(on, pieces[piece]!, at, plan.puzzle.picture, scans.image)),
    );
    const edge = isFollowed ? 'touch' : confirmed === 1 ? RIGHT_COLOUR : 'ink-soft';
    faded(ctx, photo * (isFollowed ? 1 : (scans.edges ?? 1)), () =>
      paint(ctx, sides, move, `edge ${edge}`, (on, at) => drawEdge(on, sides, at, look, edge, (isFollowed ? 2.5 : 1.6) * thin)),
    );
  }
  // The amber edge has neighbours on all sides, so it goes on top of them.
  if (followed !== undefined && shareOf(followed) === 1) {
    drawEdge(ctx, pieces[followed]!.sides, combine(camera, growth.poses[followed]!), look, 'touch', 2.5 * thin);
  }

  if (rings > 0) {
    for (const loop of plan.loops) {
      const age = growth.sinceOf(loop.closedAt) / RING_MERGES;
      if (age <= 0 || age >= 1) continue;
      const [x, y] = spotOf(loop, growth, camera);
      faded(ctx, rings * (1 - age), () => circle(ctx, [x, y], mix(5, 20, Math.sqrt(age)) * thin, look, 'ink', 2.5 * thin));
    }
  }
  return growth;
}

function drawEdge(ctx: CanvasRenderingContext2D, sides: Sides, move: Move, look: Look, colour: string, width: number) {
  drawLine(ctx, [...ringOf(sides), ringOf(sides)[0]!], move, look, colour, width);
}

function circle(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, look: Look, colour: string, width: number, share = 1) {
  ctx.beginPath();
  ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * share);
  ctx.strokeStyle = look.colour(colour);
  ctx.lineWidth = width;
  ctx.stroke();
}

/** Goes once round the point where four pieces meet, and ends with a tick. `progress` is 0 to 1. */
export function drawLoopCheck(ctx: CanvasRenderingContext2D, spot: Point, progress: number, look: Look, radius = 26) {
  if (progress <= 0) return;
  const round = during(progress, 0, 0.75);
  circle(ctx, spot, radius, look, 'paper', 8, round);
  circle(ctx, spot, radius, look, 'ink', 4, round);
  const tick = during(progress, 0.7, 1);
  faded(ctx, tick, () => drawVerdict(ctx, spot, true, look, mix(6, radius * 0.58, tick)));
}

/** A small green mark on each of these loops. */
export function drawLoopDots(ctx: CanvasRenderingContext2D, loops: readonly ClosedLoop[], growth: Growth, look: Look, camera?: Move) {
  for (const loop of loops) drawVerdict(ctx, spotOf(loop, growth, camera), true, look, 10);
}

// ---- the last shift

/** How much bigger the drawing makes the errors of a chain. */
export const ERROR_TIMES = 6;
/** Pixels of the puzzle. A join whose ends are this far apart starts to turn orange, and then has the full colour. */
const VISIBLE_GAP = 18;
const WIDE_GAP = 60;

/** The finished puzzle when each piece only follows its neighbour. `error` is 0 in the right place, and 1 where the chain puts it. */
export function chainedPoses({ pieces, chained }: LargePuzzle, view: Move, error: number): readonly Move[] {
  return pieces.map(({ place }, i) => {
    const to = chained[i]!;
    const part = (from: number, end: number) => from + (end - from) * error * ERROR_TIMES;
    return combine(view, { a: part(place.a, to.a), b: part(place.b, to.b), x: part(place.x, to.x), y: part(place.y, to.y) });
  });
}

interface Seam {
  readonly a: SideId;
  readonly b: SideId;
  /** Pixels of the puzzle between the ends of the two sides, as drawn with all errors. */
  readonly gap: number;
}

const seams = new WeakMap<LargePuzzle, readonly Seam[]>();
const sideOf = ({ pieces }: LargePuzzle, side: SideId) => pieces[side >> 2]!.sides[side % 4]!;

/** The joins that visibly come apart in a chain. Found once, because it takes longer than drawing them. */
function seamsOf(puzzle: LargePuzzle): readonly Seam[] {
  const known = seams.get(puzzle);
  if (known) return known;
  const poses = chainedPoses(puzzle, NO_CAMERA, 1);
  const between = (a: SideId, p: Point, b: SideId, q: Point) => {
    const [[x, y], [u, v]] = [apply(poses[a >> 2]!, p), apply(poses[b >> 2]!, q)];
    return Math.hypot(x - u, y - v);
  };
  const found = puzzle.merges
    .flatMap(({ joins }) => joins)
    .map(([a, b]): Seam => {
      const [one, other] = [sideOf(puzzle, a), sideOf(puzzle, b)];
      return { a, b, gap: Math.max(between(a, one[0]!, b, other.at(-1)!), between(a, one.at(-1)!, b, other[0]!)) };
    })
    .filter(({ gap }) => gap > VISIBLE_GAP);
  seams.set(puzzle, found);
  return found;
}

/** The finished puzzle with its errors. Joins that don't meet are orange. `shown` says how clearly each piece shows. */
export function drawShift(ctx: CanvasRenderingContext2D, puzzle: LargePuzzle, view: Move, error: number, look: Look, shown: (piece: number) => number = () => 1, paint: Paint = paintAgain) {
  const poses = chainedPoses(puzzle, view, error);
  const draw = (sides: Sides, move: Move) => paint(ctx, sides, move, 'shifted', (on, at) => drawPiece(on, sides, at, look, { ...PIECE_STYLES.looped, width: 0.9 }));
  puzzle.pieces.forEach(({ sides }, i) => faded(ctx, shown(i), () => draw(sides, poses[i]!)));
  for (const { a, b, gap } of seamsOf(puzzle)) {
    faded(ctx, during(gap * error, VISIBLE_GAP, WIDE_GAP) * Math.min(shown(a >> 2), shown(b >> 2)), () => {
      for (const side of [a, b]) drawLine(ctx, sideOf(puzzle, side), poses[side >> 2]!, look, GAP_COLOUR, 2);
    });
  }
}

// ---- how many pairs there are

/** One side of the puzzle, and a line to every piece it is compared with. */
export function drawPairs(ctx: CanvasRenderingContext2D, plan: GrowthPlan, piece: number, moves: readonly Move[], words: string, look: Look) {
  const { pieces } = plan.puzzle;
  const middle = (i: number) => apply(moves[i]!, middleOf(ringOf(pieces[i]!.sides)));
  const from = middle(piece);
  ctx.beginPath();
  pieces.forEach(({ kinds }, i) => {
    if (i === piece || !kinds.includes('blank')) return;
    ctx.moveTo(...from);
    ctx.lineTo(...middle(i));
  });
  ctx.strokeStyle = look.colour('north-south');
  ctx.lineWidth = 1;
  faded(ctx, 0.75, () => ctx.stroke());
  drawPiece(ctx, pieces[piece]!.sides, moves[piece]!, look, { fill: 'sphere', strength: 1, edge: 'ink', width: 2 });
  drawDot(ctx, from, 2.5, look, 'paper');
  drawText(ctx, words, [240, 338], look, { size: 28, bold: true });
}
