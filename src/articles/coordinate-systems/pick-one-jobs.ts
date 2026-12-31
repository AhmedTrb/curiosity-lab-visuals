import { dot, line, type Spot } from './earth-marks';
import { mix, smooth } from './earth-shape';
import { ILULISSAT } from './facts';
import { clamp } from './flat-maps';
import { grow, type Card, type Shape } from './pick-one-shapes';
import type { Place, SystemName } from './types';

/** Small pictures of what each system is good for, drawn over Greenland in its card. */

export interface Job {
  readonly ctx: CanvasRenderingContext2D;
  readonly card: Card;
  readonly shape: Shape;
  /** Pixels for one Earth radius. */
  readonly scale: number;
  /** 0 to 1. */
  readonly amount: number;
  readonly colour: string;
  readonly ink: string;
  readonly paper: string;
}

/** Zooming in on a web map: every time, one square becomes four. */
const ZOOMS = 4;
/** Side of a square that is counted. */
const COUNTED_PX = 7;
/** The way that sea ice leaves the Arctic, along Greenland's east coast. Drawn by eye. */
const DRIFT: readonly Place[] = [
  { lat: 84.5, lng: 12 }, { lat: 82, lng: 2 }, { lat: 79, lng: -6 }, { lat: 76, lng: -11 }, { lat: 73, lng: -15 }, { lat: 70, lng: -19 }, { lat: 67.5, lng: -26 }, { lat: 65, lng: -34 },
];
/** The piece of ice gets smaller when the drawing's scale is smaller than this. */
const FLOE_SCALE = 150;
/** Its corners, in pixels from its middle. */
const FLOE: readonly Spot[] = [{ x: -8, y: -3 }, { x: -2, y: -7 }, { x: 6, y: -5 }, { x: 8, y: 2 }, { x: 2, y: 7 }, { x: -6, y: 5 }];

const onCard = ({ card, scale }: Job, { x, y }: Spot): Spot => ({ x: card.room.middle.x + x * scale, y: card.room.middle.y - y * scale });

function square(ctx: CanvasRenderingContext2D, middle: Spot, side: number, colour: string, width: number) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.strokeRect(middle.x - side / 2, middle.y - side / 2, side, side);
}

/** One line of latitude and one of longitude, meeting at the town. */
function drawAngles(job: Job) {
  const { ctx, card, amount, ink, paper } = job;
  const town = onCard(job, job.shape.spotOf(ILULISSAT));
  const reach = smooth(amount * 1.3);
  const look = { colour: ink, width: 2 };
  line(ctx, [{ x: card.x, y: town.y }, { x: mix(card.x, town.x, reach), y: town.y }], look);
  const floor = card.y + card.height;
  line(ctx, [{ x: town.x, y: floor }, { x: town.x, y: mix(floor, town.y, reach) }], look);
  if (reach === 1) dot(ctx, town, 5, ink, paper);
}

/** Squares inside squares, down to the town. */
function drawZoom(job: Job) {
  const { ctx, card, amount, colour, paper } = job;
  const town = onCard(job, job.shape.spotOf(ILULISSAT));
  const zooms = [{ middle: card.room.middle, side: Math.min(card.room.width, card.room.height) }];
  while (zooms.length < ZOOMS) {
    const { middle, side } = zooms.at(-1)!;
    const quarter = { x: middle.x + (Math.sign(town.x - middle.x) * side) / 4, y: middle.y + (Math.sign(town.y - middle.y) * side) / 4 };
    zooms.push({ middle: quarter, side: side / 2 });
  }
  // The dark edges go below all of the lines, so that they don't cut through a larger square.
  for (const [ink, width] of [[paper, 5], [colour, 2.5]] as const) {
    zooms.forEach(({ middle: { x, y }, side }, zoom) => {
      ctx.save();
      ctx.globalAlpha *= smooth(amount * ZOOMS - zoom);
      square(ctx, { x, y }, side, ink, width);
      line(ctx, [{ x, y: y - side / 2 }, { x, y: y + side / 2 }], { colour: ink, width });
      line(ctx, [{ x: x - side / 2, y }, { x: x + side / 2, y }], { colour: ink, width });
      ctx.restore();
    });
  }
}

/** A photo frame closes in on the town. */
function drawPhoto(job: Job) {
  const { ctx, card, amount, ink, paper } = job;
  const town = onCard(job, job.shape.spotOf(ILULISSAT));
  const side = mix(card.room.height, 14, smooth(amount * 1.2));
  square(ctx, town, side, paper, 5);
  square(ctx, town, side, ink, 2.5);
}

/** Squares of the same size cover the country, column by column. */
function drawCount(job: Job) {
  const { ctx, shape, amount, colour, paper } = job;
  const outlines = grow(shape, 1).map((outline) => outline.map((spot) => onCard(job, spot)));
  const spots = outlines.flat();
  const [xs, ys] = [spots.map(({ x }) => x), spots.map(({ y }) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const columns = Math.ceil((Math.max(...xs) - left) / COUNTED_PX);
  const rows = Math.ceil((Math.max(...ys) - top) / COUNTED_PX);
  ctx.save();
  ctx.beginPath();
  for (const outline of outlines) {
    outline.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
  }
  ctx.clip();
  const covered = Math.round(columns * clamp(amount * 1.1));
  ctx.fillStyle = paper;
  ctx.fillRect(left, top, covered * COUNTED_PX, rows * COUNTED_PX);
  ctx.fillStyle = colour;
  for (let i = 0; i < covered; i++) {
    for (let j = 0; j < rows; j++) ctx.fillRect(left + i * COUNTED_PX, top + j * COUNTED_PX, COUNTED_PX - 1, COUNTED_PX - 1);
  }
  ctx.restore();
}

/** A piece of ice drifts from near the pole along the coast. */
function drawDrift(job: Job) {
  const { ctx, shape, scale, amount, ink, paper } = job;
  const size = Math.min(1, scale / FLOE_SCALE);
  const way = DRIFT.map((place) => onCard(job, shape.spotOf(place)));
  const along = smooth(amount) * (way.length - 1);
  const passed = Math.min(way.length - 2, Math.floor(along));
  const [from, to] = [way[passed]!, way[passed + 1]!];
  const here = { x: mix(from.x, to.x, along - passed), y: mix(from.y, to.y, along - passed) };
  line(ctx, [...way.slice(0, passed + 1), here], { colour: ink, width: 2, dash: [3, 5] });
  ctx.beginPath();
  FLOE.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(here.x + x * size, here.y + y * size) : ctx.lineTo(here.x + x * size, here.y + y * size)));
  ctx.closePath();
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.strokeStyle = paper;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export const JOBS: Readonly<Record<SystemName, (job: Job) => void>> = {
  degrees: drawAngles,
  web: drawZoom,
  strip: drawPhoto,
  equalArea: drawCount,
  polar: drawDrift,
};
