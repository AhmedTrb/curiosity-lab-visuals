import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { homographyBetween, rectangle } from './homography';
import { asCanvas, type Box } from './pictures';
import {
  ALL_DONE, CLEANING, cssTransform, FLIGHT, layOut, mixBox, mixQuad, PAGE_LANDED, pageAt, phase, quadOf, smooth, SNAP, snap, type Plan,
} from './scan-hook-path';
import { subscribe } from './scan-store';
import type { Pixels, Quad, Scan } from './types';

const UNDO_SPEED = 2;
/** How soft the lower edge of the leaving shadow is, as a share of the page. */
const SHADOW_EDGE = 0.45;

/** The page lifts out of the photo, turns, lands flat, and then the shadow leaves it. */
export class ScanHook extends CanvasFigure {
  #scan: Scan | undefined;
  #flat: Pixels | undefined;
  #clean: Pixels | undefined;
  #isScanned = false;
  #time = 0;
  /** The page the flying copy was last made from, and how wide it was. */
  #flying: { readonly from: Pixels; readonly width: number } | undefined;
  #wiped = document.createElement('canvas');

  protected setup() {
    this.find('[data-part="scan"]').addEventListener(
      'click',
      () => {
        this.#isScanned = !this.#isScanned;
        this.#describe();
      },
      { signal: this.signal },
    );
    this.signal.addEventListener('abort', subscribe((scan) => this.#follow(scan)));
  }

  #follow(scan: Scan) {
    if (scan.photo !== this.#scan?.photo) {
      this.#flat = undefined;
      this.#clean = undefined;
      this.#isScanned = false;
      this.#time = 0;
    }
    this.#scan = scan;
    // While corners move, the last page stays until the next one is ready.
    this.#flat = scan.flat?.page ?? this.#flat;
    this.#clean = scan.clean?.page ?? this.#clean;
    // Made ready now, so that the first flight doesn't stutter.
    if (scan.stage === 'ready' && !this.#isScanned && this.#flat && this.#clean) {
      asCanvas(this.#flat);
      asCanvas(this.#clean);
    }
    this.#describe();
  }

  get #isBusy(): boolean {
    return this.#scan?.stage === 'opening' || this.#scan?.stage === 'finding';
  }

  #describe() {
    const { photo, source } = this.#scan ?? {};
    const button = this.find<HTMLButtonElement>('[data-part="scan"]');
    button.disabled = !photo || this.#isBusy;
    button.textContent = this.#isScanned ? 'Put it back' : 'Scan it';
    const waiting = photo ? 'Looking at the photo' : 'Getting a photo ready';
    this.setText('working', this.#isBusy ? waiting : '');
    const what = source === 'yours' ? 'your photo' : 'a photo of a till receipt lying crooked on a wooden table, half in shadow';
    this.canvas.setAttribute(
      'aria-label',
      this.#isScanned ? `The page cut out of ${what}, now flat, upright and evenly lit.` : `${what[0]?.toUpperCase()}${what.slice(1)}.`,
    );
  }

  /** The movement waits at the end of a part until the scanner has what the next part shows. */
  #advance(dt: number) {
    if (!this.#isScanned) {
      this.#time = this.prefersStill ? 0 : Math.max(0, Math.min(this.#time, ALL_DONE) - dt * UNDO_SPEED);
      return;
    }
    const limit = !this.#flat ? FLIGHT[0] : !this.#clean ? PAGE_LANDED : ALL_DONE;
    this.#time = this.prefersStill ? limit : Math.min(Math.max(limit, this.#time), this.#time + dt);
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    const { photo, finding, corners } = this.#scan ?? {};
    if (!photo) return;
    this.#advance(dt);
    if (!this.#flat || this.#time < FLIGHT[0] || this.#time >= PAGE_LANDED) this.#hideFlying();
    const time = this.#time;
    const ratio = this.#flat ? this.#flat.width / this.#flat.height : photo.width / photo.height;
    const plan = layOut(width, height, photo, ratio);
    const flown = smooth(phase(time, FLIGHT));
    const box = mixBox(plan.before, plan.after, flown);

    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = this.#isBusy ? 0.3 : 1;
    ctx.drawImage(asCanvas(photo), box.x, box.y, box.width, box.height);
    ctx.globalAlpha = 1;
    if (!finding || !corners || time <= 0) return;

    const { width: w, height: h } = finding.small;
    const place = ({ x, y }: { x: number; y: number }) => ({
      x: box.x + (x / w) * box.width,
      y: box.y + (y / h) * box.height,
    });
    const quad: Quad = [place(corners[0]), place(corners[1]), place(corners[2]), place(corners[3])];
    this.#drawOutline(ctx, box, quad, plan, finding.isSure || this.#scan?.isMoved === true);
    if (!this.#flat || time < FLIGHT[0]) return;
    if (time < PAGE_LANDED) {
      const page = pageAt(quad, plan.landing, flown);
      this.#drawShadow(ctx, page, flown);
      this.#fly(this.#flat, page, plan.landing);
    } else this.#drawLanded(ctx, this.#flat, plan.landing);
  }

  #drawOutline(ctx: CanvasRenderingContext2D, box: Box, quad: Quad, plan: Plan, isSure: boolean) {
    const found = phase(this.#time, SNAP);
    const left = phase(this.#time, FLIGHT);
    // The rest of the photo steps back, more so where the page has to land on top of it.
    ctx.globalAlpha = 0.45 * smooth(found) + (plan.isBeside ? 0 : 0.35 * left);
    ctx.fillStyle = this.colour('paper');
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    trace(ctx, quad);
    ctx.fill('evenodd');
    ctx.globalAlpha = 1;
    if (this.#flat && this.#time >= FLIGHT[0]) {
      // The hole the page leaves.
      ctx.beginPath();
      trace(ctx, quad);
      ctx.fill();
    }
    ctx.globalAlpha = Math.min(1, found * 4) * (plan.isBeside ? 1 : 1 - left);
    ctx.strokeStyle = this.colour('ellipsoid');
    ctx.lineWidth = 4;
    ctx.setLineDash(isSure ? [] : [10, 10]);
    ctx.beginPath();
    trace(ctx, mixQuad(quadOf(box), quad, this.prefersStill ? 1 : snap(found)));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  /** The page's own shadow on the photo, while it is in the air. */
  #drawShadow(ctx: CanvasRenderingContext2D, quad: Quad, flown: number) {
    ctx.save();
    ctx.shadowColor = `rgb(0 0 0 / ${0.7 * Math.sin(Math.PI * flown)})`;
    ctx.shadowBlur = 30 * devicePixelRatio;
    ctx.shadowOffsetY = 18 * devicePixelRatio;
    ctx.fillStyle = this.colour('paper');
    ctx.beginPath();
    trace(ctx, quad);
    ctx.fill();
    ctx.restore();
  }

  /**
   * A CSS transform is a homography, so the browser can tilt the page with the same map the scanner
   * uses, and stay sharp and smooth on slow devices.
   */
  #fly(flat: Pixels, quad: Quad, { width, height }: Box) {
    const page = this.find<HTMLCanvasElement>('[data-part="page"]');
    if (this.#flying?.from !== flat || this.#flying.width !== width) {
      page.width = Math.round(width * devicePixelRatio);
      page.height = Math.round(height * devicePixelRatio);
      page.style.width = `${width}px`;
      page.style.height = `${height}px`;
      const pen = page.getContext('2d');
      if (pen) pen.imageSmoothingQuality = 'high';
      pen?.drawImage(asCanvas(flat), 0, 0, page.width, page.height);
      this.#flying = { from: flat, width };
    }
    page.style.transform = cssTransform(homographyBetween(rectangle(width, height), quad));
    page.style.visibility = 'visible';
  }

  #hideFlying() {
    this.find<HTMLElement>('[data-part="page"]').style.visibility = '';
  }

  #drawLanded(ctx: CanvasRenderingContext2D, flat: Pixels, { x, y, width, height }: Box) {
    const cleaned = this.#clean ? phase(this.#time, CLEANING) : 0;
    if (cleaned < 1 || !this.#clean) ctx.drawImage(asCanvas(flat), x, y, width, height);
    if (cleaned <= 0 || !this.#clean) return;
    if (cleaned >= 1) {
      ctx.drawImage(asCanvas(this.#clean), x, y, width, height);
      return;
    }
    const wiped = this.#wiped;
    wiped.width = Math.round(width * devicePixelRatio);
    wiped.height = Math.round(height * devicePixelRatio);
    const pen = wiped.getContext('2d');
    if (!pen) return;
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(asCanvas(this.#clean), 0, 0, wiped.width, wiped.height);
    const edge = smooth(cleaned) * (1 + SHADOW_EDGE) * wiped.height;
    const mask = pen.createLinearGradient(0, edge - SHADOW_EDGE * wiped.height, 0, edge);
    mask.addColorStop(0, 'rgb(0 0 0 / 1)');
    mask.addColorStop(1, 'rgb(0 0 0 / 0)');
    pen.globalCompositeOperation = 'destination-in';
    pen.fillStyle = mask;
    pen.fillRect(0, 0, wiped.width, wiped.height);
    ctx.drawImage(wiped, x, y, width, height);
  }
}

function trace(ctx: CanvasRenderingContext2D, quad: Quad) {
  quad.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}
