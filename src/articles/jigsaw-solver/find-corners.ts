import type { Frame } from '../../lib/canvas-figure';
import { StepScene } from '../../lib/step-scene';
import { angleAt, bends, FLATTEST_BEND, rankSets, type Bend, type RankedSet } from './corners';
import { FACTS } from './facts';
import { angleOn, betweenArms, betweenPlaces, drawLeader, drawLens, drawOutline, drawReading, drawSet, drawStretch, pointAt, SPACE, type Lens, type Walk } from './find-corners-drawing';
import { scoreText, STEPS } from './find-corners-steps';
import { aboutAngle, bestUntil, inTriedOrder, nearestIndex, sharpRuns, straightestBefore, type Run } from './find-corners-walk';
import { apply, clamp, during, mix, placed } from './moves';
import { drawDot, drawText, drawVerdict, faded, RIGHT_COLOUR } from './piece-drawing';
import { loadPuzzle, puzzleProblem } from './puzzle-data';
import { listenToSlider } from './steady-slider';
import type { Look, Move, Point } from './types';

/** Where the piece lies: its middle, and its size compared with the scan. */
type Place = readonly [at: Point, size: number];
const WALKING: Place = [[212, 262], 0.68];
const LARGE: Place = [[240, 200], 0.76];
const SMALL: Place = [[240, 90], 0.42];
const TRYING: Place = [[240, 255], 0.7];
const WINNER: Place = [[122, 160], 0.39];
const SECOND: Place = [[358, 160], 0.39];

const WALK_LENS: Lens = { at: [396, 84], radius: 80, size: 1.7 };
/** So close that the lens fills the drawing. */
const CLOSE_LENS: Lens = { at: [240, 180], radius: 345, size: 4.6 };
const COMPARED: readonly Lens[] = [
  { at: [118, 274], radius: 88, size: 1.9 },
  { at: [362, 274], radius: 88, size: 1.9 },
];

/** How far from its point an angle is written. */
const LABEL_AWAY = 32;
/** The first sets go by slowly enough to read. */
const SLOW_SETS = 5;
/** A finger that moves less than this is a tap. In pixels on the screen. */
const TAP_PIXELS = 8;
/** How close to the outline a tap has to be, on the drawing. */
const REACH = 45;

/** What is calculated once. */
interface Ready extends Walk {
  readonly middle: Point;
  readonly start: number;
  readonly found: readonly Bend[];
  readonly runs: readonly Run[];
  readonly tried: readonly RankedSet[];
  readonly best: readonly RankedSet[];
  readonly winner: RankedSet;
  readonly second: RankedSet;
  /** The corner and the other bend whose angles are compared. */
  readonly compared: readonly [number, number];
}

const mixLens = (from: Lens, to: Lens, t: number): Lens => ({
  at: [mix(from.at[0], to.at[0], t), mix(from.at[1], to.at[1], t)],
  radius: mix(from.radius, to.radius, t),
  size: mix(from.size, to.size, t),
});

/** How the corners are found: angles all round the outline, and then a score for every four bends. */
export class FindCorners extends StepScene {
  protected readonly steps = STEPS;
  #ready: Ready | undefined;
  #look: Look = { colour: (name) => this.colour(name), font: 'sans-serif' };
  /** The point that the reader has moved, on the outline. */
  #spot: number | undefined;

