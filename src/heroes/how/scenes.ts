import type { Pen } from './machines';
import type { Door } from './zoom';

/**
 * The pictures on the way down through the dot. Each is drawn around (0, 0), where 1 is half the
 * height of the space for the word, and fills `reach` on every side.
 */
export interface Scene {
  /** Where the next picture hides. */
  readonly door: Door;
  draw(pen: Pen, reach: Reach): void;
}

export interface Reach {
  readonly x: number;
  readonly y: number;
}

const TURN = Math.PI * 2;
const RED = '#ff5a48';
const GREEN = '#4fdc7c';
const BLUE = '#5a8cff';

/** Repeatable and between 0 and 1, so that every visit looks the same. */
const chance = (n: number) => {
  const value = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return value - Math.floor(value);
};
const smooth = (t: number) => t * t * (3 - 2 * t);
const part = (time: number, from: number, to: number) => Math.min(1, Math.max(0, (time - from) / (to - from)));

function fill(ctx: CanvasRenderingContext2D, { x, y }: Reach, colour: string | CanvasGradient) {
  ctx.fillStyle = colour;
  ctx.fillRect(-x, -y, x * 2, y * 2);
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TURN);
  ctx.fill();
}

/** Light around a spot, which fades out at `radius`. `colour` is "r g b". */
function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string, strength = 1) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, `rgb(${colour} / ${strength})`);
  light.addColorStop(0.4, `rgb(${colour} / ${strength * 0.35})`);
  light.addColorStop(1, `rgb(${colour} / 0)`);
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** A speck of light: a short wave that is strongest in its middle. */
function photon(ctx: CanvasRenderingContext2D, length: number, height: number, time: number, colour: string, width: number) {
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const at = i / 30 - 1;
    const y = Math.cos(at * Math.PI * 4 - time * 7) * Math.cos((at * Math.PI) / 2) ** 2 * height;
    if (i === 0) ctx.moveTo((at * length) / 2, y);
    else ctx.lineTo((at * length) / 2, y);
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}

/* 1. The dot is made of pixels */

const PITCH = 0.62;
const LAMP = { wide: 0.15, tall: 0.46 };

const pixels: Scene = {
  door: { x: 0, y: 0, radius: 0.066 },
  draw({ ctx, time }, reach) {
    fill(ctx, reach, '#0c0905');
    const [across, down] = [Math.ceil(reach.x / PITCH) + 1, Math.ceil(reach.y / PITCH) + 1];
    // How bright each lamp is, to add up to the amber of the dot.
    for (const [offset, colour, light] of [[-0.19, RED, 1], [0, GREEN, 0.86], [0.19, BLUE, 0.34]] as const) {
      const lamps = new Path2D();
      const halos = new Path2D();
      for (let i = -across; i <= across; i++) {
        for (let k = -down; k <= down; k++) {
          const [x, y] = [i * PITCH + offset - LAMP.wide / 2, k * PITCH - LAMP.tall / 2];
          lamps.roundRect(x, y, LAMP.wide, LAMP.tall, 0.05);
          halos.roundRect(x - 0.035, y - 0.035, LAMP.wide + 0.07, LAMP.tall + 0.07, 0.08);
        }
      }
      ctx.fillStyle = colour;
      ctx.globalAlpha = light * 0.25;
      ctx.fill(halos);
      ctx.globalAlpha = light;
      ctx.fill(lamps);
    }
    ctx.globalAlpha = 1;
    // A slow shine across the glass.
    const x = ((time * 0.35) % 2.4) * reach.x - reach.x * 1.2;
    const shine = ctx.createLinearGradient(x - 0.6, -0.3, x + 0.6, 0.3);
    shine.addColorStop(0, 'rgb(255 255 255 / 0)');
    shine.addColorStop(0.5, 'rgb(255 255 255 / 0.1)');
    shine.addColorStop(1, 'rgb(255 255 255 / 0)');
    fill(ctx, reach, shine);
  },
};

/* 2. Inside a lamp, where electrons meet gaps */

const PAIRS = 34;
const FIELD = 2.8;

