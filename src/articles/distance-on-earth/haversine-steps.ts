import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { coastVectors, createProjection, drawWire, GRID, type Project } from './camera';
import { dot, label, line, type Spot } from './canvas-marks';
import { followExamples } from './examples';
import { haversineParts, haversineSum, stepTexts, type Parts } from './haversine-parts';
import { loadLand } from './land';
import { INITIAL_PAIR } from './points-store';
import { add, cross, length, mix, perpendicular, rotate, scale, slerp, unit, type Vector } from './vectors';

const STEP = { points: 0, northSouth: 1, eastWest: 2, tunnel: 3, angle: 4, surface: 5 } as const;
const STEP_COUNT = Object.keys(STEP).length;

const MAX_ZOOM = 9;
const RADIANS_PER_PIXEL = 0.008;
const MAX_TILT = 1.3;
const CENTRE: Vector = [0, 0, 0];
const NORTH: Vector = [0, 0, 1];

interface View {
  readonly forward: Vector;
  readonly up: Vector;
  readonly focus: Vector;
  /** A power of e, so that zooming feels even. */
  readonly logZoom: number;
}

/** Looks down on the shape at first, then from the side, where the angle is easy to see. */
function viewFor(step: number, { a, b, aboveA, belowB }: Parts): View {
  const middle = unit(add(a, b), perpendicular(a));
  // From this side A is on the left, as in the cut-through diagram further down the page.
  const side = unit(cross(b, a), perpendicular(middle));
  if (step >= STEP.angle) {
    return {
      forward: unit(add(side, scale(middle, 0.12))),
      up: middle,
      focus: scale(middle, 0.1),
      logZoom: 0,
    };
  }
  const southwards = unit(add(scale(NORTH, -1), scale(middle, middle[2])), side);
  const lean = step === STEP.tunnel ? 0.75 : 0.35;
  const forward = unit(add(middle, scale(southwards, lean)));
  if (step === STEP.points) return { forward, up: NORTH, focus: CENTRE, logZoom: 0 };

  const corners = [a, b, aboveA, belowB];
  const focus = scale(corners.reduce(add), 1 / corners.length);
  const reach = Math.max(...corners.map((corner) => length(add(corner, scale(focus, -1)))));
  const zoom = Math.min(MAX_ZOOM, Math.max(1, 0.75 / (reach || 1)));
  return { forward, up: NORTH, focus, logZoom: Math.log(zoom) };
}

/** Builds the haversine formula inside a see-through globe. The markup is in HaversineSteps.astro. */
export class HaversineSteps extends CanvasFigure {
  #parts: Parts = haversineParts(INITIAL_PAIR);
  #coasts: Vector[][] = [];
  #step = 0;
  /** How much of each step's drawing is finished, from 0 to 1. */
  #grown: number[] = Array.from({ length: STEP_COUNT }, () => 0);
  #view?: View;
  #turn = { across: 0, down: 0 };

