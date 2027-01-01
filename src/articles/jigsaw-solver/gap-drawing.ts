/** A blank is laid over a tab, and a magnifier shows the gap that is left. Everything is drawn in the 480 by 360 space. */
import { gapAt } from './best-fit';
import { HOME, toMove, type Hand } from './measure-gap-hand';
import { BLANK_NAMES, inPixels, type BlankName } from './measure-gap-steps';
import { angleOf, apply, between, clamp, combine, during, mix, NO_MOVE, placed } from './moves';
import { drawDot, drawLine, drawPiece, drawText, drawVerdict, faded, GAP_COLOUR, KIND_COLOURS, PIECE_STYLES, RIGHT_COLOUR, SPACE, type PieceStyle, type Sides } from './piece-drawing';
import type { Look, Move, Point, SideId, SmallPuzzle } from './types';

type Ctx = CanvasRenderingContext2D;

/** A piece with one side to compare. `home` lays it where it belongs: the tab's side is level, and its middle is at 0, 0. */
export interface LaidSide {
  readonly sides: Sides;
  /** Which of the four sides it is. */
  readonly side: number;
  /** The same side as the solver has it, with fewer points. */
  readonly measured: readonly Point[];
  readonly home: Move;
}

export interface LaidBlank extends LaidSide {
  /** The solver's score in pixels. */
  readonly gap: number;
}

export interface GapData {
  readonly tab: LaidSide;
  readonly blanks: Readonly<Record<BlankName, LaidBlank>>;
  /** How far along the tab the look-alike is furthest off, from 0 to 1. */
  readonly worst: number;
  /** Pixels that were taken off every outline. */
  readonly trim: number;
}

/** What the reader has in hand. */
export interface HeldBlank {
  readonly blank: BlankName;
  readonly hand: Hand;
  /** 0 to 1: the best fit has been reached, and the magnifier comes in. */
  readonly settled: number;
}

const SCALE = 1.75;
/** The corners of the tab lie at this height. */
const LEVEL = 176;
const VIEW: Move = { a: SCALE, b: 0, x: 240, y: LEVEL };
/** The same for the magnifier, which is this much stronger. */
const LENS = { x: 104, y: 266, radius: 84, power: 8 } as const;
const PANEL = { left: 222, right: 466, first: 242, second: 300 } as const;
/** A bar for every gap, so that one can be seen to be five times longer. */
const BAR_PER_PIXEL = 150;

/** Pixels of gap. */
const [FULL_ORANGE, NO_ORANGE] = [18, 55];

/** The first step: three sides, one below the other. */
const ROWS = { scale: 1, x: 258, ys: [88, 206, 324], numbers: 372 } as const;

/** Faint, because what matters happens between them. */
const TAB_BODY: PieceStyle = { ...PIECE_STYLES.followed, strength: 0.24, width: 0 };
const BLANK_BODY: PieceStyle = { ...PIECE_STYLES.loose, strength: 0.75, width: 0 };

const lineOf = ({ sides, side }: LaidSide) => sides[side]!;
const laid = (piece: LaidSide, move: Move) => lineOf(piece).map((point) => apply(move, point));
const lengthOf = (piece: LaidSide) => {
  const [[x, y], [u, v]] = [lineOf(piece)[0]!, lineOf(piece).at(-1)!];
  return Math.hypot(u - x, v - y);
};
/** How many pieces the curve between two points is cut into, so that it looks round in the magnifier. */
const FINER = 4;

/** A round curve through all the points (Catmull-Rom). */
function rounded(line: readonly Point[]): readonly Point[] {
  const at = (i: number) => line[clamp(i, 0, line.length - 1)]!;
  return line.flatMap((from, i) => {
    if (i === line.length - 1) return [from];
    const [before, to, after] = [at(i - 1), at(i + 1), at(i + 2)];
    return Array.from({ length: FINER }, (_, k): Point => {
      const t = k / FINER;
      const on = (c: 0 | 1) =>
        from[c] + 0.5 * t * (to[c] - before[c] + t * (2 * before[c] - 5 * from[c] + 4 * to[c] - after[c] + t * (3 * (from[c] - to[c]) + after[c] - before[c])));
      return [on(0), on(1)];
    });
  });
}

