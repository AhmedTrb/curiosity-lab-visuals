import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import type { Spot } from './types';

type Place = 'paper' | 'side' | 'corner';

/** Where the page starts, as a share of the picture. Everything right of and below it is paper. */
const PAGE: Spot = { x: 0.4, y: 0.4 };
const PLACES: Readonly<Record<Place, Spot>> = {
  paper: { x: 0.72, y: 0.72 },
  side: { x: PAGE.x, y: 0.72 },
  corner: PAGE,
};
const ORDER: readonly Place[] = ['paper', 'side', 'corner'];
const WORDS: Readonly<Record<Place | 'table', string>> = {
  paper: 'Bare paper. Slide the window any way you like, and it shows the same thing.',
  table: 'Bare table. Slide the window any way you like, and it shows the same thing.',
  side: 'A side. Slide along it and nothing changes. Slide across it and everything does.',
  corner: 'A corner! Whichever way the window slides, what it shows changes.',
};
/** Half the window, and how far it slides, as shares of the picture's shorter side. */
const HALF = 0.13;
const SLIDE = 0.075;
const SAMPLES = 40;
/** Below this share of the most that can change, a slide changes nothing. */
const NOTHING = 0.06;
const SECONDS_PER_PLACE = 3.6;
const SLIDES_PER_SECOND = 0.55;
const ARROWS: Readonly<Record<string, Spot>> = {
  ArrowLeft: { x: -0.02, y: 0 },
  ArrowRight: { x: 0.02, y: 0 },
  ArrowUp: { x: 0, y: -0.02 },
  ArrowDown: { x: 0, y: 0.02 },
};
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** A window that slides over the corner of a page and measures how much its view changes. */
export class CornerWindow extends CanvasFigure {
  #at: Spot = PLACES.paper;
  #target: Spot = PLACES.paper;
  #time = 0;
  /** Counts the places shown by themselves. Undefined once the reader takes over. */
  #tour: number | undefined;
  #size = { width: 1, height: 1 };
  #across = 0;
  #down = 0;

  protected setup() {
    const { signal, canvas } = this;
    this.querySelectorAll<HTMLButtonElement>('[data-place]').forEach((button) =>
      button.addEventListener('click', () => this.#go(button.dataset.place as Place), { signal }),
    );
    const point = ({ offsetX, offsetY }: MouseEvent) =>
      this.#move({ x: offsetX / this.#size.width, y: offsetY / this.#size.height });
    canvas.addEventListener('pointerdown', point, { signal });
    this.onDrag((_dx, _dy, event) => point(event));
    canvas.addEventListener(
      'keydown',
      (event) => {
        const step = ARROWS[event.key];
        if (!step) return;
        event.preventDefault();
        this.#move({ x: this.#target.x + step.x, y: this.#target.y + step.y });
      },
      { signal },
    );
    this.#describe();
  }

  protected override onFirstSeen() {
    if (this.prefersStill) return this.#go('corner');
    if (this.#target === PLACES.paper) this.#tour = 0;
    this.#time = 0;
  }

  #go(place: Place) {
    this.#tour = undefined;
    this.#target = PLACES[place];
    this.#describe();
  }

  #move({ x, y }: Spot) {
    this.#tour = undefined;
    this.#target = { x: clamp(x, 0.16, 0.84), y: clamp(y, 0.16, 0.84) };
    this.#at = this.#target;
    this.#describe();
  }

  /** The share of the window whose brightness changes when it slides by (u, v), in pixels. */
  #change(middle: Spot, u: number, v: number): number {
    const { width, height } = this.#size;
    const half = HALF * Math.min(width, height);
    const isPage = (x: number, y: number): boolean => x > PAGE.x * width && y > PAGE.y * height;
    let changed = 0;
    for (let i = 0; i < SAMPLES * SAMPLES; i++) {
      const x = middle.x * width + (((i % SAMPLES) + 0.5) / SAMPLES) * 2 * half - half;
      const y = middle.y * height + ((Math.floor(i / SAMPLES) + 0.5) / SAMPLES) * 2 * half - half;
      if (isPage(x, y) !== isPage(x + u, y + v)) changed++;
    }
    return changed / (SAMPLES * SAMPLES);
  }

  /** How much changes for a slide across and for one down, compared with the most that can. */
  #changes(middle: Spot): readonly [number, number] {
    const slide = SLIDE * Math.min(this.#size.width, this.#size.height);
    const most = SLIDE / (2 * HALF);
    const both = (u: number, v: number): number => (this.#change(middle, u, v) + this.#change(middle, -u, -v)) / 2 / most;
    return [both(slide, 0), both(0, slide)];
  }

  #describe() {
    const [across, down] = this.#changes(this.#target);
    const many = [across, down].filter((change) => change > NOTHING).length;
    const isPaper = this.#target.x > PAGE.x && this.#target.y > PAGE.y;
    const words = many === 2 ? 'corner' : many === 1 ? 'side' : isPaper ? 'paper' : 'table';
    this.setText('words', WORDS[words]);
    this.querySelectorAll<HTMLButtonElement>('[data-place]').forEach((button) =>
      button.setAttribute('aria-pressed', String(this.#target === PLACES[button.dataset.place as Place])),
    );
  }

  #advance(dt: number) {
    this.#time += dt;
    if (this.#tour === undefined || this.#time < (this.#tour + 1) * SECONDS_PER_PLACE) return;
    this.#tour++;
    const place = ORDER[this.#tour];
    if (!place) {
      this.#tour = undefined;
      return;
    }
    this.#target = PLACES[place];
    this.#describe();
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    this.#size = { width, height };
    this.#advance(dt);
    this.#at = { x: this.ease(this.#at.x, this.#target.x, dt), y: this.ease(this.#at.y, this.#target.y, dt) };
    ctx.fillStyle = '#7a5a44';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fbf7ee';
    ctx.fillRect(PAGE.x * width, PAGE.y * height, width, height);

    const [across, down] = this.#changes(this.#at);
    this.#across = this.ease(this.#across, across, dt, 9);
    this.#down = this.ease(this.#down, down, dt, 9);
    this.find<HTMLElement>('[data-bar="across"]').style.width = `${Math.min(1, this.#across) * 100}%`;
    this.find<HTMLElement>('[data-bar="down"]').style.width = `${Math.min(1, this.#down) * 100}%`;
    this.#drawWindow(ctx, width, height);
  }

  #drawWindow(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const short = Math.min(width, height);
    const half = HALF * short;
    const [x, y] = [this.#at.x * width, this.#at.y * height];
    // First across and back, then down and back.
    const turn = this.#time * SLIDES_PER_SECOND;
    const slide = this.prefersStill ? 0 : Math.sin(turn * 2 * Math.PI * 2) * SLIDE * short;
    const isAcross = turn % 1 < 0.5;
    const [dx, dy] = isAcross ? [slide, 0] : [0, slide];
    ctx.strokeStyle = this.colour('paper');
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 2;
    ctx.strokeRect(x - half, y - half, half * 2, half * 2);
    ctx.setLineDash([]);
    ctx.lineWidth = 8;
    ctx.strokeRect(x + dx - half, y + dy - half, half * 2, half * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = this.colour('touch');
    ctx.strokeRect(x + dx - half, y + dy - half, half * 2, half * 2);
  }
}
