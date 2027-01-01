import type { Frame } from '../../lib/canvas-figure';
import { StepScene } from '../../lib/step-scene';
import { boardOf, drawWholePuzzle } from './beat-the-computer-drawing';
import { answer, isAnswered, isOver, newGame, nextQuestion, optionsFor, scoreOf, type Game } from './beat-the-computer-game';
import { answerWords, QUESTION, remarkOn, scoreWords, STEPS } from './beat-the-computer-steps';
import { candidateAt, choicesFor, drawChoices, gapWords, spaceAt, type Choices } from './choices-drawing';
import { clamp, during } from './moves';
import { faded, inSpace } from './piece-drawing';
import { loadPuzzle, puzzleProblem } from './puzzle-data';
import type { LargePuzzle, Look, SideId } from './types';

const ASK_SECONDS = 1.6;
/** With a wrong pick, it goes back and the right one comes after it. */
const RIGHT_SECONDS = 1.8;
const WRONG_SECONDS = 4.6;

interface Question { readonly side: SideId; readonly choices: Choices; readonly right: number }

const ENDING = STEPS.length - 1;

/**
 * A game: one side of the big puzzle with its four best candidates, and then more of them. The first step lasts as long
 * as the game, and nothing in it is given away by itself. The last step is the ending. The markup is in BeatTheComputer.astro.
 */
export class BeatTheComputer extends StepScene {
  protected readonly steps = STEPS;
  #puzzle: LargePuzzle | undefined;
  #questions: readonly Question[] = [];
  #game: Game = newGame(0);
  /** Nothing while the question is open, and when the reader asked for the answer instead of choosing. */
  #pick: number | undefined;
  /** 0 to 1: the question or the answer that is coming in. */
  #shown = 0;
  #hasStarted = false;

