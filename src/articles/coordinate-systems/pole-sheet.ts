import type { Frame } from '../../lib/canvas-figure';
import { countryShape, landShapes } from './country-shapes';
import { arrow, dot, drawPath, drawRim, drawShape, label, meridian, parallel, type Spot } from './earth-marks';
import { during, placeOnCanvas, vecOnCanvas } from './earth-shape';
import { drawEarth } from './earth-sheet';
import type { Skin } from './earth-skin';
import { FACTS, HOME_STRIP, MIDDLES, SYSTEMS } from './facts';
import { flatten, middleOfStrip, polarDistance, RADIANS, WEB_EDGE } from './flat-maps';
import { iceEdge } from './pole-sheet-ice';
import { drawShadow, drawSheet, type Sheet } from './pole-sheet-paper';
import { CAP_EDGE, FLATTEN, ICE, isTouching, nameLongitude, poseAt, sheetHalf, SWELL, turnBetween, wrapLongitude, type Pose } from './pole-sheet-pose';
import { STEPS, TURNED } from './pole-sheet-steps';
import { EarthScene } from './earth-scene';
import type { EarthView, Place, Ring } from './types';

const SKIN: Skin = { lit: { Greenland: 'touch' } };
/** EPSG:3413 has this longitude at the bottom. */
const HOME_LNG = -45;
const STRIP_NORTH = 84;
const STRIP_SOUTH = -80;
/** The edges of the 60 strips. Few places each, because all of them are drawn in every frame. */
const STRIP_EDGES: readonly (readonly Place[])[] = Array.from({ length: 60 }, (_, i) =>
  Array.from({ length: 42 }, (_, k) => ({ lat: STRIP_SOUTH + ((STRIP_NORTH - STRIP_SOUTH) * k) / 41, lng: i * 6 - 180 })),
);
/** Lines on the part that gets flattened. They are bent on the ball and straight on the sheet. */
const RIBS: readonly (readonly Place[])[] = [
  ...Array.from({ length: 12 }, (_, i) => meridian(i * 30 - 180, CAP_EDGE, 90)),
  ...[60, 70, 80].map((lat) => parallel(lat)),
];
const POLE: Place = { lat: 90, lng: 0 };
const ICE_LABEL: Place = { lat: 80, lng: 135 };
/** Room for one line of words below the finished map. */
const CAPTION_RISE = 13;
/** A finger must go this far sideways before the map turns, so that scrolling doesn't turn it. */
const SWIPE_PX = 8;

const CONGO = 'Dem. Rep. Congo';
/** How many times longer DR Congo is drawn than it should be. */
const CONGO_LONGER = Math.sqrt(FACTS[CONGO].timesTooBig.polar);

function homeStrip(): Ring {
  const middle = middleOfStrip(HOME_STRIP);
  const [west, east] = [meridian(middle - 3, STRIP_SOUTH, STRIP_NORTH), meridian(middle + 3, STRIP_SOUTH, STRIP_NORTH)];
  return [...west, ...[...east].reverse(), west[0]!];
}

