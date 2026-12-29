import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { cutter } from './clean-up-cutter';
import { findLosses, type Losses } from './clean-up-losses';
import { shrink } from './edges';
import { asCanvas, fitInside, type Box } from './pictures';
import { hasNoPage, NO_PAGE_WORDS, subscribe } from './scan-store';
import type { CleanPage, Pixels, Scan } from './types';

type Way = 'cutoff' | 'light';

/** Enough to see and count lost ink and paper, and small enough to redo on every frame. */
const CUTOFF_SIZE = 720;
const SWEEP_FROM = 40;
/** How far the opening cut-off sits between where paper starts to go black and where the last ink comes back. */
const START_SHARE = 0.25;
/** Seconds from one stop to the next. */
const STEP_SECONDS = 1.1;
/** From this width up, all three pictures fit side by side. */
const THREE_ABREAST = 600;
const SIGN_ROOM = 56;
const TOP = 6;

/** One page, with everything worked out from it. */
interface Shown {
  readonly page: Pixels;
  /** The page in black and white at a cut-off. */
  readonly cut: (cutoff: number) => Pixels;
  readonly clean: CleanPage;
  readonly light: HTMLCanvasElement;
  readonly losses: Losses;
  readonly isPage: boolean;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const clamp = (t: number): number => Math.min(1, Math.max(0, t));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Black or white with one cut-off, and then dividing by the light. The markup is in CleanUp.astro. */
export class ScanCleanUp extends CanvasFigure {
  #shown?: Shown;
  #seen?: CleanPage;
  #way: Way = 'cutoff';
  /** 0 is the cut-off, 1 is removing the light. */
  #turned = 0;
  #cutoff = SWEEP_FROM;
  #cutoffTarget = SWEEP_FROM;
  #hasChosen = false;
  /** 0 is the photo, 1 the light on its own, 2 the clean page. */
  #step = 0;
  #stepTarget = 0;
  #blackWhite = document.createElement('canvas');
  #blackWhiteOf = '';
  #version = 0;

  protected setup() {
    const options = { signal: this.signal };
    for (const button of this.querySelectorAll<HTMLButtonElement>('[data-way]')) {
      button.addEventListener('click', () => this.#choose(button.dataset.way as Way), options);
    }
    for (const button of this.querySelectorAll<HTMLButtonElement>('[data-step]')) {
      button.addEventListener(
        'click',
        () => {
          this.#stepTarget = Number(button.dataset.step);
          this.#describe();
        },
        options,
      );
    }
    this.#cutoffSlider.addEventListener(
      'input',
      () => {
        this.#hasChosen = true;
        this.#cutoff = this.#cutoffTarget = Number(this.#cutoffSlider.value);
        this.#describe();
      },
      options,
    );
    this.#stepSlider.addEventListener(
      'input',
      () => {
        this.#step = this.#stepTarget = Number(this.#stepSlider.value) / 100;
        this.#describe();
      },
      options,
    );
    this.#cutoffSlider.value = String(SWEEP_FROM);
    this.#stepSlider.value = '0';
    this.signal.addEventListener('abort', subscribe((scan) => this.#show(scan)));
    this.#describe();
  }

  protected override onFirstSeen() {
    this.#aim();
  }

  get #cutoffSlider(): HTMLInputElement {
    return this.find('[data-slider="cutoff"]');
  }
  get #stepSlider(): HTMLInputElement {
    return this.find('[data-slider="step"]');
  }

  /** Until the reader slides, the cut-off sits where both failures are plain to see. */
  #aim() {
    if (this.#hasChosen || !this.#shown) return;
    const { keepsInkFrom, keepsPaperTo } = this.#shown.losses;
    this.#cutoffTarget = Math.round(mix(keepsPaperTo, keepsInkFrom, START_SHARE));
    this.#describe();
  }

