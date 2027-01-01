import type { Frame } from '../../lib/canvas-figure';
import { StepScene, type Step } from '../../lib/step-scene';
import { createStamps, type Paint } from './big-puzzle-stamps';
import { aboutSpeed, RACE_SPEEDS, raceLength, SNAP_SECONDS, stepsFor, type RaceSpeed } from './big-puzzle-steps';
import { drawRace, planRace, type Racer } from './clock-drawing';
import { FACTS } from './facts';
import { drawGrowth, drawPairs, drawShift, ERROR_TIMES } from './growth-drawing';
import { readingOrder } from './growth-loops';
import { planGrowth, slotsAround, viewOf, type GrowthPlan } from './growth-plan';
import { clamp, during, mix } from './moves';
import { drawText, drawVerdict, faded, inSpace } from './piece-drawing';
import { loadPicture, loadPuzzle, puzzleProblem } from './puzzle-data';
import type { LargePuzzle, Look, Move, Point } from './types';

/** Room for the finished puzzle, with the loose pieces on both sides of it. */
const TABLE = { width: 230, height: 322 };
const SLOT_MARGIN = 16;
/** At the start the pieces fill the whole drawing, except for the line with the number of pairs. */
const SPREAD_HEIGHT = 312;
/** Edges of 104 pieces need thinner lines than those of 24. */
const THIN = 0.7;
/** Merges on their way at once. */
const OVERLAP = 5;
/** The sides whose lines are shown one after another. */
const SHOWN_PAIRS = 9;

/** The two puzzles of the third step. */
const COMPARED = { width: 206, height: 272, y: 168, left: 120, right: 360 };

/** What `load` prepares. */
interface Scene {
  readonly puzzle: LargePuzzle;
  readonly image: HTMLImageElement;
  readonly plan: GrowthPlan;
  /** Where the pieces lie in the first step. */
  readonly spread: readonly Point[];
  /** Pieces with a tab whose pairs are shown. The last one stays. */
  readonly examples: readonly number[];
  readonly rank: ReadonlyMap<number, number>;
  /** The place of each piece in the chain of step 3. */
  readonly order: ReadonlyMap<number, number>;
  /** Where the two puzzles of step 3 lie. */
  readonly compared: { readonly left: Move; readonly right: Move };
  readonly racers: readonly Racer[];
}

/** The same solver on 104 pieces, and how long it takes. The markup is in BigPuzzle.astro. */
export class BigPuzzle extends StepScene {
  protected steps: readonly Step[] = stepsFor();
  #scene: Scene | undefined;
  #speed: RaceSpeed = 'fast';
  /** What the clock says while the reader watches it again. */
  #clock: number | undefined;
  #isPaused = false;
  #paint = createStamps();
  /** The puzzle of step 3 with all its errors. It is shown twice and doesn't change, so it is drawn once. */
  #chained: { readonly layer: HTMLCanvasElement; readonly size: string } | undefined;

