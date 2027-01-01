/** From the scan of one piece to its four sides. Each function draws one stage in the 480 by 360 space. */
import { setsToTry } from './four-sides-steps';
import { apply, clamp, during, mix, placed } from './moves';
import { drawDot, drawLine, drawText, faded, KIND_COLOURS, middleOf, RIGHT_COLOUR, SPACE, type Sides } from './piece-drawing';
import type { Look, Move, Piece, Point, ScannedPiece, SideKind } from './types';

type Ctx = CanvasRenderingContext2D;

/** One piece with its four sides, which are in the same pixels as the scan. */
export interface CutPiece { readonly sides: Sides; readonly kinds: Piece['kinds'] }

export interface ScanData extends CutPiece {
  readonly scanned: ScannedPiece;
  readonly photo: CanvasImageSource;
  /** Made by `paintMask`. */
  readonly mask: CanvasImageSource;
}

/** The largest room for the piece, and how much bigger than in the scan it may get. */
const ROOM = { width: 420, height: 304 } as const;
const LARGEST_SCALE = 1.3;
/** The amber piece, once the scan is gone. */
const BODY = 0.2;
/** How far the sides move apart, and the room around them for their names. */
const APART = 22;
const NAME_AWAY = 20;
const NAME_SIZE = 23;
/** Half the width of a name, roughly. */
const NAME_WIDTH = 30;
const MARGIN = 6;

const CENTRE: Point = [SPACE.width / 2, SPACE.height / 2];

