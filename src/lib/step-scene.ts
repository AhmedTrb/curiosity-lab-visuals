import { CanvasFigure, type Frame } from './canvas-figure';

/** How long a picture stays after its movement, at least. */
const HOLD_SECONDS = 2;
const SECONDS_PER_WORD = 0.32;
/** How far away the reader still is when the scene gets what it needs. */
const LOAD_MARGIN = '800px';

export interface Step {
  readonly sentence: string;
  /** Seconds the movement takes. The sentence then stays for at least 2 more. */
  readonly seconds: number;
}

/** `waiting`: the reader isn't here yet. `stepping`: plays this one step, then pauses. */
export type Mode = 'waiting' | 'playing' | 'stepping' | 'paused';

/** Where a scene is. */
export interface Moment {
  readonly step: number;
  /** Seconds since the step began. */
  readonly seconds: number;
  readonly mode: Mode;
}

export const START: Moment = { step: 0, seconds: 0, mode: 'waiting' };

/** Seconds that a step's last picture stays, so that its sentence can be read. */
export function holdOf({ sentence, seconds }: Step): number {
  return Math.max(HOLD_SECONDS, sentence.split(/\s+/).length * SECONDS_PER_WORD - seconds);
}

const hasMoved = (steps: readonly Step[], { step, seconds }: Moment) => seconds >= steps[step]!.seconds;

export function progressOf(steps: readonly Step[], moment: Moment): number {
  return hasMoved(steps, moment) ? 1 : moment.seconds / steps[moment.step]!.seconds;
}

export function isAtEnd(steps: readonly Step[], moment: Moment): boolean {
  return moment.step === steps.length - 1 && hasMoved(steps, moment);
}

export function advance(steps: readonly Step[], moment: Moment, dt: number): Moment {
  if (moment.mode === 'waiting' || moment.mode === 'paused') return moment;
  const later = { ...moment, seconds: moment.seconds + dt };
  if (!hasMoved(steps, later)) return later;
  if (moment.mode === 'stepping' || isAtEnd(steps, later)) return { ...later, seconds: steps[later.step]!.seconds, mode: 'paused' };
  const current = steps[later.step]!;
  return later.seconds >= current.seconds + holdOf(current) ? { step: later.step + 1, seconds: 0, mode: 'playing' } : later;
}

/** Back and Next. A paused scene plays the new step and pauses again. */
export function go(steps: readonly Step[], { step, mode }: Moment, change: number): Moment {
  const next = Math.max(0, Math.min(steps.length - 1, step + change));
  return { step: next, seconds: 0, mode: mode === 'playing' ? 'playing' : 'stepping' };
}

/** The middle button: Pause, Play, or Play again. */
export function togglePlay(steps: readonly Step[], moment: Moment): Moment {
  if (isAtEnd(steps, moment)) return { step: 0, seconds: 0, mode: 'playing' };
  if (moment.mode === 'playing') return { ...moment, mode: 'paused' };
  if (hasMoved(steps, moment)) return { step: moment.step + 1, seconds: 0, mode: 'playing' };
  return { ...moment, mode: 'playing' };
}

/**
 * A drawing that tells a story by itself, one sentence per step. It needs a <canvas> and <StepControls> inside it.
 * It starts when the reader gets there, and stops while it is off screen. For readers who prefer less motion
 * nothing plays: every step shows its last picture, and Next moves on.
 */
export abstract class StepScene extends CanvasFigure {
  protected abstract readonly steps: readonly Step[];

  #moment: Moment = START;
  #isReady = false;
  #isFinished = false;
  /** True when `load()` failed: there is no picture to play. */
  #hasFailed = false;
  /** The step that `onStep` was last told about. */
  #known = 0;
  #said: string | undefined;

  /** Draws any moment. `progress` is 0 to 1 within the step. The same input must always give the same picture. */
  protected abstract drawStep(frame: Frame, step: number, progress: number): void;
  /** Called once after the last step has played. What is inside <StepControls> has just been shown. */
  protected onFinished(): void {}
  /** Called when another step begins, also when the reader goes back or starts again. */
  protected onStep(_step: number): void {}
  /** Gets what the drawing needs. Nothing is drawn before it has finished. */
  protected async load(): Promise<void> {}
  /** What the reader is told when `load()` fails. */
  protected describeProblem(_error: unknown): string {
    return "This picture couldn't be loaded. Check your connection and reload the page.";
  }
  /** Say true while something the reader did is still moving after the last step. Otherwise, frames stop. */
  protected get isMoving(): boolean {
    return false;
  }

  /** True once the last step has played, and from then on. */
  protected get isFinished(): boolean {
    return this.#isFinished;
  }

  protected get step(): number {
    return this.#moment.step;
  }

