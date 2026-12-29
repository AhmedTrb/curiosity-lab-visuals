import type { Grid, Pose } from './flatten-paths';
import type { Spot } from './types';

/** Fine enough that a slanted tile can't be told from the real bend. */
const TILES = 10;
/** Tiles overlap by this many pixels, so that no lines show between them. */
const OVERLAP = 0.6;

/** Draws a flat page bent into any pose, as many small slanted tiles. */
export function drawPage(ctx: CanvasRenderingContext2D, page: HTMLCanvasElement, pose: Pose): void {
  const spots: Spot[] = [];
  for (let i = 0; i <= TILES; i++) for (let j = 0; j <= TILES; j++) spots.push(pose(j / TILES, i / TILES));
  const [wide, tall] = [page.width / TILES, page.height / TILES];
  for (let i = 0; i < TILES; i++) {
    for (let j = 0; j < TILES; j++) {
      const at = i * (TILES + 1) + j;
      const [a, b, c, d] = [spots[at]!, spots[at + 1]!, spots[at + TILES + 2]!, spots[at + TILES + 1]!];
      // The slanted tile that comes closest to all four corners, per pixel of the page.
      const [xx, yx] = [(b.x - a.x + c.x - d.x) / 2 / wide, (b.y - a.y + c.y - d.y) / 2 / wide];
      const [xy, yy] = [(d.x - a.x + c.x - b.x) / 2 / tall, (d.y - a.y + c.y - b.y) / 2 / tall];
      const [moreX, moreY] = [OVERLAP / Math.hypot(xx, yx), OVERLAP / Math.hypot(xy, yy)];
      const left = Math.max(0, j * wide - moreX);
      const top = Math.max(0, i * tall - moreY);
      const width = Math.min(page.width, (j + 1) * wide + moreX) - left;
      const height = Math.min(page.height, (i + 1) * tall + moreY) - top;
      const [midX, midY] = [(j + 0.5) * wide, (i + 0.5) * tall];
      ctx.save();
      ctx.transform(
        xx, yx, xy, yy,
        (a.x + b.x + c.x + d.x) / 4 - xx * midX - xy * midY,
        (a.y + b.y + c.y + d.y) / 4 - yx * midX - yy * midY,
      );
      ctx.drawImage(page, left, top, width, height, left, top, width, height);
      ctx.restore();
    }
  }
}

const BENDS = 12;

/** Lines printed on the page itself, evenly spaced there. */
export function gridPath({ columns, rows }: Grid, pose: Pose): Path2D {
  const path = new Path2D();
  for (let i = 0; i <= rows; i++) {
    for (let k = 0; k <= BENDS; k++) {
      const { x, y } = pose(k / BENDS, i / rows);
      if (k === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  }
  for (let i = 0; i <= columns; i++) {
    for (let k = 0; k <= BENDS; k++) {
      const { x, y } = pose(i / columns, k / BENDS);
      if (k === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  }
  return path;
}
