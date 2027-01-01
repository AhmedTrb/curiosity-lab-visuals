import { apply, combine, sizeOf, undo } from './moves';
import type { Look, Move, Piece, Point, Puzzle, SideKind } from './types';

/** Every drawing is made in this space. `inSpace` brings it onto a canvas of any size. */
export const SPACE = { width: 480, height: 360 } as const;
/** Small enough for a caption, and still 12 pixels high on a phone that is 320 pixels wide. */
export const SMALLEST_TEXT = 21;

export type Sides = Piece['sides'];

/** Names from global.css. `strength` is how much of the fill covers the dark background. */
export interface PieceStyle {
  readonly fill: string;
  readonly strength: number;
  readonly edge: string;
  readonly width: number;
}

/** What a piece looks like, by what it is in the story. */
export const PIECE_STYLES = {
  loose: { fill: 'land', strength: 1, edge: 'ink-soft', width: 1.3 },
  /** The piece to follow, and anything to touch. */
  followed: { fill: 'touch', strength: 0.7, edge: 'touch', width: 2 },
  /** Confirmed by a loop. */
  looped: { fill: 'ellipsoid', strength: 0.42, edge: 'ellipsoid', width: 1.3 },
} as const satisfies Record<string, PieceStyle>;

export const KIND_COLOURS: Readonly<Record<SideKind, string>> = { tab: 'sphere', blank: 'north-south', flat: 'ink' };
/** A gap, and anything that is wrong. */
export const GAP_COLOUR = 'flat';
/** Anything that is right. */
export const RIGHT_COLOUR = 'ellipsoid';

const rings = new WeakMap<Sides, readonly Point[]>();
const middles = new WeakMap<readonly Point[], Point>();
const paths = new WeakMap<Sides, Path2D>();

/** The whole outline of a piece, without the double points at its corners. */
export function ringOf(sides: Sides): readonly Point[] {
  const known = rings.get(sides);
  if (known) return known;
  const ring = sides.flatMap((side) => side.slice(0, -1));
  rings.set(sides, ring);
  return ring;
}

/** The average of the points. A piece turns around it. */
export function middleOf(points: readonly Point[]): Point {
  const known = middles.get(points);
  if (known) return known;
  const sum = points.reduce(([x, y], point) => [x + point[0], y + point[1]] as const, [0, 0] as const);
  const middle: Point = [sum[0] / points.length, sum[1] / points.length];
  middles.set(points, middle);
  return middle;
}

/** The smallest box around all pieces of the finished puzzle, after it has been moved by `move`. */
export function boundsOf({ pieces }: Puzzle, move: Move): { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } {
  const points = pieces.flatMap(({ sides, place }) => ringOf(sides).map((point) => apply(combine(move, place), point)));
  return points.reduce(
    (box, [x, y]) => ({ left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) }),
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
  );
}

function pathOf(sides: Sides): Path2D {
  const known = paths.get(sides);
  if (known) return known;
  const path = new Path2D();
  ringOf(sides).forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
  path.closePath();
  paths.set(sides, path);
  return path;
}

const moveCanvas = (ctx: CanvasRenderingContext2D, { a, b, x, y }: Move) => ctx.transform(a, b, -b, a, x, y);

/** Draws in the 480 by 360 space, as large as fits in the middle of the canvas. */
export function inSpace(ctx: CanvasRenderingContext2D, width: number, height: number, draw: () => void) {
  const scale = Math.min(width / SPACE.width, height / SPACE.height);
  ctx.save();
  ctx.translate((width - SPACE.width * scale) / 2, (height - SPACE.height * scale) / 2);
  ctx.scale(scale, scale);
  draw();
  ctx.restore();
}

/** Everything in `draw` gets fainter. 1 changes nothing, and 0 draws nothing. */
export function faded(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void) {
  if (alpha <= 0) return;
  const before = ctx.globalAlpha;
  ctx.globalAlpha = before * Math.min(1, alpha);
  draw();
  ctx.globalAlpha = before;
}

/** One piece of plain cardboard. Edges keep their width, however small the piece gets. */
export function drawPiece(ctx: CanvasRenderingContext2D, sides: Sides, move: Move, look: Look, style: PieceStyle = PIECE_STYLES.loose) {
  const path = pathOf(sides);
  ctx.save();
  moveCanvas(ctx, move);
  if (style.strength < 1) {
    ctx.fillStyle = look.colour('paper');
    ctx.fill(path);
  }
  ctx.fillStyle = look.colour(style.fill);
  faded(ctx, style.strength, () => ctx.fill(path));
  if (style.width > 0) {
    ctx.strokeStyle = look.colour(style.edge);
    ctx.lineWidth = style.width / sizeOf(move);
    ctx.lineJoin = 'round';
    ctx.stroke(path);
  }
  ctx.restore();
}

/** One piece as it was scanned, cut out of the picture of the finished puzzle. */
export function drawScannedPiece(ctx: CanvasRenderingContext2D, piece: Piece, move: Move, picture: Puzzle['picture'], image: CanvasImageSource) {
  ctx.save();
  moveCanvas(ctx, move);
  ctx.clip(pathOf(piece.sides));
  moveCanvas(ctx, combine(undo(piece.place), picture.place));
  ctx.drawImage(image, 0, 0, picture.width, picture.height);
  ctx.restore();
}

/** An open line, such as one side of a piece. `colour` is a name from global.css. */
export function drawLine(ctx: CanvasRenderingContext2D, points: readonly Point[], move: Move, look: Look, colour: string, width = 4, dashes: readonly number[] = []) {
  ctx.save();
  ctx.beginPath();
  points.forEach((point, i) => {
    const [x, y] = apply(move, point);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = look.colour(colour);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([...dashes]);
  ctx.stroke();
  ctx.restore();
}

export function drawDot(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, look: Look, colour: string) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = look.colour(colour);
  ctx.fill();
}

export interface TextStyle {
  readonly size?: number;
  readonly bold?: boolean;
  /** A name from global.css. */
  readonly colour?: string;
  readonly align?: CanvasTextAlign;
}

/** Words with a thin dark edge, so that they can be read on top of a piece. `y` is the middle of the letters. */
export function drawText(ctx: CanvasRenderingContext2D, words: string, [x, y]: Point, look: Look, { size = SMALLEST_TEXT, bold = false, colour = 'ink', align = 'center' }: TextStyle = {}) {
  ctx.save();
  ctx.font = `${bold ? 700 : 400} ${size}px ${look.font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size / 5;
  ctx.strokeStyle = look.colour('paper');
  ctx.strokeText(words, x, y);
  ctx.fillStyle = look.colour(colour);
  ctx.fillText(words, x, y);
  ctx.restore();
}

/** A tick for right or a cross for wrong, so that nobody has to tell the two colours apart. */
export function drawVerdict(ctx: CanvasRenderingContext2D, [x, y]: Point, isRight: boolean, look: Look, radius = 15) {
  const r = radius / 15;
  const line = (points: readonly Point[]) => drawLine(ctx, points, { a: r, b: 0, x, y }, look, 'paper', 3.5 * r);
  drawDot(ctx, [x, y], radius, look, isRight ? RIGHT_COLOUR : GAP_COLOUR);
  if (isRight) return line([[-6, 0], [-1, 6], [7, -6]]);
  line([[-5, -5], [5, 5]]);
  line([[5, -5], [-5, 5]]);
}
