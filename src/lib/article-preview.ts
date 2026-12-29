import { CanvasFigure, type Frame } from './canvas-figure';

const REWIND_SPEED = 3;

/**
 * A short silent scene beside a question on the home page. It plays once when the reader gets to it,
 * and again when they point at the question or tab to it. Readers who prefer less motion see its last frame.
 */
export abstract class ArticlePreview extends CanvasFigure {
  /** Length of the scene in seconds. Keep it under five, because the reader has no way to pause it. */
  protected abstract readonly duration: number;

  #time = 0;
  #state: 'waiting' | 'playing' | 'rewinding' = 'waiting';
  #loading: 'not yet' | 'started' | 'done' = 'not yet';

  /** Gets whatever the scene draws. Runs when the preview first comes on screen, not when the page opens. */
  protected abstract prepare(): Promise<void>;
  protected abstract drawAt(frame: Frame, time: number): void;

  protected setup() {
    const row = this.closest('li') ?? this;
    const replay = () => {
      if (this.#time < this.duration || this.prefersStill) return;
      this.#state = 'rewinding';
      this.wake();
    };
    row.addEventListener('pointerenter', replay, { signal: this.signal });
    row.addEventListener('focusin', replay, { signal: this.signal });
  }

  protected override onFirstSeen() {
    this.#state = 'playing';
  }

  protected override get isResting(): boolean {
    if (this.#loading !== 'done') return true;
    return this.#state === 'waiting' || (this.#state === 'playing' && this.#time >= this.duration);
  }

  protected draw(frame: Frame) {
    if (this.#loading === 'not yet') this.#load();
    if (this.#loading !== 'done') return;
    this.#advance(frame.dt);
    this.drawAt(frame, this.#time);
  }

  #load() {
    this.#loading = 'started';
    this.prepare().then(
      () => {
        this.#loading = 'done';
        this.wake();
      },
      (error: unknown) => console.error(`${this.localName}: could not get the preview ready`, error),
    );
  }

  #advance(dt: number) {
    if (this.prefersStill) this.#time = this.duration;
    else if (this.#state === 'playing') this.#time = Math.min(this.duration, this.#time + dt);
    else if (this.#state === 'rewinding') {
      this.#time = Math.max(0, this.#time - dt * REWIND_SPEED);
      if (this.#time === 0) this.#state = 'playing';
    }
  }
}
