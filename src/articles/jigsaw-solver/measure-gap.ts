import type { Frame } from '../../lib/canvas-figure';
import { StepScene } from '../../lib/step-scene';
import { choicesFor, drawChoices, spaceAt, type Choices } from './choices-drawing';
import {
  degreesFor, drawHeld, drawLaying, drawLengths, drawLookAlikeSeam, drawPartnerSeam, handleUnder, inHand, liveGap, prepareGap, type GapData, type HandleName,
} from './gap-drawing';
import { dragged, easedTo, HOME, isHome, slidTo, START, turnedTo, type Hand } from './measure-gap-hand';
import { inPixels, remarkOnBest, STEPS, YOUR_TURN, type BlankName } from './measure-gap-steps';
import { clamp, during } from './moves';
import { faded, inSpace } from './piece-drawing';
import { loadPuzzle, puzzleProblem } from './puzzle-data';
import { listenToSlider } from './steady-slider';
import type { Look, Point } from './types';

const SETTLE_SECONDS = 0.5;

/** The blank that the reader is laying over the tab. */
interface Try {
  readonly blank: BlankName;
  /** Where the blank is, and where it is going by itself. */
  readonly hand: Hand;
  readonly goal: Hand;
  /** The reader asked for the best fit, and hasn't touched the blank since. */
  readonly isBest: boolean;
  readonly settled: number;
  /** The smallest gap that the reader got by hand. */
  readonly reached: number | undefined;
}

interface Grip {
  readonly pointer: number;
  readonly handle: HandleName;
  readonly from: Point;
  /** Where things were, to go back to when the finger turns out to be scrolling. */
  readonly before: Try;
}

/** Lays one blank over the tab, then the other, and measures what is left between them. The markup is in MeasureGap.astro. */
export class MeasureGap extends StepScene {
  protected readonly steps = STEPS;
  #data: GapData | undefined;
  #choices: Choices | undefined;
  #right = -1;
  #look: Look | undefined;
  #try: Try | undefined;
  #grip: Grip | undefined;

