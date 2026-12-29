import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { edgesAbove } from './edges';
import { drawDot, drawEdges, drawHandle, drawLens, drawOutline, labelSide, type Colours } from './page-picker-draw';
import { edgeUpTo, traceOutline, unroll, type Outline } from './page-picker-outline';
import { describeShape, percent, pickStory, type Chapter } from './page-picker-story';
import { asCanvas, fitInside, type Box } from './pictures';
import { wholePicture } from './quads';
import { getScan, moveCorners, subscribe } from './scan-store';
import type { Finding, Quad, Scan, Spot } from './types';

const RUN_MS = 2600;
/** The first outline waits until this much of the photo is on screen. */
const SEEN_ENOUGH = 0.6;
/** Room around the photo, so that a handle on its border isn't cut off. */
const MARGIN = 12;
const YOURS = 3;
const FAST = 10;
const LENS = { radius: 58, away: 104, zoom: 2.6 } as const;
/** How long the lens stays after an arrow key. */
const LENS_MS = 1200;
const SPEAK_AFTER_MS = 500;
const ARROWS: Readonly<Record<string, Spot>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

interface Shown {
  readonly finding: Finding;
  readonly on: Uint8Array;
  readonly edges: HTMLCanvasElement;
  readonly chapters: readonly Chapter[];
  readonly outlines: readonly Outline[];
  /** The corners the scanner chose, or the whole photo when it found nothing. */
  readonly start: Quad;
}

const isSame = (a: Quad, b: Quad): boolean => a.every(({ x, y }, i) => Math.hypot(x - b[i]!.x, y - b[i]!.y) < 0.01);

function withCorner(quad: Quad, corner: number, spot: Spot): Quad {
  const at = (i: 0 | 1 | 2 | 3): Spot => (i === corner ? spot : quad[i]);
  return [at(0), at(1), at(2), at(3)];
}

/** Compares the scanner's shapes one at a time, then lets the reader move the corners of the page. */
export class PagePicker extends CanvasFigure {
  #scan: Scan = getScan();
  #shown: Shown | undefined;
  #mine: Outline | undefined;
  /** 0 to 2 for the shapes, 3 for the reader's own corners. */
  #row = 0;
  /** When the dot left, or undefined while the outline waits to be seen. */
  #startedAt: number | undefined;
  #isInView = false;
  #panelRequest = 0;
  #frame: Box = { x: 0, y: 0, width: 1, height: 1 };
  #dim = 1;

  #corner: number | undefined;
  #grip: Spot | undefined;
  #hasKeyboard = false;
  #lensUntil = 0;
  #lensAt: Spot | undefined;
  #speaking: ReturnType<typeof setTimeout> | undefined;
  #colours: Colours = (name) => this.colour(name);

