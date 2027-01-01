import type { Frame } from '../../lib/canvas-figure';
import { label } from './earth-marks';
import { during, mix, placeAt, placeOnCanvas } from './earth-shape';
import { drawEarth } from './earth-sheet';
import type { Skin } from './earth-skin';
import { ILULISSAT } from './facts';
import { EarthScene } from './earth-scene';
import { drawAngles, drawBand, drawNumbers, drawTown, drawZeroLines, drawZeroNames, faded, type Look } from './two-angles-drawing';
import { ANGLES_VIEW, bandView, type Camera, type Facing, follow, mixCamera, moved, sentenceFor, viewOf, wholeView } from './two-angles-look';
import { STEPS } from './two-angles-steps';
import type { EarthView, Place } from './types';

const SKIN: Skin = { lit: { Greenland: 'touch' } };
/** Where the globe faces when the reader gets there, before it turns to Greenland. */
const FIRST_LNG = -150;
const BUTTON_DEGREES = 10;
const MOVES = { north: [1, 0], south: [-1, 0], west: [0, -1], east: [0, 1] } as const;
const KEYS: Readonly<Record<string, keyof typeof MOVES>> = { ArrowUp: 'north', ArrowDown: 'south', ArrowLeft: 'west', ArrowRight: 'east' };
/** How far a finger goes before it is clear whether it drags the dot or scrolls the page. */
const CLEAR_PIXELS = 8;
const TURN_SPEED = 5;
/** Slower while the dot is held at the edge of the globe, because then the globe keeps turning. */
const HELD_TURN_SPEED = 1.5;

interface Finger {
  readonly id: number;
  readonly startX: number;
  readonly startY: number;
  readonly x: number;
  readonly y: number;
  readonly isDragging: boolean;
}

/** Two angles lead to a town. Then a band shows that a degree has no fixed length. At the end, the dot can be dragged. */
export class TwoAngles extends EarthScene {
  protected readonly steps = STEPS;
  #place: Place = ILULISSAT;
  /** Whether the reader moves the dot, and how far the picture has changed to that, 0 to 1. */
  #isExploring = false;
  #explored = 0;
  #facing: Facing = ANGLES_VIEW;
  #isTurning = false;
  #finger: Finger | undefined;
  #view: EarthView | undefined;

  protected override get skins() {
    return [SKIN];
  }

  protected override get isMoving() {
    return this.#isExploring && (this.#explored < 1 || this.#isTurning);
  }

