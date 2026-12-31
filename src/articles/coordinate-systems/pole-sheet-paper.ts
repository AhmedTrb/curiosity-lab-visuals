import type { Spot } from './earth-marks';
import { line } from './earth-marks';
import { vecOnCanvas } from './earth-shape';
import { RADIANS } from './flat-maps';
import type { EarthView, Vec3 } from './types';

/** The sheet that lies on the pole. Lengths are in Earth radii. */
export interface Sheet {
  readonly height: number;
  readonly half: number;
  /** Degrees that it is turned. */
  readonly turn: number;
}

const GRID_SQUARES = 8;
/** Thick enough to see an edge, so that the sheet reads as a thing that lies there. */
const THICKNESS = 0.03;
const SHADOW_POINTS = 16;
/** The sheet appears this far above the pole, with hardly any shadow. */
const FAINT_HEIGHT = 1;

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

function onSheet({ height, half, turn }: Sheet, across: number, down: number): Vec3 {
  const [cos, sin] = [Math.cos(turn * RADIANS), Math.sin(turn * RADIANS)];
  return { x: half * (across * cos + down * sin), y: height, z: half * (down * cos - across * sin) };
}

function fill(ctx: CanvasRenderingContext2D, spots: readonly Spot[], colour: string, alpha: number) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  spots.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.restore();
}

/** Grid lines, edges and a see-through surface. `alpha` is for the whole sheet. */
export function drawSheet(ctx: CanvasRenderingContext2D, view: EarthView, sheet: Sheet, colour: string, alpha: number) {
  if (alpha <= 0) return;
  const at = (across: number, down: number, drop = 0) => {
    const spot = onSheet(sheet, across, down);
    return vecOnCanvas({ ...spot, y: spot.y - drop }, view);
  };
  const corners = CORNERS.map(([across, down]) => at(across, down));
  ctx.save();
  ctx.globalAlpha *= alpha;
  fill(ctx, corners, colour, 0.26);

  ctx.globalAlpha *= 0.4;
  for (let i = 1; i < GRID_SQUARES; i++) {
    const along = (i / GRID_SQUARES) * 2 - 1;
    line(ctx, [at(along, -1), at(along, 1)], { colour, width: 1 });
    line(ctx, [at(-1, along), at(1, along)], { colour, width: 1 });
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha *= alpha;
  CORNERS.forEach(([across, down], i) => {
    const [nextAcross, nextDown] = CORNERS[(i + 1) % CORNERS.length]!;
    // Only the sides that face the viewer show their thickness.
    const middle = onSheet(sheet, (across + nextAcross) / 2, (down + nextDown) / 2);
    if (middle.z <= 0) return;
    fill(ctx, [at(across, down), at(nextAcross, nextDown), at(nextAcross, nextDown, THICKNESS), at(across, down, THICKNESS)], colour, 0.7);
  });
  line(ctx, [...corners, corners[0]!], { colour, width: 2 });
  ctx.restore();
}

/** The sheet's shadow, straight below it on the ball. It gets darker as the sheet comes down. */
export function drawShadow(ctx: CanvasRenderingContext2D, view: EarthView, sheet: Sheet, colour: string, alpha: number) {
  const strength = alpha * 0.55 * Math.max(0, 1 - (sheet.height - 1) / FAINT_HEIGHT);
  if (strength <= 0) return;
  const [cos, sin] = [Math.cos(view.tilt * RADIANS), Math.sin(view.tilt * RADIANS)];
  const spots = CORNERS.flatMap(([across, down], i) => {
    const [nextAcross, nextDown] = CORNERS[(i + 1) % CORNERS.length]!;
    return Array.from({ length: SHADOW_POINTS }, (_, k): Spot => {
      const share = k / SHADOW_POINTS;
      const above = onSheet(sheet, across + (nextAcross - across) * share, down + (nextDown - down) * share);
      // Beyond the ball there is nothing for the shadow to fall on.
      const out = Math.max(1, Math.hypot(above.x, above.z));
      const [x, z] = [above.x / out, above.z / out];
      const point = { x, y: Math.sqrt(Math.max(0, 1 - x * x - z * z)), z };
      if (point.y * sin + z * cos >= 0) return vecOnCanvas(point, view);
      const [right, up] = [x, point.y * cos - z * sin];
      const reach = view.radius / (Math.hypot(right, up) || 1);
      return { x: view.centre.x + right * reach, y: view.centre.y - up * reach };
    });
  });
  fill(ctx, spots, colour, strength);
}
