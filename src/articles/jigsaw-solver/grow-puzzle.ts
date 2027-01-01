import type { Frame } from '../../lib/canvas-figure';
import { StepScene } from '../../lib/step-scene';
import { aboutMerge, STEPS } from './grow-puzzle-steps';
import { drawGrowth, drawLoopCheck, drawLoopDots, spotOf } from './growth-drawing';
import { readingOrder } from './growth-loops';
import { planGrowth, viewOf, type GrowthPlan, type Stretch } from './growth-plan';
import { clamp, during, mix, placed } from './moves';
import { inSpace, SPACE } from './piece-drawing';
import { loadPicture, loadPuzzle, puzzleProblem } from './puzzle-data';
import type { Look, Move, Point } from './types';

/** The finished puzzle while loose pieces still lie around it, and after the last one has gone. */
const TABLE = { width: 300, height: 200 };
const FINISHED_ZOOM = 1.42;
/** How close the drawing gets to the first two loops. */
const CLOSE_ZOOM = 1.75;
const SLOT_MARGIN = 38;
const MIDDLE: Point = [SPACE.width / 2, SPACE.height / 2];
/** Merges on their way at once while the whole puzzle grows. */
const OVERLAP = 2;
/** Merges per second: how quickly the drawing follows the slider. */
const FOLLOW_SPEED = 9;
/** A finger that moves less than this is a tap. Further sideways it slides, and further up or down it scrolls. */
const TAP_PIXELS = 8;

/** What `load` prepares. */
interface Scene {
  readonly plan: GrowthPlan;
  readonly image: HTMLImageElement;
  readonly followed: number;
  /** How many merges it takes until the first loop closes, and the next one. */
  readonly closes: readonly [number, number];
  readonly close: Point;
  /** Each piece's place when you read the puzzle row by row. */
  readonly rank: ReadonlyMap<number, number>;
}

/** The small puzzle grows in the order of the solver. The markup is in GrowPuzzle.astro. */
export class GrowPuzzle extends StepScene {
  protected readonly steps = STEPS;
  #scene: Scene | undefined;
  /** True while the slider decides what is drawn. */
  #isSliding = false;
  #shown = 0;
  /** A finger on the slider that may still turn out to be scrolling, and the value before it landed. */
  #touch: { readonly x: number; readonly y: number; readonly value: string } | undefined;

