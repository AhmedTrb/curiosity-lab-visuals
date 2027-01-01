import type { Frame } from '../../lib/canvas-figure';
import { label, line, meridian, type Spot } from './earth-marks';
import { during, mix } from './earth-shape';
import { FACTS, SYSTEMS } from './facts';
import { middleOfStrip } from './flat-maps';
import { JOBS } from './pick-one-jobs';
import { cardsFor, fitScale, grow, shapesOf, sizeWords, stripCode, trueSize, type Card, type Shape } from './pick-one-shapes';
import { FOCUS, REMARKS, SHOWN_AT_END, STEPS } from './pick-one-steps';
import { EarthScene } from './earth-scene';
import type { CountryName } from './types';

const CHANGE_SECONDS = 1.8;
/** How strongly the other cards show while one is lit up. */
const DIMMED = 0.3;
/** The outline of the true size is left out where it would lie on top of the drawing. */
const WORTH_COMPARING = 1.15;
const STRIP_REACH: readonly [number, number] = [-55, 88];
/** The words get smaller in a card that is narrower than this. */
const NARROW_PX = 110;
const HOME: CountryName = 'Greenland';

/** A change that the reader asked for. */
interface Choice {
  readonly from: CountryName;
  readonly to: CountryName;
  /** 0 to 1. */
  readonly progress: number;
}

/** A country, how clearly it shows, and how far it is on its way from its true size to each system's drawing. */
interface Shown {
  readonly name: CountryName;
  readonly alpha: number;
  readonly growth: number;
}

/** One country gives way to the next one, which appears at its true size and is then stretched. */
function changeAt({ from, to, progress }: Choice): readonly Shown[] {
  return [
    { name: from, alpha: 1 - during(progress, 0, 0.18), growth: 1 },
    { name: to, alpha: during(progress, 0.15, 0.35), growth: during(progress, 0.4, 1) },
  ];
}