const lamp: Scene = {
  door: { x: 0, y: 0, radius: 0.13 },
  draw({ ctx, time, colour }, reach) {
    const layers = ctx.createLinearGradient(0, -1, 0, 1);
    layers.addColorStop(0, '#12335a');
    layers.addColorStop(0.36, '#0d2740');
    layers.addColorStop(0.37, '#0f5238');
    layers.addColorStop(0.5, '#1c8a5a');
    layers.addColorStop(0.63, '#0f5238');
    layers.addColorStop(0.64, '#33204f');
    layers.addColorStop(1, '#45296b');
    fill(ctx, reach, layers);
    ctx.lineCap = 'round';
    for (let i = 0; i < PAIRS; i++) {
      // Spread evenly, and the pair at the door is always there.
      const x = i === 0 ? 0 : ((i / PAIRS) * 2 - 1) * FIELD + (chance(i) - 0.5) * 0.12;
      const t = i === 0 ? 0.74 : (time * 0.3 + chance(i + 40)) % 1;
      const meet = i === 0 ? 0 : (chance(i + 80) - 0.5) * 0.3;
      const come = smooth(part(t, 0, 0.62));
      if (t < 0.64) {
        ctx.fillStyle = colour('sphere');
        disc(ctx, x, -1.1 + (meet + 1.06) * come, 0.034);
        ctx.strokeStyle = colour('north-south');
        ctx.lineWidth = 0.014;
        ctx.beginPath();
        ctx.arc(x, 1.1 + (meet - 1.06) * come, 0.034, 0, TURN);
        ctx.stroke();
        continue;
      }
      const flash = 1 - part(t, 0.64, 1);
      glow(ctx, x, meet, 0.24, '150 255 190', i === 0 ? 0.95 : flash);
      ctx.save();
      ctx.globalAlpha = i === 0 ? 0 : flash;
      ctx.translate(x, meet);
      ctx.rotate(chance(i + 7) * TURN);
      ctx.translate((1 - flash) * 0.5, 0);
      photon(ctx, 0.22, 0.045, time, GREEN, 0.013);
      ctx.restore();
    }
  },
};

/* 3. One electron drops */

const HIGH = -0.46;
const LOW = 0.44;
const DROP_SECONDS = 2.6;

