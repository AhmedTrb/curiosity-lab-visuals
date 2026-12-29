import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { drawPage, gridPath } from './flatten-mesh';
import { between, cropBox, gridFor, lineSizes, posesBetween, type Grid, type Pose } from './flatten-paths';
import { moveToCopy, rectangle } from './homography';
import { asCanvas, fitInside, type Box } from './pictures';
import { hasNoPage, NO_PAGE_WORDS, subscribe } from './scan-store';
import type { FlatPage, Pixels, Quad, Scan, Spot } from './types';

type Way = 'crop' | 'stretch' | 'undo';
const WAYS: readonly Way[] = ['crop', 'stretch', 'undo'];

const SECONDS = 1.5;
/** From this width up, the photo and the result sit side by side. Below it, the page lands on top of the photo. */
const SIDE_BY_SIDE = 600;
const RULER = { left: 46, top: 40, right: 84 } as const;
const PHONE_RULER = { left: 36, top: 36, right: 54 } as const;
/** A row this far off its true size is worth pointing out. */
const VISIBLE_ERROR = 0.04;

/** One photo, with everything that belongs to it, so that the picture never mixes two photos. */
interface Shown {
  readonly photo: Pixels;
  /** In pixels of `photo`. */
  readonly corners: Quad;
  readonly flat: FlatPage;
  readonly grid: Grid;
  readonly sizes: { readonly rows: readonly number[]; readonly columns: readonly number[] };
  readonly isPage: boolean;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const clamp = (t: number): number => Math.min(1, Math.max(0, t));
const mixBox = (a: Box, b: Box, t: number): Box => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  width: a.width + (b.width - a.width) * t,
  height: a.height + (b.height - a.height) * t,
});
const placeIn = ({ x, y, width, height }: Box): Quad => {
  const move = (spot: Spot): Spot => ({ x: x + spot.x, y: y + spot.y });
  const [p, q, r, s] = rectangle(width, height);
  return [move(p), move(q), move(r), move(s)];
};
const offBy = (size: number): string => {
  const off = Math.round((size - 1) * 100);
  return off === 0 ? '0%' : `${off < 0 ? '−' : '+'}${Math.abs(off)}%`;
};
const percent = (size: number): string => `${Math.round(Math.abs(size - 1) * 100)}%`;

/** Three ways to get from the photo to a flat page. The markup is in Flatten.astro. */
export class ScanFlatten extends CanvasFigure {
  #shown?: Shown;
  #seen?: FlatPage;
  #way: Way = 'stretch';
  /** How much of each way is in the picture. They add up to 1. */
  #share: Record<Way, number> = { crop: 0, stretch: 1, undo: 0 };
  /** 0 is the photo, 1 is the result. */
  #progress = 0;
  #target = 0;
  #layer = document.createElement('canvas');
  #drawn = '';
  #version = 0;

  protected setup() {
    const options = { signal: this.signal };
    for (const button of this.#buttons) {
      button.addEventListener('click', () => this.#choose(button.dataset.way as Way), options);
    }
    this.#slider.addEventListener(
      'input',
      () => {
        this.#progress = this.#target = Number(this.#slider.value) / 100;
        this.#describe();
      },
      options,
    );
    this.find('[data-text="play"]').addEventListener(
      'click',
      () => {
        this.#target = this.#isOut ? 0 : 1;
        this.#describe();
      },
      options,
    );
    this.signal.addEventListener('abort', subscribe((scan) => this.#show(scan)));
    this.#slider.value = '0';
    this.#describe();
  }

  protected override onFirstSeen() {
    if (this.#target !== 0 || this.#progress !== 0) return;
    this.#target = 1;
    this.#describe();
  }

  get #buttons(): NodeListOf<HTMLButtonElement> {
    return this.querySelectorAll<HTMLButtonElement>('[data-way]');
  }
  get #slider(): HTMLInputElement {
    return this.find('input');
  }
  get #isOut(): boolean {
    return this.#target >= 0.5;
  }

