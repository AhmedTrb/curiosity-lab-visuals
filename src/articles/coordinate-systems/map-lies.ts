import type { Frame } from '../../lib/canvas-figure';
import { countryShape } from './country-shapes';
import { drawShape, dot, label, type Spot } from './earth-marks';
import { during, isRound, mix, placeAt, placeOnCanvas } from './earth-shape';
import { drawEarth } from './earth-sheet';
import type { Skin } from './earth-skin';
import { FACTS, MIDDLES } from './facts';
import { carry, clamp, WEB_EDGE } from './flat-maps';
import { momentAt, timesOnWebMap, webMapSouth, type Moment } from './map-lies-moments';
import { describeSize, NORTHMOST, SOUTHMOST, STEPS, labelForSize } from './map-lies-steps';
import { listenForTouch } from './map-lies-touch';
import { EarthScene } from './earth-scene';
import type { EarthView, Place, Ring } from './types';
import { faded } from './unroll-earth-marks';
import { boundsOf, fitView, letterSize, mixViews } from './unroll-earth-views';

const SKIN: Skin = { lit: {} };
const HOME = MIDDLES.Greenland;
const EDGE = 4;
/** How the globe is held, so that both countries can be seen. */
const GLOBE = { middleLng: -18, tilt: 42 };
/** Radius of the Earth in the close look at Algeria, compared with the canvas. */
const CLOSE_UP = 1.2;
const CURL_SECONDS = 1.8;
/** Greenland stays this far from the sides of the map, and from the edge of the globe. */
const WIDEST_LNG = 145;
const GLOBE_ROOM = 0.8;
/** How far beside Greenland a finger may land. */
const FINGER_PIXELS = 14;
const FINGER_HEIGHT = 22;

const mixPlaces = (from: Place, to: Place, amount: number): Place => ({ lat: mix(from.lat, to.lat, amount), lng: mix(from.lng, to.lng, amount) });
const samePlace = (a: Place, b: Place) => a.lat === b.lat && a.lng === b.lng;
const isHome = (place: Place) => Math.hypot(place.lat - HOME.lat, place.lng - HOME.lng) < 0.01;
const shapeOf = (place: Place): readonly Ring[] => {
  const rings = countryShape('Greenland');
  return isHome(place) ? rings : rings.map((ring) => carry(ring, HOME, place));
};

/** Greenland slides over a web map and shrinks. Then the map curls up into the globe that it was made from. */
export class MapLies extends EarthScene {
  protected readonly steps = STEPS;
  /** True once the reader has taken over. Until then, the story decides what is drawn. */
  #isTaken = false;
  #place = HOME;
  #goal = HOME;
  /** From the flat map, 0, to the globe, 1. Changes steadily, and is smoothed when drawn. */
  #curl = 1;
  #isGlobe = true;
  #zoom = 0;
  #shown: { readonly view: EarthView; readonly place: Place; readonly zoom: number } | undefined;

  protected override get skins() {
    return [SKIN];
  }

  protected override get isMoving(): boolean {
    return this.#isTaken && (this.#curl !== Number(this.#isGlobe) || this.#zoom !== 0 || !samePlace(this.#place, this.#goal));
  }

  protected override setup() {
    super.setup();
    const { signal } = this;
    for (const button of this.querySelectorAll<HTMLElement>('[data-shape]')) {
      button.addEventListener('click', () => this.#switchTo(button.dataset.shape === 'globe'), { signal });
    }
    this.#slider.addEventListener(
      'input',
      () => {
        // Read first, because taking over can go to the last step, which sends the slider home.
        const lat = this.#slider.valueAsNumber;
        this.#takeOver();
        this.#goal = this.#place = { ...this.#goal, lat };
        this.#report();
      },
      { signal },
    );
    listenForTouch(
      this.canvas,
      {
        grab: (at) => this.#grab(at),
        move: (at) => this.#moveTo(at, true),
        tap: (at) => {
          if (this.#moveTo(at, false)) this.#report();
        },
        end: () => this.#report(),
      },
      signal,
    );
  }

  get #slider(): HTMLInputElement {
    return this.find('[data-part="north-south"]');
  }

  protected override onStep(step: number) {
    this.#isTaken = false;
    this.#place = this.#goal = HOME;
    this.#isGlobe = step === STEPS.length - 1;
    this.#syncControls();
  }

