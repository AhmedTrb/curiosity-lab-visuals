import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { asCanvas, fitInside, type Box } from './pictures';
import type { Quad, Spot } from './types';
import type { CornerFinding } from './corner-sets';
import { subscribeNear, type Methods } from './methods-store';

/** The steps from a picture to a page, in order. */
const MAP = 0;
const BEST = 1;
const LONG = 2;
const SETS = 3;
const SECONDS_PER_STEP = 4;
const FIRST_COUNT = 60;
const DIMMED = 0.55;
/** Lifts faint scores, because the strongest corners score thousands of times higher. */
const HEAT_CURVE = 0.25;
const SAME_CORNER = 6;
const FADE_SPEED = 6;

/** From a map of corners to the one set of four that is the page. */
export class CornerFinder extends CanvasFigure {
  #methods: Methods | undefined;
  #finding: CornerFinding | undefined;
  #heat: HTMLCanvasElement | undefined;
  #step = MAP;
  #count = FIRST_COUNT;
  #set = 0;
  #shownCount = 0;
  /** How visible each step's layer is. */
  #fades = [0, 0, 0, 0];
  /** Seconds in this step while the steps play by themselves. Undefined once the reader takes over. */
  #playing: number | undefined;
  #wasSeen = false;

  protected setup() {
    const { signal } = this;
    this.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((button) =>
      button.addEventListener('click', () => this.#open(Number(button.dataset.step)), { signal }),
    );
    this.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((button) =>
      button.addEventListener(
        'click',
        () => {
          this.#set = Number(button.dataset.set);
          this.#open(SETS);
        },
        { signal },
      ),
    );
    this.#slider.addEventListener(
      'input',
      () => {
        this.#playing = undefined;
        this.#count = Number(this.#slider.value);
        this.#describe();
      },
      { signal },
    );
    subscribeNear(this, signal, (methods) => this.#follow(methods));
    this.#describe();
  }

  protected override onFirstSeen() {
    this.#wasSeen = true;
    this.#play();
  }

  get #slider(): HTMLInputElement {
    return this.find('[data-slider="count"]');
  }

  #play() {
    if (!this.#wasSeen || !this.#finding || this.#playing !== undefined || this.#step !== MAP) return;
    if (this.prefersStill) this.#open(SETS);
    else this.#playing = 0;
  }

