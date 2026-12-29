import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { coastVectors, createProjection, drawWire, GRID } from './camera';
import { label, line, type Spot } from './canvas-marks';
import { EARTH_RADIUS_KM } from './distance';
import { loadLand } from './land';
import type { Vector } from './vectors';
import { EQUATOR_KM, POLE_KM } from './vincenty';

const EQUATOR_EXTRA = EQUATOR_KM / EARTH_RADIUS_KM - 1;
const POLE_EXTRA = POLE_KM / EARTH_RADIUS_KM - 1;
const OPENING_EXAGGERATION = 45;
const SPIN_RAD_PER_SECOND = 0.35;

/** The outline of the Earth, in pixels. */
interface Outline {
  readonly centre: Spot;
  /** Radius of the perfect ball. */
  readonly radius: number;
  /** The ellipsoid's radii, as a share of the ball's. */
  readonly wide: number;
  readonly tall: number;
}

/** Compares the ellipsoid with a perfect ball. The markup is in SquashedEarth.astro. */
export class SquashedEarth extends CanvasFigure {
  #coasts: Vector[][] = [];
  #exaggeration = 1;
  #target = 1;
  #angle = 0;
  #isSpinning = !this.prefersStill;

  protected setup() {
    const options = { signal: this.signal };
    this.#slider.addEventListener(
      'input',
      () => {
        this.#target = Number(this.#slider.value);
        this.#exaggeration = this.#target;
        this.#describe();
      },
      options,
    );
    this.find('[data-text="spin"]').addEventListener(
      'click',
      () => {
        this.#isSpinning = !this.#isSpinning;
        this.#describe();
      },
      options,
    );
    this.#slider.value = String(this.#target);
    this.#describe();
    loadLand().then(
      (land) => {
        this.#coasts = coastVectors(land);
      },
      (error: unknown) => console.error('squashed-earth: could not load the land outlines', error),
    );
  }

  protected override onFirstSeen() {
    if (this.#target !== 1) return;
    this.#target = OPENING_EXAGGERATION;
    this.#describe();
  }

  get #slider(): HTMLInputElement {
    return this.find('input[type="range"]');
  }

  #describe() {
    this.setText('spin', this.#isSpinning ? 'Stop the spin' : 'Start the spin');
    this.setText(
      'scale',
      this.#target === 1
        ? 'This is the true shape. You can hardly see the gap, but it is 7 km at the equator and 14 km at each pole.'
        : `Drawn ${this.#target} times more squashed than it is. Slide left for the true shape.`,
    );
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    if (this.#exaggeration !== this.#target) {
      const next = this.ease(this.#exaggeration, this.#target, dt, 1.8);
      this.#exaggeration = Math.abs(next - this.#target) < 0.1 ? this.#target : next;
      this.#slider.value = String(this.#exaggeration);
    }
    if (this.#isSpinning) this.#angle += dt * SPIN_RAD_PER_SECOND;

    const outline = {
      centre: { x: width / 2, y: height / 2 + 8 },
      radius: Math.min(width * 0.32, height * 0.43),
      wide: 1 + EQUATOR_EXTRA * this.#exaggeration,
      tall: 1 + POLE_EXTRA * this.#exaggeration,
    };
    this.#drawEarth(ctx, outline);
    this.#drawSphere(ctx, outline);
    this.#drawGaps(ctx, outline);
  }

  #drawEarth(ctx: CanvasRenderingContext2D, { centre, radius, wide, tall }: Outline) {
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, radius * wide, radius * tall, 0, 0, Math.PI * 2);
    ctx.fillStyle = this.colour('sea');
    ctx.fill();
    const onBall = createProjection({
      forward: [Math.cos(this.#angle), -Math.sin(this.#angle), 0],
      up: [0, 0, 1],
      focus: [0, 0, 0],
      centre,
      zoom: radius,
    });
    const project = ([x, y, z]: Vector) => onBall([x * wide, y * wide, z * tall]);
    drawWire(ctx, GRID, project, { colour: this.colour('sea-deep'), width: 1, near: 0.6, far: 0.15 });
    drawWire(ctx, this.#coasts, project, { colour: this.colour('ink-soft'), width: 1, near: 0.7, far: 0.08 });
  }

  #drawSphere(ctx: CanvasRenderingContext2D, { centre, radius, wide, tall }: Outline) {
    const ellipse = new Path2D();
    ellipse.ellipse(centre.x, centre.y, radius * wide, radius * tall, 0, 0, Math.PI * 2);
    const circle = new Path2D();
    circle.arc(centre.x, centre.y, radius, 0, Math.PI * 2);

    // Tint the space between the two outlines, where the sphere is wrong.
    const gap = new Path2D(ellipse);
    gap.addPath(circle);
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = this.colour('sphere');
    ctx.fill(gap, 'evenodd');
    ctx.globalAlpha = 1;

    ctx.strokeStyle = this.colour('ellipsoid');
    ctx.lineWidth = 3;
    ctx.stroke(ellipse);
    ctx.strokeStyle = this.colour('sphere');
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.stroke(circle);
    ctx.setLineDash([]);
  }

  #drawGaps(ctx: CanvasRenderingContext2D, { centre, radius, wide, tall }: Outline) {
    const ink = this.colour('ink');
    const style = { colour: ink, halo: this.colour('paper') };
    const { x, y } = centre;
    line(ctx, [{ x: x + radius, y }, { x: x + radius * wide, y }], ink, 3);
    label(ctx, '+7 km', { x: x + radius * wide + 10, y }, { ...style, align: 'left' });
    line(ctx, [{ x, y: y - radius }, { x, y: y - radius * tall }], ink, 3);
    label(ctx, '−14 km', { x, y: y - radius - 14 }, style);
  }
}
