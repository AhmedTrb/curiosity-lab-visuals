import { geoGraticule, geoOrthographic, geoPath, type GeoPermissibleObjects, type GeoProjection } from 'd3-geo';
import type { Position } from 'geojson';
import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { dot, label, type Spot } from './canvas-marks';
import type { Point } from './coordinates';
import { centralAngleRad, EARTH_RADIUS_KM, flatKm, haversineKm } from './distance';
import { followExamples } from './examples';
import { formatWholeKm } from './format';
import { loadLand, type Land } from './land';
import { flatPath, greatCirclePath, midpoint } from './paths';
import { INITIAL_PAIR, type Pair } from './points-store';

const RAD = Math.PI / 180;
/** Never quite flat: a sheet this gently curved looks flat and needs no separate drawing code. */
const MIN_CURVE = 0.02;
const ROLL_SECONDS = 3.2;
const RACE_SECONDS = 4;
const MAX_ZOOM = 3.5;
/** Share of the canvas that the map or globe fills. */
const FILL = 0.95;
/** The points should span about this much of the globe's radius before it zooms in. */
const COMFORTABLE_SPAN_RAD = 0.9;
const DEGREES_PER_PIXEL = 0.35;
const MAX_TILT = 80;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Adds up a path on a map that is rolled up by `curve`: 0 is flat and 1 is the globe. */
function runningKm(path: readonly Point[], curve: number): number[] {
  let total = 0;
  return path.map((point, i) => {
    if (i === 0) return 0;
    const before = path[i - 1];
    const middle = ((point.lat + before.lat) / 2) * curve * RAD;
    total += Math.hypot(point.lat - before.lat, (point.lng - before.lng) * Math.cos(middle));
    return total * RAD * EARTH_RADIUS_KM;
  });
}

