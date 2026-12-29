import { ArticlePreview } from '../../lib/article-preview';
import type { Frame } from '../../lib/canvas-figure';
import { drawPage } from './flatten-mesh';
import { applyHomography, homographyBetween, rectangle, scaleQuad } from './homography';
import { asCanvas, type Box } from './pictures';
import type { PreviewPictures } from './preview.worker';
import { mixQuad, pageAt, phase, quadOf, smooth, snap } from './scan-hook-path';
import type { Quad } from './types';

/** Parts of the scene, as [start, end] in seconds. */
const SNAP = [0.4, 1.05] as const;
const FLIGHT = [1.3, 2.8] as const;
const CLEANING = [3, 4] as const;

/** Where the scan lands, as shares of the picture. */
const LANDING_MIDDLE = 0.765;
const LANDING_HEIGHT = 0.88;

/** The page is found, a copy lifts out and lies flat, and its shadow is wiped away. */
export class ScanPreview extends ArticlePreview {
  protected readonly duration = CLEANING[1];
  #pictures: PreviewPictures | undefined;

  protected async prepare() {
    const worker = new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' });
    try {
      this.#pictures = await new Promise<PreviewPictures>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<PreviewPictures>) => resolve(data);
        worker.onerror = ({ message }) => reject(new Error(message || 'the worker did not start'));
      });
    } finally {
      worker.terminate();
    }
  }

  protected drawAt({ ctx, width, height }: Frame, time: number) {
    if (!this.#pictures) return;
    const { photo, corners, flat, clean } = this.#pictures;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(asCanvas(photo), 0, 0, width, height);

    const found = phase(time, SNAP);
    if (found <= 0) return;
    const quad = scaleQuad(corners, width / photo.width);
    this.#drawOutline(ctx, { x: 0, y: 0, width, height }, quad, found);

    const flown = smooth(phase(time, FLIGHT));
    if (flown <= 0) return;
    const tall = height * LANDING_HEIGHT;
    const wide = (tall * flat.width) / flat.height;
    const landing = { x: width * LANDING_MIDDLE - wide / 2, y: (height - tall) / 2, width: wide, height: tall };
    if (flown < 1) this.#fly(ctx, asCanvas(flat), pageAt(quad, landing, flown));
    else this.#drawLanded(ctx, landing, asCanvas(flat), asCanvas(clean), smooth(phase(time, CLEANING)));
  }

  #drawOutline(ctx: CanvasRenderingContext2D, all: Box, quad: Quad, found: number) {
    // The rest of the photo steps back.
    ctx.globalAlpha = 0.55 * smooth(found);
    ctx.fillStyle = this.colour('paper');
    ctx.beginPath();
    ctx.rect(all.x, all.y, all.width, all.height);
    trace(ctx, quad);
    ctx.fill('evenodd');
    ctx.globalAlpha = Math.min(1, found * 4);
    ctx.strokeStyle = this.colour('ellipsoid');
    ctx.lineWidth = 3;
    ctx.beginPath();
    trace(ctx, mixQuad(quadOf(all), quad, snap(found)));
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  #fly(ctx: CanvasRenderingContext2D, page: HTMLCanvasElement, quad: Quad) {
    const map = homographyBetween(rectangle(1, 1), quad);
    drawPage(ctx, page, (x, y) => applyHomography(map, { x, y }));
  }

  #drawLanded(
    ctx: CanvasRenderingContext2D,
    { x, y, width, height }: Box,
    flat: HTMLCanvasElement,
    clean: HTMLCanvasElement,
    cleaned: number,
  ) {
    ctx.drawImage(flat, x, y, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height * cleaned);
    ctx.clip();
    ctx.drawImage(clean, x, y, width, height);
    ctx.restore();
  }
}

function trace(ctx: CanvasRenderingContext2D, quad: Quad) {
  quad.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}