  protected override setup() {
    super.setup();
    this.#look = { colour: (name) => this.colour(name), font: getComputedStyle(this.canvas).fontFamily };
    listenToSlider(this.find('input'), this.signal, (index) => this.#moveTo(index));
    this.#listenToPiece();
  }

  protected override async load() {
    const { arm, outline } = (await loadPuzzle('small')).theory;
    const angles = outline.map((_, index) => angleAt(outline, index, arm));
    const found = bends(outline, arm);
    const ranked = rankSets(outline, arm);
    const [winner, second] = ranked as [RankedSet, RankedSet];
    const tried = inTriedOrder(ranked);
    const withAngle = (degrees: number, isCorner: boolean) =>
      found.find(({ index, angle }) => Math.round(angle) === degrees && winner.set.includes(index) === isCorner)!.index;
    const path = new Path2D();
    outline.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
    path.closePath();
    const [xs, ys] = [outline.map(([x]) => x), outline.map(([, y]) => y)];

    this.#ready = {
      outline, path, arm, angles, found, tried, winner, second,
      middle: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2],
      start: straightestBefore(angles, found[0]!.index, arm),
      runs: sharpRuns(angles, FLATTEST_BEND),
      best: bestUntil(tried),
      compared: [withAngle(FACTS.cornerAngle, true), withAngle(FACTS.otherAngle, false)],
    };
  }

  protected override describeProblem(error: unknown) {
    return puzzleProblem(error);
  }

  protected override onStep() {
    this.#spot = undefined;
    this.canvas.classList.remove('cursor-pointer');
  }

  protected drawStep({ ctx, width }: Frame, step: number, progress: number) {
    const ready = this.#ready;
    if (!ready) return;
    ctx.save();
    ctx.scale(width / SPACE.width, width / SPACE.width);
    if (this.#spot !== undefined) this.#drawWalker(ctx, ready, this.#spot, 'touch');
    else [this.#stand, this.#walkRound, this.#keepSharpest, this.#compareTwo, this.#trySets, this.#showWinner][step]!.call(this, ctx, ready, progress);
    ctx.restore();
  }

  // ---- the six steps

  #stand(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const { start, arm } = ready;
    const look = this.#look;
    const move = this.#place(ready, WALKING);
    const near = during(progress, 0.17, 0.4);
    const at = apply(move, pointAt(ready, start));
    drawOutline(ctx, ready, move, look);
    faded(ctx, during(progress, 0, 0.08), () => drawDot(ctx, at, 8, look, 'ink'));
    const lens = mixLens({ at, radius: 0, size: WALKING[1] }, CLOSE_LENS, near);
    const reach = during(progress, 0.4, 0.68);
    drawLens(ctx, ready, start, lens, look, { reach: Math.max(reach, 0.001), slice: during(progress, 0.72, 0.9) });

    const [x, y] = CLOSE_LENS.at;
    const far = CLOSE_LENS.size * arm;
    faded(ctx, during(progress, 0.44, 0.52), () => {
      const points = Math.round(arm * reach);
      drawText(ctx, `${points} back`, [x - far * 0.62, y - 30], look, { size: 24, bold: true });
      drawText(ctx, `${points} ahead`, [x + far * 0.62, y - 30], look, { size: 24, bold: true });
    });
    faded(ctx, during(progress, 0.8, 0.92), () => this.#angle(ctx, ready, start, [x, y + 115], 64));
  }

  #walkRound(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const { start, outline, found } = ready;
    const away = during(progress, 0, 0.14);
    // All the way round, and on to the first corner once more.
    const last = outline.length + found[0]!.index;
    const index = mix(start, start + last + (outline.length - start), clamp((progress - 0.16) / 0.8));
    const move = this.#place(ready, WALKING);
    drawOutline(ctx, ready, move, this.#look);
    this.#stretches(ctx, ready, move, index);
    drawDot(ctx, apply(move, pointAt(ready, index)), 8, this.#look, 'ink');
    drawLens(ctx, ready, index, mixLens(CLOSE_LENS, WALK_LENS, away), this.#look);
    const [x, y] = CLOSE_LENS.at;
    this.#angle(ctx, ready, index, [mix(x, 140, away), mix(y + 115, 62, away)], mix(64, 76, away));
  }

  #keepSharpest(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const look = this.#look;
    const before = during(progress, 0, 0.12);
    const move = betweenPlaces(this.#place(ready, WALKING), this.#place(ready, LARGE), during(progress, 0.08, 0.35));
    drawOutline(ctx, ready, move, look);
    const shrink = during(progress, 0.4, 0.75);
    if (shrink < 1) {
      ready.runs.forEach(({ from, to }, k) => {
        const spot = this.#bendIn(ready, ready.runs[k]!);
        drawStretch(ctx, ready, move, mix(from, spot, shrink), mix(to, spot, shrink), look);
      });
    }
    faded(ctx, shrink, () => this.#dots(ctx, ready, move));
    const spots = ready.found.map(({ index }) => ({ index, at: apply(move, pointAt(ready, index)) }));
    const inside = spots.map(({ index, at }) => betweenArms(ready, index, at, LABEL_AWAY));
    ready.found.forEach(({ index, angle }, k) => {
      // Inside the piece, unless two of them would meet there, as in the narrow tab.
      const isCrowded = inside.some(([x, y], other) => other !== k && Math.hypot(x - inside[k]![0], y - inside[k]![1]) < LABEL_AWAY);
      const [x, y] = isCrowded ? betweenArms(ready, index, spots[k]!.at, -LABEL_AWAY) : inside[k]!;
      const shown = during(progress, 0.6 + k * 0.03, 0.68 + k * 0.03);
      faded(ctx, shown, () => drawText(ctx, `${Math.round(angle)}°`, [Math.min(x, SPACE.width - 26), y], look, { size: 21, bold: true }));
    });
    const corner = ready.found[0]!.index;
    faded(ctx, 1 - before, () => {
      drawLens(ctx, ready, corner, WALK_LENS, look);
      this.#angle(ctx, ready, corner, [140, 62], 76);
    });
  }

  #compareTwo(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const look = this.#look;
    const move = betweenPlaces(this.#place(ready, LARGE), this.#place(ready, SMALL), during(progress, 0, 0.3));
    drawOutline(ctx, ready, move, look);
    this.#dots(ctx, ready, move, 6);
    const grown = during(progress, 0.32, 0.65);
    ready.compared.forEach((index, k) => {
      const at = apply(move, pointAt(ready, index));
      const goal = COMPARED[k]!;
      const lens = mixLens({ at, radius: 0, size: SMALL[1] }, goal, grown);
      const colour = k === 0 ? RIGHT_COLOUR : 'ink';
      if (grown > 0) drawLeader(ctx, at, lens, look);
      faded(ctx, during(progress, 0.28, 0.35), () => drawDot(ctx, at, 8, look, colour));
      drawLens(ctx, ready, index, lens, look, { pointColour: colour, slice: during(progress, 0.6, 0.8) });
      faded(ctx, during(progress, 0.72, 0.85), () => {
        drawText(ctx, `${Math.round(angleOn(ready, index))}°`, betweenArms(ready, index, goal.at, 54), look, { size: 27, bold: true });
        drawText(ctx, k === 0 ? 'a corner' : 'beside a blank', [goal.at[0], 381], look, { bold: true, colour });
      });
    });
  }

  #trySets(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const look = this.#look;
    const move = betweenPlaces(this.#place(ready, SMALL), this.#place(ready, TRYING), during(progress, 0, 0.1));
    drawOutline(ctx, ready, move, look);
    this.#dots(ctx, ready, move, 6);
    const time = clamp((progress - 0.1) / 0.86);
    if (time === 0) return;

    const { tried, best } = ready;
    const slowly = 0.34;
    const turn = time < slowly ? (time / slowly) * SLOW_SETS : SLOW_SETS + ((time - slowly) / (1 - slowly)) * (tried.length - SLOW_SETS);
    const number = Math.min(tried.length - 1, Math.floor(turn));
    const [now, winning] = [tried[number]!, best[number]!];
    drawSet(ctx, ready, move, winning.set, look, RIGHT_COLOUR, { width: 4, dashes: [2, 9] });
    drawSet(ctx, ready, move, now.set, look, 'ink', { fill: 0.12 });
    now.set.forEach((index) => drawDot(ctx, apply(move, pointAt(ready, index)), 8, look, 'ink'));
    drawReading(ctx, [26, 26], `set ${number + 1} of ${tried.length}`, scoreText(now.score), look);
    drawReading(ctx, [290, 26], 'best so far', scoreText(winning.score), look, RIGHT_COLOUR);
  }

  #showWinner(ctx: CanvasRenderingContext2D, ready: Ready, progress: number) {
    const look = this.#look;
    const apart = during(progress, 0, 0.4);
    const from = this.#place(ready, TRYING);
    const sets = [
      { ranked: ready.second, place: SECOND, colour: 'ink', words: 'the next best' },
      { ranked: ready.winner, place: WINNER, colour: RIGHT_COLOUR, words: 'the winner' },
    ] as const;
    sets.forEach(({ ranked, place, colour, words }, k) => {
      const move = betweenPlaces(from, this.#place(ready, place), apart);
      faded(ctx, k === 0 ? apart : 1, () => {
        drawOutline(ctx, ready, move, look);
        drawSet(ctx, ready, move, ranked.set, look, colour, { fill: 0.22, width: 3.5 });
        ranked.set.forEach((index) => drawDot(ctx, apply(move, pointAt(ready, index)), 7, look, colour));
      });
      const [x] = place[0];
      faded(ctx, during(progress, 0.45, 0.6), () => {
        drawText(ctx, scoreText(ranked.score), [x, 290], look, { size: 46, bold: true, colour });
        drawText(ctx, words, [x, 330], look, { colour: 'ink-soft' });
      });
      faded(ctx, during(progress, 0.7, 0.8), () => drawVerdict(ctx, [x, 48], k === 1, look, 17));
    });
  }

  // ---- the point that the reader moves

  #moveTo(index: number) {
    const ready = this.#ready;
    if (!ready) return;
    // Before the rest, because the reader may have gone back, and a new step ends the moving.
    this.showEnd();
    this.#spot = index;
    this.canvas.classList.add('cursor-pointer');
    const degrees = Math.round(angleOn(ready, index));
    this.find('input').setAttribute('aria-valuetext', `${degrees}°`);
    this.say(aboutAngle(degrees));
    this.wake();
  }

  /** A tap or a sideways drag on the outline. A vertical swipe scrolls the page and changes nothing. */
  #listenToPiece() {
    const { canvas, signal } = this;
    const slider = this.find<HTMLInputElement>('input');
    let start: Point | undefined;
    let isMoving = false;
    const go = (event: PointerEvent) => {
      const ready = this.#ready;
      if (!ready) return;
      const unit = canvas.clientWidth / SPACE.width;
      const at: Point = [event.offsetX / unit, event.offsetY / unit];
      const points = ready.outline.map((point) => apply(this.#place(ready, WALKING), point));
      const index = nearestIndex(points, at);
      const [x, y] = points[index]!;
      if (!isMoving && Math.hypot(x - at[0], y - at[1]) > REACH) return;
      slider.value = String(index);
      this.#moveTo(index);
    };
    const listen = (name: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', action: (event: PointerEvent) => void) =>
      canvas.addEventListener(name, action, { signal });

    listen('pointerdown', (event) => {
      if (this.#spot === undefined || !event.isPrimary || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      start = [event.clientX, event.clientY];
      isMoving = false;
    });
    listen('pointermove', (event) => {
      if (!start || this.#spot === undefined) return;
      const [dx, dy] = [event.clientX - start[0], event.clientY - start[1]];
      const isSideways = event.pointerType === 'mouse' ? Math.hypot(dx, dy) >= TAP_PIXELS / 2 : Math.abs(dx) >= TAP_PIXELS && Math.abs(dx) > Math.abs(dy);
      if (!isMoving && !isSideways) return;
      go(event);
      isMoving = true;
    });
    listen('pointerup', (event) => {
      if (start && !isMoving && this.#spot !== undefined && Math.hypot(event.clientX - start[0], event.clientY - start[1]) < TAP_PIXELS) go(event);
      start = undefined;
      isMoving = false;
    });
    listen('pointercancel', () => {
      start = undefined;
      isMoving = false;
    });
  }

  #drawWalker(ctx: CanvasRenderingContext2D, ready: Ready, index: number, colour: string) {
    const move = this.#place(ready, WALKING);
    drawOutline(ctx, ready, move, this.#look);
    this.#stretches(ctx, ready, move, Infinity);
    const at = apply(move, pointAt(ready, index));
    drawDot(ctx, at, 13, this.#look, 'paper');
    drawDot(ctx, at, 11, this.#look, colour);
    drawLens(ctx, ready, index, WALK_LENS, this.#look, { pointColour: colour });
    this.#angle(ctx, ready, index, [140, 62], 76);
  }

  // ---- pieces of the drawings

  #place({ middle }: Ready, [at, size]: Place): Move {
    return placed(middle, at, 0, size);
  }

  /** Large digits. The sign hangs over on the right, so that they stay in the middle. */
  #angle(ctx: CanvasRenderingContext2D, ready: Ready, index: number, [x, y]: Point, size: number) {
    const degrees = Math.round(angleOn(ready, index));
    drawText(ctx, `${degrees}°`, [x + size * 0.12, y], this.#look, { size, bold: true });
  }

  /** The sharp stretches as far as the walk has come, counted from its start. */
  #stretches(ctx: CanvasRenderingContext2D, ready: Ready, move: Move, until: number) {
    const { runs, start, outline } = ready;
    for (const run of runs) {
      const later = run.from < start ? outline.length : 0;
      const [from, to] = [run.from + later, Math.min(run.to + later, until)];
      if (to > from) drawStretch(ctx, ready, move, from, to, this.#look);
    }
  }

  /** The sharpest spot of a stretch, counted on past the end when the stretch crosses the start. */
  #bendIn({ found, outline }: Ready, { from, to }: Run): number {
    const spots = found.flatMap(({ index }) => [index, index + outline.length]);
    return spots.find((spot) => spot >= from && spot <= to) ?? (from + to) / 2;
  }

  #dots(ctx: CanvasRenderingContext2D, ready: Ready, move: Move, radius = 7) {
    for (const { index } of ready.found) {
      const at = apply(move, pointAt(ready, index));
      drawDot(ctx, at, radius + 2, this.#look, 'paper');
      drawDot(ctx, at, radius, this.#look, 'ink');
    }
  }
}