  protected override setup() {
    super.setup();
    const slider = this.#slider;
    slider.addEventListener('input', () => this.#touch || this.#slideTo(slider.valueAsNumber), { signal: this.signal });
    this.#listenToFinger(slider);
  }

  /** A browser moves the slider as soon as a finger lands on it, also when the finger only wants to scroll. So wait to see. */
  #listenToFinger(slider: HTMLInputElement) {
    const { signal } = this;
    const finish = (isScroll: boolean) => {
      if (!this.#touch) return;
      const { value } = this.#touch;
      this.#touch = undefined;
      if (isScroll) slider.value = value;
      else if (slider.value !== value) this.#slideTo(slider.valueAsNumber);
    };
    slider.addEventListener(
      'pointerdown',
      ({ pointerType, clientX, clientY }) => {
        if (pointerType === 'touch') this.#touch = { x: clientX, y: clientY, value: slider.value };
      },
      { signal },
    );
    slider.addEventListener('pointermove', ({ clientX }) => this.#touch && Math.abs(clientX - this.#touch.x) > TAP_PIXELS && finish(false), { signal });
    slider.addEventListener('pointerup', ({ clientY }) => finish(Math.abs(clientY - (this.#touch?.y ?? clientY)) > TAP_PIXELS), { signal });
    slider.addEventListener('pointercancel', () => finish(true), { signal });
  }

  protected override async load() {
    const puzzle = await loadPuzzle('small');
    const image = await loadPicture(puzzle.picture.src);
    const plan = planGrowth(puzzle, viewOf(puzzle, TABLE), SLOT_MARGIN);
    const [first, second] = [...new Set(plan.loops.map(({ closedAt }) => closedAt + 1))];
    const block = puzzle.merges[second! - 1]!;
    const middles = [...block.moving, ...block.onto].map((piece) => plan.middles[second!]![piece]!);
    const average = (axis: 0 | 1) => middles.reduce((sum, middle) => sum + middle[axis], 0) / middles.length;
    this.#scene = {
      plan,
      image,
      followed: puzzle.story.tab >> 2,
      closes: [first!, second!],
      close: [average(0), average(1)],
      rank: new Map(readingOrder(puzzle).map((piece, rank) => [piece, rank])),
    };
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  protected override get isMoving() {
    return this.#isSliding && this.#shown !== this.#slider.valueAsNumber;
  }

  protected override onStep() {
    this.#isSliding = false;
    this.#slider.value = this.#slider.max;
    this.#describeSlider();
  }

  protected drawStep({ ctx, width, height, dt }: Frame, step: number, progress: number) {
    const scene = this.#scene;
    if (!scene) return;
    const look: Look = { colour: (name) => this.colour(name), font: getComputedStyle(this.canvas).fontFamily };
    inSpace(ctx, width, height, () => {
      if (this.#isSliding) this.#drawSlid(ctx, scene, dt, look);
      else [drawFirstLoop, drawNextLoop, drawRest, drawNumbers][step]!(ctx, scene, progress, look);
    });
  }

  // ---- the slider

  get #slider() {
    return this.find<HTMLInputElement>('[data-part="merges"]');
  }

  #slideTo(value: number) {
    const wasSliding = this.#isSliding;
    // Before the rest, because the reader may have gone back, and a new step ends the sliding.
    this.showEnd();
    this.#slider.value = String(value);
    if (!wasSliding) this.#shown = Number(this.#slider.max);
    this.#isSliding = true;
    this.say(this.#describeSlider());
    this.wake();
  }

  #describeSlider(): string {
    const slider = this.#slider;
    const [done, all] = [slider.valueAsNumber, Number(slider.max)];
    const merge = this.#scene?.plan.puzzle.merges[done - 1];
    const loops = this.#scene?.plan.loops.filter(({ closedAt }) => closedAt === done - 1).length;
    const words = aboutMerge(done, all, merge?.moving.length, merge?.onto.length, loops);
    slider.setAttribute('aria-valuetext', words);
    return words;
  }

  #drawSlid(ctx: CanvasRenderingContext2D, { plan, image, followed }: Scene, dt: number, look: Look) {
    const target = this.#slider.valueAsNumber;
    const all = plan.puzzle.merges.length;
    const distance = target - this.#shown;
    // Far away it hurries, so that it is never long behind the reader's hand.
    const pace = Math.max(FOLLOW_SPEED * dt * 0.4, Math.abs(distance) * Math.min(1, FOLLOW_SPEED * dt));
    this.#shown = this.prefersStill || Math.abs(distance) <= pace ? target : this.#shown + Math.sign(distance) * pace;

    const from = Math.min(all - 1, Math.floor(this.#shown));
    const camera = zoomed(mix(1, FINISHED_ZOOM, during(this.#shown, all - 1, all)));
    const stretch = { from, to: from + 1, progress: this.#shown - from, overlap: 1 };
    const growth = drawGrowth(ctx, plan, stretch, look, { camera, followed, scans: { image, shown: () => 1 } });
    if (this.#shown !== target) return;
    drawLoopDots(ctx, plan.loops.filter(({ closedAt }) => closedAt === target - 1), growth, look, camera);
  }
}

// ---- the four steps

const zoomed = (zoom: number, at: Point = MIDDLE, to: Point = MIDDLE): Move => placed(at, to, 0, zoom);

/** Somewhere between the whole table and the first two loops. */
function closeUp({ close }: Scene, share: number): Move {
  return zoomed(mix(1, CLOSE_ZOOM, share), [mix(MIDDLE[0], close[0], share), mix(MIDDLE[1], close[1], share)]);
}

/** A block closes its loop, and the ring goes round it. */
function drawLoop(ctx: CanvasRenderingContext2D, scene: Scene, camera: Move, stretch: Stretch, check: number, look: Look) {
  const { plan, followed } = scene;
  const growth = drawGrowth(ctx, plan, stretch, look, { camera, followed });
  const loop = plan.loops.find(({ closedAt }) => closedAt === stretch.to - 1)!;
  drawLoopCheck(ctx, spotOf(loop, growth, camera), check, look);
}

function drawFirstLoop(ctx: CanvasRenderingContext2D, scene: Scene, progress: number, look: Look) {
  const stretch = { from: 0, to: scene.closes[0], progress: clamp((progress - 0.12) / 0.6), overlap: 1 };
  drawLoop(ctx, scene, closeUp(scene, during(progress, 0.04, 0.3)), stretch, clamp((progress - 0.74) / 0.26), look);
}

function drawNextLoop(ctx: CanvasRenderingContext2D, scene: Scene, progress: number, look: Look) {
  const [from, to] = scene.closes;
  drawLoop(ctx, scene, closeUp(scene, 1), { from, to, progress: clamp((progress - 0.05) / 0.6), overlap: 1 }, clamp((progress - 0.68) / 0.32), look);
}

function drawRest(ctx: CanvasRenderingContext2D, scene: Scene, progress: number, look: Look) {
  const { plan, followed, closes } = scene;
  const camera = progress < 0.5 ? closeUp(scene, 1 - during(progress, 0, 0.14)) : zoomed(mix(1, FINISHED_ZOOM, during(progress, 0.88, 1)));
  const stretch = { from: closes[1], to: plan.puzzle.merges.length, progress: clamp((progress - 0.06) / 0.9), overlap: OVERLAP };
  drawGrowth(ctx, plan, stretch, look, { camera, followed, rings: 1 - during(progress, 0.9, 1) });
}

/** The backs appear one by one, in the order in which you read them. */
function drawNumbers(ctx: CanvasRenderingContext2D, { plan, image, followed, rank }: Scene, progress: number, look: Look) {
  const all = plan.puzzle.merges.length;
  const last = rank.size - 1;
  const shown = (piece: number) => {
    const start = 0.08 + (0.8 * rank.get(piece)!) / last;
    return during(progress, start, start + 0.12);
  };
  drawGrowth(ctx, plan, { from: all, to: all, progress: 1, overlap: 1 }, look, { camera: zoomed(FINISHED_ZOOM), followed, scans: { image, shown } });
}