const drop: Scene = {
  door: { x: 0.62, y: 0, radius: 0.15 },
  draw({ ctx, time, colour }, reach) {
    fill(ctx, reach, '#061a14');
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0d3327';
    ctx.lineWidth = 0.008;
    ctx.beginPath();
    for (let y = -Math.ceil(reach.y * 5) / 5; y < reach.y; y += 0.2) {
      ctx.moveTo(-reach.x, y);
      ctx.lineTo(reach.x, y);
    }
    ctx.stroke();
    // Two steps of energy, with nothing allowed in between.
    ctx.strokeStyle = colour('ink-soft');
    ctx.lineWidth = 0.022;
    ctx.beginPath();
    for (const y of [HIGH, LOW]) {
      ctx.moveTo(-0.92, y + 0.09);
      ctx.lineTo(-0.02, y + 0.09);
    }
    ctx.stroke();

    const t = (time % DROP_SECONDS) / DROP_SECONDS;
    const fall = part(t, 0.3, 0.44) ** 2;
    const back = smooth(part(t, 0.86, 1));
    const y = HIGH + (LOW - HIGH) * (fall - back);
    const wobble = t < 0.3 ? Math.sin(t * 60) * 0.012 : 0;
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = colour('sphere');
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.moveTo(-0.47, Math.max(HIGH, y - 0.3 * Math.sin(fall * Math.PI)));
    ctx.lineTo(-0.47, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    glow(ctx, -0.47, y, 0.28, '98 200 255', 0.7);
    ctx.fillStyle = colour('sphere');
    disc(ctx, -0.47 + wobble, y, 0.085);

    // What it loses leaves as light, and the next one follows it.
    glow(ctx, 0.62, 0, 0.62, '90 255 150', 0.5);
    ctx.save();
    ctx.translate(0.62, 0);
    photon(ctx, 0.74, 0.17, time, GREEN, 0.03);
    ctx.restore();
    const gone = part(t, 0.44, 0.8);
    if (gone > 0 && gone < 1) {
      ctx.save();
      ctx.globalAlpha = Math.sin(gone * Math.PI);
      ctx.translate(-0.4 + gone * 1.02, LOW * (1 - gone));
      photon(ctx, 0.5, 0.11, time, GREEN, 0.022);
      ctx.restore();
    }
  },
};

/* 4. Your eye */

const FIBRES = 170;
let iris: { path: Path2D; colour: string; width: number }[] | undefined;

function buildIris() {
  return (
    [['#0e4a5c', 0.016, 0.36, 0.8], ['#2f95a5', 0.009, 0.38, 0.78], ['#8fe0d6', 0.006, 0.42, 0.74], ['#e9a94a', 0.009, 0.32, 0.5]] as const
  ).map(([colour, width, from, to], ring) => {
    const path = new Path2D();
    for (let i = 0; i < FIBRES; i++) {
      const n = i + ring * 500;
      const a = ((i + chance(n)) * TURN) / FIBRES;
      const [start, end] = [from + chance(n + 1) * 0.06, to - chance(n + 2) * (to - from) * 0.55];
      const bend = (chance(n + 3) - 0.5) * 0.11;
      path.moveTo(Math.cos(a) * start, Math.sin(a) * start);
      const half = (start + end) / 2;
      path.quadraticCurveTo(Math.cos(a + bend) * half, Math.sin(a + bend) * half, Math.cos(a + bend * 0.4) * end, Math.sin(a + bend * 0.4) * end);
    }
    return { path, colour, width };
  });
}

const eye: Scene = {
  door: { x: 0, y: 0, radius: 0.29 },
  draw({ ctx, time, colour }, reach) {
    fill(ctx, reach, '#1b1110');
    const lids = new Path2D('M-2.05 0.16C-1.45 -0.72 -0.72 -1.02 0.05 -1.0C0.95 -0.97 1.6 -0.45 2.1 0.2C1.45 0.76 0.8 0.96 0.05 0.96C-0.8 0.96 -1.45 0.7 -2.05 0.16Z');
    ctx.lineWidth = 0.13;
    ctx.strokeStyle = '#3a2420';
    ctx.stroke(lids);
    ctx.save();
    ctx.clip(lids);
    const white = ctx.createRadialGradient(0, 0.1, 0.6, 0, 0, 2.1);
    white.addColorStop(0, '#efe7da');
    white.addColorStop(0.6, '#cbb9ab');
    white.addColorStop(1, '#6d4d48');
    ctx.fillStyle = white;
    ctx.fillRect(-2.2, -1.2, 4.4, 2.4);
    ctx.fillStyle = '#08222c';
    disc(ctx, 0, 0, 0.87);
    ctx.fillStyle = '#176a7c';
    disc(ctx, 0, 0, 0.8);
    iris ??= buildIris();
    for (const { path, colour: tone, width } of iris) {
      ctx.strokeStyle = tone;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
    ctx.fillStyle = '#030506';
    disc(ctx, 0, 0, 0.35 + Math.sin(time * 1.3) * 0.014);
    // What you are looking at, mirrored in your eye.
    ctx.save();
    ctx.translate(-0.3, -0.36);
    ctx.rotate(-0.12);
    ctx.fillStyle = colour('ink');
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.roundRect(-0.21, -0.12, 0.42, 0.24, 0.03);
    ctx.fill();
    ctx.fillStyle = '#0b1c24';
    ctx.font = `800 0.13px ${getComputedStyle(ctx.canvas).fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Canvas text is rounded to whole pixels, so it is drawn big and shrunk.
    ctx.scale(0.01, 0.01);
    ctx.font = ctx.font.replace(/[\d.]+px/, '13px');
    ctx.fillText('HOW?', 0, 0.6);
    ctx.restore();
    // The shade of the upper lid.
    const shade = ctx.createLinearGradient(0, -1, 0, -0.35);
    shade.addColorStop(0, 'rgb(10 5 5 / 0.75)');
    shade.addColorStop(1, 'rgb(10 5 5 / 0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-2.2, -1.1, 4.4, 0.8);
    ctx.restore();
  },
};

/* 5. The back of the eye */

const CELL = 0.27;
const SIGNAL_SECONDS = 2.4;

/** Real cells face away from the light, which comes up from below here and passes the nerves first. */
const retina: Scene = {
  door: { x: 0, y: 0.13, radius: 0.085 },
  draw({ ctx, time, colour }, reach) {
    const back = ctx.createLinearGradient(0, -1, 0, 1);
    back.addColorStop(0, '#3b1420');
    back.addColorStop(0.35, '#241026');
    back.addColorStop(1, '#0b1022');
    fill(ctx, reach, back);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const t = (time % SIGNAL_SECONDS) / SIGNAL_SECONDS;
    const caught = part(t, 0.34, 0.42) * (1 - part(t, 0.75, 1));
    const many = Math.ceil(reach.x / CELL) + 1;
    for (let i = -many; i <= many; i++) {
      const x = i * CELL;
      const isCone = i % 3 === 0;
      const tone = isCone ? [GREEN, RED, BLUE][(((i / 3) % 3) + 3) % 3]! : '#a58fd0';
      const isLit = i === 0;
      const wide = isCone ? 0.095 : 0.06;
      const tip = isCone ? -0.8 : -0.94;
      ctx.globalAlpha = isLit ? 1 : 0.62;
      // The part that catches light is a stack of thin discs.
      ctx.strokeStyle = tone;
      ctx.lineWidth = 0.022;
      ctx.beginPath();
      for (let y = tip; y < -0.24; y += 0.042) {
        const w = isCone ? wide * (0.45 + (0.55 * (y - tip)) / (-0.24 - tip)) : wide;
        ctx.moveTo(x - w, y);
        ctx.lineTo(x + w, y);
      }
      ctx.stroke();
      ctx.fillStyle = tone;
      ctx.beginPath();
      ctx.roundRect(x - wide, -0.21, wide * 2, 0.22, 0.05);
      ctx.fill();
      ctx.lineWidth = 0.032;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 0.42);
      ctx.stroke();
      disc(ctx, x, 0.13, 0.085);
      // The nerve cell below it.
      ctx.strokeStyle = colour('ink-soft');
      ctx.fillStyle = colour('ink-soft');
      ctx.globalAlpha *= 0.65;
      ctx.lineWidth = 0.018;
      ctx.beginPath();
      ctx.moveTo(x - 0.08, 0.46);
      ctx.quadraticCurveTo(x, 0.52, x, 0.64);
      ctx.moveTo(x + 0.08, 0.46);
      ctx.quadraticCurveTo(x, 0.52, x, 0.64);
      ctx.lineTo(x, reach.y);
      ctx.stroke();
      disc(ctx, x, 0.66, 0.05);
      ctx.globalAlpha = 1;
      if (isLit) {
        ctx.fillStyle = '#eafff0';
        disc(ctx, x, 0.13, 0.05);
      }
    }
    if (caught > 0) glow(ctx, 0, -0.5, 0.6, '120 255 170', caught * 0.9);
    const rise = part(t, 0, 0.34);
    if (rise < 1) {
      ctx.save();
      ctx.translate(0, 1.2 - rise * 1.7);
      ctx.rotate(Math.PI / 2);
      photon(ctx, 0.5, 0.09, time, GREEN, 0.024);
      ctx.restore();
    }
    const sent = part(t, 0.46, 0.95);
    if (sent > 0 && sent < 1) glow(ctx, 0, -0.1 + sent * 1.5, 0.2, '255 226 168', 1);
  },
};

/* 6. A thought */

interface Branch {
  readonly path: Path2D;
  /** From far away to the middle. */
  readonly from: readonly [number, number];
  readonly bend: readonly [number, number];
  readonly start: number;
}
let branches: Branch[] | undefined;
const CELLS = 17;

function buildBranches(): Branch[] {
  return Array.from({ length: CELLS }, (_, i) => {
    const a = ((i + chance(i) * 0.5) * TURN) / CELLS;
    const far = 0.78 + chance(i + 20) * 1.75;
    const from = [Math.cos(a) * far, Math.sin(a) * far * 0.8] as const;
    const turn = a + (chance(i + 60) - 0.5) * 1.1;
    const bend = [Math.cos(turn) * far * 0.55, Math.sin(turn) * far * 0.5] as const;
    const path = new Path2D();
    path.moveTo(from[0], from[1]);
    path.quadraticCurveTo(bend[0], bend[1], Math.cos(a) * 0.3, Math.sin(a) * 0.3);
    for (let k = 0; k < 6; k++) {
      const b = a + chance(i * 9 + k) * TURN;
      const long = 0.16 + chance(i * 7 + k + 3) * 0.3;
      path.moveTo(from[0], from[1]);
      path.quadraticCurveTo(
        from[0] + Math.cos(b + 0.5) * long * 0.6, from[1] + Math.sin(b + 0.5) * long * 0.6,
        from[0] + Math.cos(b) * long, from[1] + Math.sin(b) * long,
      );
    }
    return { path, from, bend, start: a };
  });
}

const thought: Scene = {
  door: { x: 0, y: 0, radius: 0.33 },
  draw({ ctx, time, colour }, reach) {
    fill(ctx, reach, '#0d0a1f');
    glow(ctx, 0, 0, 1.5, '116 88 200', 0.55);
    branches ??= buildBranches();
    ctx.lineCap = 'round';
    branches.forEach(({ path, from }, i) => {
      ctx.strokeStyle = i % 3 === 0 ? '#5b8fc0' : '#7a68b8';
      ctx.lineWidth = 0.022;
      ctx.stroke(path);
      ctx.fillStyle = i % 3 === 0 ? colour('sphere') : colour('north-south');
      disc(ctx, from[0], from[1], 0.055 + chance(i + 5) * 0.03);
    });
    branches.forEach(({ from, bend, start }, i) => {
      const t = (time * 0.55 + chance(i + 90)) % 1;
      const [q, end] = [1 - t, [Math.cos(start) * 0.3, Math.sin(start) * 0.3] as const];
      const x = q * q * from[0] + 2 * q * t * bend[0] + t * t * end[0];
      const y = q * q * from[1] + 2 * q * t * bend[1] + t * t * end[1];
      glow(ctx, x, y, 0.13, '255 226 168', 1);
    });
    glow(ctx, 0, 0, 0.6, '255 194 77', 0.55 + 0.12 * Math.sin(time * 3.4));
    ctx.fillStyle = colour('paper');
    ctx.strokeStyle = colour('touch');
    ctx.lineWidth = 0.018;
    ctx.beginPath();
    ctx.arc(0, 0, 0.33, 0, TURN);
    ctx.fill();
    ctx.stroke();
  },
};

export const SCENES: readonly Scene[] = [pixels, lamp, drop, eye, retina, thought];