  #choose(way: Way) {
    this.#way = way;
    this.#target = 1;
    this.#describe();
  }

  #show(scan: Scan) {
    const { photo, finding, corners: measured, flat } = scan;
    // Corners that are still moving have no flat page yet, so the last one stays.
    if (!photo || !finding || !measured || !flat || flat === this.#seen) return;
    this.#seen = flat;
    const corners = moveToCopy(measured, finding.small, photo);
    const grid = gridFor(flat.ratio);
    this.#shown = { photo, corners, flat, grid, sizes: lineSizes(corners, grid), isPage: !hasNoPage(scan) };
    this.#version++;
    this.#describe();
  }

  #describe() {
    for (const button of this.#buttons) button.setAttribute('aria-pressed', String(button.dataset.way === this.#way));
    this.setText('play', this.#isOut ? 'Put it back' : 'Lift it out');
    this.setText('words', this.#words());
    this.#slider.setAttribute('aria-valuetext', this.#isOut ? 'The result' : 'The photo');
  }

  #words(): string {
    const shown = this.#shown;
    if (!shown) return 'Waiting for the photo…';
    if (!shown.isPage) return NO_PAGE_WORDS;
    if (!this.#isOut) {
      return 'The green squares are all the same size on the real page. In the photo, the ones further from the phone look smaller.';
    }
    if (this.#way === 'crop') return "Just cut out. It's still crooked, and the table is still in the corners.";
    if (this.#way === 'stretch') return stretchWords(shown.sizes);
    const ratio =
      shown.flat.ratioFrom === 'tilt'
        ? "The page's true proportions come from the tilt too."
        : "This tilt hides the page's true proportions, so they are estimated from its sides.";
    return `Every square is square again, and lines up with the ruler. ${ratio}`;
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    this.#move(dt);
    const { canvas } = this;
    const { crop, stretch } = this.#share;
    const key = [this.#version, canvas.width, canvas.height, this.#progress, crop, stretch].join();
    if (key !== this.#drawn) {
      this.#drawn = key;
      this.#layer.width = canvas.width;
      this.#layer.height = canvas.height;
      const layer = this.#layer.getContext('2d');
      if (layer && this.#shown) {
        layer.scale(canvas.width / width, canvas.height / height);
        layer.lineJoin = 'round';
        layer.lineCap = 'round';
        layer.imageSmoothingQuality = 'high';
        this.#paint(layer, width, height, this.#shown);
      }
    }
    ctx.drawImage(this.#layer, 0, 0, width, height);
  }

  #move(dt: number) {
    const step = this.prefersStill ? 1 : dt / SECONDS;
    if (this.#shown && this.#progress !== this.#target) {
      const left = this.#target - this.#progress;
      this.#progress += Math.sign(left) * Math.min(Math.abs(left), step);
      this.#slider.value = String(Math.round(this.#progress * 100));
    }
    const ease = (way: Way): number => this.ease(this.#share[way], way === this.#way ? 1 : 0, dt, 6);
    // With the page still in the photo, all three ways look the same, so there is nothing to blend.
    this.#share =
      this.#progress === 0
        ? { crop: 0, stretch: 0, undo: 0, [this.#way]: 1 }
        : { crop: ease('crop'), stretch: ease('stretch'), undo: ease('undo') };
  }

  #paint(ctx: CanvasRenderingContext2D, width: number, height: number, shown: Shown) {
    const { photo, corners, flat, grid } = shown;
    const t = smooth(this.#progress);
    const isWide = width >= SIDE_BY_SIDE;
    const ruler = isWide ? RULER : PHONE_RULER;
    const share = this.#share;

    const photoBox = isWide
      ? { ...fitInside(photo, { x: 0, y: 0, width: width * 0.5, height }), x: 0 }
      : fitInside(photo, { x: 0, y: 0, width, height });
    const start = isWide ? photoBox.width : 0;
    const room = {
      x: start + ruler.left,
      y: ruler.top,
      width: width - start - ruler.left - ruler.right,
      height: height - ruler.top - 8,
    };
    const landing = fitInside({ width: flat.ratio, height: 1 }, room);

    const moved = moveToCopy(corners, photo, photoBox);
    const shift = (spot: Spot): Spot => ({ x: spot.x + photoBox.x, y: spot.y + photoBox.y });
    const inPhoto: Quad = [shift(moved[0]), shift(moved[1]), shift(moved[2]), shift(moved[3])];

    ctx.globalAlpha = 1 - (isWide ? 0.5 : 0.9) * t;
    ctx.drawImage(asCanvas(photo), photoBox.x, photoBox.y, photoBox.width, photoBox.height);
    ctx.globalAlpha = 1;
    if (isWide && t > 0) this.#paintHole(ctx, inPhoto, t);

    const cut = cropBox(inPhoto);
    const cutNow = mixBox(cut, fitInside(cut, room), t);
    if (share.crop > 0 && t > 0) this.#paintCrop(ctx, photo, photoBox, cut, cutNow, share.crop * clamp(t * 6));

    const poses = posesBetween(inPhoto, placeIn(landing), t);
    const whole = posesBetween(inPhoto, placeIn(landing), 0).undo;
    const cropped: Pose = (across, down) => {
      const { x, y } = whole(across, down);
      return {
        x: cutNow.x + ((x - cut.x) * cutNow.width) / cut.width,
        y: cutNow.y + ((y - cut.y) * cutNow.height) / cut.height,
      };
    };
    const ways: readonly (readonly [Pose, number])[] = [
      [cropped, share.crop],
      [poses.stretched, share.stretch],
      [poses.undo, share.undo],
    ];
    const used = ways.filter(([, part]) => part > 0);
    const all = used.reduce((sum, [, part]) => sum + part, 0);
    const pose: Pose = (across, down) => {
      let [x, y] = [0, 0];
      for (const [way, part] of used) {
        const spot = way(across, down);
        x += (spot.x * part) / all;
        y += (spot.y * part) / all;
      }
      return { x, y };
    };

    if (t > 0) drawPage(ctx, asCanvas(flat.page), pose);
    const lines = gridPath(grid, pose);
    // Dark lines under the green ones keep them visible on white paper.
    ctx.strokeStyle = 'rgb(7 60 44 / 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke(lines);
    ctx.strokeStyle = this.colour('ellipsoid');
    ctx.lineWidth = 1.5;
    ctx.stroke(lines);

    const rulers = clamp((t - 0.75) * 4) * (1 - share.crop);
    if (rulers > 0) this.#paintRulers(ctx, landing, grid, pose, rulers, isWide);
  }

  /** The page has left the photo, so its place there goes dark. */
  #paintHole(ctx: CanvasRenderingContext2D, quad: Quad, t: number) {
    ctx.beginPath();
    quad.forEach(({ x, y }) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.globalAlpha = 0.8 * t;
    ctx.fillStyle = this.colour('paper');
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = this.colour('ellipsoid');
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  #paintCrop(ctx: CanvasRenderingContext2D, photo: Pixels, photoBox: Box, cut: Box, now: Box, alpha: number) {
    const scale = photo.width / photoBox.width;
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      asCanvas(photo),
      (cut.x - photoBox.x) * scale, (cut.y - photoBox.y) * scale, cut.width * scale, cut.height * scale,
      now.x, now.y, now.width, now.height,
    );
    ctx.globalAlpha = 1;
  }

  /** Even marks from the real page, each tied to the line it should meet. */
  #paintRulers(ctx: CanvasRenderingContext2D, page: Box, { columns, rows }: Grid, pose: Pose, alpha: number, isWide: boolean) {
    const gap = 26;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.colour('ink');
    ctx.beginPath();
    const left = page.x - gap;
    const top = page.y - gap;
    ctx.moveTo(left, page.y);
    ctx.lineTo(left, page.y + page.height);
    ctx.moveTo(page.x, top);
    ctx.lineTo(page.x + page.width, top);
    for (let i = 0; i <= rows; i++) {
      const y = page.y + (page.height * i) / rows;
      ctx.moveTo(left - 8, y);
      ctx.lineTo(left, y);
    }
    for (let i = 0; i <= columns; i++) {
      const x = page.x + (page.width * i) / columns;
      ctx.moveTo(x, top - 8);
      ctx.lineTo(x, top);
    }
    ctx.stroke();

    ctx.strokeStyle = this.colour('ellipsoid');
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= rows; i++) {
      const to = pose(0, i / rows);
      ctx.moveTo(left + 3, page.y + (page.height * i) / rows);
      ctx.lineTo(to.x, to.y);
    }
    for (let i = 0; i <= columns; i++) {
      const to = pose(i / columns, 0);
      ctx.moveTo(page.x + (page.width * i) / columns, top + 3);
      ctx.lineTo(to.x, to.y);
    }
    ctx.stroke();
    this.#paintSizes(ctx, page, rows, pose, isWide);
    ctx.globalAlpha = 1;
  }

  /** How far the first and last row are from their true height. */
  #paintSizes(ctx: CanvasRenderingContext2D, page: Box, rows: number, pose: Pose, isWide: boolean) {
    ctx.fillStyle = this.colour('ink');
    ctx.strokeStyle = this.colour('ink');
    ctx.lineWidth = 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${isWide ? 17 : 14}px ${getComputedStyle(this.canvas).fontFamily}`;
    for (const row of [0, rows - 1]) {
      const [from, to] = [pose(1, row / rows), pose(1, (row + 1) / rows)];
      const x = page.x + page.width + 8;
      ctx.beginPath();
      ctx.moveTo(x, from.y + 2);
      ctx.lineTo(x, to.y - 2);
      ctx.stroke();
      const size = ((pose(0.5, (row + 1) / rows).y - pose(0.5, row / rows).y) / page.height) * rows;
      ctx.fillText(offBy(size), x + (isWide ? 9 : 5), between(from, to, 0.5).y);
    }
  }
}

function stretchWords({ rows, columns }: Shown['sizes']): string {
  const worst = (sizes: readonly number[]): number => Math.max(Math.abs(sizes[0]! - 1), Math.abs(sizes.at(-1)! - 1));
  const isRows = worst(rows) >= worst(columns);
  const sizes = isRows ? rows : columns;
  if (worst(sizes) < VISIBLE_ERROR) {
    return 'A perfect rectangle, and nearly right this time, because this page was photographed almost straight on.';
  }
  const names = isRows ? ['top row', 'bottom row'] : ['left column', 'right column'];
  const words = isRows ? ['too short', 'too tall'] : ['too narrow', 'too wide'];
  const say = (i: number, size: number): string => `the ${names[i]} is ${percent(size)} ${size < 1 ? words[0] : words[1]}`;
  return `A perfect rectangle, but the lines miss the ruler's even marks: ${say(0, sizes[0]!)} and ${say(1, sizes.at(-1)!)}.`;
}
