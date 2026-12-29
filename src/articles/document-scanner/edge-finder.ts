import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { countDots, edgeUnder, insideOf, outlineOf, shareOf, type Place } from './edge-count';
import { layerFor, shareOnScreen, strokeEdges } from './edge-marks';
import { edgesAbove } from './edges';
import { asCanvas, fitInside, type Box } from './pictures';
import { subscribe } from './scan-store';
import type { Finding, Pixels, Scan } from './types';

const LOWEST = 10;
const HIGHEST = 200;
/** The border is whole here and the wood's grain is gone, but every letter is still full of edges. */
const OPENING = 60;
const OPENING_SECONDS = 2.2;
const CHART_STEP = 5;
const CHART_POINTS = (HIGHEST - LOWEST) / CHART_STEP + 1;
/** How fast edges that no longer count fade away, per second. */
const FADE = 7;
const DIMMED = 0.42;

interface Page {
  readonly places: readonly Place[];
  readonly inside: Uint8Array;
}

interface Level {
  /** Edges in the text, or in the whole photo when no page was found. */
  readonly dots: number;
  readonly border: number;
}

/** Shows which jumps in brightness count as edges. The markup is in EdgeFinder.astro. */
export class EdgeFinder extends CanvasFigure {
  #photo?: Pixels;
  #finding?: Finding;
  #page?: Page;
  #cutoff = OPENING;
  #dots: Uint8Array = new Uint8Array();
  /** Edges on screen now, and those that just went out. Both are made again when something changes. */
  #lit?: CanvasRenderingContext2D;
  #fading?: CanvasRenderingContext2D;
  #levels: Level[] = [];
  /** Seconds since the opening movement began. */
  #opening?: number;
  #isTouched = false;

  protected setup() {
    this.signal.addEventListener('abort', subscribe((scan) => this.#show(scan)));
    this.#slider.addEventListener(
      'input',
      () => {
        this.#isTouched = true;
        this.#setCutoff(Number(this.#slider.value));
      },
      { signal: this.signal },
    );
  }

  get #slider(): HTMLInputElement {
    return this.find('input[type="range"]');
  }