  protected setup() {
    const { signal } = this;
    this.querySelectorAll<HTMLButtonElement>('[data-row]').forEach((row) =>
      row.addEventListener('click', () => this.#open(Number(row.dataset.row)), { signal }),
    );
    this.#button('next').addEventListener('click', () => this.#open((this.#row + 1) % this.#chapterCount), { signal });
    this.#button('fix').addEventListener('click', () => this.#open(this.#row === YOURS ? this.#chapterCount - 1 : YOURS), { signal });
    this.#button('undo').addEventListener('click', () => this.#shown && this.#move(this.#shown.start), { signal });
    this.#handles.forEach((handle, i) => this.#watchHandle(handle, i));
    this.canvas.addEventListener('click', (event) => this.#placeCorner(event), { signal });

    const views = new IntersectionObserver(
      ([entry]) => {
        this.#isInView = (entry?.intersectionRatio ?? 0) >= SEEN_ENOUGH;
        this.#startWhenSeen();
      },
      { threshold: SEEN_ENOUGH },
    );
    views.observe(this.canvas);
    signal.addEventListener('abort', () => {
      views.disconnect();
      cancelAnimationFrame(this.#panelRequest);
      clearTimeout(this.#speaking);
    });
    signal.addEventListener('abort', subscribe((scan) => this.#follow(scan)));
  }

  get #chapterCount(): number {
    return this.#shown?.chapters.length ?? 0;
  }

  get #handles(): HTMLButtonElement[] {
    return [...this.querySelectorAll<HTMLButtonElement>('[data-corner]')];
  }

  #button(part: 'next' | 'undo' | 'fix'): HTMLButtonElement {
    return this.find(`[data-part="${part}"]`);
  }

  get #isBusy(): boolean {
    return this.#scan.stage === 'opening' || this.#scan.stage === 'finding';
  }

  #follow(scan: Scan) {
    const before = this.#scan;
    this.#scan = scan;
    const { finding, corners } = scan;
    if (finding && finding !== this.#shown?.finding) this.#meet(finding);
    if (this.#shown && corners && (corners !== before.corners || !this.#mine)) {
      this.#mine = traceOutline(this.#shown.finding.edges, this.#shown.on, corners);
      this.#drawRow(YOURS);
    }
    this.#describe();
  }

  /** A new photo starts over, with the corners when the scanner isn't sure. */
  #meet(finding: Finding) {
    const on = edgesAbove(finding.edges, finding.cutoff);
    const chapters = pickStory(finding.candidates);
    const { width, height } = finding.small;
    this.#shown = {
      finding,
      on,
      chapters,
      edges: drawEdges(finding.edges, on, this.colour('sphere'), 2),
      outlines: chapters.map(({ candidate }) => traceOutline(finding.edges, on, candidate.quad)),
      start: finding.candidates[0]?.quad ?? wholePicture(width, height),
    };
    this.#mine = undefined;
    this.#corner = undefined;
    this.#grip = undefined;
    this.#row = finding.isSure ? 0 : YOURS;
    this.#startedAt = undefined;
    [0, 1, 2].forEach((row) => this.#drawRow(row));
    this.#startWhenSeen();
  }

  #startWhenSeen() {
    if (this.#isInView && this.#startedAt === undefined && this.#shown) this.#run();
  }

  #run() {
    this.#startedAt = performance.now();
    cancelAnimationFrame(this.#panelRequest);
    // The panel has its own clock, because the drawing pauses while it is off screen.
    const tick = () => {
      this.#fillRows();
      if (this.#progress < 1) this.#panelRequest = requestAnimationFrame(tick);
    };
    tick();
  }

  get #progress(): number {
    if (this.prefersStill || this.#row === YOURS) return 1;
    return this.#startedAt === undefined ? 0 : Math.min(1, (performance.now() - this.#startedAt) / RUN_MS);
  }

  #open(row: number) {
    if (!this.#shown || (row !== YOURS && row >= this.#chapterCount)) return;
    this.#row = row;
    this.#corner = undefined;
    this.#describe();
    this.#run();
  }

  #outlineOf(row: number): Outline | undefined {
    return row === YOURS ? this.#mine : this.#shown?.outlines[row];
  }

  #quadOf(row: number): Quad | undefined {
    return row === YOURS ? this.#scan.corners : this.#shown?.chapters[row]?.candidate.quad;
  }

  /** The shape in the photo's frame, and its outline laid out as one strip. */
  #drawRow(row: number) {
    const button = this.find(`[data-row="${row}"]`);
    const [outline, quad, small] = [this.#outlineOf(row), this.#quadOf(row), this.#shown?.finding.small];
    const set = (selector: string, d: string) => button.querySelector(selector)?.setAttribute('d', d);
    if (!outline || !quad || !small) {
      ['[data-part="glyph"] path', '[data-part="strip"]', '[data-part="ticks"]'].forEach((part) => set(part, ''));
      return;
    }
    button.querySelector('[data-part="glyph"]')?.setAttribute('viewBox', `0 0 ${small.width} ${small.height}`);
    set('[data-part="glyph"] path', `M${quad.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`);
    const strip = unroll(outline).filter(({ hasEdge }) => hasEdge);
    set('[data-part="strip"]', strip.map(({ from, to }) => `M${(from * 1000).toFixed(1)} 5H${(to * 1000).toFixed(1)}`).join(''));
    const total = outline.sides.reduce((sum, { length }) => sum + length, 0) || 1;
    const ends = [1, 2, 3].map((i) => (outline.sides.slice(0, i).reduce((sum, { length }) => sum + length, 0) / total) * 1000);
    set('[data-part="ticks"]', ends.map((x) => `M${x.toFixed(1)} 0V10`).join(''));
    this.#fillRows();
  }

