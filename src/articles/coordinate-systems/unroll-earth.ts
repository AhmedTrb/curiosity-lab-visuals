import type { Frame } from '../../lib/canvas-figure';
import { countryShape } from './country-shapes';
import { arrow, drawPath, drawShape, label, line, parallel } from './earth-marks';
import { during, mix, placeOnCanvas, vecOnCanvas } from './earth-shape';
import { drawEarth } from './earth-sheet';
import type { Skin } from './earth-skin';
import { MIDDLES, SYSTEMS } from './facts';
import { clamp } from './flat-maps';
import { EarthScene } from './earth-scene';
import type { EarthView, Place } from './types';
import { EQUAL_AREA_TOP, flatShape, KM2_PER_SQUARE, SQUARE_SIDE, squaresIn } from './unroll-earth-areas';
import { CAPTION_ROOM, viewAt } from './unroll-earth-camera';
import { drawRealSize, faded } from './unroll-earth-marks';
import { keptMoment, momentAt, type Moment } from './unroll-earth-moments';
import { KEPT_SENTENCES, STEPS, type Kept } from './unroll-earth-steps';
import { boundsOf, letterSize } from './unroll-earth-views';

const SKIN: Skin = { lit: {} };
/** The circle that is compared with the Equator. It is exactly half as long. */
const HALF_CIRCLE = 60;
/** Open sea, where the true size of Greenland is shown on the web map and on the equal-area map. */
const REAL_SIZE_AT = { web: { lat: 4, lng: -26 }, equalArea: { lat: 28, lng: -44 } };
const SWITCH_SECONDS = 1.6;
const CLOSE_SECONDS = 0.7;

const mixPlaces = (from: Place, to: Place, amount: number): Place => ({ lat: mix(from.lat, to.lat, amount), lng: mix(from.lng, to.lng, amount) });
const thousands = (value: number) => value.toLocaleString('en-GB');

/** The Earth becomes a barrel, a sheet, and then one of two maps: right shape or right size. */
export class UnrollEarth extends EarthScene {
  protected readonly steps = STEPS;
  /** What the reader chose. Before that, the story decides what is drawn. */
  #kept: Kept | undefined;
  /** 0 is the map with the right shape, 1 the one with the right size. Changes steadily, and is smoothed when drawn. */
  #amount = 1;
  #close = 1;
  #realShape: ReturnType<typeof flatShape> | undefined;
  #squares: readonly ReturnType<typeof squaresIn>[] | undefined;

  protected override get skins() {
    return [SKIN];
  }

  protected override get isMoving(): boolean {
    return this.#kept !== undefined && (this.#amount !== this.#goal || this.#close !== 0);
  }

