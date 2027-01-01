import type { Frame } from '../../lib/canvas-figure';
import { label, line, type Spot } from './earth-marks';
import { during, mix, placeOnCanvas, vecOnCanvas } from './earth-shape';
import { drawEarth } from './earth-sheet';
import type { Skin } from './earth-skin';
import { ILULISSAT } from './facts';
import { EarthScene } from './earth-scene';
import type { EarthView } from './types';
import { BUBBLE, drawBubble, drawOldModel, drawPin, drawRing, drawScaleBar, drawTag, faded, type Look } from './which-earth-drawing';
import { afterShift, moveBetween, NEWER_SHIFT, slideInRadii } from './which-earth-shift';
import { ANSWERS, type Reading, STEPS } from './which-earth-steps';
import { drawTownMap, townSpot, type TownView } from './which-earth-town';

const SKIN: Skin = { lit: { Greenland: 'touch' } };
/** Where the numbers point when they are read with the 1927 model. */
const MOVE = moveBetween(ILULISSAT, afterShift(ILULISSAT, NEWER_SHIFT));

/** The real gap between the two models would be far too small to see. */
const TIMES_TOO_BIG = 8000;
const MIDDLE_LNG = -38;
const TILT = 30;
/** How much smaller the town map is when it is only a patch on the globe. */
const ZOOM = 300;
const GLOBE_PIN = 0.62;

const LABELS: Readonly<Record<Reading, { readonly code: string; readonly colour: string }>> = {
  today: { code: 'EPSG:4326', colour: 'north-south' },
  old: { code: 'EPSG:4194', colour: 'ink' },
};

/** The same two numbers, read with two models of the Earth, are two places. At the end, the reader chooses the model. */
export class WhichEarth extends EarthScene {
  protected readonly steps = STEPS;
  #reading: Reading | undefined;
  /** 1 when the label is large, and 0 when it is small and the map can be seen. */
  #open = 1;
  /** Where the pin is between the two places, 0 to 1. */
  #moved = 0;

  protected override get skins() {
    return [SKIN];
  }

  protected override get isMoving() {
    return this.#reading !== undefined && (this.#open !== 0 || this.#moved !== this.#goal);
  }

