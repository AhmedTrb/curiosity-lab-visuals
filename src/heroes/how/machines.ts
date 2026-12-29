import { DOT, flashes, FIBRE, HOOK, HOOK_WIDTH, ribbon, TALL, toBits, WIDTHS, type Spot } from './letters';
import type { LetterName } from './words';

/** What a drawing needs. Lengths are in letter units, with the letter's top left corner at (0, 0). */
export interface Pen {
  readonly ctx: CanvasRenderingContext2D;
  readonly time: number;
  readonly colour: (name: string) => string;
}

const TURN = Math.PI * 2;
const smooth = (t: number) => t * t * (3 - 2 * t);

function pathOf(spots: readonly Spot[], isClosed = true): Path2D {
  const path = new Path2D();
  spots.forEach(({ x, y }, i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
  if (isClosed) path.closePath();
  return path;
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TURN);
  ctx.fill();
}

function stroke(ctx: CanvasRenderingContext2D, path: Path2D, colour: string, width: number) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke(path);
}

function buildShapes(): Record<LetterName, { shape: Path2D; body: Path2D }> {
  const h = new Path2D('M0 0H3V3.2H5V0H8V14H5V5.7H3V14H0Z');
  const [o, ring] = [new Path2D(), new Path2D()];
  o.roundRect(0, 0, WIDTHS.O, TALL, WIDTHS.O / 2);
  ring.addPath(o);
  ring.roundRect(3, 3, WIDTHS.O - 6, TALL - 6, (WIDTHS.O - 6) / 2);
  const w = new Path2D('M0 0H2.9L3.95 8.6L5.2 2.6H7.3L8.55 8.6L9.6 0H12.5L10 14H7.4L6.25 8.2L5.1 14H2.5Z');
  const mark = pathOf(ribbon(HOOK, HOOK_WIDTH));
  return {
    H: { shape: h, body: h },
    // Opened, the watch also uses the hole of the O.
    O: { shape: ring, body: o },
    W: { shape: w, body: w },
    '?': { shape: mark, body: mark },
  };
}

let shapes: ReturnType<typeof buildShapes> | undefined;
/** `shape` is the letter, and `body` the part that opens. Made when first drawn, because Node has no Path2D. */
export const shapeOf = (name: LetterName) => (shapes ??= buildShapes())[name];

/** Draws what is inside a letter. The caller clips it to the letter. */
export function drawMachine(name: LetterName, pen: Pen) {
  pen.ctx.lineCap = 'round';
  pen.ctx.lineJoin = 'round';
  if (name === 'H') drawLift(pen);
  if (name === 'O') drawWatch(pen);
  if (name === 'W') drawFibre(pen);
  if (name === '?') drawSiphon(pen);
}

/* The lift */

const TRIP_SECONDS = 2.6;
const WAIT_SECONDS = 0.9;
const TRAVEL = [6.5, 10.4] as const;
const SHEAVE = 0.8;

/** 0 at the bottom and 1 at the top, waiting at both ends. */
function liftAt(time: number): number {
  const part = TRIP_SECONDS + WAIT_SECONDS;
  const along = Math.min(1, (time % part) / TRIP_SECONDS);
  return Math.floor(time / part) % 2 === 0 ? smooth(along) : 1 - smooth(along);
}

