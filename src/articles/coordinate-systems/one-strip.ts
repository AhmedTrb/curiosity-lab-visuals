import type { Frame } from '../../lib/canvas-figure';
import { arrow, dot, drawPath, drawShape, label, line, meridian, type LabelLook, type Spot } from './earth-marks';
import { during, mix, placeAt, placeOnCanvas } from './earth-shape';
import { drawEarth } from './earth-sheet';
import type { Skin } from './earth-skin';
import { HOME_STRIP, ILULISSAT } from './facts';
import { clamp, middleOfStrip, RADIANS, stripOf } from './flat-maps';
import { cutLines, STRIP_LATS, STRIPS } from './one-strip-cuts';
import { metresOnFlat, MIDDLE_LINE, placeFromMetres, TOWN_METRES } from './one-strip-grid';
import { drawCoarseMap, drawGrid, drawMap, drawSides, flatHome, HOME_MIDDLE, onCanvas, SEAM, type Camera } from './one-strip-map';
import { GRID_CELLS } from './one-strip-photo';
import { drawPhoto, type PhotoMoment } from './one-strip-pixels';
import { aboutStrip, STEPS } from './one-strip-steps';
import { CLOSE_RADIUS, DRAWN_WIDTH, FLAT_STRIP, TOWN_AT_HOME, zoomAt } from './one-strip-zoom';
import { EarthScene } from './earth-scene';
import type { EarthView } from './types';

const SKIN: Skin = { lit: { Greenland: 'touch' } };

/** Every position below is on a drawing as wide as `DRAWN_WIDTH` and 360 high, and grows or shrinks with the canvas. */
const MIDDLE: Spot = { x: 240, y: 180 };

const GLOBE_TILT = 24;
const SIDE_GLOBE = { centre: { x: 150, y: 176 }, radius: 128 };

/** Where the town is after moving on to the next strip. */
const TOWN_AT_SEAM: Spot = { x: 86, y: 172 };

const TOWN = flatHome(ILULISSAT);
const WRONG_TOWN = flatHome(placeFromMetres(TOWN_METRES, HOME_STRIP + 1));
const PIXEL_SIZE = 17;
const WHOLE_PHOTO: PhotoMoment = { scan: 1, grid: 1, refill: 1 };

/** The town on the globe and on the thin strip, which a larger dot would hide. */
const SMALL_DOT = 4;

/** A finger that moves less than this is a tap. */
const TAP_PIXELS = 8;

/** The camera that puts the town at a spot on the canvas. */
const cameraAt = ({ x, y }: Spot, radius: number): Camera => ({ centre: { x: x - TOWN.x * radius, y: y + TOWN.y * radius }, radius });
const mixSpot = (from: Spot, to: Spot, amount: number): Spot => ({ x: mix(from.x, to.x, amount), y: mix(from.y, to.y, amount) });

const stripEdges = (middle: number) => [
  ...meridian(middle - 3, ...STRIP_LATS),
  ...[...meridian(middle + 3, ...STRIP_LATS)].reverse(),
  { lat: STRIP_LATS[0], lng: middle - 3 },
];

export class OneStrip extends EarthScene {
  protected readonly steps = STEPS;
  /** Canvas pixels per unit of the drawing. */
  #unit = 1;

  /** True while the reader looks for another strip, instead of at the last step. */
  #isChoosing = false;
  /** The longitude that faces the reader, and the one it is on its way to. */
  #facing = HOME_MIDDLE;
  #target = HOME_MIDDLE;
  #said = 0;

  protected override get skins() {
    return [SKIN];
  }

  protected override get isMoving() {
    return this.#isChoosing && this.#facing !== this.#target;
  }