  protected setup() {
    const options = { signal: this.signal };
    followExamples(this, this.signal, (pair) => {
      this.#parts = haversineParts(pair);
      this.#turn = { across: 0, down: 0 };
      this.#describe();
    });
    this.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((button) => {
      button.addEventListener('click', () => this.#goTo(Number(button.dataset.step)), options);
    });
    this.querySelectorAll<HTMLButtonElement>('[data-move]').forEach((button) => {
      button.addEventListener('click', () => this.#goTo(this.#step + Number(button.dataset.move)), options);
    });
    this.onDrag((dx, dy) => {
      this.#turn = {
        across: this.#turn.across - dx * RADIANS_PER_PIXEL,
        down: Math.max(-MAX_TILT, Math.min(MAX_TILT, this.#turn.down - dy * RADIANS_PER_PIXEL)),
      };
    });
    loadLand().then(
      (land) => {
        this.#coasts = coastVectors(land);
      },
      (error: unknown) => console.error('haversine-steps: could not load the land outlines', error),
    );
  }

  #goTo(step: number) {
    this.#step = Math.max(0, Math.min(STEP_COUNT - 1, step));
    this.#turn = { across: 0, down: 0 };
    this.#describe();
  }

  #describe() {
    const { title, body } = stepTexts(this.#parts)[this.#step];
    this.setText('title', title);
    this.setText('body', body);
    this.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((button) => {
      if (Number(button.dataset.step) === this.#step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    this.find<HTMLButtonElement>('[data-move="-1"]').disabled = this.#step === 0;
    this.find<HTMLButtonElement>('[data-move="1"]').disabled = this.#step === STEP_COUNT - 1;

    const { northSouth, eastWest } = haversineSum(this.#parts);
    const h = northSouth + eastWest;
    const share = (part: number) => `${h === 0 ? 0 : (part / h) * 100}%`;
    this.setText('sum', `h = ${northSouth.toFixed(4)} + ${eastWest.toFixed(4)} = ${h.toFixed(4)}`);
    this.find<HTMLElement>('[data-part="north-south"]').style.width = share(northSouth);
    this.find<HTMLElement>('[data-part="east-west"]').style.width = share(eastWest);
  }

  #moveView(dt: number): View {
    const target = viewFor(this.#step, this.#parts);
    const now = this.#view;
    if (!now) return target;
    const t = this.ease(0, 1, dt, 3.5);
    return {
      forward: slerp(now.forward, target.forward, t),
      up: unit(mix(now.up, target.up, t), target.up),
      focus: mix(now.focus, target.focus, t),
      logZoom: now.logZoom + (target.logZoom - now.logZoom) * t,
    };
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    this.#view = this.#moveView(dt);
    this.#grown = this.#grown.map((value, step) => this.ease(value, step <= this.#step ? 1 : 0, dt, 3));

    const { forward, up, focus, logZoom } = this.#view;
    const right = unit(cross(up, forward), [0, 1, 0]);
    const zoom = Math.min(width, height) * 0.42 * Math.exp(logZoom);
    const project = createProjection({
      forward: rotate(rotate(forward, right, this.#turn.down), up, this.#turn.across),
      up,
      focus,
      centre: { x: width / 2, y: height / 2 },
      zoom,
    });

    this.#drawBall(ctx, project, zoom);
    this.#drawAngle(ctx, project);
    this.#drawSides(ctx, project);
    this.#grow(ctx, project, this.#parts.a, this.#parts.b, STEP.tunnel, 'ink');
    this.#drawSurface(ctx, project);
    this.#drawEnds(ctx, project);
  }

  #drawBall(ctx: CanvasRenderingContext2D, project: Project, zoom: number) {
    const centre = project(CENTRE);
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, zoom, 0, Math.PI * 2);
    ctx.fillStyle = this.colour('sea');
    ctx.fill();
    ctx.strokeStyle = this.colour('sea-deep');
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawWire(ctx, GRID, project, { colour: this.colour('sea-deep'), width: 1, near: 0.55, far: 0.2 });
    drawWire(ctx, this.#coasts, project, { colour: this.colour('ink-soft'), width: 1, near: 0.6, far: 0.12 });
  }

  /** Draws a straight line as it grows from one end. */
  #grow(ctx: CanvasRenderingContext2D, project: Project, from: Vector, to: Vector, step: number, colour: string) {
    const amount = this.#grown[step];
    if (amount < 0.01) return;
    line(ctx, [project(from), project(mix(from, to, amount))], this.colour(colour), 5);
  }

  #drawSides(ctx: CanvasRenderingContext2D, project: Project) {
    const { a, b, aboveA, belowB } = this.#parts;
    // The last steps only need the tunnel, so the sides step back.
    const opacity = 1 - 0.8 * this.#grown[STEP.angle];
    ctx.globalAlpha = opacity * 0.16 * this.#grown[STEP.tunnel];
    this.#fillShape(ctx, [a, aboveA, b, belowB].map(project), 'ink');
    ctx.globalAlpha = opacity;
    this.#grow(ctx, project, a, aboveA, STEP.northSouth, 'north-south');
    this.#grow(ctx, project, belowB, b, STEP.northSouth, 'north-south');
    this.#grow(ctx, project, aboveA, b, STEP.eastWest, 'east-west');
    this.#grow(ctx, project, a, belowB, STEP.eastWest, 'east-west');
    ctx.globalAlpha = 1;
  }

  #drawAngle(ctx: CanvasRenderingContext2D, project: Project) {
    const amount = this.#grown[STEP.angle];
    if (amount < 0.01) return;
    const { a, b } = this.#parts;
    const centre = project(CENTRE);
    const wedge = Array.from({ length: 33 }, (_, i) => project(scale(slerp(a, b, (i / 32) * amount), 0.28)));
    ctx.globalAlpha = 0.35 * amount;
    this.#fillShape(ctx, [centre, ...wedge], 'sphere');
    ctx.globalAlpha = amount;
    line(ctx, [project(a), centre, project(b)], this.colour('ink-soft'), 2);
    dot(ctx, centre, 4, this.colour('ink'), this.colour('sea'));
    const style = { colour: this.colour('ink'), halo: this.colour('sea'), size: 19 };
    label(ctx, 'θ', { x: centre.x, y: centre.y + 22 }, style);
    ctx.globalAlpha = 1;
  }

  #drawSurface(ctx: CanvasRenderingContext2D, project: Project) {
    const amount = this.#grown[STEP.surface];
    if (amount < 0.01) return;
    const { a, b } = this.#parts;
    const spots = Array.from({ length: 65 }, (_, i) => project(slerp(a, b, (i / 64) * amount)));
    line(ctx, spots, this.colour('sphere'), 6);
    dot(ctx, spots[spots.length - 1], 9, this.colour('sphere'), this.colour('paper'));
  }

  #drawEnds(ctx: CanvasRenderingContext2D, project: Project) {
    const a = project(this.#parts.a);
    const b = project(this.#parts.b);
    const apart = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // The letters sit on the far sides of the two points, so nothing between them is covered.
    const push = { x: ((b.x - a.x) / apart) * 22, y: ((b.y - a.y) / apart) * 22 };
    const style = { colour: this.colour('ink'), halo: this.colour('paper'), bold: true, size: 18 };
    [a, b].forEach((spot) => dot(ctx, spot, 7, this.colour('touch'), this.colour('paper')));
    label(ctx, 'A', { x: a.x - push.x, y: a.y - push.y }, style);
    label(ctx, 'B', { x: b.x + push.x, y: b.y + push.y }, style);
  }

  #fillShape(ctx: CanvasRenderingContext2D, corners: readonly Spot[], colour: string) {
    ctx.beginPath();
    corners.forEach(({ x, y }) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.fillStyle = this.colour(colour);
    ctx.fill();
  }
}