const nearest = ([x, y]: Point, line: readonly Point[]) => Math.min(...line.map(([u, v]) => Math.hypot(u - x, v - y)));

export function prepareGap({ pieces, story, fits, measured }: SmallPuzzle): GapData {
  const withFine = (id: SideId) => {
    const measuredSide = story.fine[id]!;
    const fine = rounded(measuredSide);
    return { sides: pieces[id >> 2]!.sides.map((line, k) => (k === id % 4 ? fine : line)) as unknown as Sides, side: id % 4, measured: measuredSide };
  };
  const first = withFine(story.tab);
  const line = first.measured;
  const [[x, y], [endX, endY]] = [line[0]!, line.at(-1)!];
  const home = placed([(x + endX) / 2, (y + endY) / 2], [0, 0], -Math.atan2(endY - y, endX - x), 1);
  const blank = (id: SideId): LaidBlank => {
    const fit = fits.find((one) => one.tab === story.tab && one.blank === id);
    if (!fit) throw new Error(`There is no fit for the sides ${story.tab} and ${id}`);
    return { ...withFine(id), home: combine(home, fit.move), gap: fit.gap };
  };
  const tab = { ...first, home };
  const blanks = { partner: blank(story.partner), lookAlike: blank(story.lookAlike) };
  const other = laid(blanks.lookAlike, blanks.lookAlike.home);
  const off = tab.measured.map((point) => nearest(apply(home, point), other));
  // The corners are rounded, so they don't count.
  const inner = off.slice(6, -6);
  return { tab, blanks, worst: off.indexOf(Math.max(...inner), 6) / (off.length - 1), trim: Math.abs(measured.trim) };
}

/** The live number while the blank moves. It never falls below the solver's score, which counts a little more strictly. */
export function liveGap({ tab, blanks }: GapData, blank: BlankName, hand: Hand): number {
  const { home, gap } = blanks[blank];
  if (hand.x === 0 && hand.y === 0 && hand.turn === 0) return gap;
  return Math.max(gap, gapAt(tab.measured.map((point) => apply(tab.home, point)), blanks[blank].measured, toMove(hand, home)));
}

/** Everything between the two curves, where there is nothing or too much cardboard. */
function fillGap(ctx: Ctx, first: readonly Point[], second: readonly Point[], look: Look) {
  ctx.beginPath();
  [...first, ...second].forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = look.colour(GAP_COLOUR);
  ctx.fill('evenodd');
}

interface Pair {
  readonly blank: LaidSide;
  /** Where the blank lies, beside the level tab. */
  readonly move: Move;
  /** How clearly the blank shows, and how clearly the orange between the two. */
  readonly alpha?: number;
  readonly gapAlpha?: number;
  /** Of the tab's line and of the blank's. */
  readonly widths: readonly [number, number];
}

/** Both pieces with the gap between them. `view` brings the level tab onto the picture. */
function drawPair(ctx: Ctx, tab: LaidSide, { blank, move, alpha = 1, gapAlpha = 1, widths }: Pair, view: Move, look: Look) {
  const [tabMove, blankMove] = [combine(view, tab.home), combine(view, move)];
  drawPiece(ctx, tab.sides, tabMove, look, TAB_BODY);
  faded(ctx, alpha, () => {
    drawPiece(ctx, blank.sides, blankMove, look, BLANK_BODY);
    faded(ctx, gapAlpha, () => fillGap(ctx, laid(tab, tabMove), laid(blank, blankMove), look));
  });
  drawLine(ctx, lineOf(tab), tabMove, look, KIND_COLOURS.tab, widths[0]);
  faded(ctx, alpha, () => drawLine(ctx, lineOf(blank), blankMove, look, KIND_COLOURS.blank, widths[1]));
}