  get #goal(): number {
    return this.#kept === 'shape' ? 0 : 1;
  }

  protected override setup() {
    super.setup();
    for (const kept of ['shape', 'size'] as const) {
      this.find(`[data-kept="${kept}"]`).addEventListener('click', () => this.#keep(kept), { signal: this.signal });
    }
  }

  protected override onStep(step: number) {
    this.#kept = undefined;
    this.#press(step === 2 || step === 3 ? 'shape' : step >= 4 ? 'size' : undefined);
  }

  #keep(kept: Kept) {
    const isFirst = this.#kept === undefined;
    const [webStep, isClose] = [this.step === 2 || this.step === 3, this.step === STEPS.length - 1];
    this.showEnd();
    if (isFirst) {
      this.#amount = webStep ? 0 : 1;
      this.#close = isClose ? 1 : 0;
    }
    this.#kept = kept;
    this.#press(kept);
    this.say(KEPT_SENTENCES[kept]);
    this.wake();
  }

  #press(kept: Kept | undefined) {
    for (const button of this.querySelectorAll<HTMLElement>('[data-kept]')) {
      button.setAttribute('aria-pressed', String(button.dataset.kept === kept));
    }
  }

  protected drawStep(frame: Frame, step: number, progress: number) {
    if (this.#kept) this.#moveOn(frame.dt);
    const moment = this.#kept ? keptMoment(during(this.#amount, 0, 1), during(this.#close, 0, 1)) : momentAt(step, progress);
    this.#drawMoment(frame, moment);
  }

  #moveOn(dt: number) {
    const towards = (value: number, goal: number, seconds: number) => {
      if (this.prefersStill) return goal;
      return goal > value ? Math.min(goal, value + dt / seconds) : Math.max(goal, value - dt / seconds);
    };
    this.#close = towards(this.#close, 0, CLOSE_SECONDS);
    // The camera steps back first, so that the reader sees the whole map change.
    if (this.#close === 0) this.#amount = towards(this.#amount, this.#goal, SWITCH_SECONDS);
  }

  #drawMoment({ ctx, width, height }: Frame, moment: Moment) {
    const size = letterSize(width, height);
    const view = viewAt(width, height, moment);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height - CAPTION_ROOM);
    ctx.clip();
    drawEarth(ctx, view, SKIN);
    drawShape(ctx, view, countryShape('Greenland'), { fill: this.colour('touch'), line: { colour: this.colour('ink'), width: 1.5 } });
    faded(ctx, moment.circles, () => this.#drawCircles(ctx, view));
    faded(ctx, moment.guides, () => this.#drawGuides(ctx, view));
    faded(ctx, moment.tiles, () => this.#drawTiles(ctx, view, moment.splits));
    faded(ctx, moment.squares, () => this.#drawSquares(ctx, view, { counted: moment.counted, size }));
    faded(ctx, moment.tooWide, () => this.#sayTooWide(ctx, view, size));
    faded(ctx, moment.tooBig, () => this.#sayTooBig(ctx, view, size));
    faded(ctx, moment.squashed, () => this.#saySquashed(ctx, view, size));
    faded(ctx, moment.realSize, () => this.#drawRealSize(ctx, view, { moment, size }));
    ctx.restore();
    this.#drawCaptions(ctx, { x: width / 2, y: height - CAPTION_ROOM / 2 }, { moment, size });
  }

  #drawCircles(ctx: CanvasRenderingContext2D, view: EarthView) {
    const colour = this.colour('ink');
    drawPath(ctx, view, parallel(0, view.middleLng - 180, view.middleLng + 180), { colour, width: 4 });
    drawPath(ctx, view, parallel(HALF_CIRCLE, view.middleLng - 180, view.middleLng + 180), { colour, width: 4 });
  }

  /** Two lines straight up from the ends of the Equator, for the upper circle to grow to. */
  #drawGuides(ctx: CanvasRenderingContext2D, view: EarthView) {
    const { x, y } = view.centre;
    const top = placeOnCanvas({ lat: HALF_CIRCLE, lng: view.middleLng + 90 }, view).y;
    for (const end of [x - view.radius, x + view.radius]) {
      line(ctx, [{ x: end, y }, { x: end, y: top }], { colour: this.colour('ink'), width: 1.5, dash: [4, 6] });
    }
  }

  /** The squares of a web map. Every zoom level cuts each of them into four. */
  #drawTiles(ctx: CanvasRenderingContext2D, view: EarthView, splits: number) {
    const half = Math.PI * view.radius;
    const { x, y } = view.centre;
    const look = { colour: this.colour('flat'), width: 2.5 };
    ctx.strokeStyle = look.colour;
    ctx.lineWidth = look.width;
    ctx.strokeRect(x - half, y - half, 2 * half, 2 * half);
    // Every new line grows from the middle of the squares that it cuts.
    for (const level of [0, 1]) {
      const grown = clamp(splits - level);
      if (grown === 0) continue;
      const side = (2 * half) / 2 ** level;
      const reach = (side / 2) * grown;
      for (let row = 0; row < 2 ** level; row++) {
        for (let column = 0; column < 2 ** level; column++) {
          const middle = { x: x - half + (column + 0.5) * side, y: y - half + (row + 0.5) * side };
          line(ctx, [{ x: middle.x - reach, y: middle.y }, { x: middle.x + reach, y: middle.y }], look);
          line(ctx, [{ x: middle.x, y: middle.y - reach }, { x: middle.x, y: middle.y + reach }], look);
        }
      }
    }
  }

  #drawSquares(ctx: CanvasRenderingContext2D, view: EarthView, { counted, size }: { counted: number; size: number }) {
    const colour = this.colour('east-west');
    const side = SQUARE_SIDE * view.radius;
    const gap = Math.min(0.5, side * 0.09);
    const { x: middleX, y: middleY } = view.centre;
    const [width, height] = [ctx.canvas.clientWidth, ctx.canvas.clientHeight];
    const top = vecOnCanvas({ x: 0, y: EQUAL_AREA_TOP, z: 1 }, view).y;
    ctx.save();
    ctx.globalAlpha *= 0.28;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = middleX % side; x < width; x += side) {
      ctx.moveTo(x, Math.max(0, top));
      ctx.lineTo(x, height);
    }
    for (let y = top; y < height; y += side) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
    ctx.restore();

    this.#squares ??= (['Greenland', 'Algeria'] as const).map((name) => squaresIn(countryShape(name)));
    drawShape(ctx, view, countryShape('Algeria'), { line: { colour: this.colour('ink'), width: 1.5 } });
    this.#squares.forEach((squares, i) => {
      const name = i === 0 ? 'Greenland' : 'Algeria';
      const filled = Math.round(squares.length * counted);
      ctx.fillStyle = colour;
      for (const { x, y } of squares.slice(0, filled)) ctx.fillRect(middleX + x * view.radius + gap, middleY - y * view.radius + gap, side - 2 * gap, side - 2 * gap);
      const { middle, bottom } = boundsOf(countryShape(name), view);
      this.#write(ctx, name, { x: middle, y: bottom + size }, size, 'sea');
      this.#write(ctx, `${filled} squares`, { x: middle, y: bottom + size * 2.3 }, size, 'sea');
    });
  }

  #sayTooWide(ctx: CanvasRenderingContext2D, view: EarthView, size: number) {
    const { left, right, bottom, middle } = boundsOf(countryShape('Greenland'), view);
    const y = bottom + size * 0.8;
    const look = { colour: this.colour('ink'), width: 3 };
    arrow(ctx, { x: middle, y }, { x: left, y }, look);
    arrow(ctx, { x: middle, y }, { x: right, y }, look);
    this.#write(ctx, 'too wide', { x: middle, y: y + size * 1.1 }, size, 'sea');
  }

  #sayTooBig(ctx: CanvasRenderingContext2D, view: EarthView, size: number) {
    const { right, top, bottom } = boundsOf(countryShape('Greenland'), view);
    this.#write(ctx, '16 × too big', { x: right + size * 0.4, y: mix(top, bottom, 0.55) }, size, 'sea', 'left');
  }

  #saySquashed(ctx: CanvasRenderingContext2D, view: EarthView, size: number) {
    const { top, middle } = boundsOf(countryShape('Greenland'), view);
    this.#write(ctx, 'right size, wrong shape', { x: middle, y: top - size * 1.1 }, size, 'paper');
  }

  #drawRealSize(ctx: CanvasRenderingContext2D, view: EarthView, { moment, size }: { moment: Moment; size: number }) {
    this.#realShape ??= flatShape(countryShape('Greenland'), MIDDLES.Greenland);
    const at = placeOnCanvas(mixPlaces(REAL_SIZE_AT.web, REAL_SIZE_AT.equalArea, moment.press), view);
    drawRealSize(ctx, this.#realShape, at, view.radius, { fill: this.colour('touch'), line: this.colour('ink') });
    const words = moment.press > 0 ? 'its real shape' : 'its real size';
    this.#write(ctx, words, { x: at.x, y: at.y + view.radius * 0.24 + size * 0.6 }, size, 'sea');
  }

  #drawCaptions(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, { moment, size }: { moment: Moment; size: number }) {
    const { web, equalArea } = SYSTEMS;
    const level = Math.round(moment.splits);
    const count = 4 ** level;
    const captions = [
      { alpha: moment.halfAsLong, text: 'The upper circle is half as long', colour: 'ink' },
      { alpha: moment.equallyLong, text: 'Now both are equally long', colour: 'ink' },
      { alpha: moment.webName, text: `${web.title}, ${web.epsg}`, colour: web.colour },
      { alpha: moment.tiles, text: `Zoom ${level}: ${count} ${count === 1 ? 'square' : 'squares'}`, colour: web.colour },
      { alpha: moment.equalAreaName, text: `${equalArea.title}, ${equalArea.epsg}`, colour: equalArea.colour },
      { alpha: moment.squares, text: `Each square: ${thousands(KM2_PER_SQUARE)} km² of ground`, colour: equalArea.colour },
    ];
    for (const { alpha, text, colour } of captions) {
      faded(ctx, alpha, () => label(ctx, text, at, { colour: this.colour(colour), halo: this.colour('paper'), size: size + 1, bold: true }));
    }
  }

  #write(ctx: CanvasRenderingContext2D, text: string, at: { x: number; y: number }, size: number, halo: string, align: 'left' | 'center' = 'center') {
    label(ctx, text, at, { colour: this.colour('ink'), halo: this.colour(halo), size, bold: true, align });
  }
}