  #follow(methods: Methods) {
    this.#methods = methods;
    const finding = methods.plain?.byCorners.finding;
    if (finding !== this.#finding) {
      this.#finding = finding;
      this.#heat = finding && this.#drawHeat(finding.scores, methods.scan.finding!.small.width);
      this.#playing = undefined;
      this.#step = MAP;
      this.#set = 0;
      this.#fades = [0, 0, 0, 0];
      this.#slider.max = String(Math.max(1, finding?.peaks.length ?? FIRST_COUNT));
      this.#count = Math.min(FIRST_COUNT, finding?.peaks.length ?? FIRST_COUNT);
      this.#slider.value = String(this.#count);
      this.#play();
    }
    this.#describe();
  }

  #open(step: number) {
    this.#playing = undefined;
    this.#step = step;
    this.#describe();
  }

  /** Coral where the picture looks like a corner, and blue where it looks like an edge. */
  #drawHeat(scores: Float32Array, width: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = scores.length / width;
    const pen = canvas.getContext('2d');
    if (!pen) return canvas;
    const colourOf = (name: string): Uint8ClampedArray => {
      pen.fillStyle = this.colour(name);
      pen.fillRect(0, 0, 1, 1);
      return pen.getImageData(0, 0, 1, 1).data;
    };
    const [corner, edge] = [colourOf('flat'), colourOf('sphere')];
    const most = scores.reduce((top, score) => Math.max(top, score), 1e-9);
    const picture = pen.createImageData(canvas.width, canvas.height);
    scores.forEach((score, i) => {
      picture.data.set((score > 0 ? corner : edge).subarray(0, 3), i * 4);
      picture.data[i * 4 + 3] = 255 * Math.min(1, (Math.abs(score) / most) ** HEAT_CURVE);
    });
    pen.putImageData(picture, 0, 0);
    return canvas;
  }

  #describe() {
    const finding = this.#finding;
    this.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((button) => {
      button.disabled = !finding;
      button.setAttribute('aria-pressed', String(Number(button.dataset.step) === this.#step));
    });
    this.#slider.disabled = !finding;
    this.find('[data-panel="count"]').classList.toggle('invisible', this.#step !== BEST);
    this.find('[data-panel="sets"]').classList.toggle('invisible', this.#step !== SETS);
    this.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((button, i) => {
      const set = finding?.sets[i];
      button.hidden = !set;
      button.setAttribute('aria-pressed', String(i === this.#set));
      if (set) button.textContent = `Set ${i + 1}: ${Math.round(set.score * 100)}%`;
    });
    this.setText('count', String(this.#count));
    this.setText('words', this.#words());
  }

  #words(): string {
    const finding = this.#finding;
    if (this.#methods?.hasFailed) return "The corners couldn't be worked out. Try another photo.";
    if (!finding) return 'Looking for corners.';
    const { peaks, longEdged, sets } = finding;
    const page = sets[0];
    switch (this.#step) {
      case MAP:
        return 'The window has visited every pixel. Orange looks like a corner, and blue like an edge.';
      case BEST: {
        if (!page) return `The ${this.#count} strongest corners.`;
        const inside = this.#countPageCorners(page.corners, peaks.slice(0, this.#count));
        const share = inside === 4 ? "All four of the page's corners are" : `${inside === 0 ? 'None' : `Only ${inside}`} of the page's four corners ${inside === 1 ? 'is' : 'are'}`;
        return `The ${this.#count} strongest corners. ${share} among them. The rest are mostly other things.`;
      }
      case LONG:
        return `Letters are small, so their edges soon stop. Only ${longEdged.length} of the ${peaks.length} corners have two long, straight edges.`;
      default:
        return this.#describeSet();
    }
  }

  #describeSet(): string {
    const set = this.#finding?.sets[this.#set];
    if (!set) return 'No four corners made a page. The line method may still find it.';
    const start = `${Math.round(set.score * 100)}% of this outline has a real edge under it.`;
    if (set.isGuessed) return `${start} One corner can't be seen, so it's where the edges of the others cross.`;
    if (this.#finding?.sets.length === 1) return `${start} It's the only set that fits together, so this is the page.`;
    return this.#set === 0 ? `${start} That's the best set, so this is the page.` : `${start} It isn't the best set.`;
  }

  #countPageCorners(corners: Quad, among: readonly Spot[]): number {
    return corners.filter(({ x, y }) => among.some((spot) => Math.hypot(spot.x - x, spot.y - y) < SAME_CORNER)).length;
  }

  #advance(dt: number) {
    if (this.#playing === undefined) return;
    this.#playing += dt;
    if (this.#playing < SECONDS_PER_STEP) return;
    this.#step++;
    this.#playing = this.#step === SETS ? undefined : 0;
    this.#describe();
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    const scan = this.#methods?.scan;
    if (!scan?.photo || !scan.finding) return;
    this.#advance(dt);
    const box = fitInside(scan.photo, { x: 0, y: 0, width, height });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(asCanvas(scan.photo), box.x, box.y, box.width, box.height);
    if (!this.#finding || !this.#heat) return;
    this.#fades = this.#fades.map((fade, step) => this.ease(fade, step === this.#step ? 1 : 0, dt, FADE_SPEED));
    const [map, best, long, sets] = this.#fades as [number, number, number, number];
    ctx.globalAlpha = DIMMED * Math.max(map, best, long, sets);
    ctx.fillStyle = this.colour('paper');
    ctx.fillRect(box.x, box.y, box.width, box.height);
    ctx.globalAlpha = map;
    ctx.drawImage(this.#heat, box.x, box.y, box.width, box.height);

    const scale = box.width / scan.finding.small.width;
    this.#shownCount = this.ease(this.#shownCount, this.#step >= BEST ? this.#count : 0, dt, 4);
    ctx.fillStyle = this.colour('flat');
    this.#drawDots(ctx, this.#finding.peaks.slice(0, Math.round(this.#shownCount)), box, scale, best, 3);
    this.#drawDots(ctx, this.#finding.longEdged, box, scale, Math.max(long, sets * 0.6), 5);
    this.#drawSet(ctx, box, scale, sets);
    ctx.globalAlpha = 1;
  }

  #drawDots(ctx: CanvasRenderingContext2D, spots: readonly Spot[], box: Box, scale: number, opacity: number, size: number) {
    if (opacity < 0.01) return;
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    for (const { x, y } of spots) {
      ctx.moveTo(box.x + x * scale + size, box.y + y * scale);
      ctx.arc(box.x + x * scale, box.y + y * scale, size, 0, 2 * Math.PI);
    }
    ctx.fill();
  }

  #drawSet(ctx: CanvasRenderingContext2D, box: Box, scale: number, opacity: number) {
    const set = this.#finding?.sets[this.#set];
    if (!set || opacity < 0.01) return;
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = this.colour('ellipsoid');
    ctx.lineWidth = 4;
    ctx.beginPath();
    set.corners.forEach(({ x, y }, i) => {
      const [px, py] = [box.x + x * scale, box.y + y * scale];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
  }
}
