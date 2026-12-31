import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { lineEnds } from './hough';
import { asCanvas, fitInside, type Box } from './pictures';
import type { Quad, Scan, Spot } from './types';
import { methodInUse, subscribeNear, toggleCover, useMethod, type Method, type Methods } from './methods-store';
import type { Comparison } from './methods.worker';

const GAP = 16;
const DIMMED = 0.5;
/** Seconds until the clues are drawn, and then until the outline is. */
const CLUES = 1.3;
const OUTLINE = 0.9;
/** Found corners may differ this much from the page, compared with the photo's width. */
const SAME_PAGE = 0.02;
const FAINTEST = 0.15;

const clamp = (t: number): number => Math.min(1, Math.max(0, t));

/** Lines and corners on the same photo, side by side. */
export class TwoMethods extends CanvasFigure {
  #methods: Methods | undefined;
  #shown: Comparison | undefined;
  /** Seconds since these results started to be drawn. */
  #time = 0;
  #wasSeen = false;

  protected setup() {
    const { signal } = this;
    this.find('[data-part="cover"]').addEventListener('click', toggleCover, { signal });
    this.querySelectorAll<HTMLButtonElement>('[data-use]').forEach((button) =>
      button.addEventListener('click', () => useMethod(button.dataset.use as Method), { signal }),
    );
    subscribeNear(this, signal, (methods) => this.#follow(methods));
  }

  protected override onFirstSeen() {
    this.#wasSeen = true;
    this.#time = 0;
  }

  #follow(methods: Methods) {
    this.#methods = methods;
    const next = methods.isCovered ? methods.covered : methods.plain;
    if (next !== this.#shown) {
      this.#shown = next;
      this.#time = 0;
    }
    this.#describe(methods);
  }