interface Box { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

function boxOf(points: readonly Point[]): Box {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
const middleOfBox = ({ left, right, top, bottom }: Box): Point => [(left + right) / 2, (top + bottom) / 2];

const views = new WeakMap<ScannedPiece, Move>();

/** Brings the pixels of the scan into the picture, with the piece in the middle. */
export function scanView(scanned: ScannedPiece): Move {
  const known = views.get(scanned);
  if (known) return known;
  const box = boxOf(scanned.outline);
  const scale = Math.min(LARGEST_SCALE, ROOM.width / (box.right - box.left), ROOM.height / (box.bottom - box.top));
  const view = placed(middleOfBox(box), CENTRE, 0, scale);
  views.set(scanned, view);
  return view;
}

/** Keeps the dots of the scan that are brighter than its cut-off, and paints them all in one colour. `ctx` belongs to an empty canvas with the shape of the scan. */
export function paintMask(ctx: Ctx, photo: CanvasImageSource, { cutoff }: ScannedPiece, look: Look) {
  const { width, height } = ctx.canvas;
  ctx.drawImage(photo, 0, 0, width, height);
  const dots = ctx.getImageData(0, 0, width, height);
  const { data } = dots;
  for (let i = 0; i < data.length; i += 4) data[i + 3] = Math.max(data[i]!, data[i + 1]!, data[i + 2]!) > cutoff ? 255 : 0;
  ctx.putImageData(dots, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = look.colour('ink');
  ctx.fillRect(0, 0, width, height);
}

/** Draws only the part of the picture between `left` and `right`. */
function inStrip(ctx: Ctx, left: number, right: number, draw: () => void) {
  if (right <= left) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, right - left, SPACE.height);
  ctx.clip();
  draw();
  ctx.restore();
}

function drawImage(ctx: Ctx, image: CanvasImageSource, { scanned }: ScanData) {
  const { a, x, y } = scanView(scanned);
  ctx.drawImage(image, x, y, scanned.width * a, scanned.height * a);
}

/** The left and right end of the scan in the picture. */
function endsOf({ scanned }: ScanData): readonly [number, number] {
  const { a, x } = scanView(scanned);
  return [Math.max(0, x), Math.min(SPACE.width, x + scanned.width * a)];
}

function drawBar(ctx: Ctx, data: ScanData, x: number, width: number, look: Look) {
  const { a, y } = scanView(data.scanned);
  const [top, bottom] = [Math.max(4, y), Math.min(SPACE.height - 4, y + data.scanned.height * a)];
  drawLine(ctx, [[x, top], [x, bottom]], { a: 1, b: 0, x: 0, y: 0 }, look, 'ink', width);
}

/** 1. The lamp of the scanner goes over the piece. */
export function drawScan(ctx: Ctx, data: ScanData, progress: number, look: Look) {
  const [left, right] = endsOf(data);
  const lamp = mix(left, right, during(progress, 0.12, 0.85));
  inStrip(ctx, lamp, right, () => faded(ctx, 0.3, () => drawImage(ctx, data.photo, data)));
  inStrip(ctx, left, lamp, () => drawImage(ctx, data.photo, data));
  faded(ctx, during(progress, 0, 0.1) * (1 - during(progress, 0.85, 0.95)), () => drawBar(ctx, data, lamp, 6, look));
}

/** 2. Every dot becomes piece or background. */
export function drawMask(ctx: Ctx, data: ScanData, progress: number, look: Look) {
  const [left, right] = endsOf(data);
  const edge = mix(left, right, during(progress, 0.05, 0.92));
  inStrip(ctx, edge, right, () => drawImage(ctx, data.photo, data));
  inStrip(ctx, left, edge, () => drawImage(ctx, data.mask, data));
  faded(ctx, during(progress, 0, 0.05) * (1 - during(progress, 0.92, 1)), () => drawBar(ctx, data, edge, 2, look));
}

function trace(ctx: Ctx, points: readonly Point[], move: Move) {
  ctx.beginPath();
  points.forEach((point, i) => {
    const [x, y] = apply(move, point);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
}

/** The piece from its outline alone. */
function drawBody(ctx: Ctx, { outline }: ScannedPiece, move: Move, look: Look, edge = 1) {
  trace(ctx, outline, move);
  ctx.closePath();
  ctx.fillStyle = look.colour('touch');
  faded(ctx, BODY, () => ctx.fill());
  faded(ctx, edge, () => drawLine(ctx, [...outline, outline[0]!], move, look, 'touch', 3));
}

/** 3. A dot walks round the edge, and leaves the outline behind. */
export function drawOutline(ctx: Ctx, data: ScanData, progress: number, look: Look) {
  const { scanned } = data;
  const { outline } = scanned;
  const view = scanView(scanned);
  const done = during(progress, 0.86, 1);
  faded(ctx, (1 - 0.7 * during(progress, 0, 0.12)) * (1 - done), () => drawImage(ctx, data.mask, data));
  faded(ctx, done, () => drawBody(ctx, scanned, view, look, 0));
  // At an even speed, because this is a walk.
  const walked = clamp((progress - 0.08) / 0.78) * outline.length;
  const whole = Math.floor(walked);
  const at = (i: number) => outline[i % outline.length]!;
  const [from, to] = [at(whole), at(whole + 1)];
  const here: Point = [mix(from[0], to[0], walked - whole), mix(from[1], to[1], walked - whole)];
  drawLine(ctx, [...outline.slice(0, whole + 1), here], view, look, 'touch', 3);
  faded(ctx, 1 - done, () => {
    drawDot(ctx, apply(view, here), 10, look, 'paper');
    drawDot(ctx, apply(view, here), 7, look, 'ink');
  });
}

function drawBend(ctx: Ctx, at: Point, radius: number, look: Look, colour = 'ink') {
  if (radius <= 0) return;
  drawDot(ctx, at, radius + 2.5, look, 'paper');
  drawDot(ctx, at, radius, look, colour);
}

/** When the dot number `i` lights up. */
const litAt = (i: number, count: number, progress: number) => during(progress, (0.84 * i) / count, (0.84 * i) / count + 0.1);

/** 4. The sharp bends light up one after another, and are counted. */
export function drawBends(ctx: Ctx, { scanned }: ScanData, progress: number, look: Look) {
  const { bends, outline } = scanned;
  const view = scanView(scanned);
  drawBody(ctx, scanned, view, look);
  let lit = 0;
  bends.forEach((bend, i) => {
    const t = litAt(i, bends.length, progress);
    if (t > 0) lit++;
    // Each dot comes in too large, so that the eye finds it.
    drawBend(ctx, apply(view, bend), 7.5 * (t + 0.9 * Math.sin(Math.PI * t)), look);
  });
  if (lit > 0) drawCount(ctx, lit, apply(view, middleOf(outline)), look);
}

function drawCount(ctx: Ctx, count: number, [x, y]: Point, look: Look) {
  drawText(ctx, String(count), [x, y - 10], look, { size: 52, bold: true });
  drawText(ctx, count === 1 ? 'sharp bend' : 'sharp bends', [x, y + 26], look);
}

const FIRST_SET = 0.14;
const LAST_SET = 0.66;

/** 5. A few wrong sets of four, and then the right one. */
export function drawCorners(ctx: Ctx, { scanned }: ScanData, progress: number, look: Look) {
  const { bends, corners, outline } = scanned;
  const view = scanView(scanned);
  const isCorner = bends.map((bend) => corners.some((corner) => Math.hypot(bend[0] - corner[0], bend[1] - corner[1]) < 3));
  const sets = setsToTry(bends.length, isCorner.flatMap((is, i) => (is ? [i] : [])));
  const found = during(progress, LAST_SET + 0.04, LAST_SET + 0.2);
  drawBody(ctx, scanned, view, look);
  faded(ctx, 1 - during(progress, 0, 0.12), () => drawCount(ctx, bends.length, apply(view, middleOf(outline)), look));

  const turn = ((progress - FIRST_SET) / (LAST_SET - FIRST_SET)) * sets.length;
  const trying = sets[Math.floor(turn)];
  if (trying) {
    const line = trying.map((i) => apply(view, bends[i]!));
    drawLine(ctx, [...line, line[0]!], { a: 1, b: 0, x: 0, y: 0 }, look, 'ink', 3, [2, 8]);
  }
  drawLine(ctx, partOf([...corners, corners[0]], found), view, look, RIGHT_COLOUR, 3.5, [2, 9]);
  bends.forEach((bend, i) => {
    const at = apply(view, bend);
    const isTried = trying?.includes(i);
    if (!isCorner[i]) return faded(ctx, 1 - found, () => drawBend(ctx, at, isTried ? 9.5 : 6, look));
    drawBend(ctx, at, mix(isTried ? 9.5 : 6, 10.5, found), look);
    faded(ctx, found, () => drawBend(ctx, at, 10.5, look, RIGHT_COLOUR));
  });
}

/** The first part of a line, by length. */
function partOf(line: readonly Point[], amount: number): readonly Point[] {
  const lengths = line.slice(1).map(([x, y], i) => Math.hypot(x - line[i]![0], y - line[i]![1]));
  let left = amount * lengths.reduce((sum, length) => sum + length, 0);
  const part: Point[] = [line[0]!];
  for (const [i, length] of lengths.entries()) {
    const t = clamp(left / length);
    if (t <= 0) break;
    part.push([mix(line[i]![0], line[i + 1]![0], t), mix(line[i]![1], line[i + 1]![1], t)]);
    left -= length;
  }
  return part;
}

/** Straight away from the piece, with length 1. Pieces are walked clockwise. */
function outOf(side: readonly Point[]): Point {
  const [start, end] = [side[0]!, side.at(-1)!];
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  return [(end[1] - start[1]) / length, -(end[0] - start[0]) / length];
}

/** Where a side is named, in the pixels of the scan: beyond the end of a tab, and in the opening of a blank. */
function nameAt(side: readonly Point[], kind: SideKind): Point {
  const [start, end] = [side[0]!, side.at(-1)!];
  const middle: Point = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
  if (kind !== 'tab') return middle;
  const [x, y] = outOf(side);
  return side.reduce((a, b) => (b[0] * x + b[1] * y > a[0] * x + a[1] * y ? b : a));
}

interface CutLayout { readonly view: Move; readonly outs: readonly Point[]; readonly names: readonly Point[] }
const layouts = new WeakMap<Sides, CutLayout>();

/** As large as the sides can be when they are apart and have their names beside them. */
function cutLayout({ sides, kinds }: CutPiece): CutLayout {
  const known = layouts.get(sides);
  if (known) return known;
  const outs = sides.map(outOf);
  const names = sides.map((side, k) => nameAt(side, kinds[k]!));
  const layoutFor = (scale: number, middle: Point) => {
    const view = placed(middle, CENTRE, 0, scale);
    const points = sides.flatMap((side, k) => {
      const [x, y] = outs[k]!;
      const moved = side.map((point) => apply(view, point)).map(([u, v]): Point => [u + APART * x, v + APART * y]);
      const [nameX, nameY] = namePlace({ view, outs, names }, k, 1);
      return [...moved, [nameX - NAME_WIDTH, nameY - NAME_SIZE / 2], [nameX + NAME_WIDTH, nameY + NAME_SIZE / 2]] as Point[];
    });
    return { view, box: boxOf(points) };
  };
  // The names keep their size, so the room that is left for the sides is found by trying.
  for (let scale = LARGEST_SCALE; ; scale -= 0.02) {
    const first = layoutFor(scale, [0, 0]);
    const { width, height } = SPACE;
    const { left, right, top, bottom } = first.box;
    const isSmall = right - left <= width - 2 * MARGIN && bottom - top <= height - 2 * MARGIN;
    if (!isSmall && scale > 0.5) continue;
    const [x, y] = middleOfBox(first.box);
    const layout = { view: { ...first.view, x: first.view.x + CENTRE[0] - x, y: first.view.y + CENTRE[1] - y }, outs, names };
    layouts.set(sides, layout);
    return layout;
  }
}

function namePlace({ view, outs, names }: CutLayout, k: number, apart: number): Point {
  const [[x, y], [outX, outY]] = [apply(view, names[k]!), outs[k]!];
  // Words are wider than high, so they need more room to the left and right.
  const away = APART * apart + NAME_AWAY + 18 * Math.abs(outX);
  return [x + outX * away, y + outY * away];
}

/** The four sides in their colours, `apart` from 0 to 1, without the names. For any piece, also without a scan. */
export function drawCutSides(ctx: Ctx, { sides, kinds }: CutPiece, view: Move, apart: number, look: Look, width = 5) {
  sides.forEach((side, k) => {
    const [x, y] = outOf(side);
    const move = { ...view, x: view.x + APART * apart * x, y: view.y + APART * apart * y };
    drawLine(ctx, side, move, look, KIND_COLOURS[kinds[k]!], width);
  });
}

/** 6. The outline is cut at the corners. */
export function drawSides(ctx: Ctx, data: ScanData, progress: number, look: Look) {
  const { scanned, kinds } = data;
  const layout = cutLayout(data);
  const from = scanView(scanned);
  const t = during(progress, 0.22, 0.72);
  const view: Move = { a: mix(from.a, layout.view.a, t), b: 0, x: mix(from.x, layout.view.x, t), y: mix(from.y, layout.view.y, t) };
  const cut = during(progress, 0, 0.2);
  drawBody(ctx, scanned, view, look, 1 - cut);
  faded(ctx, 1 - cut, () => drawLine(ctx, [...scanned.corners, scanned.corners[0]], view, look, RIGHT_COLOUR, 3.5, [2, 9]));
  faded(ctx, cut, () => drawCutSides(ctx, data, view, t, look));
  faded(ctx, 1 - t, () => scanned.corners.forEach((corner) => drawBend(ctx, apply(view, corner), 10.5 * (1 - 0.6 * t), look, RIGHT_COLOUR)));
  kinds.forEach((kind, k) => {
    faded(ctx, during(progress, 0.68 + 0.05 * k, 0.8 + 0.05 * k), () => drawText(ctx, kind, namePlace(layout, k, 1), look, { size: NAME_SIZE, bold: true, colour: KIND_COLOURS[kind] }));
  });
}