  protected override async load() {
    const puzzle = await loadPuzzle('large');
    this.#puzzle = puzzle;
    boardOf(puzzle);
    this.#questions = puzzle.rounds.map((side, i) => {
      const { options, right } = optionsFor(puzzle.partners[side]!, i);
      return { side, choices: choicesFor(puzzle, side, options), right };
    });
    this.#game = newGame(this.#questions.length);
    this.#settle();
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  protected override setup() {
    super.setup();
    const { canvas, signal } = this;
    this.#letters.forEach((button, i) => button.addEventListener('click', () => this.#choose(i), { signal }));
    this.#another.addEventListener('click', () => this.#ask(), { signal });
    // Next gives the answer first, and only then goes on. It is caught here, before the button itself hears of it.
    this.addEventListener('click', (event) => this.#beforeNext(event), { signal, capture: true });
    canvas.addEventListener('click', (event) => this.#chooseAt(event), { signal });
    canvas.addEventListener('pointermove', (event) => (canvas.style.cursor = this.#candidateUnder(event) === undefined ? '' : 'pointer'), { signal });
  }

  /** The scene doesn't start to play by itself. Only the first question comes in. */
  protected override onFirstSeen() {
    this.#hasStarted = true;
    this.wake();
  }

  get #letters() {
    return this.querySelectorAll<HTMLButtonElement>('[data-choice]');
  }

  get #another() {
    return this.find<HTMLButtonElement>('[data-part="another"]');
  }

  get #question(): Question | undefined {
    return this.#questions[this.#game.at];
  }

  get #isOpen(): boolean {
    return this.step !== ENDING && !isAnswered(this.#game);
  }

  protected override get isMoving(): boolean {
    return this.step !== ENDING && this.#hasStarted && this.#shown < 1;
  }

  protected override onStep(step: number) {
    // First, because the next line already switches a button off.
    this.#keepKeyboard(step === ENDING ? 'back' : 'next');
    // Going back from the ending shows the last answer again.
    if (step !== ENDING) this.say(this.#remark());
    this.#settle();
  }

  /** Back or Next is switched off at either end, and the other one takes over the keyboard. */
  #keepKeyboard(part: 'back' | 'next') {
    const other = this.find<HTMLButtonElement>(`[data-part="${part === 'back' ? 'next' : 'back'}"]`);
    if (document.activeElement !== other) return;
    queueMicrotask(() => this.find<HTMLButtonElement>(`[data-part="${part}"]`).focus());
  }

  #beforeNext(event: Event) {
    const isNext = event.target instanceof Element && event.target.closest('[data-part="next"]') !== null;
    if (!isNext || !this.#isOpen || !this.#question) return;
    event.stopPropagation();
    this.#finish(undefined);
  }

  #candidateUnder(event: MouseEvent): number | undefined {
    const question = this.#question;
    return question && this.#isOpen ? candidateAt(question.choices, spaceAt(this.canvas.getBoundingClientRect(), event)) : undefined;
  }

  #chooseAt(event: MouseEvent) {
    const candidate = this.#candidateUnder(event);
    if (candidate !== undefined) this.#choose(candidate);
  }

  #choose(candidate: number) {
    if (this.#isOpen && this.#question) this.#finish(candidate);
  }

  /** Shows the answer. Without a pick, the point goes to the computer. */
  #finish(pick: number | undefined) {
    this.#game = answer(this.#game, pick === this.#question!.right);
    this.#pick = pick;
    this.#show();
  }

  #ask() {
    if (this.#questions.length === 0) return;
    this.#game = isOver(this.#game) ? newGame(this.#questions.length) : nextQuestion(this.#game);
    this.#pick = undefined;
    // From the ending, the way to the game is one step back.
    if (this.step === ENDING) this.find<HTMLButtonElement>('[data-part="back"]').click();
    this.#show();
    this.#letters[0]?.focus({ preventScroll: true });
  }

  #show() {
    this.#hasStarted = true;
    this.#shown = this.prefersStill ? 1 : 0;
    this.say(this.#remark());
    this.#settle();
    this.wake();
  }

  /** What to say about the question or its answer. */
  #remark(): string {
    const question = this.#question;
    if (!question || !isAnswered(this.#game)) return this.#game.at === 0 ? STEPS[0]!.sentence : QUESTION;
    const words = question.choices.candidates.map(({ letter, gap }) => ({ letter, gap: gapWords(gap) }));
    const computer = words[question.right]!;
    if (this.#pick !== undefined) return remarkOn(words[this.#pick]!, computer);
    const gaps = question.choices.candidates.map(({ gap }, i) => (i === question.right ? Infinity : gap));
    return answerWords(computer, words[gaps.indexOf(Math.min(...gaps))]!);
  }

  /** Brings the buttons and the score in line with the game. */
  #settle() {
    const isOpen = this.#isOpen;
    const another = this.#another;
    const hadFocus = [...this.#letters].some((button) => button === document.activeElement);
    another.disabled = isOpen;
    this.#letters.forEach((button, i) => {
      button.disabled = !isOpen;
      button.setAttribute('aria-pressed', String(i === this.#pick));
    });
    // A button that is switched off loses the keyboard, so the one to press next takes over.
    if (hadFocus && !isOpen) another.focus({ preventScroll: true });
    this.setText('another', this.#questions.length > 0 && isOver(this.#game) ? 'New game' : 'Another side');
    this.setText('score', scoreWords(scoreOf(this.#game)));
  }

  protected drawStep({ ctx, width, height, dt }: Frame, step: number, progress: number) {
    const [puzzle, question] = [this.#puzzle, this.#question];
    if (!puzzle || !question) return;
    const look: Look = { colour: (name) => this.colour(name), font: getComputedStyle(this).fontFamily };
    inSpace(ctx, width, height, () => {
      if (step === ENDING) drawEnding(ctx, puzzle, question, this.#pick, progress, look);
      else this.#drawGame(ctx, question, dt, look);
    });
  }

  #drawGame(ctx: CanvasRenderingContext2D, question: Question, dt: number, look: Look) {
    const hasAnswer = isAnswered(this.#game);
    const pick = this.#pick ?? question.right;
    const seconds = !hasAnswer ? ASK_SECONDS : pick === question.right ? RIGHT_SECONDS : WRONG_SECONDS;
    if (this.prefersStill) this.#shown = 1;
    else if (this.#hasStarted) this.#shown = clamp(this.#shown + dt / seconds);
    if (hasAnswer) drawAnswer(ctx, question, pick, this.#shown, look);
    else drawQuestion(ctx, question.choices, this.#shown, look);
  }
}

/** The pair that was just found goes to its place in the whole puzzle. */
function drawEnding(ctx: CanvasRenderingContext2D, puzzle: LargePuzzle, question: Question, pick: number | undefined, progress: number, look: Look) {
  const { side, choices, right } = question;
  faded(ctx, 1 - during(progress, 0, 0.14), () => drawAnswer(ctx, question, pick ?? right, 1, look));
  drawWholePuzzle(ctx, puzzle, choices, { hero: side >> 2, partner: puzzle.partners[side]![0]!.side >> 2, right }, progress, look);
}

function drawQuestion(ctx: CanvasRenderingContext2D, choices: Choices, progress: number, look: Look) {
  drawChoices(ctx, choices, { arrived: clamp(progress / 0.5), marked: clamp((progress - 0.4) / 0.6), isOpen: true }, look);
}

/** The pick slides over. If it is wrong, it goes back and the right one takes its place. Then the other gaps appear. */
function drawAnswer(ctx: CanvasRenderingContext2D, { choices, right }: Question, pick: number, progress: number, look: Look) {
  const isRight = pick === right;
  const numbers = during(progress, 0.8, 1);
  const slid = choices.candidates.map((_, i) => {
    if (isRight) return i === pick ? during(progress, 0.05, 0.6) : 0;
    if (i === pick) return during(progress, 0, 0.2) - during(progress, 0.5, 0.66);
    return i === right ? during(progress, 0.62, 0.84) : 0;
  });
  const numbered = choices.candidates.map((_, i) => (i === right ? 0 : i === pick ? during(progress, 0.5, 0.66) : numbers));
  drawChoices(ctx, choices, { slid, numbered, right, crossed: isRight ? undefined : pick }, look);
}
