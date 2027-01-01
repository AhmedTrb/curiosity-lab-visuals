import type { Frame } from '../../lib/canvas-figure';
import { StepScene } from '../../lib/step-scene';
import { candidateAt, choicesFor, drawChoices, gapWords, spaceAt } from './choices-drawing';
import { clamp, during } from './moves';
import { remarkOn, STEPS } from './pick-a-piece-steps';
import { inSpace } from './piece-drawing';
import { drawHeap, drawQuestion, drawWays, type Opening } from './pile-drawing';
import { loadPuzzle, puzzleProblem } from './puzzle-data';
import type { Look } from './types';

const LAST = STEPS.length - 1;
const SLIDE_SECONDS = 1;
/** The next candidate waits until the one before it is this far from the piece. */
const OUT_OF_THE_WAY = 0.35;

/** 24 pieces, and then one of them with four candidates to try. The markup is in PickAPiece.astro. */
export class PickAPiece extends StepScene {
  protected readonly steps = STEPS;
  #opening: Opening | undefined;
  #right = -1;
  #chosen: number | undefined;
  /** How far each candidate has slid over, and which ones have been tried. */
  #slid: readonly number[] = [0, 0, 0, 0];
  #tried: readonly boolean[] = [false, false, false, false];

  protected override async load() {
    const puzzle = await loadPuzzle('small');
    const { tab, choices, partner } = puzzle.story;
    this.#opening = { puzzle, choices: choicesFor(puzzle, tab, choices), hero: tab >> 2, candidates: choices.map((side) => side >> 2) };
    this.#right = choices.indexOf(partner);
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  protected override setup() {
    super.setup();
    const { canvas, signal } = this;
    this.#buttons.forEach((button, i) => button.addEventListener('click', () => this.#choose(i), { signal }));
    canvas.addEventListener('click', (event) => this.#chooseAt(event), { signal });
    canvas.addEventListener('pointermove', (event) => (canvas.style.cursor = this.#candidateUnder(event) === undefined ? '' : 'pointer'), { signal });
  }

  get #buttons() {
    return this.querySelectorAll<HTMLButtonElement>('[data-choice]');
  }

  protected override onStep() {
    this.#chosen = undefined;
    this.#slid = [0, 0, 0, 0];
    this.#tried = [false, false, false, false];
    this.#press();
  }

  protected override get isMoving(): boolean {
    return this.#chosen !== undefined && this.#slid.some((slid, i) => slid !== (i === this.#chosen ? 1 : 0));
  }

  #candidateUnder(event: MouseEvent): number | undefined {
    if (this.step !== LAST || !this.#opening) return undefined;
    return candidateAt(this.#opening.choices, spaceAt(this.canvas.getBoundingClientRect(), event));
  }

  #chooseAt(event: MouseEvent) {
    const candidate = this.#candidateUnder(event);
    if (candidate !== undefined) this.#choose(candidate);
  }

  #choose(candidate: number) {
    if (!this.#opening) return;
    this.showEnd();
    this.#chosen = candidate;
    this.#tried = this.#tried.map((was, i) => was || i === candidate);
    if (this.prefersStill) this.#slid = this.#slid.map((_, i) => (i === candidate ? 1 : 0));
    const { letter, gap } = this.#opening.choices.candidates[candidate]!;
    this.say(remarkOn(letter, gapWords(gap), candidate === this.#right));
    this.#press();
    this.wake();
  }

  #press() {
    this.#buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === this.#chosen)));
  }

  /** Moves every candidate a little closer to where it should be. */
  #slide(dt: number) {
    const isFree = this.#slid.every((slid, i) => i === this.#chosen || slid < OUT_OF_THE_WAY);
    this.#slid = this.#slid.map((slid, i) => {
      const change = i === this.#chosen ? (isFree ? dt : 0) : -dt;
      return clamp(slid + change / SLIDE_SECONDS);
    });
  }

  protected drawStep({ ctx, width, height, dt }: Frame, step: number, progress: number) {
    const opening = this.#opening;
    if (!opening) return;
    const look: Look = { colour: (name) => this.colour(name), font: getComputedStyle(this).fontFamily };
    if (this.#chosen !== undefined) this.#slide(dt);
    inSpace(ctx, width, height, () => {
      if (step === 0) drawHeap(ctx, opening.puzzle, progress, look);
      else if (step === 1) drawWays(ctx, opening.puzzle, progress, look);
      else if (this.#chosen === undefined) drawQuestion(ctx, opening, progress, look);
      else {
        const slid = this.#slid.map((value) => during(value, 0, 1));
        const numbered = this.#tried.map((wasTried, i) => (wasTried && i !== this.#chosen ? 1 : 0));
        drawChoices(ctx, opening.choices, { isOpen: true, slid, numbered, right: this.#right }, look);
      }
    });
  }
}