  get #goal(): number {
    return this.#reading === 'old' ? 1 : 0;
  }

  protected override setup() {
    super.setup();
    for (const reading of ['today', 'old'] as const) {
      this.find(`[data-part="${reading}"]`).addEventListener('click', () => this.#read(reading), { signal: this.signal });
    }
  }

  protected override onStep() {
    this.#reading = undefined;
    this.#open = 1;
    this.#moved = 0;
    this.#showChoice();
  }

  #read(reading: Reading) {
    this.showEnd();
    this.#reading = reading;
    this.#showChoice();
    this.say(ANSWERS[reading]);
  }

  #showChoice() {
    for (const reading of ['today', 'old'] as const) {
      this.find(`[data-part="${reading}"]`).setAttribute('aria-pressed', String(this.#reading === reading));
    }
  }

  protected drawStep(frame: Frame, step: number, progress: number) {
    const { width } = frame;
    const look: Look = {
      today: this.colour('north-south'), ink: this.colour('ink'), soft: this.colour('ink-soft'), paper: this.colour('paper'), touch: this.colour('touch'),
      size: Math.max(13, Math.min(17, width / 34)),
    };
    if (step === 0) this.#drawMessage(frame, progress, look);
    else if (step === 1) this.#drawModels(frame, progress, look);
    else if (step === 2) this.#drawGap(frame, progress, look);
    else this.#drawLabel(frame, progress, look);
  }

  /** The town map as it stands still, with room for both pins. */
  #townView({ width, height }: Frame): TownView {
    const pixelsPerMetre = Math.min((width * 0.44) / MOVE.east, (height * 0.34) / -MOVE.north);
    const pin = { x: width * 0.46 - (MOVE.east * pixelsPerMetre) / 2, y: height * 0.68 + (MOVE.north * pixelsPerMetre) / 2 };
    return { pin, pixelsPerMetre };
  }

  /** The two globes. `slid` moves the 1927 one from the other to its own place. */
  #globes({ width, height }: Frame, slid: number) {
    const radius = Math.min(width, height) * 0.34;
    const shift = slideInRadii(MIDDLE_LNG);
    const far = TIMES_TOO_BIG * slid;
    const gap = { x: shift.x * TIMES_TOO_BIG * radius, y: -shift.y * TIMES_TOO_BIG * radius };
    const today: EarthView = {
      flattening: { kind: 'round' }, middleLng: MIDDLE_LNG, tilt: TILT, radius,
      centre: { x: width / 2 - gap.x / 2, y: height * 0.48 - gap.y / 2 },
    };
    const old: EarthView = { ...today, centre: vecOnCanvas({ x: shift.x * far, y: shift.y * far, z: shift.z * far }, today) };
    return { today, old };
  }

  /** Zooms between the town on the globe and the town map. Every moment is the same map at another size. */
  #zoomed(frame: Frame, amount: number): TownView {
    const near = this.#townView(frame);
    const town = placeOnCanvas(ILULISSAT, this.#globes(frame, 0).today);
    const size = ZOOM ** (amount - 1);
    // The pin moves with the size, so that the map seems to come straight at the reader.
    const share = (size - 1 / ZOOM) / (1 - 1 / ZOOM);
    return { pin: { x: mix(town.x, near.pin.x, share), y: mix(town.y, near.pin.y, share) }, pixelsPerMetre: near.pixelsPerMetre * size };
  }

  #drawMap(ctx: CanvasRenderingContext2D, view: TownView) {
    drawTownMap(ctx, view, {
      land: this.colour('land'), sea: this.colour('sea'), road: this.colour('sea-deep'), shore: this.colour('sea-deep'), ice: this.colour('ink-soft'),
    });
  }

  #drawMessage(frame: Frame, progress: number, look: Look) {
    const { ctx, width, height } = frame;
    const view = this.#townView(frame);
    this.#drawMap(ctx, view);
    drawScaleBar(ctx, height, view.pixelsPerMetre, look);
    faded(ctx, during(progress, 0.05, 0.3), () => drawBubble(ctx, width / 2, look));
    const fallen = Math.min(1, Math.max(0, (progress - 0.45) / 0.4));
    // Falling gets faster, unlike the other movements.
    faded(ctx, during(progress, 0.42, 0.5), () => drawPin(ctx, view.pin, look.touch, look.paper, 1, (view.pin.y - BUBBLE.top) * (1 - fallen ** 2)));
  }

  #drawModels(frame: Frame, progress: number, look: Look) {
    const { ctx, width, height } = frame;
    const slid = during(progress, 0.5, 0.92);
    const { today, old } = this.#globes(frame, slid);
    const zoom = 1 - during(progress, 0.02, 0.32);
    drawEarth(ctx, today, SKIN);
    drawRing(ctx, today.centre, today.radius, look.today);
    if (zoom > 0) {
      const map = this.#zoomed(frame, zoom);
      this.#drawMap(ctx, map);
      const scale = mix(GLOBE_PIN, 1, zoom);
      drawPin(ctx, map.pin, look.touch, look.paper, scale);
      faded(ctx, 1 - zoom, () => drawPin(ctx, map.pin, look.today, look.paper, scale));
    }
    faded(ctx, zoom ** 4, () => drawBubble(ctx, width / 2, look));

    this.#drawGlobePins(ctx, today, old, during(progress, 0.36, 0.46), zoom === 0, look);
    const words = { colour: look.today, halo: look.paper, size: look.size * 1.1, bold: true };
    faded(ctx, during(progress, 0.3, 0.4), () => label(ctx, 'WGS 84, used by GPS', { x: Math.max(10, today.centre.x - today.radius * 1.2), y: Math.max(18, today.centre.y - today.radius - 14) }, { ...words, align: 'left' }));
    faded(ctx, during(progress, 0.4, 0.5), () =>
      label(ctx, '1927 model', { x: Math.min(width - 10, old.centre.x + old.radius * 1.3), y: Math.min(height - 34, old.centre.y + old.radius + 10) }, { ...words, colour: look.ink, align: 'right' }),
    );
    faded(ctx, during(progress, 0.9, 1), () =>
      label(ctx, `Gap drawn ${TIMES_TOO_BIG.toLocaleString('en-US')} times too big`, { x: width / 2, y: height - 12 }, { colour: look.soft, halo: look.paper, size: look.size }),
    );
  }

  /** The numbers belong to a model. When it slides, the place that they name goes along. */
  #drawGlobePins(ctx: CanvasRenderingContext2D, today: EarthView, old: EarthView, alpha: number, hasPin: boolean, look: Look) {
    const [here, there] = [placeOnCanvas(ILULISSAT, today), placeOnCanvas(ILULISSAT, old)];
    faded(ctx, alpha, () => {
      drawOldModel(ctx, old, look);
      line(ctx, [here, there], { colour: look.ink, width: 2, dash: [2, 5] });
    });
    if (hasPin) drawPin(ctx, here, look.today, look.paper, GLOBE_PIN);
    faded(ctx, alpha * during(Math.hypot(there.x - here.x, there.y - here.y), 0, 4), () => drawPin(ctx, there, look.ink, look.paper, GLOBE_PIN));
  }

  #drawGap(frame: Frame, progress: number, look: Look) {
    const { ctx, width, height } = frame;
    const zoom = during(progress, 0.02, 0.38);
    if (zoom < 1) {
      const { today, old } = this.#globes(frame, 1);
      drawEarth(ctx, today, SKIN);
      drawRing(ctx, today.centre, today.radius, look.today);
      this.#drawGlobePins(ctx, today, old, 1 - during(progress, 0, 0.12), false, look);
    }
    const view = this.#zoomed(frame, zoom);
    this.#drawMap(ctx, view);
    faded(ctx, during(progress, 0.34, 0.42), () => {
      drawScaleBar(ctx, height, view.pixelsPerMetre, look);
      drawBubble(ctx, width / 2, look);
    });
    this.#drawPins(ctx, view, during(progress, 0.48, 0.88), mix(GLOBE_PIN, 1, zoom), during(progress, 0.36, 0.44), look);
  }

  /** The pin of today, and the one that has gone some of the way to where the 1927 model puts it. */
  #drawPins(ctx: CanvasRenderingContext2D, view: TownView, moved: number, scale: number, named: number, look: Look) {
    const at = (share: number): Spot => townSpot({ x: MOVE.east * share, y: MOVE.north * share }, view);
    const [here, there] = [at(0), at(moved)];
    const words = { halo: look.paper, size: look.size * 1.05, bold: true };
    if (moved > 0) line(ctx, [here, there], { colour: look.ink, width: 2.5, dash: [6, 6] });
    drawPin(ctx, here, look.today, look.paper, scale);
    faded(ctx, named, () => label(ctx, 'as WGS 84', { x: here.x, y: here.y + look.size * 1.1 }, { ...words, colour: look.today }));
    if (moved <= 0) return;
    drawPin(ctx, there, look.ink, look.paper, scale);
    faded(ctx, during(moved, 0.85, 1), () => label(ctx, 'as 1927', { x: there.x, y: there.y + look.size * 1.1 }, { ...words, colour: look.ink }));
    faded(ctx, during(moved, 0.5, 0.75), () => {
      const middle = at(moved / 2);
      label(ctx, `${Math.round(MOVE.metres * moved)} m`, { x: middle.x + look.size * 1.2, y: middle.y - look.size * 1.3 }, { ...words, colour: look.ink, size: look.size * 1.4 });
    });
  }

  /** Step 4, and whatever the reader chooses after it. */
  #drawLabel(frame: Frame, progress: number, look: Look) {
    const { ctx, width, height, dt } = frame;
    const reading = this.#reading;
    if (reading) {
      this.#open = this.ease(this.#open, 0, dt, 7);
      this.#moved = this.ease(this.#moved, this.#goal, dt, 4);
    }
    const view = this.#townView(frame);
    const moved = reading ? this.#moved : 1;
    faded(ctx, mix(1, 0.16, reading ? this.#open : during(progress, 0, 0.2)), () => {
      this.#drawMap(ctx, view);
      drawScaleBar(ctx, height, view.pixelsPerMetre, look);
      if (reading) this.#drawChosenPin(ctx, view, moved, look);
      else this.#drawPins(ctx, view, 1, 1, 1, look);
    });
    const { code, colour } = LABELS[reading ?? 'today'];
    const tag = { code, colour: this.colour(colour), tied: during(progress, 0.12, 0.45), read: during(progress, 0.4, 0.98), open: this.#open };
    drawTag(ctx, width, height, tag, look);
    drawBubble(ctx, width / 2, look);
  }

  /** One pin, which goes where the label sends it. A ring stays at the other place. */
  #drawChosenPin(ctx: CanvasRenderingContext2D, view: TownView, moved: number, look: Look) {
    const at = (share: number): Spot => townSpot({ x: MOVE.east * share, y: MOVE.north * share }, view);
    const [today, old, here] = [at(0), at(1), at(moved)];
    line(ctx, [today, old], { colour: look.soft, width: 2, dash: [3, 7] });
    for (const [spot, colour] of [[today, look.today], [old, look.ink]] as const) drawRing(ctx, spot, 6, colour);
    const colour = this.#reading === 'old' ? look.ink : look.today;
    drawPin(ctx, here, colour, look.paper);
    const words = { halo: look.paper, size: look.size * 1.05, bold: true };
    label(ctx, 'WGS 84', { x: today.x, y: today.y + look.size * 1.4 }, { ...words, colour: look.today });
    label(ctx, '1927', { x: old.x, y: old.y + look.size * 1.4 }, { ...words, colour: look.ink });
  }
}
