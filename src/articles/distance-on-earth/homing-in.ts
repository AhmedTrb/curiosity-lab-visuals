import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { dot, label, line, type Spot } from './canvas-marks';
import { haversineKm, wgs84Km } from './distance';
import { followExamples } from './examples';
import type { Pair } from './points-store';
import { vincentyGuesses } from './vincenty';

const REST_SECONDS = 0.55;
const HOP_SECONDS = 0.6;
const TURN_SECONDS = REST_SECONDS + HOP_SECONDS;
const SIDE_PX = 24;
const SCALE_Y_PX = 96;
/** The scale runs from 100 km on the left to 1 mm on the right, ten times smaller at each power. */
const START_POWER = 5;
const POWERS = 8;
const LANDMARKS = [
  { power: 4, size: '10 km', like: 'a town' },
  { power: 2, size: '100 m', like: 'a street' },
  { power: 0, size: '1 m', like: 'a big step' },
  { power: -2, size: '1 cm', like: 'a fingernail' },
] as const;

interface Guess {
  readonly name: string;
  readonly km: number;
  readonly offMetres: number;
}

/** Six decimals of a kilometre: down to the millimetre. */
const DIGITS = new Intl.NumberFormat('en', { minimumFractionDigits: 6, maximumFractionDigits: 6 });

function describeSize(metres: number): string {
  if (metres >= 1000) return `${(metres / 1000).toFixed(1)} km`;
  if (metres >= 1) return `${metres.toFixed(metres < 10 ? 1 : 0)} m`;
  if (metres >= 0.01) return `${(metres * 100).toFixed(0)} cm`;
  if (metres >= 0.001) return `${(metres * 1000).toFixed(0)} mm`;
  return 'Under 1 mm';
}

/** How many leading characters already match the final answer. */
function settledLength(text: string, answer: string): number {
  if (text.length !== answer.length) return 0;
  const i = [...text].findIndex((character, at) => character !== answer[at]);
  return i === -1 ? text.length : i;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...content: (string | Node)[]) {
  const made = document.createElement(tag);
  made.className = className;
  made.append(...content);
  return made;
}

/** Shows an iterative method settling on its answer. The markup is in HomingIn.astro. */
export class HomingIn extends CanvasFigure {
  #guesses: Guess[] = [];
  #answer = '';
  #isSettled = true;
  /** Seconds since the first guess, or undefined before the reader gets here. */
  #clock?: number;
  #shownRows = 0;

  protected setup() {
    followExamples(this, this.signal, (pair) => this.#showPair(pair));
    this.find('[data-again]').addEventListener('click', () => this.#restart(), { signal: this.signal });
  }

  protected override onFirstSeen() {
    this.#clock = 0;
  }

  #showPair({ a, b }: Pair) {
    const answer = wgs84Km(a, b);
    const { km, settled } = vincentyGuesses(a, b);
    const guess = (name: string, value: number): Guess => ({
      name,
      km: value,
      offMetres: Math.abs(value - answer) * 1000,
    });
    this.#answer = DIGITS.format(answer);
    this.#isSettled = settled;
    this.#guesses = [guess('Sphere', haversineKm(a, b)), ...km.map((value, i) => guess(`Round ${i + 1}`, value))];
    this.#restart();
  }

  #restart() {
    if (this.#clock !== undefined) this.#clock = 0;
    this.#shownRows = 0;
    this.find('tbody').replaceChildren();
    this.setText('note', '');
  }

  protected draw({ ctx, width, dt }: Frame) {
    const last = this.#guesses.length - 1;
    if (this.#clock !== undefined) {
      this.#clock = this.prefersStill ? TURN_SECONDS * last : this.#clock + dt;
    }
    const progress = (this.#clock ?? 0) / TURN_SECONDS;
    const landed = Math.min(last, Math.floor(progress));
    this.#showRows(landed);

    const toX = (metres: number) => {
      const power = Math.log10(Math.max(metres, 10 ** (START_POWER - POWERS)));
      return SIDE_PX + ((START_POWER - power) / POWERS) * (width - SIDE_PX * 2);
    };
    this.#drawScale(ctx, toX);

    const spots = this.#guesses.map(({ offMetres }): Spot => ({ x: toX(offMetres), y: SCALE_Y_PX }));
    for (let i = 1; i <= landed; i += 1) this.#drawHop(ctx, spots[i - 1], spots[i], 1);
    spots.slice(0, landed + 1).forEach((spot) => dot(ctx, spot, 5, this.colour('sea-deep'), this.colour('paper')));

    const hop = ((progress - landed) * TURN_SECONDS - REST_SECONDS) / HOP_SECONDS;
    const isHopping = landed < last && hop > 0;
    const ball = isHopping ? this.#drawHop(ctx, spots[landed], spots[landed + 1], hop) : spots[landed];
    const colour = landed === 0 && !isHopping ? 'sphere' : 'ellipsoid';
    dot(ctx, ball, 10, this.colour(colour), this.colour('paper'));
  }

  #showRows(landed: number) {
    if (this.#clock === undefined || this.#shownRows > landed) return;
    this.find('tbody').append(...this.#guesses.slice(this.#shownRows, landed + 1).map((each) => this.#row(each)));
    this.#shownRows = landed + 1;
    if (this.#shownRows < this.#guesses.length) return;
    this.setText(
      'note',
      this.#isSettled
        ? "The answer has stopped changing. Green digits match GeographicLib's answer."
        : 'These points are almost opposite each other, and this method keeps jumping about. GeographicLib uses a newer method that always settles.',
    );
  }

  #row({ name, km, offMetres }: Guess): HTMLTableRowElement {
    const text = DIGITS.format(km);
    const settled = settledLength(text, this.#answer);
    const heading = element('th', '', name);
    heading.scope = 'row';
    return element(
      'tr',
      'border-b border-sea',
      heading,
      element(
        'td',
        '',
        element('span', 'font-semibold text-ellipsoid', text.slice(0, settled)),
        element('span', 'text-ink-soft', text.slice(settled)),
      ),
      element('td', 'text-right', describeSize(offMetres)),
    );
  }

  /** Draws part of a jump and returns where the ball is. */
  #drawHop(ctx: CanvasRenderingContext2D, from: Spot, to: Spot, amount: number): Spot {
    const height = Math.min(64, 14 + Math.abs(to.x - from.x) * 0.4);
    const spots = Array.from({ length: 25 }, (_, i): Spot => {
      const t = (i / 24) * amount;
      return { x: from.x + (to.x - from.x) * t, y: from.y - 4 * height * t * (1 - t) };
    });
    ctx.globalAlpha = 0.6;
    line(ctx, spots, this.colour('ellipsoid'), 2);
    ctx.globalAlpha = 1;
    return spots[spots.length - 1];
  }

  #drawScale(ctx: CanvasRenderingContext2D, toX: (metres: number) => number) {
    const y = SCALE_Y_PX;
    const halo = this.colour('paper');
    const left = toX(10 ** START_POWER);
    line(ctx, [{ x: left, y }, { x: toX(0), y }], this.colour('sea-deep'), 2);
    LANDMARKS.forEach(({ power, size, like }) => {
      const x = toX(10 ** power);
      line(ctx, [{ x, y: y - 7 }, { x, y: y + 7 }], this.colour('sea-deep'), 2);
      label(ctx, size, { x, y: y + 24 }, { colour: this.colour('ink'), halo });
      label(ctx, like, { x, y: y + 43 }, { colour: this.colour('ink-soft'), halo, size: 14 });
    });
  }
}