  #show({ photo, finding }: Scan) {
    if (!photo || !finding || finding === this.#finding) return;
    this.#photo = photo;
    this.#finding = finding;
    const { width, height } = finding.small;
    const quad = finding.isSure ? finding.candidates[0]?.quad : undefined;
    this.#page = quad && { places: outlineOf(quad), inside: insideOf(quad, width, height) };
    this.#dots = new Uint8Array();
    this.#lit = this.#fading = undefined;
    this.#levels = [];
    this.find<HTMLElement>('[data-part="border-lane"]').style.visibility = this.#page ? '' : 'hidden';
    this.setText('goal', this.#page ? 'Lose the text, but keep the border.' : 'How big a change counts as an edge?');
    this.setText('text-name', this.#page ? 'Edges in the text' : 'Edges in the photo');
    this.#setCutoff(this.#cutoff);
  }

  #setCutoff(cutoff: number) {
    this.#cutoff = cutoff;
    if (this.#slider.value !== String(cutoff)) this.#slider.value = String(cutoff);
    this.find<HTMLElement>('[data-part="now"]').style.left = `${((cutoff - LOWEST) / (HIGHEST - LOWEST)) * 100}%`;
    if (!this.#finding) return;
    const before = this.#dots;
    this.#dots = edgesAbove(this.#finding.edges, cutoff);
    this.#fadeOut(before);
    this.#lit = undefined;

    const { dots, border } = this.#measure(this.#dots);
    const percent = Math.floor(border * 100);
    this.setText('text', dots.toLocaleString('en'));
    this.setText('border', `${percent}%`);
    this.#slider.setAttribute('aria-valuetext', `${cutoff} of 255. ${dots} edges, ${percent}% of the border`);
    if (this.#opening === undefined || this.#opening >= OPENING_SECONDS || this.#isTouched) this.#describe(dots, percent);
  }

  #describe(dots: number, percent: number) {
    this.setText('note', this.#noteFor(dots, percent));
  }

  #noteFor(dots: number, percent: number): string {
    if (!this.#page) return "The scanner isn't sure where the page is in this photo, so its border isn't marked.";
    const most = this.#levels[0]?.dots ?? this.#measure(edgesAbove(this.#finding!.edges, LOWEST)).dots;
    const left = dots / Math.max(1, most);
    if (percent === 0 && left < 0.05) return 'Now the text is gone, and so is the whole border.';
    if (left < 0.05 && percent >= 90) return `It works on this photo: the text is almost gone, and ${percent}% of the border is left.`;
    if (left < 0.05) return `The text is almost gone. But so is ${100 - percent}% of the border.`;
    if (percent < 90) return `Plenty of text is left, and ${100 - percent}% of the border is already missing.`;
    if (percent < 97) return 'The border has its first gaps. And the letters are still full of edges.';
    if (this.#cutoff < 35) return 'The border is there, somewhere among the text and the table.';
    return 'The border is whole. But the letters are full of edges too.';
  }

  #measure(dots: Uint8Array): Level {
    if (!this.#page || !this.#finding) return { dots: countDots(dots), border: 0 };
    return {
      dots: countDots(dots, this.#page.inside),
      border: shareOf(edgeUnder(this.#page.places, dots, this.#finding.edges)),
    };
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    const [photo, finding] = [this.#photo, this.#finding];
    if (!photo || !finding) {
      const box = fitInside({ width: 3, height: 4 }, { x: 0, y: 0, width, height });
      ctx.fillStyle = this.colour('sea');
      ctx.fillRect(box.x, box.y, box.width, box.height);
      return;
    }
    this.#open(dt);
    this.#measureNext(finding);

    const box = fitInside(photo, { x: 0, y: 0, width, height });
    ctx.globalAlpha = DIMMED;
    ctx.drawImage(asCanvas(photo), box.x, box.y, box.width, box.height);
    ctx.globalAlpha = 1;
    if (!this.#lit || Math.abs(this.#lit.canvas.width - box.width * devicePixelRatio) > 1) this.#lit = this.#paintEdges(box, finding);
    if (this.#fading) {
      const { canvas } = this.#fading;
      ctx.drawImage(canvas, box.x, box.y, box.width, box.height);
      this.#fading.save();
      this.#fading.setTransform(1, 0, 0, 1, 0, 0);
      this.#fading.globalCompositeOperation = 'destination-out';
      this.#fading.globalAlpha = 1 - Math.exp(-FADE * dt);
      this.#fading.fillRect(0, 0, canvas.width, canvas.height);
      this.#fading.restore();
    }
    ctx.drawImage(this.#lit.canvas, box.x, box.y, box.width, box.height);
  }

  /** On the first look, the cut-off climbs from nothing to where the reader takes over. */
  #open(dt: number) {
    if (this.#isTouched || this.prefersStill || (this.#opening ?? 0) >= OPENING_SECONDS) return;
    if (this.#opening === undefined && shareOnScreen(this.canvas) < 0.6) return;
    this.#opening = (this.#opening ?? 0) + dt;
    const t = Math.min(1, this.#opening / OPENING_SECONDS);
    const cutoff = Math.round(LOWEST + (OPENING - LOWEST) * (1 - (1 - t) ** 2));
    if (cutoff !== this.#cutoff || t === 1) this.#setCutoff(cutoff);
  }

  /** The two charts over the slider: one more point each frame, so no frame is slow. */
  #measureNext({ edges }: Finding) {
    if (this.#levels.length >= CHART_POINTS) return;
    this.#levels = [...this.#levels, this.#measure(edgesAbove(edges, LOWEST + this.#levels.length * CHART_STEP))];
    const most = Math.max(1, this.#levels[0]!.dots);
    this.#drawArea('text-area', this.#levels.map(({ dots }) => dots / most));
    this.#drawArea('border-area', this.#levels.map(({ border }) => border));
  }

  #drawArea(part: string, shares: readonly number[]) {
    const right = ((shares.length - 1) / (CHART_POINTS - 1)) * 100;
    const top = shares.map((share, i) => `L${((i / (CHART_POINTS - 1)) * 100).toFixed(2)} ${(100 - share * 100).toFixed(2)}`);
    this.find(`[data-part="${part}"]`).setAttribute('d', `M0 100${top.join('')}L${right.toFixed(2)} 100Z`);
  }

  /** Keeps a picture of the edges that just stopped counting, so the reader sees them go out. */
  #fadeOut(before: Uint8Array) {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!this.#photo || !this.#finding || this.prefersStill || before.length !== this.#dots.length || width === 0) return;
    const gone = before.map((on, i) => (on && !this.#dots[i] ? 1 : 0));
    const box = fitInside(this.#photo, { x: 0, y: 0, width, height });
    if (!this.#fading || Math.abs(this.#fading.canvas.width - box.width * devicePixelRatio) > 1) {
      this.#fading = layerFor(box.width, box.height);
    }
    this.#fading.strokeStyle = this.colour('sphere');
    this.#fading.lineWidth = 1.2;
    strokeEdges(this.#fading, gone, this.#finding.edges, box.width / this.#finding.small.width);
  }

  #paintEdges(box: Box, { edges, small }: Finding): CanvasRenderingContext2D {
    const layer = layerFor(box.width, box.height);
    const scale = box.width / small.width;
    layer.strokeStyle = this.colour('sphere');
    layer.lineWidth = Math.max(1, scale * 0.95);
    layer.lineCap = 'round';
    strokeEdges(layer, this.#dots, edges, scale);
    if (this.#page) this.#paintBorder(layer, scale, this.#page.places, edgeUnder(this.#page.places, this.#dots, edges));
    return layer;
  }

  /** Green where the border has an edge under it. Where it has none, only small specks show where it should be. */
  #paintBorder(layer: CanvasRenderingContext2D, scale: number, places: readonly Place[], held: Uint8Array) {
    layer.fillStyle = this.colour('ink');
    places.forEach(({ x, y }, i) => {
      if (held[i] || i % 7 !== 0) return;
      layer.beginPath();
      layer.arc(x * scale, y * scale, 1.1, 0, Math.PI * 2);
      layer.fill();
    });
    layer.beginPath();
    places.forEach(({ x, y, cos, sin }, i) => {
      if (!held[i]) return;
      layer.moveTo((x - sin * 0.6) * scale, (y + cos * 0.6) * scale);
      layer.lineTo((x + sin * 0.6) * scale, (y - cos * 0.6) * scale);
    });
    layer.strokeStyle = this.colour('ellipsoid');
    layer.lineWidth = Math.max(3, scale * 2.6);
    layer.stroke();
  }
}