  #choose(way: Way) {
    if (way === 'light' && this.#way !== 'light') {
      this.#step = 0;
      this.#stepTarget = 2;
    }
    this.#way = way;
    this.#describe();
  }

  #show(scan: Scan) {
    const { flat, clean } = scan;
    if (!flat || !clean || clean === this.#seen) return;
    this.#seen = clean;
    const small = shrink(flat.page, CUTOFF_SIZE);
    this.#shown = {
      page: flat.page,
      cut: cutter(small),
      clean,
      light: tinted(clean.light, this.colour('flat')),
      losses: findLosses(small, shrink(clean.page, CUTOFF_SIZE)),
      isPage: !hasNoPage(scan),
    };
    this.#version++;
    const { keepsInkFrom, keepsPaperTo } = this.#shown.losses;
    this.find<HTMLElement>('[data-bar="ink"]').style.width = `${(keepsInkFrom / 255) * 100}%`;
    this.find<HTMLElement>('[data-bar="paper"]').style.width = `${(1 - keepsPaperTo / 255) * 100}%`;
    this.#aim();
    this.#describe();
  }

  #describe() {
    for (const button of this.querySelectorAll<HTMLElement>('[data-way]')) {
      button.setAttribute('aria-pressed', String(button.dataset.way === this.#way));
    }
    for (const button of this.querySelectorAll<HTMLElement>('[data-step]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.step) === Math.round(this.#stepTarget)));
    }
    for (const panel of this.querySelectorAll<HTMLElement>('[data-panel]')) {
      panel.classList.toggle('invisible', panel.dataset.panel !== this.#way);
    }
    this.setText('cutoff', String(Math.round(this.#cutoffTarget)));
    this.setText('words', this.#words());
    this.#stepSlider.setAttribute('aria-valuetext', ['The photo', 'The light', 'The clean page'][Math.round(this.#stepTarget)]!);
  }

  #words(): string {
    if (!this.#shown) return 'Waiting for the page…';
    if (!this.#shown.isPage) return NO_PAGE_WORDS;
    if (this.#way === 'cutoff') return cutoffWords(this.#shown.losses, this.#cutoffTarget);
    return [
      'The flat page, exactly as the camera saw it.',
      'Only the light. In each small patch, the brightest bits are bare paper, and they show how much light fell there.',
      'Divide each spot by the light that fell on it. Shaded paper and bright paper both come out white, and the ink stays, though pale ink comes out a little paler.',
    ][Math.round(this.#stepTarget)]!;
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    const shown = this.#shown;
    if (!shown) return;
    this.#move(dt);
    ctx.imageSmoothingQuality = 'high';
    const isWide = width >= THREE_ABREAST;
    const room = isWide ? (width - 2 * SIGN_ROOM) / 3 : Math.min(width * 0.72, width - 80);
    const size = fitInside(shown.page, { x: 0, y: TOP, width: room, height: height - 2 * TOP });
    // Slots stay at the same distance, and a narrow screen moves along with the step.
    const pitch = size.width + SIGN_ROOM;
    const turned = smooth(this.#turned);
    if (turned < 1) {
      ctx.globalAlpha = 1 - turned;
      this.#drawCutoff(ctx, width, height, size, shown, isWide);
    }
    if (turned > 0) {
      ctx.globalAlpha = turned;
      const pan = isWide ? 1 : smoothStep(this.#step);
      this.#drawLight(ctx, { ...size, x: (width - size.width) / 2 - pan * pitch }, pitch, shown, turned);
    }
    ctx.globalAlpha = 1;
  }

  #move(dt: number) {
    this.#turned = this.ease(this.#turned, this.#way === 'light' ? 1 : 0, dt, 9);
    if (this.#cutoff !== this.#cutoffTarget) {
      const next = this.ease(this.#cutoff, this.#cutoffTarget, dt, 2.2);
      this.#cutoff = Math.abs(next - this.#cutoffTarget) < 0.5 ? this.#cutoffTarget : next;
      this.#cutoffSlider.value = String(Math.round(this.#cutoff));
    }
    if (this.#way === 'light' && this.#step !== this.#stepTarget) {
      const left = this.#stepTarget - this.#step;
      const most = this.prefersStill ? 2 : dt / STEP_SECONDS;
      this.#step += Math.sign(left) * Math.min(Math.abs(left), most);
      this.#stepSlider.value = String(Math.round(this.#step * 100));
    }
  }

  /** The page as photographed beside its black-and-white copy, or only the copy where there is no room for both. */
  #drawCutoff(ctx: CanvasRenderingContext2D, width: number, height: number, size: Box, shown: Shown, isWide: boolean) {
    const cutoff = Math.round(this.#cutoff);
    const key = `${this.#version} ${cutoff}`;
    if (key !== this.#blackWhiteOf) {
      this.#blackWhiteOf = key;
      const { width: w, height: h, data } = shown.cut(cutoff);
      if (this.#blackWhite.width !== w) this.#blackWhite.width = w;
      if (this.#blackWhite.height !== h) this.#blackWhite.height = h;
      this.#blackWhite.getContext('2d')?.putImageData(new ImageData(data, w, h), 0, 0);
    }
    if (isWide) {
      const left = (width - 2 * size.width - SIGN_ROOM) / 2;
      ctx.drawImage(asCanvas(shown.page), left, size.y, size.width, size.height);
      this.#drawBlackWhite(ctx, { ...size, x: left + size.width + SIGN_ROOM });
      return;
    }
    const box = fitInside(shown.page, { x: 1, y: TOP, width: width - 2, height: height - 2 * TOP });
    this.#drawBlackWhite(ctx, box);
  }

  #drawBlackWhite(ctx: CanvasRenderingContext2D, { x, y, width, height }: Box) {
    ctx.drawImage(this.#blackWhite, x, y, width, height);
    // Blackened paper would melt into the dark site without its edge.
    ctx.strokeStyle = this.colour('ink-soft');
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 0.5, y - 0.5, width + 1, height + 1);
  }

  /** The light slides off the photo to the second place, then the clean page slides out from under it to the third. */
  #drawLight(ctx: CanvasRenderingContext2D, first: Box, pitch: number, shown: Shown, alpha: number) {
    const [off, out] = [smooth(clamp(this.#step)), smooth(clamp(this.#step - 1))];
    const { y, width, height } = first;
    const lightX = first.x + off * pitch;
    ctx.drawImage(asCanvas(shown.page), first.x, y, width, height);
    if (out > 0) ctx.drawImage(asCanvas(shown.clean.page), first.x + mix(1, 2, out) * pitch, y, width, height);
    if (off > 0) {
      ctx.globalAlpha = alpha * clamp(off * 5);
      ctx.drawImage(shown.light, lightX, y, width, height);
    }
    this.#drawSign(ctx, '÷', first.x + pitch - SIGN_ROOM / 2, y + height / 2, alpha * clamp((off - 0.85) / 0.15));
    this.#drawSign(ctx, '=', first.x + 2 * pitch - SIGN_ROOM / 2, y + height / 2, alpha * clamp((out - 0.85) / 0.15));
  }

  #drawSign(ctx: CanvasRenderingContext2D, sign: string, x: number, y: number, alpha: number) {
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = this.colour('ink');
    ctx.font = `400 44px ${getComputedStyle(this.canvas).fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sign, x, y);
  }
}

/** Eased between stops, and still at each of them. */
function smoothStep(step: number): number {
  const whole = Math.min(1, Math.floor(step));
  return whole + smooth(clamp(step - whole));
}

/** The light in its real brightness, with a little of the colour that light has in this article. */
function tinted(light: Pixels, colour: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = light.width;
  canvas.height = light.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.drawImage(asCanvas(light), 0, 0);
  ctx.globalCompositeOperation = 'color';
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, light.width, light.height);
  return canvas;
}

function cutoffWords({ keepsInkFrom, keepsPaperTo, paperGone }: Losses, cutoff: number): string {
  const losesInk = cutoff < keepsInkFrom;
  const losesPaper = cutoff > keepsPaperTo;
  const share = Math.max(1, Math.round(paperGone(cutoff) * 100));
  if (losesInk && losesPaper) return `Wrong twice: the darkest ${share}% of the paper has turned black, and some of the ink is still missing.`;
  if (losesInk) return 'The paper is all white, but the palest ink has gone with it. Slide up to get it back.';
  if (losesPaper) return `All the ink is there, but ${share}% of the paper has turned black. Slide down to save it.`;
  return `This page is lit evenly, so a cut-off from ${keepsInkFrom} to ${keepsPaperTo} does work. A shadow is what breaks it.`;
}
