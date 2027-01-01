import { loopStory, walkAngles, type LaidRing, type LoopStory } from './close-loop-rings';
import { angleOf, apply, between, clamp, combine, during, mix, placed } from './moves';
import { drawDot, drawLine, drawPiece, drawText, drawVerdict, faded, GAP_COLOUR, KIND_COLOURS, middleOf, PIECE_STYLES, RIGHT_COLOUR, ringOf, SPACE } from './piece-drawing';
import type { Look, Move, Point, SmallPuzzle } from './types';

export type RingName = keyof LoopStory['rings'];

export interface LoopData extends LoopStory {
  /** Brings a ring into the picture. The same for every ring, so that the first piece stays where it is. */
  readonly view: Move;
}

/** One ring takes the place of another. `reached` is how far the old one had got, from 0 to 1. */
export interface RingChange extends LoopData {
  readonly from: RingName;
  readonly reached: number;
  readonly to: RingName;
}

type Ctx = CanvasRenderingContext2D;

/** The part of the picture for the ring. The line of words goes below it. */
const ROOM = { left: 14, right: SPACE.width - 14, top: 6, bottom: 322 } as const;
const WORDS_Y = 344;
const MIDDLE = SPACE.width / 2;
const WALK_RADIUS = 36;

/** The big tab of the first step. */
const TAB_SIZE = 1.75;
const TAB_Y = 134;
/** The two small pairs of the first step. */
const PAIR_SIZE = 0.31;
const PAIRS = [
  { name: 'lookAlike', x: 122 },
  { name: 'partner', x: 358 },
] as const;
const PAIR_Y = 204;

const gapWords = (gap: number) => `${gap.toFixed(1)} px`;
const middleOfPiece = ({ pieces }: LaidRing, i: number): Point => apply(pieces[i]!.move, middleOf(ringOf(pieces[i]!.sides)));
const halfway = ([x, y]: Point, [u, v]: Point): Point => [(x + u) / 2, (y + v) / 2];

export function prepareLoop(puzzle: SmallPuzzle): LoopData {
  const story = loopStory(puzzle);
  const points = Object.values(story.rings).flatMap(({ pieces }) => pieces.flatMap(({ sides, move }) => ringOf(sides).map((point) => apply(move, point))));
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.min((ROOM.right - ROOM.left) / (right - left), (ROOM.bottom - ROOM.top) / (bottom - top));
  const view = placed([(left + right) / 2, (top + bottom) / 2], [MIDDLE, (ROOM.top + ROOM.bottom) / 2], 0, size);
  return { ...story, view };
}

/** Says under the picture which outlines are shown. */
function drawWords(ctx: Ctx, isRough: boolean, look: Look) {
  drawText(ctx, isRough ? 'outlines with a wobble that we added' : 'the clean scans, without the wobble', [MIDDLE, WORDS_Y], look, { colour: 'ink-soft' });
}

/** Where a pair of pieces lies in the first step: the first piece of the ring, and the one that was added to it. */
function pairView(ring: LaidRing, x: number): Move {
  return placed(halfway(middleOfPiece(ring, 0), middleOfPiece(ring, 1)), [x, PAIR_Y], 0, PAIR_SIZE);
}

/** How piece `i` comes to its place from outside the ring. */
function arriving({ pieces, corner }: LaidRing, i: number, t: number): Move {
  const { sides, move } = pieces[i]!;
  const middle = middleOf(ringOf(sides));
  const [x, y] = apply(move, middle);
  const away = 90 / Math.hypot(x - corner[0], y - corner[1]);
  const start = placed(middle, [x + (x - corner[0]) * away, y + (y - corner[1]) * away], angleOf(move) + 0.5, 1);
  return between(start, move, middle, t);
}

/** When each piece arrives, and when the walk then crosses the seam to it. */
const arrivalOf = (i: number, t: number) => (i === 0 ? 1 : during(t, (i - 1) * 0.3, (i - 1) * 0.3 + 0.2));
const walkedAfter = (t: number) => [1, 2, 3].reduce((sum, i) => sum + during(t, i * 0.3 - 0.1, i * 0.3 + 0.03), 0);

/** The pieces of a ring. `t` adds them one after another, and `confirmed` turns them green. */
function drawPieces(ctx: Ctx, ring: LaidRing, view: Move, look: Look, t: number, confirmed: number) {
  for (const i of [1, 2, 3, 0]) {
    const arrived = arrivalOf(i, t);
    const at = combine(view, arriving(ring, i, arrived));
    const { sides } = ring.pieces[i]!;
    if (i === 0) {
      drawPiece(ctx, sides, at, look, PIECE_STYLES.followed);
      continue;
    }
    faded(ctx, arrived * 1.3, () => drawPiece(ctx, sides, at, look));
    faded(ctx, confirmed, () => drawPiece(ctx, sides, at, look, PIECE_STYLES.looped));
  }
}