  protected override setup() {
    super.setup();
    this.#pause.addEventListener('click', () => this.#pauseOrGoOn(), { signal: this.signal });
    for (const button of this.#buttons) {
      button.addEventListener('click', () => this.#race(button.dataset.speed as RaceSpeed), { signal: this.signal });
    }
  }

  protected override async load() {
    const [small, puzzle] = await Promise.all([loadPuzzle('small'), loadPuzzle('large')]);
    const image = await loadPicture(puzzle.picture.src);
    const plan = planGrowth(puzzle, viewOf(puzzle, TABLE), SLOT_MARGIN);
    const grid = slotsAround(puzzle.pieces.length, 20).map(([x, y]): Point => [x, (y * SPREAD_HEIGHT) / 360]);
    // The same order as the slots on the table, so that pieces don't all cross when they move there.
    const fromLeft = plan.slots.map((_, piece) => piece).sort((a, b) => plan.slots[a]![0] - plan.slots[b]![0]);
    const spots = [...grid].sort((a, b) => a[0] - b[0]);
    const spread = new Map(fromLeft.map((piece, i) => [piece, spots[i]!]));
    const withTab = puzzle.pieces.flatMap(({ kinds }, piece) => (kinds.includes('tab') ? [piece] : []));
    const nearMiddle = withTab.sort((a, b) => Math.hypot(spread.get(b)![0] - 240, spread.get(b)![1] - 150) - Math.hypot(spread.get(a)![0] - 240, spread.get(a)![1] - 150));

    this.#scene = {
      puzzle,
      image,
      plan,
      spread: puzzle.pieces.map((_, piece) => spread.get(piece)!),
      examples: Array.from({ length: SHOWN_PAIRS }, (_, i) => nearMiddle[Math.floor(((i + 1) * nearMiddle.length) / SHOWN_PAIRS) - 1]!),
      rank: new Map(readingOrder(puzzle).map((piece, rank) => [piece, rank])),
      order: new Map([...new Set(puzzle.merges.flatMap(({ onto, moving }) => [...onto, ...moving]))].map((piece, i) => [piece, i])),
      compared: { left: viewOf(puzzle, COMPARED, [COMPARED.left, COMPARED.y]), right: viewOf(puzzle, COMPARED, [COMPARED.right, COMPARED.y]) },
      racers: planRace(small, puzzle),
    };
    this.steps = stepsFor(puzzle.seconds);
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  protected override get isMoving() {
    return this.#isRacing && !this.#isPaused;
  }

  protected override onStep() {
    this.#clock = undefined;
    this.#isPaused = false;
    this.#choose('fast');
    this.#describePause();
  }

  protected drawStep({ ctx, width, height, dt }: Frame, step: number, progress: number) {
    const scene = this.#scene;
    if (!scene) return;
    const look: Look = { colour: (name) => this.colour(name), font: getComputedStyle(this.canvas).fontFamily };
    inSpace(ctx, width, height, () => {
      if (step === 3) this.#drawRace(ctx, scene, progress, dt, look);
      else if (step === 2) drawLastShift(ctx, scene, progress, look, this.#paint, (x) => this.#drawChained(ctx, scene, x, look));
      else [drawManyPairs, drawMerges][step]!(ctx, scene, progress, look, this.#paint);
    });
  }

  /** Copies the finished chain, `x` to the right of where it was put together. */
  #drawChained(ctx: CanvasRenderingContext2D, { puzzle, compared }: Scene, x: number, look: Look) {
    const { width, height } = this.canvas;
    const size = `${width} ${height}`;
    const transform = ctx.getTransform();
    if (this.#chained?.size !== size) {
      const layer = document.createElement('canvas');
      Object.assign(layer, { width, height });
      const inside = layer.getContext('2d');
      if (!inside) return;
      inside.setTransform(transform);
      drawShift(inside, puzzle, compared.left, 1, look);
      this.#chained = { layer, size };
    }
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(this.#chained.layer, Math.round(x * transform.a), 0);
    ctx.restore();
  }

  // ---- the clock

  get #buttons() {
    return this.querySelectorAll<HTMLButtonElement>('[data-speed]');
  }

  get #pause() {
    return this.find<HTMLButtonElement>('[data-part="pause"]');
  }

  /** True from the press of a speed until the last picture, also while it is paused. */
  get #isRacing() {
    return this.#clock !== undefined && this.#clock < this.#raceEnd;
  }