function drawLift({ ctx, time, colour }: Pen) {
  ctx.fillStyle = colour('sea');
  ctx.fillRect(0, 0, 8, TALL);
  const up = liftAt(time);
  const [low, high] = [TRAVEL[1], TRAVEL[0]];
  const carTop = low + (high - low) * up;
  const weightTop = high + 0.35 + (low - high) * up;

  // Floors, whose lamps light up as the lift passes.
  for (let floor = 0; floor < 4; floor++) {
    const y = 13.6 - floor * 1.95;
    const isHere = Math.abs(carTop + 3 - y) < 0.7;
    ctx.fillStyle = colour('sea-deep');
    ctx.fillRect(0, y, 0.38, 0.14);
    ctx.fillRect(2.62, y, 0.38, 0.14);
    disc(ctx, 0.2, y - 0.5, 0.11, colour(isHere ? 'echo' : 'sea-deep'));
  }
  stroke(ctx, new Path2D('M5.35 6V14M7.65 6V14'), colour('sea-deep'), 0.09);

  // One rope, over both wheels.
  const rope = new Path2D();
  rope.moveTo(1.5, carTop);
  rope.lineTo(1.5, 4.5);
  rope.arc(2.3, 4.5, SHEAVE, Math.PI, Math.PI * 1.5);
  rope.lineTo(5.7, 4.5 - SHEAVE);
  rope.arc(5.7, 4.5, SHEAVE, -Math.PI / 2, 0);
  rope.lineTo(6.5, weightTop);
  stroke(ctx, rope, colour('ink'), 0.13);
  // The motor, which turns the first wheel with a belt.
  const angle = (low - carTop) / SHEAVE;
  stroke(ctx, new Path2D('M0.98 1.75L1.62 4.7M2.02 1.55L2.98 4.3'), colour('ink-soft'), 0.09);
  wheel(ctx, 2.3, 4.5, SHEAVE, angle, colour('ink-soft'), colour('sea'));
  wheel(ctx, 5.7, 4.5, SHEAVE, angle, colour('ink-soft'), colour('sea'));
  ctx.fillStyle = colour('north-south');
  ctx.beginPath();
  ctx.roundRect(0.55, 0.6, 1.9, 1.9, 0.3);
  ctx.fill();
  wheel(ctx, 1.5, 1.55, 0.55, angle * 1.45, colour('paper'), colour('north-south'));

  // The counterweight.
  ctx.fillStyle = colour('sphere');
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.roundRect(5.6, weightTop + i * 0.62, 1.8, 0.54, 0.1);
    ctx.fill();
  }
  drawCar(ctx, carTop, colour);
}

function wheel(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, angle: number, rim: string, hole: string) {
  disc(ctx, x, y, radius, rim);
  ctx.fillStyle = hole;
  for (let i = 0; i < 3; i++) {
    const a = angle + (i * TURN) / 3;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * radius * 0.5, y + Math.sin(a) * radius * 0.5, radius * 0.24, 0, TURN);
    ctx.fill();
  }
}

function drawCar(ctx: CanvasRenderingContext2D, top: number, colour: Pen['colour']) {
  ctx.fillStyle = colour('flat');
  ctx.beginPath();
  ctx.roundRect(0.45, top, 2.1, 2.95, 0.22);
  ctx.fill();
  ctx.fillStyle = colour('echo');
  ctx.beginPath();
  ctx.roundRect(0.63, top + 0.28, 1.74, 2.45, 0.12);
  ctx.fill();
  for (const [x, tall, coat] of [[1.0, 1.25, 'sphere'], [1.52, 1.65, 'paper'], [2.03, 1.05, 'north-south']] as const) {
    const foot = top + 2.73;
    ctx.fillStyle = colour(coat);
    ctx.beginPath();
    ctx.roundRect(x - 0.23, foot - tall, 0.46, tall, [0.2, 0.2, 0, 0]);
    ctx.fill();
    disc(ctx, x, foot - tall - 0.2, 0.19, '#a8663f');
  }
}

/* The watch */

const SWINGS_PER_SECOND = 1;
const TEETH = 15;
/** Where the wheels sit. Each pair is exactly as far apart as their radii add up to, so that they mesh. */
const BARREL = { x: 4.75, y: 3.1, r: 2.4 };
const MIDDLE = { x: 2.9, y: 6.53, r: 1.5 };
const ESCAPE = { x: 4.75, y: 7.29, r: 1.2, pinion: 0.5 };
const DIAL = { x: 7.55, y: 7, r: 1.42 };
const BALANCE = { x: 4.75, y: 11.2, r: 2.05 };

const gears = new Map<string, Path2D>();
function gear(radius: number, teeth: number, tooth: number): Path2D {
  const key = `${radius}/${teeth}`;
  const known = gears.get(key);
  if (known) return known;
  const path = pathOf(
    Array.from({ length: teeth * 4 }, (_, i) => {
      const r = radius + (i % 4 < 2 ? tooth : -tooth);
      const a = ((i + (i % 2) * 0.35) * TURN) / (teeth * 4);
      return { x: Math.cos(a) * r, y: Math.sin(a) * r };
    }),
  );
  gears.set(key, path);
  return path;
}

function spiral(turns: number, from: number, to: number, twist: number): Path2D {
  const steps = turns * 22;
  return pathOf(
    Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const r = from + (to - from) * t;
      // The outer end is fixed, and the inner end turns with its wheel.
      const a = t * turns * TURN + twist * (1 - t);
      return { x: Math.cos(a) * r, y: Math.sin(a) * r };
    }),
    false,
  );
}