/** The walk round the shared corner. `walked` counts quarters, from the first piece back to itself. */
function drawWalk(ctx: Ctx, ring: LaidRing, view: Move, look: Look, walked: number, confirmed = 0) {
  const [x, y] = apply(view, ring.corner);
  const angles = walkAngles(ring);
  const angleAt = (quarters: number) => {
    const i = Math.min(3, Math.floor(quarters));
    return mix(angles[i]!, angles[i + 1]!, quarters - i);
  };
  const arc = (from: number, to: number, colour: string, width: number) => {
    ctx.beginPath();
    ctx.arc(x, y, WALK_RADIUS, angleAt(from), angleAt(to), angles[4]! < angles[0]!);
    ctx.strokeStyle = look.colour(colour);
    ctx.lineWidth = width;
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  if (walked > 0) {
    arc(0, walked, 'paper', 11);
    arc(0, walked, 'ink', 5);
    faded(ctx, confirmed, () => arc(0, walked, RIGHT_COLOUR, 5));
    // Past the third piece lies the test. Here it can only fail while the ring is open.
    if (walked > 3 && !ring.closes) arc(3, walked, GAP_COLOUR, 5);
  }
  ctx.restore();
  const at: Point = [x + WALK_RADIUS * Math.cos(angleAt(walked)), y + WALK_RADIUS * Math.sin(angleAt(walked))];
  drawDot(ctx, at, 10, look, 'paper');
  drawDot(ctx, at, 7, look, 'ink');
}

/** The gap of every seam that the walk has crossed, at the outer end of the seam. */
function drawGaps(ctx: Ctx, ring: LaidRing, view: Move, look: Look, walked: number) {
  const corner = apply(view, ring.corner);
  ring.gaps.forEach((gap, i) => {
    const line = ring.seams[i]![0];
    // Both ends of a side are corners of its piece. The one that is further away is the outer one.
    const ends = [line[0]!, line.at(-1)!].map((point) => apply(view, point));
    const outer = ends.reduce((a, b) => (Math.hypot(a[0] - corner[0], a[1] - corner[1]) > Math.hypot(b[0] - corner[0], b[1] - corner[1]) ? a : b));
    const at: Point = [mix(corner[0], outer[0], 0.86), mix(corner[1], outer[1], 0.86)];
    faded(ctx, during(walked, i + 0.5, i + 1), () => drawText(ctx, gapWords(gap), at, look, { bold: true }));
  });
}

/** The name of the first piece that was added, because it is the only one that the two rough rings choose differently. */
function drawName(ctx: Ctx, ring: LaidRing, view: Move, look: Look, alpha: number) {
  const [[x, y], [u, v]] = [ring.corner, middleOfPiece(ring, 1)];
  // A little outwards, because the tab of the first piece reaches almost to the middle.
  const at: Point = [mix(x, u, 1.22), mix(y, v, 1.22)];
  faded(ctx, alpha * 2 - 1, () => drawText(ctx, ring.name, apply(view, at), look));
}

/** What the fourth seam shows: a hole in an open ring, or a tick in a closed one. */
function drawOutcome(ctx: Ctx, ring: LaidRing, view: Move, look: Look, t: number) {
  if (t <= 0) return;
  if (ring.closes) return faded(ctx, t, () => drawVerdict(ctx, apply(view, ring.corner), true, look));
  const [last, first] = ring.seams[3]!;
  const edge = [...first, ...last].map((point) => apply(view, point));
  faded(ctx, t, () => {
    ctx.beginPath();
    edge.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = look.colour(GAP_COLOUR);
    faded(ctx, 0.85, () => ctx.fill());
    drawLine(ctx, first, view, look, KIND_COLOURS.blank, 3.5);
    drawLine(ctx, last, view, look, KIND_COLOURS.blank, 3.5);
    const bottom = Math.max(...edge.map(([, y]) => y));
    const [x, y] = middleOf(edge);
    drawVerdict(ctx, [x, y], false, look, 13);
    drawText(ctx, 'blank against blank', [x, bottom + 16], look, { bold: true });
  });
}

/** Step 1: the outline gets rough, and the wrong blank now has the smaller gap. */
export function drawWobble(ctx: Ctx, { tab, rings }: LoopData, progress: number, look: Look) {
  drawWobblyTab(ctx, tab, during(progress, 0.08, 0.38), look);
  faded(ctx, during(progress, 0.08, 0.38), () => drawWords(ctx, true, look));
  PAIRS.forEach(({ name, x }, i) => {
    const t = during(progress, 0.42 + i * 0.12, 0.68 + i * 0.12);
    drawPair(ctx, rings[name], x, t, look);
    faded(ctx, t * 2 - 1, () => drawText(ctx, `${rings[name].name} ${gapWords(rings[name].gaps[0]!)}`, [x, 276], look, { bold: true }));
  });
  faded(ctx, during(progress, 0.85, 1), () => drawText(ctx, 'smaller gap, but wrong', [PAIRS[0].x, 302], look, { bold: true, colour: GAP_COLOUR }));
}

function drawWobblyTab(ctx: Ctx, { clean, rough }: LoopData['tab'], t: number, look: Look) {
  const [[x, y], [endX, endY]] = [clean[0]!, clean.at(-1)!];
  const view = placed([(x + endX) / 2, (y + endY) / 2], [MIDDLE, TAB_Y], -Math.atan2(endY - y, endX - x), TAB_SIZE);
  const line = clean.map(([u, v], i): Point => [mix(u, rough[i]![0], t), mix(v, rough[i]![1], t)]);
  faded(ctx, t, () => drawLine(ctx, clean, view, look, 'ink-soft', 2, [3, 6]));
  drawLine(ctx, line, view, look, KIND_COLOURS.tab, 4);
}

function drawPair(ctx: Ctx, ring: LaidRing, x: number, t: number, look: Look) {
  const view = pairView(ring, x);
  const [first, added] = [ring.pieces[0]!, ring.pieces[1]!];
  const [from, to] = [middleOfPiece(ring, 0), middleOfPiece(ring, 1)];
  const [apartX, apartY] = [(1 - t) * 0.5 * (to[0] - from[0]), (1 - t) * 0.5 * (to[1] - from[1])];
  faded(ctx, t * 2, () => drawPiece(ctx, added.sides, combine(view, { ...added.move, x: added.move.x + apartX, y: added.move.y + apartY }), look));
  drawPiece(ctx, first.sides, view, look, PIECE_STYLES.followed);
  drawLine(ctx, ring.seams[0]![0], view, look, KIND_COLOURS.tab, 3);
}

/** Step 2: the winning pair grows, and the best partners are added round the corner. */
export function drawRound(ctx: Ctx, data: LoopData, progress: number, look: Look) {
  const { rings, view } = data;
  const ring = rings.lookAlike;
  const zoom = during(progress, 0, 0.17);
  const at = between(pairView(ring, PAIRS[0].x), view, middleOfPiece(ring, 0), zoom);
  const t = mix(0.2, 1, clamp((progress - 0.15) / 0.8));
  faded(ctx, 1 - zoom * 2, () => drawWobble(ctx, data, 1, look));
  drawPieces(ctx, ring, at, look, t, 0);
  drawWords(ctx, true, look);
  const walked = walkedAfter(t);
  faded(ctx, during(progress, 0.15, 0.2), () => drawWalk(ctx, ring, view, look, walked));
  drawGaps(ctx, ring, view, look, walked);
  drawName(ctx, ring, view, look, zoom);
}

/** Step 3: the last quarter of the walk, which ends at a hole. */
export function drawMiss(ctx: Ctx, { rings, view }: LoopData, progress: number, look: Look) {
  drawEnding(ctx, rings.lookAlike, view, during(progress, 0.05, 0.95), look);
}

/** All four pieces are there. `t` takes the walk across the last seam, and shows what is found. */
function drawEnding(ctx: Ctx, ring: LaidRing, view: Move, t: number, look: Look) {
  const walked = 3 + clamp(t / 0.45) * (ring.closes ? 1 : 0.5);
  const found = during(t, 0.45, 0.8);
  const confirmed = ring.closes ? found : 0;
  drawPieces(ctx, ring, view, look, 1, confirmed);
  drawWords(ctx, ring.isRough, look);
  drawOutcome(ctx, ring, view, look, found);
  drawWalk(ctx, ring, view, look, walked, confirmed);
  drawGaps(ctx, ring, view, look, walked);
  drawName(ctx, ring, view, look, 1);
}

/** How much of a ring's time goes into adding the pieces. The rest is the last seam. */
const ADDING = 0.72;

/** A ring from its first piece to what the last seam shows. */
function drawRing(ctx: Ctx, ring: LaidRing, view: Move, progress: number, look: Look) {
  if (progress >= ADDING) return drawEnding(ctx, ring, view, (progress - ADDING) / (1 - ADDING), look);
  const t = progress / ADDING;
  const walked = walkedAfter(t);
  drawPieces(ctx, ring, view, look, t, 0);
  drawWords(ctx, ring.isRough, look);
  drawWalk(ctx, ring, view, look, walked);
  drawGaps(ctx, ring, view, look, walked);
  drawName(ctx, ring, view, look, arrivalOf(1, t));
}

/** How much of a change goes into taking the old ring away. */
const LEAVING = 0.2;

/** How much of the new ring is there after `progress` of a change. */
export const reachedAfter = (progress: number) => clamp((progress - LEAVING) / (1 - LEAVING));

/** Step 4, and every swap by the reader: the added pieces go away, and the other ones come. The first piece stays. */
export function drawChange(ctx: Ctx, { rings, view, from, reached, to }: RingChange, progress: number, look: Look) {
  if (progress >= LEAVING) return drawRing(ctx, rings[to], view, reachedAfter(progress), look);
  const first = rings[from].pieces[0]!;
  drawPiece(ctx, first.sides, combine(view, first.move), look, PIECE_STYLES.followed);
  faded(ctx, 1 - during(progress, 0, LEAVING), () => drawRing(ctx, rings[from], view, reached, look));
}