  #describe(methods: Methods) {
    const { plain, isCovered, hasFailed } = methods;
    const cover = this.find<HTMLButtonElement>('[data-part="cover"]');
    cover.disabled = !(plain?.byLines.quad ?? plain?.byCorners.quad);
    cover.setAttribute('aria-pressed', String(isCovered));
    const inUse = methodInUse(methods);
    this.querySelectorAll<HTMLButtonElement>('[data-use]').forEach((button) => {
      const method = button.dataset.use as Method;
      button.disabled = !(method === 'lines' ? plain?.byLines.quad : plain?.byCorners.quad);
      button.setAttribute('aria-pressed', String(method === inUse));
    });
    const shown = this.#shown;
    const wait = hasFailed ? "Couldn't run" : 'Working';
    this.setText('lines-found', shown ? this.#verdict(shown.byLines.quad, methods) : wait);
    this.setText('corners-found', shown ? this.#verdict(shown.byCorners.quad, methods) : wait);
  }

  #verdict(quad: Quad | undefined, { plain, isCovered, scan }: Methods): string {
    if (!quad) return 'Found no page';
    const page = plain?.byLines.quad ?? plain?.byCorners.quad;
    if (!isCovered || !page || !scan.finding) return 'Found a page';
    const furthest = Math.max(...quad.map(({ x, y }, i) => Math.hypot(x - page[i]!.x, y - page[i]!.y)));
    return furthest < SAME_PAGE * scan.finding.small.width ? 'Found the same page' : 'Found the wrong shape';
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    const scan = this.#methods?.scan;
    if (!scan?.photo || !scan.finding) return;
    if (this.#wasSeen && this.#shown) this.#time += dt;
    if (this.prefersStill) this.#time = CLUES + OUTLINE;
    const room = (width - GAP) / 2;
    const clues = clamp(this.#time / CLUES);
    const outline = clamp((this.#time - CLUES) / OUTLINE);
    for (const method of ['lines', 'corners'] as const) {
      const box = fitInside(scan.photo, { x: method === 'lines' ? 0 : room + GAP, y: 0, width: room, height });
      this.#drawPhoto(ctx, scan, box);
      if (!this.#shown) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(box.x, box.y, box.width, box.height);
      ctx.clip();
      const scale = box.width / scan.finding.small.width;
      const place = ({ x, y }: Spot): Spot => ({ x: box.x + x * scale, y: box.y + y * scale });
      if (method === 'lines') this.#drawLines(ctx, scan, clues * (1 - 0.6 * outline), clues, place);
      else this.#drawCorners(ctx, clues * (1 - 0.4 * outline), clues, place);
      this.#drawOutline(ctx, method === 'lines' ? this.#shown.byLines.quad : this.#shown.byCorners.quad, outline, place);
      ctx.restore();
    }
  }

  #drawPhoto(ctx: CanvasRenderingContext2D, scan: Scan, box: Box) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(asCanvas(scan.photo!), box.x, box.y, box.width, box.height);
    ctx.globalAlpha = DIMMED;
    ctx.fillStyle = this.colour('paper');
    ctx.fillRect(box.x, box.y, box.width, box.height);
    ctx.globalAlpha = 1;
    const cover = this.#shown?.cover;
    if (!cover) return;
    const scale = box.width / scan.finding!.small.width;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(box.x + cover.x * scale, box.y + cover.y * scale, cover.radius * scale, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgb(196 146 118)';
    ctx.fill();
    ctx.restore();
  }

  /** The lines grow from their middle. More votes make a line brighter. */
  #drawLines(ctx: CanvasRenderingContext2D, scan: Scan, opacity: number, grown: number, place: (spot: Spot) => Spot) {
    const { width, height } = scan.finding!.small;
    const lines = this.#shown!.byLines.lines;
    const most = Math.max(1, ...lines.map(({ votes }) => votes));
    ctx.strokeStyle = this.colour('north-south');
    ctx.lineWidth = 1.5;
    for (const line of lines) {
      const ends = lineEnds(line, width, height);
      if (!ends) continue;
      const [a, b] = [place(ends[0]), place(ends[1])];
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      ctx.globalAlpha = opacity * Math.max(FAINTEST, (line.votes / most) ** 2);
      ctx.beginPath();
      ctx.moveTo(middle.x + (a.x - middle.x) * grown, middle.y + (a.y - middle.y) * grown);
      ctx.lineTo(middle.x + (b.x - middle.x) * grown, middle.y + (b.y - middle.y) * grown);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  #drawCorners(ctx: CanvasRenderingContext2D, opacity: number, grown: number, place: (spot: Spot) => Spot) {
    const { peaks, longEdged } = this.#shown!.byCorners.finding;
    ctx.fillStyle = this.colour('flat');
    const dot = (spot: Spot, size: number) => {
      const { x, y } = place(spot);
      ctx.beginPath();
      ctx.arc(x, y, size, 0, 2 * Math.PI);
      ctx.fill();
    };
    ctx.globalAlpha = opacity * 0.6;
    peaks.slice(0, Math.round(peaks.length * grown)).forEach((peak) => dot(peak, 1.5));
    ctx.globalAlpha = opacity;
    longEdged.slice(0, Math.round(longEdged.length * grown)).forEach((corner) => dot(corner, 3.5));
    ctx.globalAlpha = 1;
  }

  /** Runs round the page, side by side. */
  #drawOutline(ctx: CanvasRenderingContext2D, quad: Quad | undefined, done: number, place: (spot: Spot) => Spot) {
    if (!quad || done === 0) return;
    ctx.strokeStyle = this.colour('ellipsoid');
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    const start = place(quad[0]);
    ctx.moveTo(start.x, start.y);
    for (let i = 0; i < 4; i++) {
      const part = clamp(done * 4 - i);
      if (part === 0) break;
      const [a, b] = [place(quad[i]!), place(quad[(i + 1) % 4]!)];
      ctx.lineTo(a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part);
    }
    ctx.stroke();
  }
}
