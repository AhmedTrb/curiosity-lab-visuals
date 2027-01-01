import type { Frame } from '../../lib/canvas-figure';
import { StepScene } from '../../lib/step-scene';
import { CHOSEN, STEPS } from './close-loop-steps';
import { drawChange, drawMiss, drawRound, drawWobble, prepareLoop, reachedAfter, type LoopData, type RingName } from './loop-drawing';
import { inSpace } from './piece-drawing';
import { loadPuzzle, puzzleProblem } from './puzzle-data';
import type { Look } from './types';

const SWAP_SECONDS = 5;

type Choice = keyof typeof CHOSEN;

interface Swap {
  readonly from: RingName;
  readonly reached: number;
  readonly to: Choice;
  /** 0 to 1. */
  readonly progress: number;
}

/** Goes round a corner with the best partner each time, and finds the mistake at the fourth seam. The markup is in CloseLoop.astro. */
export class CloseLoop extends StepScene {
  protected readonly steps = STEPS;
  #data: LoopData | undefined;
  /** What the reader has chosen after the last step. */
  #swap: Swap | undefined;
  #look: Look | undefined;

  protected override async load() {
    this.#data = prepareLoop(await loadPuzzle('small'));
    this.#look = { colour: (name) => this.colour(name), font: getComputedStyle(this).fontFamily };
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  protected override setup() {
    super.setup();
    for (const button of this.#buttons) {
      button.addEventListener('click', () => this.#choose(button.dataset.choice as Choice), { signal: this.signal });
    }
  }

  get #buttons(): readonly HTMLButtonElement[] {
    return [...this.querySelectorAll<HTMLButtonElement>('[data-choice]')];
  }

  #choose(to: Choice) {
    const before = this.#swap;
    // First, because it clears the choice when the reader had gone back.
    this.showEnd();
    this.#swap = {
      from: before?.to ?? 'clean',
      reached: before ? reachedAfter(before.progress) : 1,
      to,
      progress: this.prefersStill ? 1 : 0,
    };
    this.#showChoice();
    this.say(CHOSEN[to]);
    this.wake();
  }

  #showChoice() {
    for (const button of this.#buttons) button.setAttribute('aria-pressed', String(button.dataset.choice === this.#swap?.to));
  }

  protected override onStep() {
    this.#swap = undefined;
    this.#showChoice();
  }

  protected override get isMoving(): boolean {
    return this.#swap !== undefined && this.#swap.progress < 1;
  }

  protected drawStep({ ctx, width, height, dt }: Frame, step: number, progress: number) {
    const [data, look] = [this.#data, this.#look];
    if (!data || !look) return;
    if (this.#swap) this.#swap = { ...this.#swap, progress: this.prefersStill ? 1 : Math.min(1, this.#swap.progress + dt / SWAP_SECONDS) };
    const swap = this.#swap;
    inSpace(ctx, width, height, () => {
      if (swap) drawChange(ctx, { ...data, ...swap }, swap.progress, look);
      else if (step === 0) drawWobble(ctx, data, progress, look);
      else if (step === 1) drawRound(ctx, data, progress, look);
      else if (step === 2) drawMiss(ctx, data, progress, look);
      else drawChange(ctx, { ...data, from: 'lookAlike', reached: 1, to: 'clean' }, progress, look);
    });
  }
}