function trace(ctx: CanvasRenderingContext2D, outlines: readonly (readonly Spot[])[], place: (spot: Spot) => Spot) {
  ctx.beginPath();
  for (const outline of outlines) {
    outline.forEach((spot, i) => {
      const { x, y } = place(spot);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
}

/** One country in all five systems at the same scale. The markup is in PickOne.astro. */
export class PickOne extends EarthScene {
  protected readonly steps = STEPS;
  #choice: Choice | undefined;
  #scales = new Map<string, number>();

  protected override setup() {
    super.setup();
    for (const button of this.#buttons) {
      button.addEventListener('click', () => this.#choose(button.dataset.country as CountryName), { signal: this.signal });
    }
  }

  get #buttons() {
    return this.querySelectorAll<HTMLButtonElement>('[data-country]');
  }

  protected override get isMoving(): boolean {
    return this.#choice !== undefined && this.#choice.progress < 1;
  }

  protected override onStep(step: number) {
    this.#choice = undefined;
    this.#press(step === STEPS.length - 1 ? SHOWN_AT_END : HOME);
  }

  #choose(to: CountryName) {
    const from = this.#choice?.to ?? (this.step === STEPS.length - 1 ? SHOWN_AT_END : HOME);
    this.showEnd();
    this.#choice = { from, to, progress: from === to || this.prefersStill ? 1 : 0 };
    this.#press(to);
    this.say(REMARKS[to]);
    this.wake();
  }

  #press(name: CountryName) {
    this.#buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.country === name)));
  }

  #shownAt(step: number, progress: number, dt: number): readonly Shown[] {
    if (step === 0) return [{ name: HOME, alpha: during(progress, 0, 0.15), growth: during(progress, 0.35, 0.95) }];
    if (step < STEPS.length - 1) return [{ name: HOME, alpha: 1, growth: 1 }];
    if (!this.#choice) return changeAt({ from: HOME, to: SHOWN_AT_END, progress });
    this.#choice = { ...this.#choice, progress: Math.min(1, this.#choice.progress + dt / CHANGE_SECONDS) };
    return changeAt(this.#choice);
  }

  protected drawStep({ ctx, width, height, dt }: Frame, step: number, progress: number) {
    const cards = cardsFor(width, height);
    const shown = this.#shownAt(step, progress, dt).filter(({ alpha }) => alpha > 0);
    const arrived = step === 0 ? 1 : during(progress, 0, 0.2);
    for (const card of cards) {
      const lightAt = (when: number) => (FOCUS[when] === undefined || FOCUS[when] === card.system ? 1 : DIMMED);
      const isLit = (when: number) => (FOCUS[when] === card.system ? 1 : 0);
      const before = Math.max(0, step - 1);
      const light = mix(lightAt(before), lightAt(step), arrived);
      const colour = this.colour(SYSTEMS[card.system].colour);
      ctx.save();
      ctx.globalAlpha = light;
      this.#drawFrame(ctx, card, colour, mix(isLit(before), isLit(step), arrived));
      ctx.beginPath();
      ctx.rect(card.x, card.y, card.width, card.height);
      ctx.clip();
      for (const one of shown) this.#drawCountry(ctx, card, one, this.#scaleOf(one.name, cards, width, height), light);
      if (step > 0) {
        const scale = this.#scaleOf(HOME, cards, width, height);
        if (isLit(step)) this.#drawJob(ctx, card, scale, during(progress, 0.2, 0.35), (progress - 0.2) / 0.75, colour);
        else if (isLit(before)) this.#drawJob(ctx, card, scale, 1 - during(progress, 0, 0.12), 1, colour);
      }
      ctx.globalAlpha = light;
      this.#drawWords(ctx, card, shown, colour, light);
      ctx.restore();
    }
  }

  /** All five cards have the same scale, or their sizes couldn't be compared. */
  #scaleOf(name: CountryName, cards: readonly Card[], width: number, height: number): number {
    const key = `${name} ${width} ${height}`;
    const scale = this.#scales.get(key) ?? fitScale(cards, shapesOf(name));
    this.#scales.set(key, scale);
    return scale;
  }

  #drawFrame(ctx: CanvasRenderingContext2D, { x, y, width, height }: Card, colour: string, lit: number) {
    const thickness = mix(1.5, 4, lit);
    ctx.fillStyle = this.colour('sea');
    ctx.globalAlpha *= 0.55;
    ctx.fillRect(x, y, width, height);
    ctx.globalAlpha /= 0.55;
    ctx.strokeStyle = colour;
    ctx.lineWidth = thickness;
    ctx.strokeRect(x + thickness / 2, y + thickness / 2, width - thickness, height - thickness);
  }

  #drawCountry(ctx: CanvasRenderingContext2D, card: Card, { name, alpha, growth }: Shown, scale: number, light: number) {
    const shape = shapesOf(name)[card.system];
    const { middle } = card.room;
    const place = ({ x, y }: Spot): Spot => ({ x: middle.x + x * scale, y: middle.y - y * scale });
    const [amber, ink] = [this.colour('touch'), this.colour('ink')];
    ctx.save();
    ctx.globalAlpha = light * alpha;
    if (card.system === 'strip') this.#drawStrip(ctx, name, shape, growth, place);
    else {
      trace(ctx, grow(shape, growth), place);
      ctx.fillStyle = amber;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (FACTS[name].timesTooBig[card.system] > WORTH_COMPARING) {
        trace(ctx, trueSize(shape, growth), place);
        ctx.globalAlpha *= during(growth, 0, 0.3);
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = this.colour('paper');
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Only the part of the country that lies in the strip is filled. The rest of it is left out as the strip is cut. */
  #drawStrip(ctx: CanvasRenderingContext2D, name: CountryName, shape: Shape, growth: number, place: (spot: Spot) => Spot) {
    const [amber, soft, blue] = [this.colour('touch'), this.colour('ink-soft'), this.colour('sphere')];
    const outlines = grow(shape, growth);
    const middleLng = middleOfStrip(FACTS[name].strip);
    const [west, east] = [middleLng - 3, middleLng + 3].map((lng) => meridian(lng, ...STRIP_REACH).map((from) => place(shape.spotOf(from))));
    const alpha = ctx.globalAlpha;

    trace(ctx, outlines, place);
    ctx.fillStyle = amber;
    ctx.globalAlpha = alpha * (1 - growth);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = soft;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.save();
    ctx.beginPath();
    [...west!, ...[...east!].reverse()].forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.clip();
    trace(ctx, outlines, place);
    ctx.fillStyle = amber;
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = alpha * growth;
    for (const edge of [west!, east!]) line(ctx, edge, { colour: blue, width: 1.5 });
  }

  #drawJob(ctx: CanvasRenderingContext2D, card: Card, scale: number, alpha: number, amount: number, colour: string) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const shape = shapesOf(HOME)[card.system];
    JOBS[card.system]({ ctx, card, shape, scale, amount: Math.max(0, Math.min(1, amount)), colour, ink: this.colour('ink'), paper: this.colour('paper') });
    ctx.restore();
  }

  #drawWords(ctx: CanvasRenderingContext2D, card: Card, shown: readonly Shown[], colour: string, light: number) {
    const halo = this.colour('paper');
    const x = card.x + card.width / 2;
    const size = card.width < NARROW_PX ? 13 : 15;
    const { title, epsg } = SYSTEMS[card.system];
    label(ctx, title, { x, y: card.y + 15 }, { colour, halo, size, bold: true });
    if (card.system !== 'strip') label(ctx, epsg, { x, y: card.y + 32 }, { colour: this.colour('ink-soft'), halo, size: 13 });
    for (const { name, alpha, growth } of shown) {
      ctx.globalAlpha = light * alpha;
      if (card.system === 'strip') label(ctx, stripCode(name), { x, y: card.y + 32 }, { colour: this.colour('ink-soft'), halo, size: 13 });
      ctx.globalAlpha = light * alpha * during(growth, 0.6, 1);
      label(ctx, sizeWords(name, card.system), { x, y: card.y + card.height - 15 }, { colour: this.colour('ink'), halo, size, bold: true });
    }
  }
}
