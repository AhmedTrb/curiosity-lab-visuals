import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { layOut, letterAt, TALL, WIDTHS, type Layout, type Placed, type Spot } from './letters';
import { drawAroundSiphon, drawMachine, shapeOf, type Pen } from './machines';
import type { Reach, Scene } from './scenes';
import { AGAIN, HELLO, LETTERS, LEVELS, type LetterName, type Words } from './words';
import { fallTowards, zoomInto, type Fall } from './zoom';

/** The lens, compared with the height of a letter. */
const LENS_SHARE = 0.25;
const LENS_MIN = 40;
const OPEN_SPEED = 2.6;
/** The machines keep running this long after the reader's last move, and then rest. */
const RUN_SECONDS = 9;
const HOLD_MS = 260;
const INTRO_SECONDS = 2.6;
/** What the drawings show when nothing may move. */
const STILL_TIME = 1.9;
/** A picture is bigger than the space for the word, because it also fills the space around it. */
const MARGIN = 20;

interface Opening {
  readonly name: LetterName;
  readonly from: Spot;
  /** From 0, shut, to 1, all open. */
  readonly share: number;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** The word HOW?, whose letters open under a lens, and a dot to fall into. The markup is in HowWord.astro. */
export class HowWord extends CanvasFigure {
  #layout: Layout | undefined;
  #size = { width: 0, height: 0, room: 0 };
  #time = STILL_TIME;
  #runUntil = 0;
  #lens: Spot | undefined;
  #lensGoal: Spot | undefined;
  #lensLight = 0;
  #intro: number | undefined;
  #current: LetterName | undefined;
  #openings: readonly Opening[] = [];
  #scenes: readonly Scene[] = [];
  #loading: Promise<void> | undefined;
  #fall: Fall = { depth: 0, speed: 0 };
  #goal = 0;
  #level = 0;
  #isHeld = false;
  /** Letting go of a held button also counts as a click, which shouldn't add a level. */
  #wasHeld = false;

  /** This drawing fills the screen, and more than two pixels per point can't be seen but costs a lot. */
  protected override get sharpness(): number {
    return Math.min(2, devicePixelRatio);
  }

  protected override get isResting(): boolean {
    return (
      this.#time >= this.#runUntil &&
      this.#intro === undefined &&
      this.#fall.depth === this.#goal &&
      this.#openings.every(({ name, share }) => share === (name === this.#current ? 1 : 0))
    );
  }