  get #raceEnd() {
    return this.#scene ? raceLength(this.#scene.puzzle.seconds, RACE_SPEEDS[this.#speed]) : 0;
  }

  #choose(speed: RaceSpeed) {
    this.#speed = speed;
    for (const button of this.#buttons) button.setAttribute('aria-pressed', String(button.dataset.speed === speed));
  }

  #pauseOrGoOn() {
    if (!this.#isRacing) return;
    this.#isPaused = !this.#isPaused;
    this.#describePause();
    this.wake();
  }

  #describePause() {
    const isRacing = this.#isRacing;
    this.setText('pause', this.#isPaused ? 'Continue' : 'Pause');
    if (this.#pause.disabled === !isRacing) return;
    // A button that is switched off loses the keyboard, so the chosen speed takes over.
    if (!isRacing && this.#pause === document.activeElement) this.find<HTMLButtonElement>(`[data-speed="${this.#speed}"]`).focus();
    this.#pause.disabled = !isRacing;
  }

  /** Starts the clock again. While it is running, only its speed changes. */
  #race(speed: RaceSpeed) {
    const scene = this.#scene;
    if (!scene) return;
    const isRunning = this.#isRacing && speed !== this.#speed;
    const seconds = isRunning ? this.#clock : 0;
    this.showEnd();
    this.#choose(speed);
    this.#clock = this.prefersStill ? this.#raceEnd : seconds;
    this.#isPaused = false;
    this.#describePause();
    this.say(aboutSpeed(speed, scene.puzzle.seconds, this.prefersStill));
    this.wake();
  }

  #drawRace(ctx: CanvasRenderingContext2D, { racers }: Scene, progress: number, dt: number, look: Look) {
    const speed = RACE_SPEEDS[this.#speed];
    if (this.isMoving) {
      this.#clock = Math.min(this.#raceEnd, this.#clock! + dt * speed);
      this.#describePause();
    }
    drawRace(ctx, racers, { seconds: this.#clock ?? progress * this.#raceEnd, snap: SNAP_SECONDS * speed }, look, this.#paint);
  }
}

// ---- the first three steps

/** How far a loose piece lies from its slot, while the pieces still fill the whole drawing. */
const spreadShift = ({ plan, spread }: Scene, share: number) => (piece: number): Point => [
  (spread[piece]![0] - plan.slots[piece]![0]) * share,
  (spread[piece]![1] - plan.slots[piece]![1]) * share,
];

function drawManyPairs(ctx: CanvasRenderingContext2D, scene: Scene, progress: number, look: Look, paint: Paint) {
  const { plan, puzzle, examples } = scene;
  const all = puzzle.pieces.length;
  const aside = spreadShift(scene, 1);
  const fallen = (piece: number) => during(progress, (0.25 * piece) / all, (0.25 * piece) / all + 0.12);
  const shift = (piece: number): Point => [aside(piece)[0], aside(piece)[1] - 400 * (1 - fallen(piece))];
  const growth = drawGrowth(ctx, plan, { from: 0, to: 0, progress: 0, overlap: 1 }, look, { thin: THIN, shift, paint });
  const counted = clamp((progress - 0.42) / 0.5);
  if (progress < 0.42) return;
  const moves = growth.poses.map((pose, piece): Move => ({ ...pose, x: pose.x + aside(piece)[0], y: pose.y + aside(piece)[1] }));
  const example = examples[Math.min(SHOWN_PAIRS - 1, Math.floor(counted * SHOWN_PAIRS))]!;
  drawPairs(ctx, plan, example, moves, `${Math.round(FACTS.largePairs * counted).toLocaleString('en')} pairs`, look);
}

function drawMerges(ctx: CanvasRenderingContext2D, scene: Scene, progress: number, look: Look, paint: Paint) {
  const { plan, puzzle, image, rank } = scene;
  const shown = (piece: number) => {
    const start = 0.88 + (0.08 * rank.get(piece)!) / rank.size;
    return during(progress, start, start + 0.04);
  };
  const stretch = { from: 0, to: puzzle.merges.length, progress: clamp((progress - 0.06) / 0.78), overlap: OVERLAP };
  drawGrowth(ctx, plan, stretch, look, { paint, thin: THIN, shift: progress < 0.08 ? spreadShift(scene, 1 - during(progress, 0, 0.08)) : undefined, scans: { image, shown, edges: 0.4 }, rings: 1 - during(progress, 0.82, 0.88) });
}

/** On the left, each piece only follows its neighbour. On the right, a copy of it settles. */
function drawLastShift(ctx: CanvasRenderingContext2D, { puzzle, order, compared }: Scene, progress: number, look: Look, paint: Paint, drawChained: (x: number) => void) {
  const { left, right, y } = COMPARED;
  const across = during(progress, 0.45, 0.6);
  const settled = during(progress, 0.62, 0.9);

  // Pieces arrive in the order of the merges, and each passes on the errors before it.
  const shown = (piece: number) => during(progress, (0.3 * order.get(piece)!) / order.size, (0.3 * order.get(piece)!) / order.size + 0.04);
  if (progress < 0.35) drawShift(ctx, puzzle, compared.left, 1, look, shown, paint);
  else drawChained(0);
  if (settled > 0) drawShift(ctx, puzzle, compared.right, 1 - settled, look);
  else if (across > 0) drawChained((right - left) * across);

  const { misses } = puzzle;
  drawText(ctx, 'one by one', [left, 14], look, { bold: true });
  faded(ctx, during(progress, 0.32, 0.4), () => {
    drawText(ctx, `up to ${Math.round(misses.chained)} pixels off`, [left, 322], look, { colour: 'flat', bold: true });
    drawText(ctx, `drawn ${ERROR_TIMES} times bigger`, [left, 346], look, { colour: 'ink-soft' });
  });
  faded(ctx, across, () => drawText(ctx, 'all together', [right, 14], look, { bold: true }));
  const done = during(progress, 0.88, 0.97);
  faded(ctx, done, () => {
    drawText(ctx, `at most ${Math.round(misses.together)} pixels off`, [right, 322], look, { colour: 'ellipsoid', bold: true });
    drawVerdict(ctx, [right, y], true, look, mix(8, 20, done));
  });
}
