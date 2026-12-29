import { ArticlePreview } from '../../lib/article-preview';
import type { Frame } from '../../lib/canvas-figure';
import type { MultiLineString } from 'geojson';
import { coastVectors, createProjection, drawWire, GRID } from './camera';
import { dot, label, line } from './canvas-marks';
import { EXAMPLES } from './examples';
import { flatPath, greatCirclePath } from './paths';
import { toVector, type Vector } from './vectors';

/** Parts of the scene, as [start, end] in seconds. */
const TURN = [0, 2] as const;
const FLAT_LINE = [1.2, 2.6] as const;
const SHORT_LINE = [2.4, 3.6] as const;
const DURATION = 4;
const NUMBER_FADE_SECONDS = 0.4;

const { a, b } = EXAMPLES['london-vancouver'].pair;
const FLAT_LINE_SPOTS = flatPath(a, b).map(toVector);
const SHORT_LINE_SPOTS = greatCirclePath(a, b).map(toVector);
/** Where the globe ends up facing, and how far it turns to get there, in degrees. */
const FACING = { lat: 48, lng: -62 };
const TURN_DEGREES = 110;

const share = (time: number, [from, to]: readonly [number, number]) =>
  Math.min(1, Math.max(0, (time - from) / (to - from)));
const slowDown = (t: number) => 1 - (1 - t) ** 3;
const inKm = (km: number) => `${Math.round(km).toLocaleString('en-GB')} km`;

async function fetchCoasts(): Promise<MultiLineString> {
  const response = await fetch('/coasts.json');
  if (!response.ok) throw new Error(`coasts.json answered ${response.status}`);
  return (await response.json()) as MultiLineString;
}

/** The globe turns to London and Vancouver, then draws the flat map's line and the shortest one. */
export class DistancePreview extends ArticlePreview {
  protected readonly duration = DURATION;
  #coasts: Vector[][] = [];

  protected async prepare() {
    this.#coasts = coastVectors({ coasts: await fetchCoasts() });
  }

  protected drawAt({ ctx, width, height }: Frame, time: number) {
    const centre = { x: width / 2, y: height / 2 };
    const radius = height * 0.48;
    const lng = FACING.lng + TURN_DEGREES * (1 - slowDown(share(time, TURN)));
    const project = createProjection({
      forward: toVector({ lat: FACING.lat, lng }),
      up: [0, 0, 1],
      focus: [0, 0, 0],
      centre,
      zoom: radius,
    });

    ctx.beginPath();
    ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = this.colour('sea');
    ctx.fill();
    drawWire(ctx, GRID, project, { colour: this.colour('sea-deep'), width: 1, near: 0.45, far: 0 });
    drawWire(ctx, this.#coasts, project, { colour: this.colour('ink-soft'), width: 1.25, near: 0.9, far: 0 });

    const routes = [
      { spots: FLAT_LINE_SPOTS, part: FLAT_LINE, colour: this.colour('flat'), km: Number(this.dataset.flatKm), below: 20 },
      { spots: SHORT_LINE_SPOTS, part: SHORT_LINE, colour: this.colour('sphere'), km: Number(this.dataset.shortKm), below: -18 },
    ];
    for (const { spots, part, colour } of routes) {
      const drawn = Math.round(slowDown(share(time, part)) * spots.length);
      line(ctx, spots.slice(0, drawn).map(project), colour, 4);
    }
    for (const { spots, part, colour, km, below } of routes) {
      const { x, y } = project(spots[Math.floor(spots.length / 2)]);
      ctx.globalAlpha = share(time, [part[1] - NUMBER_FADE_SECONDS, part[1]]);
      label(ctx, inKm(km), { x, y: y + below }, { colour, halo: this.colour('sea'), size: 17, bold: true });
      ctx.globalAlpha = 1;
    }
    for (const city of [a, b]) {
      const spot = project(toVector(city));
      if (spot.depth > 0) dot(ctx, spot, 6, this.colour('ink'), this.colour('paper'));
    }
  }
}