function drawWatch({ ctx, time, colour }: Pen) {
  ctx.fillStyle = '#16120c';
  ctx.fillRect(0, 0, WIDTHS.O, TALL);
  const [brass, pale, dark, blue] = [colour('touch'), colour('echo'), '#8a6a2c', colour('sphere')];
  const swing = Math.sin(time * SWINGS_PER_SECOND * TURN);
  // The wheel only moves in the instant the swing passes its middle.
  const beats = time * SWINGS_PER_SECOND * 2;
  const step = Math.floor(beats) + smooth(Math.min(1, (beats % 1) * 7));
  const escape = (step * TURN) / TEETH / 2;
  const middle = (-escape * ESCAPE.pinion) / MIDDLE.r;
  const barrel = (escape * ESCAPE.pinion) / BARREL.r;

  const at = (spot: Spot, angle: number, draw: () => void) => {
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(angle);
    draw();
    ctx.restore();
  };
  at(BARREL, barrel, () => {
    ctx.fillStyle = dark;
    ctx.fill(gear(BARREL.r, 32, 0.13));
    disc(ctx, 0, 0, 1.95, '#16120c');
    stroke(ctx, spiral(6, 0.4, 1.85, 0), blue, 0.12);
    disc(ctx, 0, 0, 0.36, pale);
  });
  // The seconds hand, moved by the same steps.
  at(DIAL, 0, () => {
    disc(ctx, 0, 0, DIAL.r, colour('ink'));
    const marks = new Path2D();
    for (let i = 0; i < 12; i++) {
      const a = (i * TURN) / 12;
      marks.moveTo(Math.cos(a) * 1.05, Math.sin(a) * 1.05);
      marks.lineTo(Math.cos(a) * 1.22, Math.sin(a) * 1.22);
    }
    stroke(ctx, marks, colour('paper'), 0.1);
    ctx.rotate((step * TURN) / 60);
    stroke(ctx, new Path2D('M0 0.3V-0.95'), colour('flat'), 0.14);
    disc(ctx, 0, 0, 0.16, colour('flat'));
  });
  at(MIDDLE, middle, () => {
    ctx.fillStyle = brass;
    ctx.fill(gear(MIDDLE.r, 20, 0.13));
    ctx.fillStyle = '#16120c';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(TURN / 4);
      ctx.beginPath();
      ctx.arc(0.78, 0, 0.38, 0, TURN);
      ctx.fill();
    }
    disc(ctx, 0, 0, 0.2, colour('flat'));
  });
  at(ESCAPE, escape, () => {
    ctx.fillStyle = pale;
    ctx.beginPath();
    for (let i = 0; i < TEETH; i++) {
      const a = (i * TURN) / TEETH;
      ctx.lineTo(Math.cos(a) * 0.92, Math.sin(a) * 0.92);
      ctx.lineTo(Math.cos(a + 0.3) * ESCAPE.r, Math.sin(a + 0.3) * ESCAPE.r);
    }
    ctx.closePath();
    ctx.fill();
    disc(ctx, 0, 0, 0.72, '#16120c');
    ctx.fillStyle = brass;
    ctx.fill(gear(ESCAPE.pinion, 7, 0.09));
  });
  // The fork catches a tooth on one side, then on the other.
  at({ x: 4.75, y: 8.95 }, Math.max(-1, Math.min(1, swing * 4)) * 0.17, () => {
    stroke(ctx, new Path2D('M-0.75 -0.55Q0 -0.15 0.75 -0.55M0 -0.3V0.75M-0.22 1.05L0 0.75L0.22 1.05'), colour('ink'), 0.2);
    disc(ctx, 0, 0, 0.17, colour('flat'));
  });
  at(BALANCE, swing * 2.2, () => {
    ctx.strokeStyle = brass;
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.arc(0, 0, BALANCE.r, 0, TURN);
    ctx.stroke();
    stroke(ctx, new Path2D('M-1.9 0H1.9'), brass, 0.2);
    for (let i = 0; i < 8; i++) disc(ctx, Math.cos((i * TURN) / 8) * 2.05, Math.sin((i * TURN) / 8) * 2.05, 0.13, pale);
  });
  at(BALANCE, 0, () => {
    stroke(ctx, spiral(5, 0.22, 1.35 + swing * 0.09, swing * 2.2), blue, 0.07);
    disc(ctx, 0, 0, 0.2, colour('flat'));
  });
}

/* The glass fibre */

const BIT = 0.42;
const FLASH_SPEED = 4.2;
const BOUNCE = 3.4;