/** Outlines on the finished map, in Earth radii from the pole, with y pointing up. */
function pathOnSheet(rings: readonly Ring[]): Path2D {
  const path = new Path2D();
  for (const ring of rings) {
    ring.forEach((place, i) => {
      const { x, y } = flatten(place, 'polar');
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
  }
  return path;
}

/** Lays a flat sheet on the pole and flattens the top of the Earth onto it. The markup is in PoleSheet.astro. */
export class PoleSheet extends EarthScene {
  protected readonly steps = STEPS;
  readonly #strip = homeStrip();
  /** The longitude at the bottom of the finished map. */
  #down = HOME_LNG;
  #centre: Spot = { x: 0, y: 0 };
  /** Where the amber knob is, once it is there. */
  #knob: Spot | undefined;
  #isKnobHeld = false;
  #swiped = 0;
  #northernLand: Path2D | undefined;

  protected override get skins() {
    return [SKIN];
  }

  protected override setup() {
    super.setup();
    const { signal } = this;
    const slider = this.find<HTMLInputElement>('[data-part="turn"]');
    slider.addEventListener('input', () => this.#turnTo(Number(slider.value)), { signal });
    this.canvas.addEventListener(
      'pointerdown',
      (event) => {
        this.#swiped = 0;
        this.#isKnobHeld = this.#isOnKnob(event);
      },
      { signal },
    );
    // At the sides, the knob moves up and down. Only a finger that starts on it may do that without scrolling the page.
    this.canvas.addEventListener(
      'touchstart',
      (event) => {
        const finger = event.touches[0];
        if (event.touches.length === 1 && finger && event.cancelable && this.#isOnKnob(finger)) event.preventDefault();
      },
      { signal, passive: false },
    );
    this.onDrag((dx, dy, event) => {
      if (!this.isFinished || this.step !== SWELL) return;
      this.#swiped += Math.abs(dx);
      if (event.pointerType !== 'mouse' && !this.#isKnobHeld && this.#swiped < SWIPE_PX) return;
      const to = this.#onCanvas(event);
      this.#turnTo(this.#down + turnBetween({ x: to.x - dx, y: to.y - dy }, to, this.#centre));
    });
    this.#describeTurn();
  }

  #onCanvas({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): Spot {
    const box = this.canvas.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  }

  #isOnKnob(finger: { readonly clientX: number; readonly clientY: number }): boolean {
    return this.#knob !== undefined && isTouching(this.#onCanvas(finger), this.#knob);
  }

  protected override onFinished() {
    this.canvas.classList.add('cursor-grab', 'active:cursor-grabbing');
  }

  protected override onStep() {
    this.#down = HOME_LNG;
    this.#describeTurn();
  }

  #turnTo(lng: number) {
    this.showEnd();
    this.#down = wrapLongitude(lng);
    this.#describeTurn();
    this.say(TURNED);
  }

  #describeTurn() {
    const slider = this.find<HTMLInputElement>('[data-part="turn"]');
    const words = `${nameLongitude(this.#down)} points down`;
    // Both ends of the slider are 180°, and the knob mustn't jump from one to the other.
    if (wrapLongitude(Number(slider.value)) !== wrapLongitude(Math.round(this.#down))) slider.value = String(Math.round(this.#down));
    slider.setAttribute('aria-valuetext', words);
    this.setText('down', words);
  }

  protected drawStep({ ctx, width, height }: Frame, step: number, progress: number) {
    const pose = poseAt(step, progress);
    const side = Math.min(width, height);
    const view: EarthView = {
      flattening: { kind: 'round' },
      middleLng: this.#down,
      tilt: pose.tilt,
      centre: { x: width / 2, y: height / 2 + pose.sink * side },
      radius: pose.radius * side,
    };
    this.#centre = view.centre;
    this.#knob = undefined;
    this.#drawEarthAndSheet(ctx, view, pose, step);
    if (pose.stripsAlpha > 0) this.#drawStrips(ctx, view, pose.stripsAlpha, step === 0 ? during(progress, 0.8, 1) : 1 - during(progress, 0, 0.15));
    if (step >= 1) this.#drawPole(ctx, view, pose, step, progress);
    if (step >= FLATTEN) this.#drawCaption(ctx, view, pose, step, progress);
    if (step === SWELL) this.#drawSwelling(ctx, view, pose, progress);
  }

  #drawEarthAndSheet(ctx: CanvasRenderingContext2D, view: EarthView, pose: Pose, step: number) {
    const [green, paper] = [this.colour('ellipsoid'), this.colour('paper')];
    const sheet: Sheet = { height: pose.sheetHeight, half: sheetHalf(pose.south), turn: pose.sheetTurn };
    const { flat, sheetOver: over } = pose;
    if (step < FLATTEN) {
      drawEarth(ctx, view, SKIN);
      drawShadow(ctx, view, sheet, paper, pose.sheetAlpha);
      drawSheet(ctx, view, sheet, green, pose.sheetAlpha);
      return;
    }
    if (pose.ballAlpha > 0) {
      ctx.globalAlpha = pose.ballAlpha;
      drawEarth(ctx, { ...view, lats: [-90, CAP_EDGE] }, SKIN);
      drawRim(ctx, view, this.colour('sea-deep'));
      ctx.globalAlpha = 1;
    }
    // The top is really below the sheet, but it is drawn in front while it is pressed flat, or nobody could see that.
    const cap: EarthView = { ...view, flattening: { kind: 'cap', flat }, lats: [pose.south, 90] };
    drawSheet(ctx, view, sheet, green, 1 - over);
    drawEarth(ctx, cap, SKIN);
    drawShadow(ctx, view, sheet, paper, over);
    drawSheet(ctx, view, sheet, green, over);
    ctx.globalAlpha = pose.ribsAlpha * 0.55;
    if (pose.ribsAlpha > 0) for (const rib of RIBS) drawPath(ctx, cap, rib, { colour: green, width: 1.2 });
    ctx.globalAlpha = 1;
    if (step >= ICE && pose.iceAlpha > 0) this.#drawIce(ctx, cap, pose);
    ctx.globalAlpha = 1 - over;
    // Where the map ended before it grew.
    if (step === SWELL) drawPath(ctx, cap, parallel(CAP_EDGE), { colour: green, width: 1.5 });
    drawPath(ctx, cap, parallel(pose.south), { colour: green, width: 2.5 });
    ctx.globalAlpha = 1;
  }

  #drawStrips(ctx: CanvasRenderingContext2D, view: EarthView, alpha: number, wordsAlpha: number) {
    const [blue, orange, paper] = [this.colour('sphere'), this.colour('flat'), this.colour('paper')];
    ctx.save();
    ctx.globalAlpha = alpha;
    drawShape(ctx, view, [parallel(WEB_EDGE)], { fill: paper, fillAlpha: 0.6 });
    drawShape(ctx, view, [this.#strip], { fill: blue, fillAlpha: 0.45 });
    ctx.globalAlpha = alpha * 0.7;
    for (const edge of STRIP_EDGES) drawPath(ctx, view, edge, { colour: blue, width: 1.2 });
    ctx.globalAlpha = alpha;
    drawPath(ctx, view, parallel(STRIP_NORTH), { colour: blue, width: 2.5 });
    drawPath(ctx, view, parallel(WEB_EDGE), { colour: orange, width: 2.5 });

    ctx.globalAlpha = alpha * wordsAlpha;
    const pole = placeOnCanvas(POLE, view);
    const above = pole.y - Math.cos(STRIP_NORTH * RADIANS) * view.radius;
    dot(ctx, pole, 5, this.colour('ink'), paper);
    label(ctx, 'North Pole', { x: pole.x, y: pole.y + 17 }, { colour: this.colour('ink'), halo: paper, size: 13 });
    label(ctx, 'strips stop at 84°', { x: pole.x, y: above - 40 }, { colour: blue, halo: paper, bold: true });
    label(ctx, 'web map stops at 85°', { x: pole.x, y: above - 18 }, { colour: orange, halo: paper, bold: true });
    ctx.restore();
  }

  #drawPole(ctx: CanvasRenderingContext2D, view: EarthView, pose: Pose, step: number, progress: number) {
    const [ink, paper] = [this.colour('ink'), this.colour('paper')];
    const spot = vecOnCanvas({ x: 0, y: 1, z: 0 }, view);
    const above = { x: spot.x, y: spot.y - 20 };
    ctx.save();
    if (step === 1) ctx.globalAlpha = during(progress, 0.9, 1);
    if (step === ICE || step === SWELL) ctx.globalAlpha = 1 - pose.iceAlpha;
    dot(ctx, spot, 5, ink, paper);
    if (step === 1) label(ctx, 'touches at the pole', above, { colour: ink, halo: paper, bold: true });
    if (step === FLATTEN) {
      ctx.globalAlpha = 1 - during(progress, 0, 0.1);
      label(ctx, 'touches at the pole', above, { colour: ink, halo: paper, bold: true });
      ctx.globalAlpha = during(progress, 0.9, 1);
    }
    if (step === FLATTEN || (step === ICE && pose.iceGrowth === 0)) label(ctx, 'North Pole', above, { colour: ink, halo: paper, bold: true });
    ctx.restore();
  }

  #drawIce(ctx: CanvasRenderingContext2D, cap: EarthView, { iceAlpha, iceGrowth, south }: Pose) {
    const { centre, radius } = cap;
    this.#northernLand ??= pathOnSheet(landShapes().filter((ring) => ring.some(({ lat }) => lat > CAP_EDGE)));
    ctx.save();
    ctx.globalAlpha = iceAlpha;
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, polarDistance(south * RADIANS) * radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(centre.x, centre.y);
    ctx.scale(radius, -radius);
    ctx.fillStyle = this.colour('ink');
    ctx.globalAlpha = iceAlpha * 0.88;
    ctx.fill(pathOnSheet([iceEdge(iceGrowth)]));
    // The land goes over the ice again, in the colours that it already had.
    ctx.globalAlpha = iceAlpha;
    ctx.fillStyle = this.colour('land');
    ctx.fill(this.#northernLand);
    ctx.globalAlpha = iceAlpha * 0.08;
    ctx.fillStyle = this.colour('ink');
    ctx.fill(this.#northernLand);
    ctx.globalAlpha = iceAlpha;
    ctx.strokeStyle = this.colour('sea-deep');
    ctx.lineWidth = 1 / radius;
    ctx.stroke(this.#northernLand);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = iceAlpha;
    drawShape(ctx, cap, countryShape('Greenland'), { fill: this.colour('touch'), line: { colour: this.colour('ink'), width: 1 } });
    label(ctx, 'sea ice', placeOnCanvas(ICE_LABEL, cap), { colour: this.colour('paper'), halo: this.colour('ink'), size: 17, bold: true });
    ctx.restore();
  }

  #drawCaption(ctx: CanvasRenderingContext2D, view: EarthView, { south }: Pose, step: number, progress: number) {
    const { title, epsg } = SYSTEMS.polar;
    const spot = { x: view.centre.x, y: ctx.canvas.height / ctx.getTransform().a - CAPTION_RISE };
    const halo = this.colour('paper');
    ctx.save();
    if (step === FLATTEN) ctx.globalAlpha = during(progress, 0.9, 1);
    if (step === SWELL) ctx.globalAlpha = 1 - during(progress, 0, 0.1);
    label(ctx, `${title}, ${epsg}`, spot, { colour: this.colour('ellipsoid'), halo, bold: true });
    if (step === SWELL && south < 0) {
      ctx.globalAlpha = during(progress, 0.9, 1);
      label(ctx, 'Filled: true size. Outline: as drawn.', spot, { colour: this.colour('ink-soft'), halo, size: 14 });
    }
    ctx.restore();
  }

  #drawSwelling(ctx: CanvasRenderingContext2D, view: EarthView, { south }: Pose, progress: number) {
    const [ink, amber, paper] = [this.colour('ink'), this.colour('touch'), this.colour('paper')];
    const map: EarthView = { ...view, flattening: { kind: 'cap', flat: 1 } };
    const words = { halo: paper, bold: true };
    const congo = countryShape(CONGO);

    ctx.save();
    ctx.beginPath();
    ctx.arc(view.centre.x, view.centre.y, polarDistance(south * RADIANS) * view.radius, 0, Math.PI * 2);
    ctx.clip();
    if (south < 0) drawPath(ctx, map, parallel(0), { colour: this.colour('ink-soft'), width: 1.5, dash: [6, 6] });
    drawShape(ctx, map, congo, { fill: ink, fillAlpha: 0.2, line: { colour: ink, width: 2 } });
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = during(progress, 0.85, 1);
    const spots = congo.map((ring) => ring.map((place) => placeOnCanvas(place, map)));
    const [xs, ys] = [spots.flat().map(({ x }) => x), spots.flat().map(({ y }) => y)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
    ctx.beginPath();
    for (const ring of spots) {
      ring.forEach(({ x, y }, i) => {
        const real = { x: middle.x + (x - middle.x) / CONGO_LONGER, y: middle.y + (y - middle.y) / CONGO_LONGER };
        if (i === 0) ctx.moveTo(real.x, real.y);
        else ctx.lineTo(real.x, real.y);
      });
    }
    ctx.fillStyle = ink;
    ctx.fill();
    label(ctx, 'DR Congo', { x: middle.x, y: top - 13 }, { ...words, colour: ink });
    label(ctx, '4 × too big', { x: middle.x, y: bottom + 13 }, { ...words, colour: ink });
    const equator = { x: view.centre.x, y: view.centre.y - polarDistance(0) * view.radius };
    label(ctx, 'Equator', equator, { colour: this.colour('ink-soft'), halo: paper, size: 14 });
    const greenland = placeOnCanvas(MIDDLES.Greenland, map);
    label(ctx, 'Greenland', { x: greenland.x, y: greenland.y + 0.32 * view.radius + 11 }, { ...words, colour: amber });
    ctx.restore();
    if (this.isFinished && progress === 1) this.#drawHandle(ctx, map, south);
  }

  /** The knob on the edge that shows that the map can be turned. */
  #drawHandle(ctx: CanvasRenderingContext2D, map: EarthView, south: number) {
    const amber = this.colour('touch');
    const at = (turned: number) => placeOnCanvas({ lat: south, lng: HOME_LNG + turned }, map);
    for (const side of [-1, 1]) {
      drawPath(ctx, map, [6, 8, 10, 12, 14].map((turned) => ({ lat: south, lng: HOME_LNG + side * turned })), { colour: amber, width: 3 });
      arrow(ctx, at(side * 14), at(side * 20), { colour: amber });
    }
    this.#knob = at(0);
    dot(ctx, this.#knob, 9, amber, this.colour('paper'));
  }
}