  protected override setup() {
    super.setup();
    const { signal } = this;
    for (const [name, [north, east]] of Object.entries(MOVES)) {
      this.find(`[data-part="${name}"]`).addEventListener('click', () => this.#move(north, east), { signal });
    }
    const onKey = (event: KeyboardEvent) => {
      const name = KEYS[event.key];
      if (!name || !this.isFinished || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const [north, east] = MOVES[name];
      this.#move(north, east);
    };
    this.canvas.addEventListener('keydown', onKey, { signal });
    this.find<HTMLElement>('[data-part="moves"]').addEventListener('keydown', onKey, { signal });
    this.#listenToFingers();
    // The element may have left the page and come back.
    if (this.isFinished) this.onFinished();
  }

  protected override onFinished() {
    const { canvas } = this;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', 'The globe, with a dot that you can drag. The arrow keys move it by 10 degrees.');
    canvas.classList.add('cursor-grab', 'active:cursor-grabbing');
  }

  protected override onStep() {
    this.#isExploring = false;
    this.#explored = 0;
    this.#finger = undefined;
  }

  #move(north: number, east: number) {
    this.#explore(moved(this.#place, north * BUTTON_DEGREES, east * BUTTON_DEGREES));
  }

  #explore(place: Place) {
    this.showEnd();
    if (!this.#isExploring) this.#facing = ANGLES_VIEW;
    this.#isExploring = true;
    this.#place = place;
    this.say(sentenceFor(place));
  }

  #listenToFingers() {
    const { canvas, signal } = this;
    const on = (name: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', listener: (event: PointerEvent) => void) =>
      canvas.addEventListener(name, listener, { signal });
    const spotOf = ({ clientX, clientY }: PointerEvent) => {
      const { left, top } = canvas.getBoundingClientRect();
      return { x: clientX - left, y: clientY - top };
    };

    on('pointerdown', (event) => {
      if (!this.isFinished || this.#finger || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      const { x, y } = spotOf(event);
      // Nothing moves yet: this may be the start of a scroll.
      this.#finger = { id: event.pointerId, startX: x, startY: y, x, y, isDragging: false };
    });
    on('pointermove', (event) => {
      const finger = this.#finger;
      if (finger?.id !== event.pointerId) return;
      const spot = spotOf(event);
      const [across, down] = [Math.abs(spot.x - finger.startX), Math.abs(spot.y - finger.startY)];
      const isDragging = finger.isDragging || (event.pointerType === 'mouse' ? across + down > 2 : across > CLEAR_PIXELS && across > down);
      this.#finger = { ...finger, ...spot, isDragging };
      if (isDragging) this.#pointAt(spot);
    });
    on('pointerup', (event) => {
      const finger = this.#finger;
      if (finger?.id !== event.pointerId) return;
      const isTap = !finger.isDragging && Math.hypot(finger.x - finger.startX, finger.y - finger.startY) <= CLEAR_PIXELS;
      if (isTap) this.#pointAt(finger);
      this.#finger = undefined;
      this.wake();
    });
    on('pointercancel', () => {
      this.#finger = undefined;
      this.wake();
    });
  }

  #pointAt(spot: { readonly x: number; readonly y: number }) {
    const place = this.#view && placeAt(spot, this.#view);
    if (!place) return;
    // Going to the last step forgets the finger, and here it goes on.
    const finger = this.#finger;
    this.#explore(place);
    this.#finger = finger;
  }

  /** Moves the picture on after the reader's touch, and says how the Earth is seen now. */
  #exploreView({ width, height, dt }: Frame): Camera {
    this.#explored = this.ease(this.#explored, 1, dt, 6);
    const isHeld = this.#finger?.isDragging ?? false;
    const wanted = follow(this.#facing, this.#place);
    const turnBy = (from: number, to: number) => (isHeld && this.prefersStill ? from : this.ease(from, to, dt, isHeld ? HELD_TURN_SPEED : TURN_SPEED));
    const next = { middleLng: turnBy(this.#facing.middleLng, wanted.middleLng), tilt: turnBy(this.#facing.tilt, wanted.tilt) };
    this.#isTurning = Math.abs(next.middleLng - wanted.middleLng) + Math.abs(next.tilt - wanted.tilt) > 0.05 && !(isHeld && this.prefersStill);
    this.#facing = next;
    return mixCamera(bandView(width, height).camera, wholeView(width, height, next), this.#explored);
  }

  protected drawStep(frame: Frame, step: number, progress: number) {
    const { width } = frame;
    const look: Look = {
      angle: this.colour('north-south'), touch: this.colour('touch'), ink: this.colour('ink'), soft: this.colour('ink-soft'), paper: this.colour('paper'),
      size: Math.max(13, Math.min(17, width / 34)),
    };
    if (step < 4) this.#drawJourney(frame, step, progress, look);
    else this.#drawLength(frame, progress, look);
  }

  /** Steps 1 to 4: from the round Earth to two numbers. */
  #drawJourney({ ctx, width, height }: Frame, step: number, progress: number, look: Look) {
    const isFirst = step === 0;
    const arrival = isFirst ? during(progress, 0, 0.5) : 1;
    const view = viewOf(wholeView(width, height, { ...ANGLES_VIEW, middleLng: mix(FIRST_LNG, ANGLES_VIEW.middleLng, arrival) }));
    this.#view = view;
    drawEarth(ctx, view, SKIN);
    drawZeroLines(ctx, view, isFirst ? during(progress, 0.65, 0.95) : 1, look);
    faded(ctx, isFirst ? during(progress, 0.85, 1) : step === 1 ? 1 - during(progress, 0, 0.15) : 0, () => drawZeroNames(ctx, view, look));

    const town = placeOnCanvas(ILULISSAT, view);
    if (isFirst) {
      faded(ctx, during(progress, 0.45, 0.6), () => {
        drawTown(ctx, town, 0, look);
        this.#nameTown(ctx, town, look);
      });
      return;
    }
    const turned = step === 1 ? during(progress, 0.25, 0.95) : 1;
    const climbed = step === 1 ? 0 : step === 2 ? during(progress, 0.05, 0.9) : 1;
    const here = { lat: ILULISSAT.lat * climbed, lng: ILULISSAT.lng * turned };
    // The town keeps waiting where it is, while the dot goes there in two moves.
    faded(ctx, step === 1 ? 1 : 1 - during(climbed, 0.5, 0.9), () => this.#nameTown(ctx, town, look));
    drawAngles(ctx, view, here, false, look);
    if (climbed < 1) this.#markGoal(ctx, town, look);
    faded(ctx, step === 1 ? during(progress, 0.1, 0.25) : 1, () => drawTown(ctx, placeOnCanvas(here, view), 0, look));
    drawNumbers(ctx, view, ILULISSAT, step === 3 ? during(progress, 0, 1) : 0, { x: width / 2, y: height - 20 }, look);
  }

  #nameTown(ctx: CanvasRenderingContext2D, { x, y }: { x: number; y: number }, { ink, paper, size }: Look) {
    label(ctx, 'Ilulissat', { x: x - 14, y: y - 4 }, { colour: ink, halo: paper, size: size * 1.1, bold: true, align: 'right' });
  }

  /** An empty ring at the town. */
  #markGoal(ctx: CanvasRenderingContext2D, { x, y }: { x: number; y: number }, { ink, paper }: Look) {
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  /** Step 5, and whatever the reader does after it. */
  #drawLength(frame: Frame, progress: number, look: Look) {
    const { ctx, width, height } = frame;
    const { camera, floor } = bandView(width, height);
    const near = during(progress, 0.02, 0.25);
    const seen = this.#isExploring ? this.#exploreView(frame) : mixCamera(wholeView(width, height), camera, near);
    const view = viewOf(seen);
    this.#view = view;
    // The Earth may be moving under a finger that keeps still.
    const held = this.#finger?.isDragging ? placeAt(this.#finger, view) : undefined;
    if (held && this.#isExploring) {
      this.#place = held;
      this.say(sentenceFor(held));
    }
    const ending = 1 - this.#explored;
    const bandAlpha = this.#isExploring ? 1 - during(this.#explored, 0, 0.35) : during(progress, 0.15, 0.28);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, mix(height, floor, this.#isExploring ? ending : near));
    ctx.clip();
    drawEarth(ctx, view, SKIN);
    drawZeroLines(ctx, view, 1, look);
    ctx.restore();

    faded(ctx, this.#isExploring ? during(this.#explored, 0.35, 0.8) : 1 - during(progress, 0, 0.15), () => {
      const place = this.#isExploring ? this.#place : ILULISSAT;
      drawAngles(ctx, view, place, this.#isExploring, look);
      drawNumbers(ctx, view, place, 1, { x: width / 2, y: height - 20 }, look);
    });
    const ring = this.isFinished ? 1 : during(progress, 0.98, 1);
    drawTown(ctx, placeOnCanvas(this.#isExploring ? this.#place : ILULISSAT, view), ring, look);
    // On top of the dot, because the upper bar is small on a phone.
    faded(ctx, bandAlpha, () => drawBand(ctx, view, during(progress, 0.28, 0.6), during(progress, 0.68, 0.98), floor, look));
  }
}