  protected setup() {
    const options = { signal: this.signal };
    this.addEventListener('pointermove', this.#onMove, options);
    this.addEventListener('pointerleave', () => (this.#lensGoal = undefined), options);
    this.addEventListener('click', this.#onClick, options);
    this.addEventListener('keydown', this.#onKey, options);
    const spots = this.querySelector('[data-part="spots"]');
    spots?.addEventListener('focusin', ({ target }) => {
      const name = target instanceof HTMLElement && target.matches(':focus-visible') ? target.dataset.letter : undefined;
      if (name) this.#open(name as LetterName);
    }, options);
    this.#listenForHolds(options);
    if (this.prefersStill) this.#open('O', false);
  }

  protected override onFirstSeen() {
    // The word covers more than the screen on a small phone, so this may come late or not at all.
    if (!this.prefersStill && !this.#current && this.#intro === undefined) this.#intro = 0;
  }

  #run() {
    this.#runUntil = this.prefersStill ? 0 : this.#time + RUN_SECONDS;
    this.wake();
  }

  #onMove = (event: PointerEvent) => {
    const box = this.canvas.getBoundingClientRect();
    const spot = { x: event.clientX - box.left, y: event.clientY - box.top };
    void this.#loadScenes();
    if (this.#goal > 0 || this.#fall.depth > 0) {
      this.#run();
      return;
    }
    const isOnWord = spot.y < this.#size.room;
    this.#lensGoal = isOnWord ? spot : undefined;
    if (!isOnWord || !this.#layout) return;
    this.#intro = undefined;
    const name = letterAt(this.#layout, spot);
    if (name && name !== this.#current) this.#open(name, true, spot);
    this.#run();
  };

  #onClick = ({ target }: Event) => {
    const button = target instanceof Element ? target.closest<HTMLElement>('[data-letter], [data-do]') : undefined;
    if (button?.dataset.letter) this.#open(button.dataset.letter as LetterName);
    if (button?.dataset.do === 'deeper' && !this.#wasHeld) this.#goDeeper();
    this.#wasHeld = false;
    if (button?.dataset.do === 'back') this.#climb();
  };

  #onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.#goal > 0) this.#climb();
    if (event.key === 'ArrowDown' && this.#goal > 0) {
      event.preventDefault();
      this.#goDeeper();
    }
  };

  /** Keeping a finger on the dot, or anywhere during the fall, keeps falling. */
  #listenForHolds(options: { signal: AbortSignal }) {
    let timer = 0;
    const release = () => {
      clearTimeout(timer);
      this.#isHeld = false;
    };
    this.addEventListener('pointerdown', ({ target, button }) => {
      const isDoor = target instanceof Element && target.closest('[data-do="deeper"]');
      this.#wasHeld = false;
      if (button !== 0 || (!isDoor && !(target === this.canvas && this.#goal > 0))) return;
      timer = window.setTimeout(() => {
        this.#isHeld = true;
        this.#wasHeld = true;
        if (this.#fall.depth === this.#goal) this.#goDeeper();
      }, HOLD_MS);
    }, options);
    for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) this.addEventListener(end, release, options);
    options.signal.addEventListener('abort', release);
  }

  #open(name: LetterName, isSaid = true, from?: Spot) {
    this.#intro = undefined;
    this.#current = name;
    if (isSaid) this.#say(LETTERS.find((letter) => letter.name === name));
    const letter = this.#layout?.letters.find((placed) => placed.name === name);
    const unit = this.#layout?.unit ?? 1;
    const start = from ?? (letter ? { x: letter.x + (WIDTHS[name] * unit) / 2, y: letter.y + (TALL * unit) / 2 } : { x: 0, y: 0 });
    const known = this.#openings.find((opening) => opening.name === name);
    this.#openings = [
      ...this.#openings.filter((opening) => opening.name !== name),
      { name, from: known && known.share > 0.1 ? known.from : start, share: this.prefersStill ? 1 : (known?.share ?? 0) },
    ].filter((opening) => !this.prefersStill || opening.name === name);
    this.#run();
  }

  #loadScenes(): Promise<void> {
    this.#loading ??= import('./scenes').then(
      ({ SCENES }) => {
        this.#scenes = SCENES;
      },
      (error: unknown) => {
        this.#loading = undefined;
        console.error('how-word: could not load what is inside the dot', error);
      },
    );
    return this.#loading;
  }

  #goDeeper() {
    void this.#loadScenes().then(() => {
      if (this.#scenes.length === 0) return;
      this.#intro = undefined;
      this.#lensGoal = undefined;
      // One press during a fall may ask for one more level, but presses don't pile up.
      this.#goal = Math.min(Math.floor(this.#fall.depth + 0.001) + 2, this.#goal + 1);
      this.#land();
    });
  }

  #climb() {
    this.#goal = 0;
    this.#land();
  }

  #land() {
    this.toggleAttribute('data-falling', this.#goal > 0);
    if (this.prefersStill) {
      this.#fall = { depth: this.#goal, speed: 0 };
      this.#finishLap();
    }
    this.#sayLevel();
    this.#run();
  }

  /** The last picture holds the word itself, so the bottom is the top again. */
  #finishLap() {
    const lap = this.#scenes.length + 1;
    if (this.#fall.depth < lap || this.#scenes.length === 0) return;
    this.#fall = { ...this.#fall, depth: this.#fall.depth - lap };
    this.#goal -= lap;
    if (this.#level !== lap) this.#say(AGAIN);
    this.#level = 0;
    this.toggleAttribute('data-falling', this.#goal > 0);
    this.#label();
  }

  #sayLevel() {
    const lap = this.#scenes.length + 1;
    const level = Math.floor(this.#fall.depth + 0.45);
    if (level === this.#level || level > lap || this.#scenes.length === 0) return;
    this.#level = level;
    if (level === lap) this.#say(AGAIN);
    else if (level > 0) this.#say(LEVELS[level - 1]);
    else if (this.#goal === 0) this.#say(LETTERS.find(({ name }) => name === this.#current) ?? HELLO);
    this.#label();
  }

  #label() {
    const isLast = this.#level === this.#scenes.length && this.#level > 0;
    const isWord = this.#level === 0 || this.#level > this.#scenes.length;
    this.setText('deeper', isWord ? 'Fall into the dot' : isLast ? 'Look closer' : 'But how?');
  }

  #say(words: Words | undefined) {
    if (!words) return;
    this.setText('question', words.question);
    this.setText('answer', words.answer);
  }

  #measure(width: number, height: number) {
    const words = this.find<HTMLElement>('[data-part="words"]');
    const room = words.offsetTop;
    if (width === this.#size.width && height === this.#size.height && room === this.#size.room) return;
    this.#size = { width, height, room };
    this.#layout = layOut(width, room, Math.max(MARGIN, width * 0.035));
    this.#placeButtons(this.#layout);
    const { letters, unit } = this.#layout;
    const o = letters.find(({ name }) => name === 'O');
    if (this.prefersStill && o) this.#openings = this.#openings.map((opening) => ({ ...opening, from: { x: o.x, y: o.y + 7 * unit } }));
  }

  #placeButtons({ letters, unit, dot }: Layout) {
    for (const { name, x, y } of letters) {
      const button = this.find<HTMLElement>(`[data-letter="${name}"]`);
      Object.assign(button.style, { left: `${x}px`, top: `${y}px`, width: `${WIDTHS[name] * unit}px`, height: `${TALL * unit}px` });
    }
    const size = Math.max(48, dot.radius * 2.3);
    Object.assign(this.find<HTMLElement>('[data-part="dot"]').style, {
      left: `${dot.x - size / 2}px`, top: `${dot.y - size / 2}px`, width: `${size}px`, height: `${size}px`,
    });
  }

  #step(dt: number) {
    const { width, room } = this.#size;
    if (this.#time < this.#runUntil || this.#intro !== undefined || this.#fall.depth !== this.#goal) this.#time += dt;
    if (this.#intro !== undefined) {
      // One slow pass over the word, to show that there is something in it.
      const last = this.#intro;
      this.#intro += dt;
      const o = this.#layout?.letters[1];
      const end = o ? o.x + this.#layout!.unit * 4.75 : width / 2;
      const y = o ? o.y + this.#layout!.unit * 7 : room / 2;
      const t = smooth(Math.min(1, this.#intro / INTRO_SECONDS));
      const spot = { x: -80 + (end + 80) * t, y: y + Math.sin(t * Math.PI) * this.#layout!.unit * 2 };
      this.#lens = spot;
      this.#lensLight = Math.min(1, this.#intro * 2);
      if (last < INTRO_SECONDS && this.#intro >= INTRO_SECONDS) this.#open('O', false, spot);
    }
    const isShown = this.#lensGoal !== undefined || this.#intro !== undefined;
    this.#lensLight = this.ease(this.#lensLight, isShown ? 1 : 0, dt, 7);
    if (this.#lensGoal) {
      const from = this.#lensLight > 0.02 && this.#lens ? this.#lens : this.#lensGoal;
      this.#lens = { x: this.ease(from.x, this.#lensGoal.x, dt, 22), y: this.ease(from.y, this.#lensGoal.y, dt, 22) };
    }
    this.#openings = this.#openings
      .map((opening) => ({
        ...opening,
        share: Math.min(1, Math.max(0, opening.share + (opening.name === this.#current ? 1 : -1) * dt * OPEN_SPEED * 0.6)),
      }))
      .filter(({ name, share }) => share > 0 || name === this.#current);

    if (this.#fall.depth !== this.#goal || this.#isHeld) {
      const { depth } = this.#fall;
      if (this.#isHeld && this.#goal > 0 && this.#goal - depth < 0.3) this.#goal += 1;
      this.#fall = fallTowards(this.#fall, this.#goal, dt);
      this.#sayLevel();
      this.#finishLap();
      if (this.#fall.depth === this.#goal) this.#run();
    }
  }

  protected draw({ ctx, width, height, dt }: Frame) {
    this.#measure(width, height);
    if (this.prefersStill) this.#lensLight = 0;
    else this.#step(dt);
    const pen: Pen = { ctx, time: this.prefersStill ? STILL_TIME : this.#time, colour: (name) => this.colour(name) };
    const { depth } = this.#fall;
    if (depth === 0) {
      this.#drawWord(pen, true);
      return;
    }
    this.#drawFall(pen, width, height, depth);
  }

  /** Two pictures at most: the one we are falling through, and the next one inside its door. */
  #drawFall(pen: Pen, width: number, height: number, depth: number) {
    const { ctx } = pen;
    const { room } = this.#size;
    const half = room / 2;
    // The doors are round, so every picture fills a circle around the whole screen.
    const cover = Math.hypot(width / 2, height - half) / half + 0.02;
    const reach: Reach = { x: cover, y: cover };
    const level = Math.floor(depth);
    const t = depth - level;
    const door = this.#doorOf(level, width, half);
    const share = door.radius / cover;
    const zoom = zoomInto(door, share, smooth(t) * 0.35 + t * 0.65);
    ctx.save();
    ctx.translate(width / 2, half);
    ctx.scale(half, half);
    ctx.save();
    ctx.translate(zoom.x, zoom.y);
    ctx.scale(zoom.scale, zoom.scale);
    if (t < 0.995) this.#drawLevel(level, pen, reach, half, width);
    if (t > 0) {
      ctx.beginPath();
      ctx.arc(door.x, door.y, door.radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = 1;
      ctx.translate(door.x, door.y);
      ctx.scale(share, share);
      // Too small to see at first, so it starts as the colour of its door.
      if (t > 0.12) this.#drawLevel((level + 1) % (this.#scenes.length + 1), pen, reach, half, width);
      ctx.restore();
      this.#veil(ctx, zoom, door, level, 1 - smooth(Math.min(1, Math.max(0, (t - 0.16) / 0.4))));
    } else ctx.restore();
    ctx.restore();
  }

  /** The door's own colour, fading to show what is behind it. */
  #veil(ctx: CanvasRenderingContext2D, zoom: { scale: number; x: number; y: number }, door: { x: number; y: number; radius: number }, level: number, strength: number) {
    if (strength <= 0) return;
    const tone = [this.colour('touch'), '#4fdc7c', '#dcffe8', '#b8ffd0', '#030506', '#eafff0', this.colour('paper')][level] ?? '#000';
    ctx.globalAlpha = strength;
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.arc(zoom.x + door.x * zoom.scale, zoom.y + door.y * zoom.scale, door.radius * zoom.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  #doorOf(level: number, width: number, half: number) {
    if (level > 0) return this.#scenes[level - 1]!.door;
    const { dot } = this.#layout!;
    return { x: (dot.x - width / 2) / half, y: (dot.y - half) / half, radius: dot.radius / half };
  }

  #drawLevel(level: number, pen: Pen, reach: Reach, half: number, width: number) {
    const { ctx } = pen;
    ctx.save();
    if (level === 0) {
      ctx.scale(1 / half, 1 / half);
      ctx.translate(-width / 2, -half);
      ctx.fillStyle = this.colour('paper');
      ctx.fillRect(width / 2 - reach.x * half, half - reach.y * half, reach.x * 2 * half, reach.y * 2 * half);
      this.#drawWord(pen, false);
    } else this.#scenes[level - 1]?.draw(pen, reach);
    ctx.restore();
  }

  #drawWord(pen: Pen, hasLens: boolean) {
    const { ctx } = pen;
    const layout = this.#layout!;
    ctx.fillStyle = this.colour('ink');
    for (const letter of layout.letters) this.#inLetter(ctx, letter, () => ctx.fill(shapeOf(letter.name).shape, 'evenodd'));
    for (const opening of this.#openings) this.#drawOpening(pen, layout, opening);
    this.#drawDot(pen, layout);
    if (hasLens && this.#lens && this.#lensLight > 0.02) this.#drawLens(pen, layout, this.#lens);
  }

  #inLetter(ctx: CanvasRenderingContext2D, { x, y }: Placed, draw: () => void) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(this.#layout!.unit, this.#layout!.unit);
    draw();
    ctx.restore();
  }

  /** The letter's machine, seen through a hole that grows from where the lens touched it. */
  #drawOpening(pen: Pen, { letters, unit }: Layout, { name, from, share }: Opening) {
    const letter = letters.find((placed) => placed.name === name);
    if (!letter || share <= 0) return;
    const furthest = Math.hypot(WIDTHS[name], TALL) * unit;
    pen.ctx.save();
    if (share < 1) {
      pen.ctx.beginPath();
      pen.ctx.arc(from.x, from.y, furthest * smooth(share), 0, Math.PI * 2);
      pen.ctx.clip();
    }
    this.#inLetter(pen.ctx, letter, () => this.#drawInside(pen, name));
    pen.ctx.restore();
  }

  #drawInside(pen: Pen, name: LetterName) {
    const { ctx } = pen;
    const { body } = shapeOf(name);
    if (name === '?') drawAroundSiphon(pen);
    ctx.save();
    ctx.clip(body);
    drawMachine(name, pen);
    ctx.restore();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this.colour('ink');
    ctx.lineWidth = 0.17;
    ctx.stroke(body);
  }

  /** Amber, because it is a thing to touch. */
  #drawDot({ ctx, time }: Pen, { dot }: Layout) {
    ctx.fillStyle = this.colour('touch');
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, dot.radius, 0, Math.PI * 2);
    ctx.fill();
    if (this.prefersStill || this.#fall.depth > 0) return;
    const wave = (time % 1.8) / 1.8;
    ctx.globalAlpha = (1 - wave) * 0.7;
    ctx.strokeStyle = this.colour('touch');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, dot.radius * (1 + wave * 0.42), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  #drawLens(pen: Pen, layout: Layout, { x, y }: Spot) {
    const { ctx } = pen;
    const radius = Math.max(LENS_MIN, TALL * layout.unit * LENS_SHARE) * (0.6 + 0.4 * this.#lensLight);
    ctx.save();
    ctx.globalAlpha = this.#lensLight;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#0a1420';
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    this.#drawGrid(ctx, layout.unit, x, y, radius);
    for (const letter of layout.letters) {
      const isNear =
        x + radius > letter.x && x - radius < letter.x + WIDTHS[letter.name] * layout.unit &&
        y + radius > letter.y && y - radius < letter.y + TALL * layout.unit;
      if (isNear) this.#inLetter(ctx, letter, () => this.#drawInside(pen, letter.name));
    }
    this.#drawDot(pen, layout);
    ctx.restore();
    // The rim and its handle. They step back once the letter is open, so the machine has the stage.
    const isOpen = this.#openings.some(({ name, share }) => name === this.#current && share === 1);
    ctx.globalAlpha = this.#lensLight * (isOpen ? 0.55 : 1);
    ctx.strokeStyle = this.colour('touch');
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x + radius * 0.74, y + radius * 0.74);
    ctx.lineTo(x + radius * 1.14, y + radius * 1.14);
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = this.colour('ink');
    ctx.globalAlpha = 0.5 * this.#lensLight;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, radius - 10, Math.PI * 1.08, Math.PI * 1.36);
    ctx.stroke();
    ctx.restore();
  }

  /** Drawing paper, for what lies between the letters. */
  #drawGrid(ctx: CanvasRenderingContext2D, unit: number, x: number, y: number, radius: number) {
    ctx.strokeStyle = this.colour('sea');
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = Math.ceil((x - radius) / unit) * unit; gx < x + radius; gx += unit) {
      ctx.moveTo(gx, y - radius);
      ctx.lineTo(gx, y + radius);
    }
    for (let gy = Math.ceil((y - radius) / unit) * unit; gy < y + radius; gy += unit) {
      ctx.moveTo(x - radius, gy);
      ctx.lineTo(x + radius, gy);
    }
    ctx.stroke();
  }
}