/** A point of the tab on the picture, `t` from 0 to 1 along it. */
function alongTab(tab: LaidSide, t: number): Point {
  const line = lineOf(tab);
  const at = clamp(t) * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(at));
  const [from, to] = [line[i]!, line[i + 1]!];
  return apply(tab.home, [mix(from[0], to[0], at - i), mix(from[1], to[1], at - i)]);
}

/** A round window that shows one spot of the picture `power` times bigger. `draw` gets the view for it. */
function drawLens(ctx: Ctx, spot: Point, look: Look, draw: (view: Move) => void, { x, y, radius, power }: { x: number; y: number; radius: number; power: number } = LENS) {
  const [spotX, spotY] = apply(VIEW, spot);
  const small = radius / power;
  const size = SCALE * power;
  const circle = (atX: number, atY: number, r: number) => {
    ctx.beginPath();
    ctx.arc(atX, atY, r, 0, 2 * Math.PI);
  };
  ctx.save();
  ctx.strokeStyle = look.colour('ink');
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  // Two straight lines that touch both circles.
  const back = Math.atan2(spotY - y, spotX - x);
  const lean = Math.acos(clamp((radius - small) / Math.hypot(spotX - x, spotY - y), -1, 1));
  for (const angle of [back + lean, back - lean]) {
    ctx.moveTo(spotX + small * Math.cos(angle), spotY + small * Math.sin(angle));
    ctx.lineTo(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
  }
  ctx.stroke();
  circle(spotX, spotY, small);
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  circle(x, y, radius);
  ctx.fillStyle = look.colour('paper');
  ctx.fill();
  ctx.clip();
  draw({ a: size, b: 0, x: x - spot[0] * size, y: y - spot[1] * size });
  ctx.restore();
  circle(x, y, radius);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

/** The magnifier over the seam, `along` from 0 to 1. */
function drawSeamLens(ctx: Ctx, { tab }: GapData, blank: LaidBlank, along: number, look: Look, alpha = 1) {
  drawLens(ctx, alongTab(tab, along), look, (view) => drawPair(ctx, tab, { blank, move: blank.home, alpha, widths: [2, 2] }, view, look));
}

/** One line of the panel: a name, its gap, and a bar as long as the gap. */
function drawGapBar(ctx: Ctx, data: GapData, name: BlankName, y: number, amount: number, look: Look) {
  const { gap } = data.blanks[name];
  const colour = name === 'partner' ? RIGHT_COLOUR : GAP_COLOUR;
  faded(ctx, amount * 4, () => {
    drawText(ctx, BLANK_NAMES[name], [PANEL.left, y], look, { align: 'left', bold: true });
    drawText(ctx, `${inPixels(gap)} px`, [PANEL.right, y - 1], look, { align: 'right', size: 28, bold: true, colour });
    drawLine(ctx, [[PANEL.left + 4, y + 22], [PANEL.left + 4 + gap * BAR_PER_PIXEL * amount, y + 22]], NO_MOVE, look, colour, 8);
  });
}

const drawPower = (ctx: Ctx, look: Look) => drawText(ctx, `magnified ${LENS.power} times`, [PANEL.left, 346], look, { align: 'left', colour: 'ink-soft' });

function drawNumber(ctx: Ctx, gap: number, look: Look) {
  drawText(ctx, 'gap', [240, 246], look, { colour: 'ink-soft' });
  drawText(ctx, `${inPixels(gap)} px`, [240, 284], look, { size: 42, bold: true, colour: GAP_COLOUR });
}

const rowView = (y: number): Move => ({ a: ROWS.scale, b: 0, x: ROWS.x, y });

/** 1. Three sides and their lengths. The closest length belongs to the wrong one. */
export function drawLengths(ctx: Ctx, data: GapData, progress: number, look: Look) {
  const rows = [
    { piece: data.tab, name: 'this tab', colour: KIND_COLOURS.tab },
    { piece: data.blanks.lookAlike, name: BLANK_NAMES.lookAlike, colour: KIND_COLOURS.blank },
    { piece: data.blanks.partner, name: BLANK_NAMES.partner, colour: KIND_COLOURS.blank },
  ];
  rows.forEach(({ piece, name, colour }, i) => {
    const y = ROWS.ys[i]!;
    const line = laid(piece, combine(rowView(y), piece.home));
    const [start, end] = [line[0]!, line.at(-1)!].sort((a, b) => a[0] - b[0]) as [Point, Point];
    drawLine(ctx, line, NO_MOVE, look, colour, 4);
    drawText(ctx, name, [12, y - 18], look, { align: 'left', bold: true, colour });
    const t = during(progress, 0.05 + i * 0.2, 0.28 + i * 0.2);
    if (t <= 0) return;
    const tip: Point = [mix(start[0], end[0], t), mix(start[1], end[1], t)];
    drawLine(ctx, [start, tip], NO_MOVE, look, 'ink', 2, [5, 6]);
    for (const [x, endY] of [start, tip]) drawLine(ctx, [[x, endY - 8], [x, endY + 8]], NO_MOVE, look, 'ink', 2.5);
    drawText(ctx, `${(lengthOf(piece) * t).toFixed(1)} px`, [ROWS.numbers, y], look, { align: 'left', bold: true });
  });
  const verdict = (y: number, isRight: boolean, words: string, start: number) =>
    faded(ctx, during(progress, start, start + 0.12), () => {
      drawVerdict(ctx, [ROWS.numbers + 12, y - 33], isRight, look, 11);
      drawText(ctx, words, [ROWS.numbers + 30, y - 32], look, { align: 'left', bold: true, colour: isRight ? RIGHT_COLOUR : GAP_COLOUR });
    });
  verdict(ROWS.ys[1], false, 'closest', 0.72);
  verdict(ROWS.ys[2], true, 'fits', 0.86);
}

/** How the blank comes in, drops onto the tab, slides a little too far and comes to rest. The path is ours. */
const PATH: readonly { readonly at: number; readonly hand: Hand }[] = [
  { at: 0.14, hand: { x: 74, y: -74, turn: 30 } },
  { at: 0.44, hand: { x: 34, y: -12, turn: 17 } },
  { at: 0.68, hand: { x: -9, y: -6, turn: -6 } },
  { at: 0.92, hand: HOME },
];

function handAt(progress: number): Hand {
  const next = PATH.findIndex(({ at }) => at > progress);
  if (next < 0) return HOME;
  if (next === 0) return PATH[0]!.hand;
  const [from, to] = [PATH[next - 1]!, PATH[next]!];
  const t = during(progress, from.at, to.at);
  const part = (key: keyof Hand) => mix(from.hand[key], to.hand[key], t);
  return { x: part('x'), y: part('y'), turn: part('turn') };
}

/** The two pieces, while the blank isn't where it belongs yet. Far from the tab there is no gap to speak of, so its orange comes later. */
function drawLoose(ctx: Ctx, data: GapData, name: BlankName, hand: Hand, look: Look, alpha = 1) {
  const blank = data.blanks[name];
  const gapAlpha = 1 - during(liveGap(data, name, hand), FULL_ORANGE, NO_ORANGE);
  // The tab's line is wider, so that it shows on both sides when the two lie on top of each other.
  drawPair(ctx, data.tab, { blank, move: toMove(hand, blank.home), alpha, gapAlpha, widths: [6, 2.8] }, VIEW, look);
}

/** 2. The real partner is laid over the tab, with the gap counted live. */
export function drawLaying(ctx: Ctx, data: GapData, progress: number, look: Look) {
  const zoom = during(progress, 0, 0.14);
  if (zoom < 1) {
    faded(ctx, 1 - 2 * zoom, () => drawLengths(ctx, data, 1, look));
    const view = combine(between(rowView(ROWS.ys[0]), VIEW, [0, 0], zoom), data.tab.home);
    faded(ctx, zoom, () => drawPiece(ctx, data.tab.sides, view, look, TAB_BODY));
    drawLine(ctx, lineOf(data.tab), view, look, KIND_COLOURS.tab, mix(4, 3, zoom));
    return;
  }
  const hand = handAt(progress);
  const arrived = during(progress, 0.14, 0.24);
  drawLoose(ctx, data, 'partner', hand, look, arrived);
  faded(ctx, arrived, () => drawNumber(ctx, liveGap(data, 'partner', hand), look));
}

/** The magnifier starts at the end of the tab that is further from the worst spot. */
const travelled = (worst: number, t: number) => mix(worst > 0.5 ? 0.05 : 0.95, worst, t);

/** 3. The magnifier follows the seam of the real partner. */
export function drawPartnerSeam(ctx: Ctx, data: GapData, progress: number, look: Look) {
  const shown = during(progress, 0, 0.12);
  drawLoose(ctx, data, 'partner', HOME, look);
  faded(ctx, 1 - 2 * shown, () => drawNumber(ctx, data.blanks.partner.gap, look));
  faded(ctx, shown, () => {
    drawSeamLens(ctx, data, data.blanks.partner, travelled(data.worst, during(progress, 0.15, 0.95)), look);
    drawPower(ctx, look);
  });
  drawGapBar(ctx, data, 'partner', PANEL.first, during(progress, 0.08, 0.4), look);
}

/** 4. The look-alike takes its place, and the same spots look worse. */
export function drawLookAlikeSeam(ctx: Ctx, data: GapData, progress: number, look: Look) {
  const { partner, lookAlike } = data.blanks;
  const leaving = during(progress, 0, 0.16);
  const coming = during(progress, 0.14, 0.36);
  const gone = 1 - during(leaving, 0.3, 1);
  const away = (t: number, x: number): Hand => ({ x: x * t, y: -46 * t, turn: (x / 5) * t });
  if (coming <= 0) drawLoose(ctx, data, 'partner', away(leaving, -60), look, gone);
  else drawLoose(ctx, data, 'lookAlike', away(1 - coming, 60), look, during(coming, 0, 0.5));
  const back = during(progress, 0.1, 0.34);
  const along = progress < 0.36 ? mix(data.worst, travelled(data.worst, 0), back) : travelled(data.worst, during(progress, 0.38, 0.92));
  if (coming <= 0) drawSeamLens(ctx, data, partner, along, look, gone);
  else drawSeamLens(ctx, data, lookAlike, along, look, during(coming, 0.5, 1));
  drawPower(ctx, look);
  drawGapBar(ctx, data, 'partner', PANEL.first, 1, look);
  drawGapBar(ctx, data, 'lookAlike', PANEL.second, during(progress, 0.36, 0.7), look);
}

/** Where the two handles are on the blank, from the point it turns around. */
const HANDLES = { slide: [-27, -80], turn: [27, -80] } as const satisfies Record<string, Point>;
export type HandleName = keyof typeof HANDLES;
const HANDLE_RADIUS = 18;
/** Half of 44 pixels on the smallest screen. */
const REACH = 40;

/** Where a handle is in the picture. When the blank goes further, its handles wait at the edge. */
export function handleAt(name: HandleName, hand: Hand): Point {
  const [x, y] = apply(combine(VIEW, toMove(hand, NO_MOVE)), HANDLES[name]);
  const edge = HANDLE_RADIUS + 4;
  return [clamp(x, edge, SPACE.width - edge), clamp(y, edge, SPACE.height - edge)];
}

/** What a finger at this point of the 480 by 360 space takes hold of. All of the picture slides the blank, except around the handle that turns it. */
export function handleUnder([x, y]: Point, hand: Hand): HandleName {
  const away = (name: HandleName) => Math.hypot(x - handleAt(name, hand)[0], y - handleAt(name, hand)[1]);
  return away('turn') < REACH && away('turn') < away('slide') ? 'turn' : 'slide';
}

/** A distance in the picture, in the pixels of a hand. Around the turning point, the handle that turns it lies this far up. */
export const inHand = (distance: number) => distance / SCALE;
export const degreesFor = (distance: number) => (distance / SCALE / -HANDLES.turn[1]) * (180 / Math.PI);

function drawHandle(ctx: Ctx, name: HandleName, hand: Hand, look: Look) {
  const [x, y] = handleAt(name, hand);
  const line = (points: readonly Point[]) => drawLine(ctx, points, { ...placed([0, 0], [x, y], (hand.turn * Math.PI) / 180, 1) }, look, 'touch', 2.6);
  drawDot(ctx, [x, y], HANDLE_RADIUS + 2, look, 'touch');
  drawDot(ctx, [x, y], HANDLE_RADIUS - 0.5, look, 'paper');
  if (name === 'slide') {
    line([[-10, 0], [10, 0]]);
    line([[-5, -5], [-10, 0], [-5, 5]]);
    line([[5, -5], [10, 0], [5, 5]]);
    return;
  }
  const arc = Array.from({ length: 13 }, (_, i): Point => [9 * Math.cos(Math.PI * (1.08 + (0.84 * i) / 12)), 5 + 11 * Math.sin(Math.PI * (1.08 + (0.84 * i) / 12))]);
  line(arc);
  line([[-10, -5], arc[0]!, [-3, 2]]);
  line([[10, -5], arc.at(-1)!, [3, 2]]);
}

/** The reader's own try. */
export function drawHeld(ctx: Ctx, data: GapData, { blank, hand, settled }: HeldBlank, look: Look) {
  drawLoose(ctx, data, blank, hand, look);
  faded(ctx, 1 - 2 * settled, () => drawNumber(ctx, liveGap(data, blank, hand), look));
  faded(ctx, settled * 2 - 1, () => {
    drawSeamLens(ctx, data, data.blanks[blank], data.worst, look);
    drawPower(ctx, look);
    drawGapBar(ctx, data, blank, PANEL.first, settled, look);
  });
  drawHandle(ctx, 'slide', hand, look);
  drawHandle(ctx, 'turn', hand, look);
}

/** The side, moved outwards by so many pixels. Pieces are walked clockwise. */
function grown(piece: LaidSide, pixels: number): LaidSide {
  const line = lineOf(piece);
  const wider = line.map(([x, y], i): Point => {
    const [before, after] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const [dx, dy] = [after[0] - before[0], after[1] - before[1]];
    const length = Math.hypot(dx, dy);
    return [x + (dy / length) * pixels, y - (dx / length) * pixels];
  });
  return { ...piece, sides: piece.sides.map((side, k) => (k === piece.side ? wider : side)) as unknown as Sides };
}

const TRIM_LENS = { x: 240, y: 262, radius: 92, power: 10 } as const;

/** Only for the video: as scanned, both outlines are a little too large and overlap. Then the trim is taken off both. */
export function drawTrim(ctx: Ctx, data: GapData, progress: number, look: Look) {
  const left = data.trim * (1 - during(progress, 0.45, 0.8));
  const [tab, partner] = [grown(data.tab, left), grown(data.blanks.partner, left)];
  const spot = alongTab(data.tab, 0.5);
  const pair = { blank: partner, move: partner.home };
  drawPair(ctx, tab, { ...pair, widths: [3, 3] }, VIEW, look);
  faded(ctx, during(progress, 0.02, 0.15), () => {
    drawLens(ctx, spot, look, (view) => drawPair(ctx, tab, { ...pair, widths: [2, 2] }, view, look), TRIM_LENS);
    const words = { size: 22, bold: true } as const;
    faded(ctx, 1 - during(progress, 0.45, 0.55), () => drawText(ctx, 'overlap', [72, 262], look, { ...words, colour: GAP_COLOUR }));
    faded(ctx, during(progress, 0.7, 0.85), () => drawText(ctx, `−${data.trim} px each`, [406, 262], look, words));
  });
}