  protected override setup() {
    super.setup();
    const { signal } = this;
    const onPress = (part: string, change: number) =>
      this.find(`[data-part="${part}"]`).addEventListener('click', () => this.#moveOn(change), { signal });
    onPress('west', -1);
    onPress('east', 1);
    this.#listenToGlobe();
  }

  protected override onStep() {
    this.#isChoosing = false;
    this.canvas.classList.remove('cursor-grab', 'active:cursor-grabbing');
  }

  protected drawStep({ ctx, width, dt }: Frame, step: number, progress: number) {
    this.#unit = width / DRAWN_WIDTH;
    if (this.#isChoosing) this.#drawChoice(ctx, dt);
    else [this.#cut, this.#layFlat, this.#measure, this.#refill, this.#nextStrip][step]!.call(this, ctx, progress);
  }

  // ---- the five steps

  #cut(ctx: CanvasRenderingContext2D, progress: number) {
    const view = this.#globe({ centre: MIDDLE, radius: 150 }, mix(-112, -40, during(progress, 0, 0.75)));
    drawEarth(ctx, view, SKIN);
    this.#drawCuts(ctx, view, Math.round(STRIPS * clamp((progress - 0.05) / 0.65)));
    this.#fade(ctx, during(progress, 0.75, 0.95), () => {
      this.#markStrip(ctx, view, HOME_MIDDLE);
      this.#drawTown(ctx, placeOnCanvas(ILULISSAT, view), SMALL_DOT);
      const beside = placeOnCanvas({ lat: -14, lng: SEAM + 2 }, view);
      this.#write(ctx, `strip ${HOME_STRIP}`, beside, { colour: 'sphere', align: 'left', isBold: true });
    });
  }

  #layFlat(ctx: CanvasRenderingContext2D, progress: number) {
    const aside = during(progress, 0, 0.3);
    const place = { centre: mixSpot(MIDDLE, SIDE_GLOBE.centre, aside), radius: mix(150, SIDE_GLOBE.radius, aside) };
    const globe = this.#globe(place, -40);
    this.#drawGlobeWithGap(ctx, globe, HOME_MIDDLE, during(progress, 0.12, 0.3));