  /** Shapes the dot hasn't been round yet stay empty, so there is something left to find out. */
  #tried = new Set<Outline>();

  #fillRows() {
    const progress = this.#progress;
    const current = this.#outlineOf(this.#row);
    if (current && progress === 1) this.#tried = new Set([...this.#tried, current].filter((o) => this.#shown?.outlines.includes(o)));
    [0, 1, 2, YOURS].forEach((row) => {
      const outline = this.#outlineOf(row);
      const button = this.find(`[data-row="${row}"]`);
      const isYours = row === YOURS;
      const isDone = isYours ? this.#row === YOURS || this.#isMoved : outline !== undefined && this.#tried.has(outline);
      const shown = row === this.#row && !isYours ? progress : isDone ? 1 : 0;
      const strip = button.querySelector<SVGElement>('[data-part="strip"]');
      if (strip) strip.style.clipPath = `inset(-5px ${(1 - shown) * 100}% -5px 0)`;
      const score = isYours ? this.#myScore : (this.#shown?.chapters[row]?.candidate.score ?? 0);
      const soFar = !outline || shown === 0 ? '' : percent(shown === 1 ? score : edgeUpTo(unroll(outline), shown));
      const text = button.querySelector('[data-part="score"]');
      if (text && text.textContent !== soFar) text.textContent = soFar;
    });
  }

  get #isMoved(): boolean {
    const { corners } = this.#scan;
    return corners !== undefined && this.#shown !== undefined && !isSame(corners, this.#shown.start);
  }

  get #myScore(): number {
    const scanners = this.#isMoved ? undefined : this.#shown?.finding.candidates[0]?.score;
    return scanners ?? this.#mine?.score ?? 0;
  }

  #describe() {
    const isReady = this.#shown !== undefined;
    const isFixing = isReady && this.#row === YOURS;
    this.setText('working', !this.#isBusy ? '' : isReady ? 'Looking at your photo' : 'Getting a photo ready');
    [0, 1, 2, YOURS].forEach((row) => {
      const button = this.find<HTMLButtonElement>(`[data-row="${row}"]`);
      button.disabled = this.#isBusy || !this.#outlineOf(row);
      // With no shape found there is only the reader's own to look at.
      button.classList.toggle('invisible', isReady && row !== YOURS && row >= this.#chapterCount);
      if (isReady && row === this.#row) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    this.#button('next').disabled = this.#isBusy || this.#chapterCount < 2;
    this.#button('next').classList.toggle('invisible', isFixing);
    this.#button('undo').classList.toggle('invisible', !isFixing);
    this.#button('undo').disabled = !this.#isMoved;
    this.#button('fix').classList.toggle('invisible', isReady && this.#chapterCount === 0);
    this.#button('fix').disabled = this.#isBusy || this.#chapterCount === 0;
    this.#button('fix').setAttribute('aria-pressed', String(isFixing));
    this.#handles.forEach((handle) => {
      handle.hidden = !isFixing || this.#isBusy;
    });
    const { title, body } = this.#words();
    this.setText('title', title);
    this.setText('body', body);
    this.canvas.setAttribute('aria-label', isFixing ? 'The photo, with the page outlined and a handle on each corner' : `The photo, with a shape outlined. ${title}.`);
    this.#fillRows();
  }

  #words(): { title: string; body: string } {
    const chapter = this.#shown?.chapters[this.#row];
    if (chapter) return describeShape(chapter, this.#chapterCount === 1);
    if (!this.#shown) return { title: '', body: '' };
    const { isSure } = this.#shown.finding;
    const title = isSure || this.#isMoved ? 'Your corners' : "The scanner isn't sure";
    if (this.#hasKeyboard && this.#corner !== undefined) return { title, body: 'Arrow keys move this corner. Hold Shift to go faster.' };
    if (this.#isMoved) return { title, body: 'The rest of this page now works with your corners.' };
    const how = 'Drag a corner, or tap one and then tap where it belongs.';
    return { title, body: isSure ? how : `No shape has enough edge all the way round, so this one needs your eye. ${how}` };
  }

  // Moving corners

  #watchHandle(handle: HTMLButtonElement, corner: number) {
    const { signal } = this;
    handle.addEventListener(
      'pointerdown',
      (event) => {
        const at = this.#scan.corners?.[corner];
        if (!at || event.button !== 0) return;
        handle.setPointerCapture(event.pointerId);
        const pointer = this.#spotAt(event);
        this.#grip = { x: at.x - pointer.x, y: at.y - pointer.y };
        this.#hasKeyboard = false;
        this.#choose(corner);
      },
      { signal },
    );
    handle.addEventListener(
      'pointermove',
      (event) => {
        if (!this.#grip || this.#corner !== corner) return;
        const pointer = this.#spotAt(event);
        this.#moveCorner(corner, { x: pointer.x + this.#grip.x, y: pointer.y + this.#grip.y });
      },
      { signal },
    );
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) =>
      handle.addEventListener(name, () => (this.#grip = undefined), { signal }),
    );
    handle.addEventListener(
      'focus',
      () => {
        this.#hasKeyboard = handle.matches(':focus-visible') && !this.#grip;
        this.#choose(corner);
      },
      { signal },
    );
    handle.addEventListener(
      'blur',
      () => {
        this.#hasKeyboard = false;
        this.#describe();
      },
      { signal },
    );
    handle.addEventListener('keydown', (event) => this.#onKey(event, corner), { signal });
  }

  #onKey(event: KeyboardEvent, corner: number) {
    const way = ARROWS[event.key];
    const at = this.#scan.corners?.[corner];
    if (!way || !at) return;
    event.preventDefault();
    const step = event.shiftKey ? FAST : 1;
    this.#hasKeyboard = true;
    this.#lensUntil = performance.now() + LENS_MS;
    this.#moveCorner(corner, { x: at.x + way.x * step, y: at.y + way.y * step });
  }

  #choose(corner: number) {
    this.#corner = corner;
    this.#describe();
  }

  /** The second tap: the chosen corner goes there. */
  #placeCorner(event: MouseEvent) {
    if (this.#row !== YOURS || this.#corner === undefined || this.#isBusy) return;
    this.#lensUntil = performance.now() + LENS_MS;
    this.#moveCorner(this.#corner, this.#spotAt(event));
  }

  #moveCorner(corner: number, spot: Spot) {
    const { corners } = this.#scan;
    if (corners) this.#move(withCorner(corners, corner, spot));
  }

  #move(corners: Quad) {
    moveCorners(corners);
    clearTimeout(this.#speaking);
    this.#speaking = setTimeout(() => this.setText('spoken', `Edge under ${percent(this.#myScore)} of your outline`), SPEAK_AFTER_MS);
  }

  /** From the screen to pixels of the small copy. */
  #spotAt({ clientX, clientY }: MouseEvent): Spot {
    const { left, top } = this.canvas.getBoundingClientRect();
    const { width, height } = this.#shown?.finding.small ?? { width: 1, height: 1 };
    const { x, y, width: w, height: h } = this.#frame;
    return { x: ((clientX - left - x) / w) * width, y: ((clientY - top - y) / h) * height };
  }

  // Drawing

  protected draw({ ctx, width, height, dt }: Frame) {
    const { photo } = this.#scan;
    const shown = this.#shown;
    if (!photo || !shown) return;
    const inside = fitInside(photo, { x: MARGIN, y: MARGIN, width: width - 2 * MARGIN, height: height - 2 * MARGIN });
    this.#frame = { ...inside, x: MARGIN };
    const { x, y, width: w, height: h } = this.#frame;
    const isFixing = this.#row === YOURS;
    this.#dim = this.ease(this.#dim, isFixing ? 0 : 1, dt, 7);

    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = this.#isBusy ? 0.3 : 1 - 0.62 * this.#dim;
    ctx.drawImage(asCanvas(photo), x, y, w, h);
    ctx.globalAlpha = this.#isBusy ? 0 : 0.5 * this.#dim;
    ctx.drawImage(shown.edges, x, y, w, h);
    ctx.globalAlpha = 1;
    if (this.#isBusy) return;

    const [outline, quad] = [this.#outlineOf(this.#row), this.#quadOf(this.#row)];
    if (!outline || !quad) return;
    const place = (spot: Spot): Spot => ({ x: x + (spot.x / shown.finding.small.width) * w, y: y + (spot.y / shown.finding.small.height) * h });
    const placed: Quad = [place(quad[0]), place(quad[1]), place(quad[2]), place(quad[3])];
    if (isFixing) this.#drawCorners(ctx, placed, outline, width, dt);
    else this.#drawShape(ctx, placed, outline);
  }

  #drawShape(ctx: CanvasRenderingContext2D, quad: Quad, outline: Outline) {
    const progress = this.#progress;
    const tip = drawOutline(ctx, quad, outline, progress, this.#colours);
    const total = outline.sides.reduce((sum, { length }) => sum + length, 0) || 1;
    const sides = this.#shown?.chapters[this.#row]?.candidate.sides ?? [];
    const font = getComputedStyle(this).fontFamily;
    let passed = 0;
    outline.sides.forEach(({ length }, i) => {
      passed += length;
      if (progress >= passed / total - 1e-6) labelSide(ctx, quad, i, percent(sides[i] ?? 0), this.#frame, font, this.#colours);
    });
    if (progress < 1) drawDot(ctx, tip, this.#colours);
  }

  #drawCorners(ctx: CanvasRenderingContext2D, quad: Quad, outline: Outline, width: number, dt: number) {
    drawOutline(ctx, quad, outline, 1, this.#colours);
    quad.forEach((spot, i) => drawHandle(ctx, spot, i === this.#corner, this.#colours));
    this.#placeHandles(quad);
    const { photo } = this.#scan;
    const isLooking = this.#grip !== undefined || performance.now() < this.#lensUntil;
    if (!isLooking || this.#corner === undefined || !photo) {
      this.#lensAt = undefined;
      return;
    }
    const spot = quad[this.#corner]!;
    const { radius, away, zoom } = LENS;
    // Above the finger. Near the top there is no room, so it goes beside it, towards the middle.
    const fits = spot.y - away - radius > 4;
    const target = fits
      ? { x: Math.max(radius + 4, Math.min(width - radius - 4, spot.x)), y: spot.y - away }
      : { x: Math.max(radius + 4, Math.min(width - radius - 4, spot.x + (spot.x < width / 2 ? away : -away))), y: Math.max(radius + 4, spot.y) };
    const now = this.#lensAt ?? target;
    this.#lensAt = { x: this.ease(now.x, target.x, dt, 18), y: this.ease(now.y, target.y, dt, 18) };
    drawLens(ctx, { photo: asCanvas(photo), frame: this.#frame, quad, corner: this.#corner, at: this.#lensAt, radius, zoom }, this.#colours);
  }

  /** Keeps each button over its corner, and whole when the corner is on the photo's border. */
  #placeHandles(quad: Quad) {
    const { clientWidth, clientHeight } = this.canvas;
    this.#handles.forEach((handle, i) => {
      const size = handle.offsetWidth;
      const left = Math.max(0, Math.min(clientWidth - size, quad[i]!.x - size / 2));
      const top = Math.max(0, Math.min(clientHeight - size, quad[i]!.y - size / 2));
      const move = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      if (handle.style.transform !== move) handle.style.transform = move;
    });
  }
}