function pointAt(path: readonly Point[], running: readonly number[], km: number): Point {
  const i = running.findIndex((each) => each >= km);
  if (i <= 0) return path[i === 0 ? 0 : path.length - 1];
  const t = (km - running[i - 1]) / (running[i] - running[i - 1] || 1);
  const [from, to] = [path[i - 1], path[i]];
  return { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
}

const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/** Cuts a path where it leaves one edge of the map and returns at the other. */
function splitAtEdge(path: readonly Point[]): Position[][] {
  const pieces: Position[][] = [[]];
  path.forEach(({ lat, lng }, i) => {
    const at: Position = [Math.abs(lng) <= 180 ? lng : wrap(lng), lat];
    const before = pieces[pieces.length - 1].at(-1);
    if (i > 0 && before && Math.abs(at[0] - before[0]) > 180) {
      const edge = before[0] > 0 ? 180 : -180;
      pieces[pieces.length - 1].push([edge, lat]);
      pieces.push([[-edge, lat]]);
    }
    pieces[pieces.length - 1].push(at);
  });
  return pieces;
}

/** A flat world map that the reader rolls up into a globe. The markup is in FlatGlobe.astro. */
export class FlatGlobe extends CanvasFigure {
  #pair: Pair = INITIAL_PAIR;
  #flat: Point[] = [];
  #sphere: Point[] = [];
  #middle: Point = INITIAL_PAIR.a;
  #land?: Land;
  #roll = 0;
  #rollTarget?: number;
  #zoom = 1;
  #turn = { lat: 0, lng: 0 };
  #raceKm?: number;

  protected setup() {
    followExamples(this, this.signal, (pair) => this.#showPair(pair));
    const options = { signal: this.signal };
    this.#slider.addEventListener('input', () => {
      this.#rollTarget = undefined;
      this.#roll = Number(this.#slider.value);
      this.#describe();
    }, options);
    this.find('[data-roll]').addEventListener('click', () => {
      this.#rollTo((this.#rollTarget ?? this.#roll) > 0.5 ? 0 : 1);
    }, options);
    this.find('[data-race]').addEventListener('click', () => {
      this.#raceKm = 0;
    }, options);
    this.onDrag((dx, dy) => {
      this.#turn = {
        lng: this.#turn.lng - dx * DEGREES_PER_PIXEL,
        lat: clamp(this.#turn.lat + dy * DEGREES_PER_PIXEL, -MAX_TILT - this.#middle.lat, MAX_TILT - this.#middle.lat),
      };
    });
    // Without the outlines the lines and the globe still work, so keep going and say why in the log.
    loadLand().then(
      (land) => {
        this.#land = land;
      },
      (error: unknown) => console.error('flat-globe: could not load the land outlines', error),
    );
  }

  protected override onFirstSeen() {
    if (!this.prefersStill) this.#rollTo(1);
  }

  get #slider(): HTMLInputElement {
    return this.find('input[type="range"]');
  }

  #showPair(pair: Pair) {
    this.#pair = pair;
    this.#flat = flatPath(pair.a, pair.b);
    this.#sphere = greatCirclePath(pair.a, pair.b);
    this.#middle = midpoint(pair.a, pair.b);
    this.#turn = { lat: 0, lng: 0 };
    this.#raceKm = undefined;
    this.#describe();
  }

  #rollTo(target: number) {
    this.#rollTarget = target;
    if (this.prefersStill) this.#roll = target;
    this.#describe();
  }

  #describe() {
    const { a, b } = this.#pair;
    const willBeGlobe = (this.#rollTarget ?? this.#roll) > 0.5;
    this.setText('roll', willBeGlobe ? 'Lay it flat' : 'Roll it up');
    const flat = flatKm(a, b);
    const sphere = haversineKm(a, b);
    const extra = sphere === 0 ? 0 : flat / sphere - 1;
    const onGlobe =
      extra < 0.02
        ? 'Rolled up, the two lines almost match. This is a pair that flat Pythagoras gets nearly right.'
        : `On the globe the shortest path is ${formatWholeKm(sphere)}. Flat Pythagoras answers ${formatWholeKm(flat)}, the length its line had on the flat map.`;
    this.setText(
      'verdict',
      willBeGlobe ? onGlobe : 'On the flat map the orange line is straight, so it looks like the shortest way.',
    );
  }

  protected draw(frame: Frame) {
    this.#advance(frame.dt);
    const { ctx, width, height } = frame;
    const curve = MIN_CURVE + (1 - MIN_CURVE) * smooth(this.#roll);
    const projection = this.#projection(width, height, curve);
    const path = geoPath(projection, ctx);
    const trace = (object: GeoPermissibleObjects) => {
      ctx.beginPath();
      path(object);
    };
    const bend = ([lng, lat]: Position): Position => [lng * curve, lat * curve];

    this.#drawSheet(ctx, trace, bend, curve);
    this.#drawPaths(ctx, projection, trace, bend);

    const runningFlat = runningKm(this.#flat, smooth(this.#roll));
    const runningSphere = runningKm(this.#sphere, smooth(this.#roll));
    this.setText('flat', formatWholeKm(runningFlat.at(-1) ?? 0));
    this.setText('sphere', formatWholeKm(runningSphere.at(-1) ?? 0));

    const place = ({ lat, lng }: Point) => this.#place(projection, bend([Math.abs(lng) <= 180 ? lng : wrap(lng), lat]));
    this.#drawRace(ctx, frame.dt, place, runningFlat, runningSphere);
    this.#drawEnds(ctx, place);
  }

  #advance(dt: number) {
    if (this.#rollTarget !== undefined) {
      const step = Math.sign(this.#rollTarget - this.#roll) * (dt / ROLL_SECONDS);
      const isDone = Math.abs(this.#rollTarget - this.#roll) <= Math.abs(step) || step === 0;
      this.#roll = isDone ? this.#rollTarget : this.#roll + step;
      if (isDone) this.#rollTarget = undefined;
      this.#slider.value = String(this.#roll);
    }
    const { a, b } = this.#pair;
    const span = Math.max(centralAngleRad(a, b), flatKm(a, b) / EARTH_RADIUS_KM);
    this.#zoom = this.ease(this.#zoom, clamp(COMFORTABLE_SPAN_RAD / (span || 1), 1, MAX_ZOOM), dt);
  }

  #projection(width: number, height: number, curve: number): GeoProjection {
    const roll = smooth(this.#roll);
    // How far the sheet reaches from its middle, in Earth radii, at this stage of rolling up.
    const reachAcross = Math.sin(Math.min(Math.PI * curve, Math.PI / 2)) / curve;
    const reachUp = Math.sin((Math.PI / 2) * curve) / curve;
    const scale = Math.min(width / 2 / reachAcross, height / 2 / reachUp) * FILL * this.#zoom ** roll;
    // The flat sheet stays centred, and turns to face the two points as it closes into a globe.
    const turned = roll ** 3;
    const lng = (this.#middle.lng + this.#turn.lng) * turned;
    const lat = (this.#middle.lat + this.#turn.lat) * turned;
    return geoOrthographic()
      .scale(scale / curve)
      .translate([width / 2, height / 2])
      .rotate([-lng, -lat])
      .clipAngle(90)
      .precision(0.3);
  }

  #drawSheet(
    ctx: CanvasRenderingContext2D,
    trace: (object: GeoPermissibleObjects) => void,
    bend: (at: Position) => Position,
    curve: number,
  ) {
    const isClosed = this.#roll >= 0.999;
    const edges = isClosed ? [] : sheetEdge().map(bend);
    trace(isClosed ? { type: 'Sphere' } : { type: 'Polygon', coordinates: [edges] });
    ctx.fillStyle = this.colour('sea');
    ctx.fill();
    ctx.strokeStyle = this.colour('sea-deep');
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const grid = geoGraticule().step([30, 30]).extent([[-180, -90], [180, 90]])();
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    trace({ type: 'MultiLineString', coordinates: grid.coordinates.map((each) => each.map(bend)) });
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (!this.#land) return;
    const { shapes, coasts } = this.#land;
    trace({ type: 'MultiPolygon', coordinates: shapes.coordinates.map((shape) => shape.map((ring) => ring.map(bend))) });
    ctx.fillStyle = this.colour('land');
    ctx.fill();
    trace({ type: 'MultiLineString', coordinates: coasts.coordinates.map((coast) => coast.map(bend)) });
    ctx.strokeStyle = this.colour('ink-soft');
    ctx.globalAlpha = 0.55 + 0.1 * curve;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  #drawPaths(
    ctx: CanvasRenderingContext2D,
    projection: GeoProjection,
    trace: (object: GeoPermissibleObjects) => void,
    bend: (at: Position) => Position,
  ) {
    const lines = [
      { path: this.#flat, colour: this.colour('flat') },
      { path: this.#sphere, colour: this.colour('sphere') },
    ];
    lines.forEach(({ path, colour }) => {
      const object: GeoPermissibleObjects = {
        type: 'MultiLineString',
        coordinates: splitAtEdge(path).map((piece) => piece.map(bend)),
      };
      ctx.strokeStyle = colour;
      // Round the back of the globe, seen faintly through it.
      projection.clipAngle(180);
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 7]);
      trace(object);
      ctx.stroke();
      projection.clipAngle(90);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 4;
      ctx.setLineDash([]);
      trace(object);
      ctx.stroke();
    });
  }

  #place(projection: GeoProjection, at: Position): { spot: Spot; isNear: boolean } {
    const [x, y] = projection([at[0], at[1]]) ?? [0, 0];
    const [lng, lat] = projection.rotate();
    const distance = centralAngleRad({ lat: at[1], lng: at[0] }, { lat: -lat, lng: -lng });
    return { spot: { x, y }, isNear: distance <= Math.PI / 2 };
  }

  #drawRace(
    ctx: CanvasRenderingContext2D,
    dt: number,
    place: (point: Point) => { spot: Spot; isNear: boolean },
    runningFlat: readonly number[],
    runningSphere: readonly number[],
  ) {
    if (this.#raceKm === undefined) return;
    const longest = Math.max(runningFlat.at(-1) ?? 0, runningSphere.at(-1) ?? 0);
    this.#raceKm = this.prefersStill ? longest / 2 : Math.min(longest, this.#raceKm + (longest * dt) / RACE_SECONDS);
    const km = this.#raceKm;
    [
      { path: this.#flat, running: runningFlat, colour: this.colour('flat') },
      { path: this.#sphere, running: runningSphere, colour: this.colour('sphere') },
    ].forEach(({ path, running, colour }) => {
      const { spot, isNear } = place(pointAt(path, running, km));
      ctx.globalAlpha = isNear ? 1 : 0.4;
      dot(ctx, spot, 8, colour, this.colour('paper'));
      ctx.globalAlpha = 1;
    });
  }

  #drawEnds(ctx: CanvasRenderingContext2D, place: (point: Point) => { spot: Spot; isNear: boolean }) {
    const ends = [
      { name: 'A', ...place(this.#pair.a) },
      { name: 'B', ...place(this.#pair.b) },
    ];
    ends.forEach(({ name, spot, isNear }) => {
      ctx.globalAlpha = isNear ? 1 : 0.35;
      dot(ctx, spot, 6, this.colour('touch'), this.colour('paper'));
      label(ctx, name, { x: spot.x, y: spot.y + 20 }, { colour: this.colour('ink'), halo: this.colour('paper'), bold: true, size: 17 });
      ctx.globalAlpha = 1;
    });
  }
}

/** Runs clockwise round the map, with enough points for each side to bend. */
function sheetEdge(): Position[] {
  const steps = Array.from({ length: 36 }, (_, i) => i / 36);
  return [
    ...steps.map((t): Position => [-180, -90 + 180 * t]),
    ...steps.map((t): Position => [-180 + 360 * t, 90]),
    ...steps.map((t): Position => [180, 90 - 180 * t]),
    ...steps.map((t): Position => [180 - 360 * t, -90]),
    [-180, -90],
  ];
}