  /** Goes to the last picture at once. Call it when the reader uses the extra control, because they may have gone back. */
  protected showEnd() {
    const step = this.steps.length - 1;
    this.#set({ step, seconds: this.steps[step]!.seconds, mode: 'paused' });
  }

  /** Replaces the sentence until another step begins. */
  protected say(sentence: string) {
    this.#said = sentence;
    this.#describe();
  }

  /** Call `super.setup()` first when you replace this. */
  protected setup() {
    const { signal } = this;
    const onClick = (part: string, action: () => Moment) =>
      this.find(`[data-part="${part}"]`).addEventListener('click', () => this.#set(action()), { signal });
    onClick('back', () => go(this.steps, this.#moment, -1));
    onClick('next', () => go(this.steps, this.#moment, 1));
    onClick('play', () => (this.prefersStill ? { step: 0, seconds: 0, mode: 'paused' } : togglePlay(this.steps, this.#moment)));
    this.#describe();

    const nearby = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        nearby.disconnect();
        void this.#load();
      },
      { rootMargin: LOAD_MARGIN },
    );
    nearby.observe(this);
    signal.addEventListener('abort', () => nearby.disconnect());
  }

  protected override onFirstSeen() {
    if (this.#moment.mode === 'waiting') this.#set({ ...this.#moment, mode: 'playing' });
  }

  protected override get isResting(): boolean {
    if (!this.#isReady) return true;
    const isPlaying = this.#moment.mode === 'playing' || this.#moment.mode === 'stepping';
    return !(isPlaying && !this.prefersStill) && !this.isMoving;
  }

  protected draw(frame: Frame) {
    if (!this.#isReady) return;
    if (!this.prefersStill) this.#moment = advance(this.steps, this.#moment, frame.dt);
    this.#settle();
    this.drawStep(frame, this.#moment.step, this.#progress);
  }

  get #progress(): number {
    return this.prefersStill ? 1 : progressOf(this.steps, this.#moment);
  }

  get #hasEnded(): boolean {
    return this.#moment.step === this.steps.length - 1 && this.#progress === 1;
  }

  async #load() {
    try {
      await this.load();
      if (this.signal.aborted) return;
      // The first picture gets a turn of its own.
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (this.signal.aborted) return;
      this.#isReady = true;
      this.#settle();
      this.wake();
    } catch (error) {
      this.#hasFailed = true;
      this.#describe();
      console.error(`${this.localName}: could not get ready`, error);
      this.setText('problem', this.describeProblem(error));
      this.find('[data-part="problem"]').removeAttribute('hidden');
    }
  }

  #set(moment: Moment) {
    this.#moment = moment;
    this.#settle();
    this.wake();
  }

  /** Brings everything around the drawing in line with the moment. */
  #settle() {
    if (this.#moment.step !== this.#known) {
      this.#known = this.#moment.step;
      this.#said = undefined;
      this.onStep(this.#known);
    }
    this.#describe();
    if (this.#isFinished || !this.#isReady || !this.#hasEnded) return;
    this.#isFinished = true;
    const extra = this.querySelector('[data-part="extra"]');
    extra?.classList.remove('invisible');
    extra?.removeAttribute('inert');
    this.onFinished();
  }

  #describe() {
    const { step, mode } = this.#moment;
    const [last, isStill] = [this.steps.length - 1, this.prefersStill];
    this.setText('sentence', this.#said ?? this.steps[step]!.sentence);
    this.setText('count', `${step + 1}/${last + 1}`);
    this.setText('spoken-count', `Step ${step + 1} of ${last + 1}`);

    const words = this.#hasFailed ? 'Play' : isStill ? 'Start again' : this.#hasEnded ? 'Play again' : mode === 'playing' ? 'Pause' : 'Play';
    this.setText('play', words);
    this.#allow('back', step > 0 && !this.#hasFailed);
    this.#allow('next', step < last && !this.#hasFailed);
    // Last, because it may hand the keyboard to Next.
    this.#allow('play', !(isStill && step === 0) && !this.#hasFailed);
  }

  /** A button that is switched off loses the keyboard, so the one next to it takes over. */
  #allow(part: 'back' | 'next' | 'play', isAllowed: boolean) {
    const button = this.find<HTMLButtonElement>(`[data-part="${part}"]`);
    if (button.disabled === !isAllowed) return;
    const hadFocus = button === document.activeElement;
    button.disabled = !isAllowed;
    if (!hadFocus || isAllowed) return;
    const neighbour = part === 'play' ? 'next' : !this.prefersStill ? 'play' : part === 'back' ? 'next' : 'back';
    this.find<HTMLButtonElement>(`[data-part="${neighbour}"]`).focus();
  }
}