  protected override async load() {
    const puzzle = await loadPuzzle('small');
    const { choices, partner, tab } = puzzle.story;
    this.#data = prepareGap(puzzle);
    this.#choices = choicesFor(puzzle, tab, choices);
    this.#right = choices.indexOf(partner);
    this.#look = { colour: (name) => this.colour(name), font: getComputedStyle(this).fontFamily };
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  protected override setup() {
    super.setup();
    const { canvas, signal } = this;
    for (const button of this.#buttons) button.addEventListener('click', () => this.#take(button.dataset.blank as BlankName), { signal });
    this.find('[data-part="best"]').addEventListener('click', () => this.#fit(), { signal });
    for (const [name, change] of [['slide', slidTo], ['turn', turnedTo]] as const) {
      listenToSlider(this.#slider(name), signal, (value) => this.#aim(change, value));
    }
    canvas.addEventListener('pointerdown', (event) => this.#hold(event), { signal });
    canvas.addEventListener('pointermove', (event) => this.#drag(event), { signal });
    canvas.addEventListener('pointerup', (event) => this.#letGo(event), { signal });
    canvas.addEventListener('pointercancel', (event) => this.#letGo(event, true), { signal });
  }

  get #buttons(): readonly HTMLButtonElement[] {
    return [...this.querySelectorAll<HTMLButtonElement>('[data-blank]')];
  }

  #slider(name: HandleName): HTMLInputElement {
    return this.find(`[data-slider="${name}"]`);
  }

  protected override onStep() {
    this.#grip = undefined;
    this.#change(undefined);
  }

  /** Puts one of the two blanks beside the tab. */
  #take(blank: BlankName) {
    this.#begin({ blank, hand: START, goal: START, isBest: false, settled: 0, reached: undefined });
    this.say(YOUR_TURN);
  }

  /** From here on the picture shows the reader's own try. */
  #begin(next: Try) {
    // First, because it clears the try when the reader had gone back.
    this.showEnd();
    this.#change(next);
  }

  #fit() {
    const now = this.#try ?? { blank: 'partner', hand: START, goal: START, settled: 0, reached: undefined };
    const hand = this.prefersStill ? HOME : now.hand;
    this.#begin({ ...now, hand, goal: HOME, isBest: true });
    this.say(remarkOnBest(now.blank, this.#data!.blanks[now.blank].gap, now.reached));
  }

  /** A slider has moved. The blank follows softly. */
  #aim(change: (goal: Hand, value: number) => Hand, value: number) {
    if (!this.#try) this.#take('partner');
    const now = this.#try!;
    const goal = change(now.goal, value);
    this.#moved({ ...now, hand: this.prefersStill ? goal : now.hand, goal });
  }

  /** The reader has moved the blank by hand. */
  #moved(next: Try) {
    const gap = liveGap(this.#data!, next.blank, next.goal);
    if (next.isBest) this.say(YOUR_TURN);
    this.#change({ ...next, isBest: false, settled: 0, reached: Math.min(next.reached ?? Infinity, gap) });
  }

  #change(next: Try | undefined) {
    this.#try = next;
    const { x, turn } = next?.goal ?? START;
    const gap = next && this.#data ? `${inPixels(liveGap(this.#data, next.blank, next.goal))} pixels of gap` : undefined;
    for (const [name, value] of [['slide', x], ['turn', turn]] as const) {
      const slider = this.#slider(name);
      slider.value = String(value);
      if (gap) slider.setAttribute('aria-valuetext', gap);
      else slider.removeAttribute('aria-valuetext');
    }
    for (const button of this.#buttons) button.setAttribute('aria-pressed', String(button.dataset.blank === next?.blank));
    this.canvas.style.cursor = next ? 'grab' : '';
    this.wake();
  }

  #pointOf(event: PointerEvent): Point {
    return spaceAt(this.canvas.getBoundingClientRect(), event);
  }

  #hold(event: PointerEvent) {
    if (!this.#try || this.#grip || event.button !== 0) return;
    const from = this.#pointOf(event);
    this.canvas.setPointerCapture(event.pointerId);
    this.#grip = { pointer: event.pointerId, handle: handleUnder(from, this.#try.hand), from, before: this.#try };
  }

  #drag(event: PointerEvent) {
    const grip = this.#grip;
    if (!grip || event.pointerId !== grip.pointer) return;
    const [x, y] = this.#pointOf(event);
    const [dx, dy] = [x - grip.from[0], y - grip.from[1]];
    if (dx === 0 && dy === 0) return;
    const { hand } = grip.before;
    const goal = grip.handle === 'turn' ? turnedTo(hand, hand.turn + degreesFor(dx)) : dragged(hand, inHand(dx), inHand(dy));
    this.#moved({ ...this.#try!, hand: goal, goal });
    this.canvas.style.cursor = 'grabbing';
  }

  #letGo(event: PointerEvent, isScrolling = false) {
    const grip = this.#grip;
    if (!grip || event.pointerId !== grip.pointer) return;
    this.#grip = undefined;
    this.canvas.style.cursor = 'grab';
    if (!isScrolling) return;
    this.#change(grip.before);
    const { blank, isBest, reached } = grip.before;
    this.say(isBest ? remarkOnBest(blank, this.#data!.blanks[blank].gap, reached) : YOUR_TURN);
  }

  protected override get isMoving(): boolean {
    const now = this.#try;
    return now !== undefined && (!isHome(now.hand, now.goal) || (now.isBest && now.settled < 1));
  }

  /** The try, `dt` seconds later. */
  #later(now: Try, dt: number): Try {
    const hand = this.prefersStill ? now.goal : easedTo(now.hand, now.goal, dt);
    if (!now.isBest || hand !== now.goal) return { ...now, hand };
    return { ...now, hand, settled: this.prefersStill ? 1 : clamp(now.settled + dt / SETTLE_SECONDS) };
  }

  protected drawStep({ ctx, width, height, dt }: Frame, step: number, progress: number) {
    const [data, choices, look] = [this.#data, this.#choices, this.#look];
    if (!data || !choices || !look) return;
    if (this.#try) this.#try = this.#later(this.#try, dt);
    const now = this.#try;
    inSpace(ctx, width, height, () => {
      if (now) drawHeld(ctx, data, now, look);
      else if (step < 4) [drawLengths, drawLaying, drawPartnerSeam, drawLookAlikeSeam][step]!(ctx, data, progress, look);
      else this.#drawWinner(ctx, data, choices, progress, look);
    });
  }

  /** 5. Every candidate gets its gap, and the smallest one slides over. */
  #drawWinner(ctx: CanvasRenderingContext2D, data: GapData, choices: Choices, progress: number, look: Look) {
    faded(ctx, 1 - during(progress, 0, 0.1), () => drawLookAlikeSeam(ctx, data, 1, look));
    const numbered = choices.candidates.map((_, i) => during(progress, 0.3 + i * 0.08, 0.38 + i * 0.08));
    const slid = choices.candidates.map((_, i) => (i === this.#right ? during(progress, 0.68, 0.96) : 0));
    drawChoices(ctx, choices, { arrived: clamp((progress - 0.05) / 0.22), marked: clamp((progress - 0.12) / 0.2), numbered, slid, right: this.#right }, look);
  }
}
