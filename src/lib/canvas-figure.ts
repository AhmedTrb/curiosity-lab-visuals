const MAX_FRAME_SECONDS = 0.05;
/** How much of the drawing must be on screen before its opening animation starts. */
const SEEN_RATIO = 0.75;

export interface Frame {
  readonly ctx: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  /** Seconds since the last frame. */
  readonly dt: number;
}

/**
 * A custom element that draws on the <canvas> inside it. It redraws only while it is on screen,
 * keeps the canvas sharp on dense displays, and removes its listeners when it leaves the page.
 */
export abstract class CanvasFigure extends HTMLElement {
  #abort = new AbortController();
  #colours = new Map<string, string>();
  #request = 0;
  #lastTime = 0;
  #wasSeen = false;
  #isVisible = false;
  #observers: { disconnect(): void }[] = [];
  #stillness = matchMedia('(prefers-reduced-motion: reduce)');

  protected abstract setup(): void;
  protected abstract draw(frame: Frame): void;
  /** Runs once, when the reader first gets to the drawing. */
  protected onFirstSeen(): void {}
  /** Canvas pixels per CSS pixel. A drawing that fills the screen can ask for fewer. */
  protected get sharpness(): number {
    return devicePixelRatio;
  }
  /** Say true when the picture won't change by itself, and frames stop until `wake()`. */
  protected get isResting(): boolean {
    return false;
  }

  connectedCallback() {
    this.#abort = new AbortController();
    this.setup();

    const sizes = new ResizeObserver(() => this.#fitCanvas());
    sizes.observe(this.canvas);
    const views = new IntersectionObserver(([entry]) => this.#onView(entry), { threshold: [0, SEEN_RATIO] });
    views.observe(this.canvas);
    this.#observers = [sizes, views];
  }

  disconnectedCallback() {
    this.#abort.abort();
    this.#observers.forEach((observer) => observer.disconnect());
    cancelAnimationFrame(this.#request);
    this.#request = 0;
  }

  /** Ends every listener and subscription when the element leaves the page. */
  protected get signal(): AbortSignal {
    return this.#abort.signal;
  }

  /** True when the reader has asked their device for less motion. */
  protected get prefersStill(): boolean {
    return this.#stillness.matches;
  }

  protected get canvas(): HTMLCanvasElement {
    return this.find('canvas');
  }

  protected find<T extends Element>(selector: string): T {
    const element = this.querySelector<T>(selector);
    if (!element) throw new Error(`${this.localName}: missing element "${selector}"`);
    return element;
  }

  protected setText(part: string, text: string) {
    const element = this.find(`[data-text="${part}"]`);
    if (element.textContent !== text) element.textContent = text;
  }

  /** A theme colour from global.css, such as `colour('sphere')`. */
  protected colour(name: string): string {
    const known = this.#colours.get(name);
    if (known) return known;
    const value = getComputedStyle(this).getPropertyValue(`--color-${name}`).trim();
    this.#colours.set(name, value);
    return value;
  }

  /** Moves a value smoothly towards its target, or at once for readers who prefer less motion. */
  protected ease(value: number, target: number, dt: number, speed = 5): number {
    if (this.prefersStill || Math.abs(target - value) < 1e-4) return target;
    return value + (target - value) * (1 - Math.exp(-speed * dt));
  }

  /** Reports drags over the canvas in pixels. Vertical swipes on a touch screen still scroll. */
  protected onDrag(listener: (dx: number, dy: number, event: PointerEvent) => void) {
    const { canvas, signal } = this;
    let last: { x: number; y: number } | undefined;
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        canvas.setPointerCapture(event.pointerId);
        last = { x: event.clientX, y: event.clientY };
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (!last) return;
        listener(event.clientX - last.x, event.clientY - last.y, event);
        last = { x: event.clientX, y: event.clientY };
      },
      { signal },
    );
    const stop = () => {
      last = undefined;
    };
    canvas.addEventListener('pointerup', stop, { signal });
    canvas.addEventListener('pointercancel', stop, { signal });
  }

  #onView(entry: IntersectionObserverEntry | undefined) {
    if (!entry) return;
    this.#isVisible = entry.isIntersecting;
    this.wake();
    if (!this.#isVisible) {
      cancelAnimationFrame(this.#request);
      this.#request = 0;
    }
    if (!this.#wasSeen && entry.intersectionRatio >= SEEN_RATIO) {
      this.#wasSeen = true;
      this.onFirstSeen();
      this.wake();
    }
  }

  /** Starts the frames again after a rest. */
  protected wake() {
    if (!this.#isVisible || this.#request) return;
    this.#lastTime = performance.now();
    this.#request = requestAnimationFrame(this.#tick);
  }

  #fitCanvas() {
    const { canvas } = this;
    canvas.width = Math.round(canvas.clientWidth * this.sharpness);
    canvas.height = Math.round(canvas.clientHeight * this.sharpness);
    // A new size empties the canvas, so it is drawn again before the reader sees it.
    if (this.#isVisible) this.#paint(0);
  }

  #tick = (time: number) => {
    const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, time - this.#lastTime) / 1000);
    this.#lastTime = time;
    this.#paint(dt);
    this.#request = this.isResting ? 0 : requestAnimationFrame(this.#tick);
  };

  #paint(dt: number) {
    const { canvas } = this;
    const ctx = canvas.getContext('2d');
    if (ctx && canvas.width > 0) {
      ctx.setTransform(this.sharpness, 0, 0, this.sharpness, 0, 0);
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      this.draw({ ctx, width: canvas.clientWidth, height: canvas.clientHeight, dt });
    }
  }
}