  /** Goes on from the picture that the reader sees now, whichever step it belongs to. */
  #takeOver() {
    if (this.#isTaken) return;
    const shown = this.#shown;
    // The last step starts with the flat map, and everything after that counts as the globe.
    const isFlat = shown?.view.flattening.kind === 'roll' && shown.view.flattening.open === 1;
    const wasGlobe = this.step === STEPS.length - 1 && !isFlat;
    this.showEnd();
    this.#isTaken = true;
    this.#isGlobe = wasGlobe;
    this.#curl = Number(wasGlobe);
    this.#zoom = wasGlobe ? 0 : (shown?.zoom ?? 0);
    this.#place = this.#goal = wasGlobe ? HOME : (shown?.place ?? HOME);
  }

  #switchTo(isGlobe: boolean) {
    this.#takeOver();
    this.#isGlobe = isGlobe;
    this.#report();
  }

  #grab(at: Spot): Spot | undefined {
    if (!this.isFinished || !this.#shown) return undefined;
    const { view, place } = this.#shown;
    if (!placeAt(at, view)) return undefined;
    const { left, right, top, bottom } = boundsOf(shapeOf(place), view);
    const isOn = at.x > left - FINGER_PIXELS && at.x < right + FINGER_PIXELS && at.y > top - FINGER_HEIGHT && at.y < bottom + FINGER_HEIGHT;
    return isOn ? placeOnCanvas(place, view) : undefined;
  }

  /** Says whether Greenland can go there. It can't while the map is curling up. */
  #moveTo(at: Spot, isAtOnce: boolean): boolean {
    if (!this.isFinished || !this.#shown) return false;
    const { view } = this.#shown;
    const place = placeAt(isRound(view.flattening) ? this.#towardsMiddle(at, view) : at, view);
    if (!place) return false;
    this.#takeOver();
    this.#goal = { lat: clamp(place.lat, SOUTHMOST, NORTHMOST), lng: clamp(place.lng, -WIDEST_LNG, WIDEST_LNG) };
    if (isAtOnce) this.#place = this.#goal;
    this.#syncControls();
    this.wake();
    return true;
  }

  #towardsMiddle({ x, y }: Spot, { centre, radius }: EarthView): Spot {
    const [dx, dy] = [x - centre.x, y - centre.y];
    const share = Math.min(1, (radius * GLOBE_ROOM) / (Math.hypot(dx, dy) || 1));
    return { x: centre.x + dx * share, y: centre.y + dy * share };
  }

  /** Tells in words what the reader's last move did. */
  #report() {
    this.#syncControls();
    this.say(this.#description);
    this.wake();
  }

  get #description(): string {
    return describeSize(this.#isGlobe, timesOnWebMap(shapeOf(this.#goal)));
  }

  #syncControls() {
    for (const button of this.querySelectorAll<HTMLElement>('[data-shape]')) {
      button.setAttribute('aria-pressed', String((button.dataset.shape === 'globe') === this.#isGlobe));
    }
    this.#syncSlider(this.#goal);
  }

  #syncSlider({ lat }: Place) {
    const slider = this.#slider;
    if (Math.abs(slider.valueAsNumber - lat) > 0.5) slider.value = String(lat);
    slider.setAttribute('aria-valuetext', `${Math.abs(Math.round(lat))}° ${lat < 0 ? 'south' : 'north'}`);
  }

  protected drawStep(frame: Frame, step: number, progress: number) {
    if (this.#isTaken) this.#drawTaken(frame);
    else this.#drawStory(frame, momentAt(step, progress));
  }

  #viewOf({ width, height }: Frame, curl: number, zoom: number): EarthView {
    const box = { x: EDGE, y: EDGE, width: width - 2 * EDGE, height: height - 2 * EDGE };
    // First the sheet rolls up and loses its stretch, then the barrel becomes a ball.
    const [rolled, rounded] = [clamp(curl * 2), clamp(curl * 2 - 1)];
    const flattening = rounded === 1 ? ({ kind: 'round' } as const) : ({ kind: 'roll', barrel: 1 - rounded, open: 1 - rolled, up: 1 - rolled, press: 0 } as const);
    const view = fitView(box, {
      flattening,
      middleLng: mix(0, GLOBE.middleLng, curl),
      tilt: mix(0, GLOBE.tilt, curl),
      ...(rolled < 1 && { lats: [mix(webMapSouth(box.width, box.height), -90, rolled), mix(WEB_EDGE, 90, rolled)] as const }),
    });
    if (zoom === 0) return view;
    const radius = Math.min(width, height) * CLOSE_UP;
    const algeria = placeOnCanvas(MIDDLES.Algeria, { ...view, centre: { x: 0, y: 0 }, radius });
    return mixViews(view, { ...view, radius, centre: { x: width / 2 - algeria.x, y: height * 0.47 - algeria.y } }, zoom);
  }

  /** The Earth with Algeria, Greenland, and an empty outline where Greenland belongs. */
  #drawCountries({ ctx }: Frame, view: EarthView, place: Place): readonly Ring[] {
    const [ink, soft] = [this.colour('ink'), this.colour('ink-soft')];
    drawEarth(ctx, view, SKIN);
    drawShape(ctx, view, countryShape('Algeria'), { fill: ink, line: { colour: this.colour('sea'), width: 1 } });
    const greenland = shapeOf(place);
    const hasMoved = !isHome(place);
    if (hasMoved) drawShape(ctx, view, countryShape('Greenland'), { fill: this.colour('sea'), fillAlpha: 0.5, line: { colour: soft, width: 1.5, dash: [4, 4] } });
    // See-through while it is on its way, so that Algeria shows underneath.
    drawShape(ctx, view, greenland, { fill: this.colour('touch'), fillAlpha: hasMoved ? 0.75 : 1, line: { colour: hasMoved ? this.colour('touch') : ink, width: hasMoved ? 2.5 : 1.5 } });
    return greenland;
  }

  #drawStory(frame: Frame, moment: Moment) {
    const { ctx, width, height } = frame;
    const place = mixPlaces(HOME, MIDDLES.Algeria, moment.slide);
    const view = this.#viewOf(frame, moment.curl, moment.zoom);
    this.#shown = { view, place, zoom: moment.zoom };
    // The slider starts from the picture that the reader sees.
    this.#syncSlider(place);
    const rings = this.#drawCountries(frame, view, place);
    const size = letterSize(width, height);
    const [greenland, algeria] = [boundsOf(rings, view), boundsOf(countryShape('Algeria'), view)];
    const write = (text: string, x: number, y: number, isBold = true) => this.#write(ctx, text, { x, y }, size, isBold);

    const beside = (text: string, down: number) =>
      this.#write(ctx, text, { x: greenland.right + size * 0.5, y: mix(greenland.top, greenland.bottom, 0.4) + down }, size, true, 'left');

    faded(ctx, moment.names, () => beside('Greenland', 0));
    faded(ctx, moment.bigger, () => beside('12 × bigger', size * 1.3));
    faded(ctx, moment.algeriaName, () => write('Algeria', algeria.middle, algeria.bottom + size));
    faded(ctx, moment.hand, () => dot(ctx, placeOnCanvas(place, view), size / 3, this.colour('paper'), this.colour('paper')));
    faded(ctx, moment.compared, () => {
      write('Greenland', greenland.middle, Math.min(greenland.top, algeria.top) - size);
      write('Algeria', algeria.right + size * 2.6, (algeria.top + algeria.bottom) / 2);
      write('about the same size', algeria.middle, Math.max(greenland.bottom, algeria.bottom) + size * 1.2);
    });
    faded(ctx, moment.areas, () => {
      for (const [name, { middle, bottom }] of [['Greenland', greenland], ['Algeria', algeria]] as const) {
        write(FACTS[name].title, middle, bottom + size);
        write(`${FACTS[name].millionKm2.toFixed(1)} million km²`, middle, bottom + size * 2.3, false);
      }
    });
  }

  #drawTaken(frame: Frame) {
    const { ctx, width, height, dt } = frame;
    this.#moveOn(dt);
    const curl = during(this.#curl, 0, 1);
    const view = this.#viewOf(frame, curl, this.#zoom);
    this.#shown = { view, place: this.#place, zoom: this.#zoom };
    const rings = this.#drawCountries(frame, view, this.#place);
    const size = letterSize(width, height);
    const { middle, bottom } = boundsOf(rings, view);
    const spot = { x: middle, y: Math.min(height - size, bottom + size) };
    faded(ctx, 1 - during(curl, 0, 0.1), () => this.#write(ctx, labelForSize(timesOnWebMap(rings)), spot, size, true));
    faded(ctx, during(curl, 0.9, 1), () => this.#write(ctx, 'its real size', spot, size, true));
  }

  #moveOn(dt: number) {
    const goal = Number(this.#isGlobe);
    const step = this.prefersStill ? 1 : dt / CURL_SECONDS;
    this.#curl = goal > this.#curl ? Math.min(goal, this.#curl + step) : Math.max(goal, this.#curl - step);
    this.#zoom = this.ease(this.#zoom, 0, dt);
    const next = { lat: this.ease(this.#place.lat, this.#goal.lat, dt), lng: this.ease(this.#place.lng, this.#goal.lng, dt) };
    this.#place = samePlace(next, this.#goal) ? this.#goal : next;
  }

  #write(ctx: CanvasRenderingContext2D, text: string, at: Spot, size: number, bold: boolean, align: 'left' | 'center' = 'center') {
    label(ctx, text, at, { colour: this.colour('ink'), halo: this.colour('sea'), size, bold, align });
  }
}
