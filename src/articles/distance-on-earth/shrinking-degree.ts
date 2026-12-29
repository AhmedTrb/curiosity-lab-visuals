import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { coastVectors, createProjection, drawWire, GRID } from './camera';
import { dot, label, line, type Spot } from './canvas-marks';
import { EARTH_RADIUS_KM } from './distance';
import { loadLand, type Land } from './land';
import { toVector, type Vector } from './vectors';

const RAD = Math.PI / 180;
const DEGREE_KM = EARTH_RADIUS_KM * RAD;
/** Narrower than this, the globe sits above the map instead of beside it. */
const STACK_WIDTH = 600;
const OPENING_LATITUDE = 60;
const TILT = 18;

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Lights up one line of latitude and unrolls it. The markup is in ShrinkingDegree.astro. */
export class ShrinkingDegree extends CanvasFigure {
  #land?: Land;
  #coasts: Vector[][] = [];
  #latitude = 0;
  #target = 0;

  protected setup() {
    this.#slider.addEventListener('input', () => {
      this.#target = Number(this.#slider.value);
      this.#latitude = this.#target;
    }, { signal: this.signal });
    loadLand().then(
      (land) => {
        this.#land = land;
        this.#coasts = coastVectors(land);
      },
      (error: unknown) => console.error('shrinking-degree: could not load the land outlines', error),
    );
  }

  protected override onFirstSeen() {
    if (this.#target === 0) this.#target = OPENING_LATITUDE;
  }

  get #slider(): HTMLInputElement {
    return this.find('input[type="range"]');
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    if (this.#latitude !== this.#target) {
      this.#latitude = this.ease(this.#latitude, this.#target, dt, 2);
      if (Math.abs(this.#latitude - this.#target) < 0.05) this.#latitude = this.#target;
      this.#slider.value = String(this.#latitude);
    }
    const latitude = this.#latitude;
    const side = latitude < 0 ? 'south' : 'north';
    this.setText('latitude', Math.round(latitude) === 0 ? 'the equator' : `${Math.abs(Math.round(latitude))}° ${side}`);
    this.setText('real', `${(DEGREE_KM * Math.cos(Math.round(latitude) * RAD)).toFixed(1)} km`);
    this.setText('flat', `${DEGREE_KM.toFixed(1)} km`);

    const isStacked = width < STACK_WIDTH;
    const radius = isStacked ? Math.min(width, height * 0.52) * 0.46 : height * 0.46;
    this.#drawGlobe(ctx, isStacked ? { x: width / 2, y: radius + 6 } : { x: radius + 6, y: height / 2 }, radius);

    const left = isStacked ? 4 : radius * 2 + width * 0.07;
    const mapWidth = Math.min(width - left - 4, (height - 60) * 2);
    const mapHeight = mapWidth / 2;
    const top = isStacked ? radius * 2 + 50 : (height - mapHeight) / 2;
    this.#drawMap(ctx, { left, top, width: mapWidth, height: mapHeight });
  }

  #drawGlobe(ctx: CanvasRenderingContext2D, centre: Spot, radius: number) {
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = this.colour('sea');
    ctx.fill();
    const project = createProjection({
      forward: toVector({ lat: TILT, lng: 10 }),
      up: [0, 0, 1],
      focus: [0, 0, 0],
      centre,
      zoom: radius,
    });
    drawWire(ctx, GRID, project, { colour: this.colour('sea-deep'), width: 1, near: 0.6, far: 0.2 });
    drawWire(ctx, this.#coasts, project, { colour: this.colour('ink-soft'), width: 1, near: 0.7, far: 0.12 });
    const ring = Array.from({ length: 73 }, (_, i) => toVector({ lat: this.#latitude, lng: i * 5 }));
    drawWire(ctx, [ring], project, { colour: this.colour('sphere'), width: 5, near: 1, far: 0.35 });
  }

  #drawMap(ctx: CanvasRenderingContext2D, { left, top, width, height }: Box) {
    const middle = left + width / 2;
    const toY = (lat: number) => top + ((90 - lat) / 180) * height;
    /** Every line of latitude at its real length, instead of stretched to fill the map. */
    const toSpot = (lng: number, lat: number): Spot => ({
      x: middle + (lng / 360) * width * Math.cos(lat * RAD),
      y: toY(lat),
    });
    const latitudes = Array.from({ length: 61 }, (_, i) => -90 + i * 3);

    ctx.beginPath();
    [...latitudes.map((lat) => toSpot(-180, lat)), ...latitudes.toReversed().map((lat) => toSpot(180, lat))].forEach(
      ({ x, y }) => ctx.lineTo(x, y),
    );
    ctx.fillStyle = this.colour('sea');
    ctx.fill();
    ctx.strokeStyle = this.colour('sea-deep');
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.globalAlpha = 0.6;
    this.#land?.coasts.coordinates.forEach((coast) => {
      line(ctx, coast.map(([lng, lat]) => toSpot(lng, lat)), this.colour('ink-soft'), 1);
    });
    ctx.globalAlpha = 0.7;
    ctx.setLineDash([2, 6]);
    ctx.strokeStyle = this.colour('flat');
    ctx.strokeRect(left, top, width, height);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    const y = toY(this.#latitude);
    const half = (width / 2) * Math.cos(this.#latitude * RAD);
    line(ctx, [{ x: left, y }, { x: left + width, y }], this.colour('flat'), 3);
    line(ctx, [{ x: middle - half, y }, { x: middle + half, y }], this.colour('sphere'), 7);
    [left, left + width].forEach((x) => dot(ctx, { x, y }, 5, this.colour('flat'), this.colour('paper')));
    const halo = this.colour('paper');
    label(ctx, 'What the flat map draws', { x: left, y: top - 16 }, { colour: this.colour('flat'), halo, align: 'left' });
    label(ctx, 'Its real length', { x: middle, y: top + height + 18 }, { colour: this.colour('sphere'), halo });
  }
}