/** A ray that crosses the glass from wall to wall while it follows the letter. */
function bouncingRay(phase: number, reach: number): Path2D {
  const spots: Spot[] = [];
  let walked = phase;
  FIBRE.slice(1).forEach((to, i) => {
    const from = FIBRE[i]!;
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    const across = { x: -(to.y - from.y) / long, y: (to.x - from.x) / long };
    for (let along = 0; along < long; along += 0.1) {
      const part = ((walked + along) / BOUNCE) % 2;
      const off = (Math.abs(part - 1) * 2 - 1) * reach;
      spots.push({
        x: from.x + ((to.x - from.x) * along) / long + across.x * off,
        y: from.y + ((to.y - from.y) * along) / long + across.y * off,
      });
    }
    walked += long;
  });
  return pathOf(spots, false);
}

let rays: { path: Path2D; colour: string; late: number }[] | undefined;
const MESSAGE = flashes(toBits('HOW?')).map((run) => run * BIT);

function drawFibre({ ctx, time, colour }: Pen) {
  rays ??= [
    { path: bouncingRay(0, 0.98), colour: 'echo', late: 0 },
    { path: bouncingRay(2.3, 0.98), colour: 'sphere', late: 4 },
    { path: bouncingRay(4.6, 0.98), colour: 'ellipsoid', late: 8 },
  ];
  const { body } = shapeOf('W');
  ctx.fillStyle = '#0b2233';
  ctx.fillRect(0, 0, WIDTHS.W, TALL);
  // The outer glass, which keeps the light in.
  stroke(ctx, body, colour('sea-deep'), 0.62);
  stroke(ctx, body, '#12405c', 0.3);
  for (const { path, colour: name, late } of rays) {
    ctx.globalAlpha = 0.2;
    stroke(ctx, path, colour(name), 0.05);
    ctx.setLineDash(MESSAGE);
    ctx.lineDashOffset = late - time * FLASH_SPEED;
    ctx.lineCap = 'butt';
    stroke(ctx, path, colour(name), 0.42);
    ctx.globalAlpha = 1;
    stroke(ctx, path, colour(name), 0.15);
    ctx.setLineDash([]);
  }
}

/* The siphon */

const FLOW_SPEED = 2.6;
const BUBBLES = 9;
export const DROP_SECONDS = 1.25;

function drawSiphon({ ctx, time, colour }: Pen) {
  ctx.fillStyle = colour('sea');
  ctx.fillRect(-1, -1, 10, 13);
  const middle = pathOf(HOOK, false);
  ctx.lineCap = 'butt';
  stroke(ctx, middle, '#2676a8', HOOK_WIDTH - 0.5);
  stroke(ctx, middle, colour('sphere'), HOOK_WIDTH - 1.1);
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.5;
  ctx.setLineDash([1.5, 2.1]);
  ctx.lineDashOffset = -time * FLOW_SPEED;
  stroke(ctx, middle, colour('ink'), 0.1);
  ctx.lineDashOffset = 1.7 - time * FLOW_SPEED * 1.15;
  ctx.save();
  ctx.translate(0.05, 0.42);
  stroke(ctx, middle, colour('ink'), 0.07);
  ctx.restore();
  ctx.setLineDash([]);
  for (let i = 0; i < BUBBLES; i++) {
    const place = ((i * 0.37 + time * 0.13 * (1 + (i % 3) * 0.12)) % 1) * (HOOK.length - 1);
    const [a, b] = [HOOK[Math.floor(place)]!, HOOK[Math.ceil(place)]!];
    const off = Math.sin(i * 7.3) * 0.55;
    disc(ctx, a.x + (b.x - a.x) * (place % 1) + off, a.y + (b.y - a.y) * (place % 1) + off * 0.4, 0.08 + (i % 3) * 0.05, colour('ink'));
  }
  ctx.globalAlpha = 1;
}

/** The cup the siphon drinks from, and the drop that lands on the dot. Both are outside the letter. */
export function drawAroundSiphon({ ctx, time, colour }: Pen) {
  ctx.fillStyle = '#2676a8';
  ctx.beginPath();
  ctx.roundRect(-0.55, 5.1, 3, 2.7, [0, 0, 0.5, 0.5]);
  ctx.fill();
  stroke(ctx, new Path2D('M-0.7 4.6V7.4Q-0.7 7.95 -0.15 7.95H2.1'), colour('ink-soft'), 0.14);
  const fall = (time % DROP_SECONDS) / DROP_SECONDS;
  const y = 10.45 + Math.max(0, fall - 0.45) ** 2 * 3.2;
  if (y < DOT.y - DOT.radius) disc(ctx, DOT.x, y, 0.1 + 0.2 * Math.min(1, fall * 2.4), colour('sphere'));
}