    const [across, turned, flat] = [during(progress, 0.3, 0.72), during(progress, 0.34, 0.66), during(progress, 0.62, 0.95)];
    // It comes loose towards the reader before it moves, so it gets a little larger.
    const lift = 1 + 0.12 * during(progress, 0.15, 0.32) * (1 - flat);
    const strip: EarthView = {
      flattening: { kind: 'strip', flat },
      middleLng: mix(-40, HOME_MIDDLE, turned),
      tilt: mix(GLOBE_TILT, 0, turned),
      centre: this.#px(mixSpot(place.centre, FLAT_STRIP.centre, across)),
      radius: mix(place.radius, FLAT_STRIP.radius, across) * lift * this.#unit,
      lats: STRIP_LATS,
      lngs: [HOME_MIDDLE - 3, SEAM],
    };
    this.#drawLooseStrip(ctx, strip, HOME_MIDDLE);
    this.#drawTown(ctx, placeOnCanvas(ILULISSAT, strip), SMALL_DOT);
    this.#fade(ctx, during(progress, 0.92, 1), () => this.#nameFlatStrip(ctx, '6° wide'));
  }

  #measure(ctx: CanvasRenderingContext2D, progress: number) {
    const { near, town: townAt, radius, shapes, detail } = zoomAt(progress);
    if (near < 0.4) this.#fade(ctx, 1 - near / 0.4, () => this.#drawGlobeWithGap(ctx, this.#globe(SIDE_GLOBE, -40), HOME_MIDDLE, 1));

    const camera = this.#camera(townAt, radius);
    const flatView: EarthView = { ...camera, flattening: { kind: 'strip', flat: 1 }, middleLng: HOME_MIDDLE, tilt: 0, lats: STRIP_LATS, lngs: [HOME_MIDDLE - 3, SEAM] };
    if (detail > 0) drawMap(ctx, camera, { colour: this.#colourOf, amber: 1 - detail, around: detail });
    if (shapes > 0) this.#fade(ctx, 1 - detail, () => drawCoarseMap(ctx, camera, this.#colourOf));
    if (shapes < 1) this.#fade(ctx, 1 - shapes, () => drawEarth(ctx, flatView, SKIN));

    drawGrid(ctx, camera, 'home', this.colour('sphere'), during(progress, 0.55, 0.7));
    drawSides(ctx, camera, this.colour('sphere'), 2.5);
    this.#fade(ctx, during(progress, 0.66, 0.78), () => {
      for (const east of [400_000, MIDDLE_LINE, 600_000]) {
        const isMiddle = east === MIDDLE_LINE;
        const spot = onCanvas(metresOnFlat({ east, north: TOWN_METRES.north }), camera);
        this.#write(ctx, isMiddle ? '500,000 m' : east.toLocaleString('en'), { x: spot.x, y: 20 * this.#unit }, { colour: 'sphere', isBold: isMiddle });
      }
    });
    const town = onCanvas(TOWN, camera);
    this.#drawTown(ctx, town, mix(SMALL_DOT, 7, near));
    this.#fade(ctx, during(progress, 0.55, 0.65), () => this.#nameTown(ctx, town));
    this.#fade(ctx, during(progress, 0.82, 0.95), () => this.#plate(ctx, '496,096 m east, 7,678,874 m north'));
  }

  #refill(ctx: CanvasRenderingContext2D, progress: number) {
    this.#fade(ctx, 1 - during(progress, 0, 0.1), () => this.#drawHomeMap(ctx, this.#camera(TOWN_AT_HOME)));
    const moment = { scan: clamp((progress - 0.08) / 0.32), grid: during(progress, 0.4, 0.5), refill: clamp((progress - 0.5) / 0.42) };
    drawPhoto(ctx, this.#colourOf, this.#px(MIDDLE), PIXEL_SIZE * this.#unit, moment);
    this.#fade(ctx, during(progress, 0.93, 1), () => {
      const half = (GRID_CELLS / 2) * PIXEL_SIZE;
      const x = MIDDLE.x + half + 9;
      const [top, bottom] = [MIDDLE.y - half, MIDDLE.y - half + PIXEL_SIZE];
      const mark = [{ x: x - 4, y: top }, { x: x + 4, y: top }, { x, y: top }, { x, y: bottom }, { x: x - 4, y: bottom }, { x: x + 4, y: bottom }];
      line(ctx, mark.map((spot) => this.#px(spot)), { colour: this.colour('ink'), width: 2 });
      this.#write(ctx, '10 m', this.#px({ x: x + 10, y: (top + bottom) / 2 }), { align: 'left', isBold: true });
    });
  }

  #nextStrip(ctx: CanvasRenderingContext2D, progress: number) {
    const camera = this.#camera(mixSpot(TOWN_AT_HOME, TOWN_AT_SEAM, during(progress, 0.18, 0.42)));
    const next = during(progress, 0.32, 0.5);
    this.#fade(ctx, during(progress, 0, 0.12), () => {
      this.#drawHomeMap(ctx, camera, next);
      drawGrid(ctx, camera, 'next', this.colour('ink'), next);
      drawSides(ctx, camera, this.colour('sphere'), 2.5);
    });

    // The finished photo shrinks to its real place on the map.
    const [town, wrong] = [onCanvas(TOWN, camera), onCanvas(WRONG_TOWN, camera)];
    const small = during(progress, 0, 0.2);
    if (small < 1) {
      const spot = mixSpot(this.#px(MIDDLE), town, small);
      this.#fade(ctx, 1 - during(small, 0.7, 1), () => drawPhoto(ctx, this.#colourOf, spot, PIXEL_SIZE * this.#unit * mix(1, 0.03, small), WHOLE_PHOTO));
    }

    this.#fade(ctx, next, () => {
      const top = 7_776_000;
      const [home, other] = [onCanvas(metresOnFlat({ east: MIDDLE_LINE, north: top }), camera), onCanvas(flatHome(placeFromMetres({ east: MIDDLE_LINE, north: top }, HOME_STRIP + 1)), camera)];
      const y = 20 * this.#unit;
      this.#write(ctx, '500,000 m', { x: home.x, y }, { colour: 'sphere', isBold: true });
      this.#write(ctx, '500,000 m', { x: other.x, y }, { isBold: true });
      this.#write(ctx, `strip ${HOME_STRIP}`, this.#px({ x: 160, y: 268 }), { colour: 'sphere', isBold: true });
      this.#write(ctx, `strip ${HOME_STRIP + 1}`, this.#px({ x: 322, y: 268 }), { isBold: true });
    });

    const jump = during(progress, 0.55, 0.85);
    if (jump > 0) {
      const arc = Array.from({ length: 25 }, (_, i) => {
        const at = (i / 24) * jump;
        const { x, y } = mixSpot(town, wrong, at);
        return { x, y: y - Math.sin(at * Math.PI) * 42 * this.#unit };
      });
      line(ctx, arc, { colour: this.colour('ink'), width: 3, dash: [2, 7] });
      dot(ctx, arc.at(-1)!, 7, this.colour('ink'), this.colour('paper'));
    }
    this.#fade(ctx, during(progress, 0.15, 0.25), () => {
      this.#drawTown(ctx, town);
      this.#nameTown(ctx, town);
    });
    this.#fade(ctx, during(progress, 0.48, 0.56), () => this.#plate(ctx, '496,096 m east, 7,678,874 m north'));
    this.#fade(ctx, during(progress, 0.85, 0.95), () => {
      const top = mixSpot(town, wrong, 0.5);
      this.#write(ctx, '238 km', { x: top.x, y: top.y - 62 * this.#unit }, { isBold: true, size: 19 });
      this.#write(ctx, 'same numbers', { x: wrong.x, y: wrong.y + this.#belowDot }, { isBold: true });
    });
  }

  // ---- choosing another strip

  /** Moves on by a number of strips. The first time, this also brings the globe back. */
  #moveOn(change: number) {
    // Before the rest, because the reader may have gone back, and a new step ends the choosing.
    this.showEnd();
    this.#isChoosing = true;
    this.canvas.classList.add('cursor-grab', 'active:cursor-grabbing');
    this.#turnTo(((stripOf(this.#target) - 1 + change + STRIPS) % STRIPS) + 1);
  }

  #sayStrip() {
    this.#said = stripOf(this.#target);
    this.say(aboutStrip(this.#said));
  }

  /** Turning needs a sideways move, so that scrolling past on a phone changes nothing. A tap chooses the strip under it. */
  #listenToGlobe() {
    const { canvas, signal } = this;
    let start: (Spot & { readonly facing: number }) | undefined;
    let isTurning = false;
    const listen = (name: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', action: (event: PointerEvent) => void) =>
      canvas.addEventListener(name, action, { signal });

    listen('pointerdown', (event) => {
      if (!this.#isChoosing || !event.isPrimary || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      start = { x: event.clientX, y: event.clientY, facing: this.#facing };
      isTurning = false;
    });
    listen('pointermove', (event) => {
      if (!start || !this.#isChoosing) return;
      const [dx, dy] = [event.clientX - start.x, event.clientY - start.y];
      if (!isTurning && (Math.abs(dx) < TAP_PIXELS || Math.abs(dx) < Math.abs(dy))) return;
      isTurning = true;
      this.#facing = this.#target = start.facing - dx / (SIDE_GLOBE.radius * this.#unit) / RADIANS;
      if (stripOf(this.#target) !== this.#said) this.#sayStrip();
      this.wake();
    });
    listen('pointerup', (event) => {
      if (start && this.#isChoosing) {
        const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
        if (isTurning) this.#turnTo(stripOf(this.#target));
        else if (moved < TAP_PIXELS) this.#tap({ x: event.offsetX, y: event.offsetY });
      }
      start = undefined;
    });
    listen('pointercancel', () => {
      if (start && isTurning && this.#isChoosing) this.#turnTo(stripOf(this.#target));
      start = undefined;
    });
  }

  #tap(spot: Spot) {
    const view = this.#globe(SIDE_GLOBE, this.#facing);
    if (Math.hypot(spot.x - view.centre.x, spot.y - view.centre.y) > view.radius) return;
    const place = placeAt(spot, view);
    if (place) this.#turnTo(stripOf(place.lng));
  }

  /** Brings a strip to the front, the short way round. */
  #turnTo(strip: number) {
    const middle = middleOfStrip(strip);
    this.#target = middle + Math.round((this.#facing - middle) / 360) * 360;
    this.#sayStrip();
    this.wake();
  }

  #drawChoice(ctx: CanvasRenderingContext2D, dt: number) {
    this.#facing = this.ease(this.#facing, this.#target, dt);
    const strip = stripOf(this.#target);
    const middle = middleOfStrip(strip);
    this.#drawGlobeWithGap(ctx, this.#globe(SIDE_GLOBE, this.#facing), middle, 1);

    const { x } = SIDE_GLOBE.centre;
    const look = { colour: this.colour('touch'), width: 3 };
    arrow(ctx, this.#px({ x: x + 14, y: 332 }), this.#px({ x: x + 62, y: 332 }), look);
    arrow(ctx, this.#px({ x: x - 14, y: 332 }), this.#px({ x: x - 62, y: 332 }), look);

    const flat: EarthView = {
      flattening: { kind: 'strip', flat: 1 },
      middleLng: middle,
      tilt: 0,
      centre: this.#px(FLAT_STRIP.centre),
      radius: FLAT_STRIP.radius * this.#unit,
      lats: STRIP_LATS,
      lngs: [middle - 3, middle + 3],
    };
    this.#drawLooseStrip(ctx, flat, middle);
    this.#nameFlatStrip(ctx, `strip ${strip}`);
  }

  // ---- pieces of the drawings

  #colourOf = (name: string) => this.colour(name);

  #px({ x, y }: Spot): Spot {
    return { x: x * this.#unit, y: y * this.#unit };
  }

  #globe({ centre, radius }: Camera, middleLng: number): EarthView {
    return { flattening: { kind: 'round' }, middleLng, tilt: GLOBE_TILT, centre: this.#px(centre), radius: radius * this.#unit };
  }

  /** A close-up in canvas pixels, with the town at a spot of the drawing. */
  #camera(town: Spot, radius = CLOSE_RADIUS): Camera {
    return cameraAt(this.#px(town), radius * this.#unit);
  }

  #fade(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    draw();
    ctx.restore();
  }

  #drawCuts(ctx: CanvasRenderingContext2D, view: EarthView, count: number) {
    this.#fade(ctx, 0.6, () => {
      ctx.beginPath();
      for (const spots of cutLines(view, count)) spots.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = this.colour('sphere');
      ctx.lineWidth = Math.max(0.8, 1.2 * this.#unit);
      ctx.stroke();
    });
  }

  #markStrip(ctx: CanvasRenderingContext2D, view: EarthView, middle: number) {
    const colour = this.colour('sphere');
    drawShape(ctx, view, [stripEdges(middle)], { fill: colour, fillAlpha: 0.25, line: { colour, width: 3 } });
  }

  /** The globe with all its cuts, and a hole where the strip was. */
  #drawGlobeWithGap(ctx: CanvasRenderingContext2D, view: EarthView, middle: number, gap: number) {
    drawEarth(ctx, view, SKIN);
    this.#drawCuts(ctx, view, STRIPS);
    drawShape(ctx, view, [stripEdges(middle)], { fill: this.colour('paper'), fillAlpha: gap, line: { colour: this.colour('sphere'), width: 1.5 } });
  }

  #drawLooseStrip(ctx: CanvasRenderingContext2D, view: EarthView, middle: number) {
    drawEarth(ctx, view, SKIN);
    drawPath(ctx, view, stripEdges(middle), { colour: this.colour('sphere'), width: 2.5 });
  }

  #drawHomeMap(ctx: CanvasRenderingContext2D, camera: Camera, next = 0) {
    drawMap(ctx, camera, { colour: this.#colourOf, next });
    drawGrid(ctx, camera, 'home', this.colour('sphere'), 1);
    drawSides(ctx, camera, this.colour('sphere'), 2.5);
  }

  #drawTown(ctx: CanvasRenderingContext2D, spot: Spot, radius = 7) {
    dot(ctx, spot, radius, this.colour('touch'), this.colour('paper'));
  }

  get #belowDot() {
    return 12 + this.#letters(15) * 0.6;
  }

  #nameTown(ctx: CanvasRenderingContext2D, { x, y }: Spot) {
    this.#write(ctx, 'Ilulissat', { x, y: y + this.#belowDot }, { isBold: true });
  }

  /** Next to the strip, where it is widest. */
  #nameFlatStrip(ctx: CanvasRenderingContext2D, text: string) {
    this.#write(ctx, text, this.#px({ x: FLAT_STRIP.centre.x + 16, y: FLAT_STRIP.centre.y }), { colour: 'sphere', align: 'left', isBold: true });
  }

  /** Letters grow with the drawing, but stay readable on a phone. */
  #letters(size: number) {
    return clamp(size * this.#unit, 13, size * 1.25);
  }

  #write(
    ctx: CanvasRenderingContext2D,
    text: string,
    spot: Spot,
    { colour = 'ink', align = 'center', isBold = false, size = 15 }: { colour?: string; align?: LabelLook['align']; isBold?: boolean; size?: number } = {},
  ) {
    label(ctx, text, spot, { colour: this.colour(colour), halo: this.colour('paper'), align, bold: isBold, size: this.#letters(size) });
  }

  /** The town's address, on a dark ground at the bottom of the map. */
  #plate(ctx: CanvasRenderingContext2D, text: string) {
    const size = this.#letters(15);
    const { x, y } = this.#px({ x: MIDDLE.x, y: 336 });
    ctx.font = `600 ${size}px ${getComputedStyle(this.canvas).fontFamily}`;
    const width = ctx.measureText(text).width + size * 1.6;
    ctx.fillStyle = this.colour('paper');
    ctx.fillRect(x - width / 2, y - size, width, size * 2);
    this.#write(ctx, text, { x, y }, { colour: 'touch', isBold: true });
  }
}
