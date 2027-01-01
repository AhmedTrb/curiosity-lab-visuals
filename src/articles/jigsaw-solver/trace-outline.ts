import type { Frame } from '../../lib/canvas-figure';
import { StepScene } from '../../lib/step-scene';
import { crossing, levelLine } from './contour';
import { FACTS } from './facts';
import { apply, combine, during, mix, placed } from './moves';
import { drawDot, drawLine, drawText, faded } from './piece-drawing';
import { loadPicture, loadPuzzle, puzzleProblem } from './puzzle-data';
import { listenToSlider } from './steady-slider';
import { besideLines, dive, drawBar, drawCased, drawPoint, drawSquares, SPACE, SQUARE } from './trace-outline-drawing';
import { aboutCutoff, driftOf, pairIn, STEPS, staircase } from './trace-outline-steps';
import type { Look, Move, PieceTheory, Point, ScannedPiece } from './types';

/** Where the middle of the whole piece lies, and where the middle of the patch lies. */
const PIECE_AT: Point = [240, 182];
const PIECE_SIZE = 0.75;
const PATCH_AT: Point = [240, 181];
/** The close-up of two neighbours. */
const PAIR_AT: Point = [190, 181];
const PAIR_SQUARE = 120;
/** The part of the drawing that the squares may fill. The brightness scale lies below it. */
const WINDOW = { left: 15, top: 6, width: 450, height: 350 } as const;
const BRIGHTEST = 255;

/** What is calculated once. */
interface Ready {
  readonly theory: PieceTheory;
  readonly photo: HTMLImageElement;
  /** The size of the photo in the pixels of its own outline. The file has more of them. */
  readonly photoSize: Point;
  /** From those pixels to those of the outline. */
  readonly photoMove: Move;
  readonly middle: Point;
  /** In columns and rows of the patch. */
  readonly line: readonly Point[];
  readonly stairs: readonly (readonly [Point, Point])[];
  readonly pair: Point;
}

const rightOf = (points: readonly Point[]) => Math.max(...points.map(([x]) => x));
const middleOfBox = (points: readonly Point[]): Point => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

/** How the outline is found: from the brightness of single dots to a line that runs between them. */
export class TraceOutline extends StepScene {
  protected readonly steps = STEPS;
  #ready: Ready | undefined;
  #look: Look = { colour: (name) => this.colour(name), font: 'sans-serif' };

  /** What the reader has chosen, and how close the camera is. Nothing is chosen until the slider moves. */
  #chosen: { readonly cutoff: number; readonly lines: readonly (readonly Point[])[] } | undefined;
  #close = 0;

  protected override get isMoving() {
    return this.#chosen !== undefined && this.#close < 1;
  }

  protected override setup() {
    super.setup();
    this.#look = { colour: (name) => this.colour(name), font: getComputedStyle(this.canvas).fontFamily };
    listenToSlider(this.find('input'), this.signal, (cutoff) => this.#choose(cutoff));
  }

  protected override async load() {
    const { theory, scanned, story } = await loadPuzzle('small');
    const scan = scanned.find(({ piece }) => piece === story.tab >> 2) as ScannedPiece;
    const size = rightOf(theory.outline) / rightOf(scan.outline);
    this.#ready = {
      theory,
      photo: await loadPicture(scan.photo),
      photoSize: [scan.width, scan.height],
      photoMove: { a: size, b: 0, x: 0, y: 0 },
      middle: middleOfBox(theory.outline),
      line: levelLine(theory.patch.rows, theory.cutoff)[0]!,
      stairs: staircase(theory.patch.rows, theory.cutoff),
      pair: pairIn(theory.patch.rows, FACTS.brighter, FACTS.darker),
    };
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  protected override onStep() {
    this.#chosen = undefined;
    this.#close = 0;
  }

  protected drawStep({ ctx, width, dt }: Frame, step: number, progress: number) {
    const ready = this.#ready;
    if (!ready) return;
    ctx.save();
    ctx.scale(width / SPACE.width, width / SPACE.width);
    if (this.#chosen) this.#drawChoice(ctx, ready, dt);
    else [this.#zoomIn, this.#takeSides, this.#climbStairs, this.#lookBetween, this.#join, this.#goRound][step]!.call(this, ctx, ready, progress);
    ctx.restore();
  }

  // ---- the six steps

  #zoomIn(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const amount = during(progress, 0.16, 0.9);
    const camera = this.#camera(ready, amount);
    this.#drawPhoto(ctx, ready, camera, 1 - during(amount, 0.85, 1));
    faded(ctx, during(amount, 0.62, 0.9), () => this.#squares(ctx, ready, this.#onPatch(ready, camera), () => 0));
    faded(ctx, during(progress, 0.02, 0.1) * (1 - during(amount, 0.5, 0.75)), () => this.#frame(ctx, ready, camera));
  }

  #takeSides(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const cutoff = mix(BRIGHTEST, ready.theory.cutoff, during(progress, 0.1, 0.8));
    const dark = during(progress, 0.8, 0.95);
    this.#squares(ctx, ready, this.#patchMove(ready), (value) => (value > ready.theory.cutoff ? during(value - cutoff, 0, 4) : dark));
    faded(ctx, during(progress, 0, 0.1), () => drawBar(ctx, cutoff, `cut-off ${Math.round(cutoff)}`, this.#look));
  }

  #climbStairs(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const move = this.#patchMove(ready);
    this.#squares(ctx, ready, move, () => 1 - during(progress, 0.62, 0.9));
    this.#bar(ctx, ready);
    this.#stairs(ctx, ready, move, during(progress, 0.05, 0.5));
  }

  #lookBetween(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const { pair, theory } = ready;
    const near = during(progress, 0.02, 0.25);
    const move = this.#pairMove(ready, near);
    const isPair = (x: number, y: number) => x === pair[0] && (y === pair[1] || y === pair[1] + 1);
    this.#inWindow(ctx, () => {
      this.#squares(ctx, ready, move, () => 0, {
        alpha: (x, y) => (isPair(x, y) ? 1 : 1 - 0.72 * near),
        shift: (x, y) => [isPair(x, y) ? -0.26 * near : 0, 0],
      });
      faded(ctx, 1 - near, () => this.#stairs(ctx, ready, move, 1));
    });
    this.#bar(ctx, ready);

    const [top, bottom] = [apply(move, pair), apply(move, [pair[0], pair[1] + 1])];
    faded(ctx, during(progress, 0.27, 0.36), () => {
      drawCased(ctx, [[top, bottom]], this.#look, 'ink', 3);
      for (const end of [top, bottom]) drawDot(ctx, end, 6, this.#look, 'ink');
    });
    const full = crossing(FACTS.brighter, FACTS.darker, theory.cutoff);
    const way = full * during(progress, 0.4, 0.8);
    const at: Point = [top[0], mix(top[1], bottom[1], way)];
    faded(ctx, during(progress, 0.34, 0.4), () => {
      drawPoint(ctx, at, this.#look, 9);
      const brightness = Math.round(mix(FACTS.brighter, FACTS.darker, way));
      drawText(ctx, String(brightness), [at[0] + 20, at[1]], this.#look, { size: 34, bold: true, colour: 'sphere', align: 'left' });
    });
    faded(ctx, during(progress, 0.84, 0.94), () => {
      drawText(ctx, `${full.toFixed(2)} of the way down`, [at[0] + 20, at[1] + 32], this.#look, { align: 'left', bold: true });
    });
  }

  #join(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const { line, pair } = ready;
    const { rows } = ready.theory.patch;
    const near = 1 - during(progress, 0, 0.14);
    const move = this.#pairMove(ready, near);
    const isPair = (x: number, y: number) => x === pair[0] && (y === pair[1] || y === pair[1] + 1);
    const row = mix(-0.5, rows.length - 0.5, during(progress, 0.16, 0.42));
    const beside = besideLines(rows, ready.theory.cutoff, [line], during(progress, 0.15, 0.3));
    const column = mix(-0.5, rows[0]!.length - 0.5, during(progress, 0.42, 0.66));

    this.#inWindow(ctx, () => {
      this.#squares(ctx, ready, move, () => 0, {
        alpha: (x, y) => (isPair(x, y) ? 1 : 1 - 0.72 * near),
        shift: (x, y) => (isPair(x, y) && near > 0 ? [-0.26 * near, 0] : beside(x, y)),
      });
      const sweep = (from: Point, to: Point) => faded(ctx, 0.85, () => drawCased(ctx, [[apply(move, from), apply(move, to)]], this.#look, 'ink', 2));
      if (progress > 0.16 && progress < 0.42) sweep([-0.5, row], [rows[0]!.length - 0.5, row]);
      if (progress >= 0.42 && progress < 0.66) sweep([column, -0.5], [column, rows.length - 0.5]);

      this.#line(ctx, line, move, during(progress, 0.68, 0.96));
      for (const [x, y] of line) {
        const isInRow = Number.isInteger(y);
        const isFirst = x === pair[0] && Math.floor(y) === pair[1];
        if (isFirst || (isInRow ? y <= row : x <= column)) drawPoint(ctx, apply(move, [x, y]), this.#look, mix(5.5, 9, isFirst ? near : 0));
      }
    });
    this.#bar(ctx, ready);
  }

  #goRound(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const { cutoff, patch: { rows } } = ready.theory;
    const even = during(progress, 0.03, 0.2);
    const back = during(progress, 0.28, 0.86);
    const camera = this.#camera(ready, 1 - back);
    const move = this.#onPatch(ready, camera);
    this.#drawPhoto(ctx, ready, camera, 0.38 * during(back, 0.05, 0.4));
    faded(ctx, 1 - during(back, 0.05, 0.35), () => this.#squares(ctx, ready, move, () => 0, { shift: besideLines(rows, cutoff, [ready.line], 1) }));
    faded(ctx, 1 - during(progress, 0, 0.08), () => this.#bar(ctx, ready));

    faded(ctx, 1 - even, () => {
      this.#line(ctx, ready.line, move, 1);
      for (const point of ready.line) drawPoint(ctx, apply(move, point), this.#look);
    });
    faded(ctx, even, () => this.#evenPoints(ctx, ready, camera));
    faded(ctx, during(progress, 0.88, 0.98), () => {
      drawText(ctx, `${ready.theory.outline.length.toLocaleString('en')} points`, [SPACE.width / 2, 372], this.#look, { size: 26, bold: true, colour: 'sphere' });
    });
  }

  // ---- choosing another cut-off

  #choose(cutoff: number) {
    const ready = this.#ready;
    if (!ready) return;
    const { rows } = ready.theory.patch;
    // Before the rest, because the reader may have gone back, and a new step ends the choosing.
    this.showEnd();
    // The slider has whole numbers only, and the solver's own cut-off lies between two of them.
    const exact = cutoff === FACTS.cutoff ? ready.theory.cutoff : cutoff;
    this.#chosen = { cutoff: exact, lines: levelLine(rows, exact) };
    this.setText('cutoff', String(cutoff));
    this.say(aboutCutoff(cutoff, driftOf(rows, ready.theory.cutoff, exact)));
    this.wake();
  }

  #drawChoice(ctx: CanvasRenderingContext2D, ready: Ready, dt: number) {
    const { cutoff, lines } = this.#chosen!;
    const { rows } = ready.theory.patch;
    this.#close = this.prefersStill ? 1 : Math.min(1, this.#close + dt / 1.1);
    const amount = during(this.#close, 0, 1);
    const camera = this.#camera(ready, amount);
    const move = this.#onPatch(ready, camera);
    this.#drawPhoto(ctx, ready, camera, 0.38 * (1 - during(amount, 0.75, 1)));
    faded(ctx, 1 - during(amount, 0.6, 0.85), () => this.#evenPoints(ctx, ready, camera));
    faded(ctx, during(amount, 0.6, 0.9), () => {
      drawSquares(ctx, { rows, move, cutoff, sides: () => 1, shift: besideLines(rows, cutoff, [...lines, ready.line], 1) }, this.#look);
      // Where the line was, to compare.
      if (cutoff !== ready.theory.cutoff) {
        const before = ready.line.map((point) => apply(move, point));
        drawLine(ctx, before, { a: 1, b: 0, x: 0, y: 0 }, this.#look, 'paper', 5);
        drawLine(ctx, before, { a: 1, b: 0, x: 0, y: 0 }, this.#look, 'ink-soft', 2.5, [2, 7]);
      }
      for (const line of lines) {
        this.#line(ctx, line, move, 1);
        for (const point of line) drawPoint(ctx, apply(move, point), this.#look);
      }
    });
    faded(ctx, during(amount, 0.9, 1), () => drawBar(ctx, cutoff, `cut-off ${Math.round(cutoff)}`, this.#look));
  }

  // ---- pieces of the drawings

  /** From the whole piece, at 0, to the patch, at 1. */
  #camera({ theory, middle }: Ready, amount: number): Move {
    const { corner, rows } = theory.patch;
    const focus: Point = [corner[0] + (rows[0]!.length - 1) / 2, corner[1] + (rows.length - 1) / 2];
    return dive(focus, { at: apply(placed(middle, PIECE_AT, 0, PIECE_SIZE), focus), size: PIECE_SIZE }, { at: PATCH_AT, size: SQUARE }, amount);
  }

  /** The same camera, for columns and rows of the patch. */
  #onPatch({ theory }: Ready, camera: Move): Move {
    const [x, y] = theory.patch.corner;
    return combine(camera, { a: 1, b: 0, x, y });
  }

  #patchMove(ready: Ready): Move {
    return this.#onPatch(ready, this.#camera(ready, 1));
  }

  /** From the patch, at 0, to the two neighbours, at 1. */
  #pairMove(ready: Ready, near: number): Move {
    const focus: Point = [ready.pair[0], ready.pair[1] + 0.5];
    return dive(focus, { at: apply(this.#patchMove(ready), focus), size: SQUARE }, { at: PAIR_AT, size: PAIR_SQUARE }, near);
  }

  #inWindow(ctx: CanvasRenderingContext2D, draw: () => void) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(WINDOW.left, WINDOW.top, WINDOW.width, WINDOW.height);
    ctx.clip();
    draw();
    ctx.restore();
  }

  #squares(
    ctx: CanvasRenderingContext2D,
    { theory }: Ready,
    move: Move,
    sides: (value: number) => number,
    more: { readonly alpha?: (x: number, y: number) => number; readonly shift?: (x: number, y: number) => Point } = {},
  ) {
    drawSquares(ctx, { rows: theory.patch.rows, move, cutoff: theory.cutoff, sides, ...more }, this.#look);
  }

  #bar(ctx: CanvasRenderingContext2D, { theory }: Ready) {
    drawBar(ctx, theory.cutoff, `cut-off ${FACTS.cutoff}`, this.#look);
  }

  #drawPhoto(ctx: CanvasRenderingContext2D, { photo, photoSize, photoMove }: Ready, camera: Move, alpha: number) {
    faded(ctx, alpha, () => {
      const { a, x, y } = combine(camera, photoMove);
      // A dot's place is its middle, so the photo begins half a dot before it.
      ctx.drawImage(photo, x - a / 2, y - a / 2, photoSize[0] * a, photoSize[1] * a);
    });
  }

  /** Shows where the patch is. From far away the patch would be too small to see, so the frame is larger. */
  #frame(ctx: CanvasRenderingContext2D, { theory }: Ready, camera: Move) {
    const { corner, rows } = theory.patch;
    const [columns, lines] = [rows[0]!.length, rows.length];
    const [x, y] = apply(camera, [corner[0] + (columns - 1) / 2, corner[1] + (lines - 1) / 2]);
    const [halfWidth, halfHeight] = [Math.max(13, (columns * camera.a) / 2), Math.max(10, (lines * camera.a) / 2)];
    const [left, right, top, bottom] = [x - halfWidth, x + halfWidth, y - halfHeight, y + halfHeight];
    drawCased(ctx, [[[left, top], [right, top], [right, bottom], [left, bottom], [left, top]]], this.#look, 'sphere', 3);
  }

  #stairs(ctx: CanvasRenderingContext2D, { stairs, theory }: Ready, move: Move, shown: number) {
    if (shown <= 0) return;
    ctx.save();
    ctx.beginPath();
    // From the right, where the staircase begins at the top, to the left.
    const width = theory.patch.rows[0]!.length * move.a + 10;
    const [left] = apply(move, [-0.5, 0]);
    ctx.rect(left - 5 + width * (1 - shown), 0, width, SPACE.height);
    ctx.clip();
    drawCased(ctx, stairs.map((side) => side.map((point) => apply(move, point))), this.#look, 'flat', 4);
    ctx.restore();
  }

  /** The first part of a line, `shown` from 0 to 1. */
  #line(ctx: CanvasRenderingContext2D, line: readonly Point[], move: Move, shown: number) {
    if (shown <= 0) return;
    const reached = shown * (line.length - 1);
    const whole = Math.floor(reached);
    const [from, to] = [line[whole]!, line[Math.min(line.length - 1, whole + 1)]!];
    const tip: Point = [mix(from[0], to[0], reached - whole), mix(from[1], to[1], reached - whole)];
    drawCased(ctx, [[...line.slice(0, whole + 1), tip].map((point) => apply(move, point))], this.#look, 'sphere', 4);
  }

  /** The finished outline. Single points show while they are far enough apart. */
  #evenPoints(ctx: CanvasRenderingContext2D, { theory }: Ready, camera: Move) {
    const points = theory.outline.map((point) => apply(camera, point));
    drawCased(ctx, [[...points, points[0]!]], this.#look, 'sphere', 3.5);
    const size = Math.min(5.5, camera.a / 3);
    if (size < 2.5) return;
    for (const [x, y] of points) {
      if (x > -10 && x < SPACE.width + 10 && y > -10 && y < SPACE.height + 10) drawPoint(ctx, [x, y], this.#look, size);
    }
  }
}
