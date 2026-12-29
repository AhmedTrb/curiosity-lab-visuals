import { CanvasFigure, type Frame } from '../../lib/canvas-figure';
import { layerFor, shareOnScreen, strokeEdges } from './edge-marks';
import { edgesAbove } from './edges';
import { addVote, cellOf, emptyBoard, findLines, fromMiddle, lineAt } from './hough';
import { BoardPicture } from './line-votes-board';
import { curveOf, dotTowards, nearestDot, SAME_POINT, startingDots, whereCurvesMeet, type Agreement } from './line-votes-dots';
import { BoardPen, disc, FAN_STEP, lineFrom, PhotoPen, ring, stroke } from './line-votes-draw';
import { asCanvas, fitInside, type Box } from './pictures';
import { subscribe } from './scan-store';
import type { Finding, Line, Pixels, Scan, Spot, VoteBoard } from './types';

const MOST_DOTS = 6;
const PEAKS = 8;
/** How long each part of the opening takes, in seconds: the first dot's sweep, the other dots, and the turn to where they meet. */
const FIRST_SWEEP = 2.4;
const NEXT_SWEEP = 0.8;
const TURN = 1.1;
/** A dot the reader adds draws its curve this fast. */
const ADDED_SWEEP = 0.7;
const POUR_SECONDS = 2.4;
const SETTLE_SECONDS = 0.6;
/** The size of the strongest peak's dot, in CSS pixels. */
const BIGGEST_PEAK = 7;
/** In CSS pixels: how near counts as touching a dot, how far a finger looks for an edge, and when a tap becomes a drag. */
const HOLD_WITHIN = 22;
const LOOK_WITHIN = 48;
const DRAG_AFTER = 7;
/** The board's handle sticks to where the curves meet, this many columns to either side. */
const STICKY = 3;
const KEY_STEP = 9;

interface Dot {
  readonly spot: Spot;
  readonly curve: Float32Array;
  /** Seconds until its curve starts, below 0 once it has. */
  readonly wait: number;
  readonly sweep: number;
}

interface Pour {
  /** Seconds since it began. */
  readonly time: number;
  /** How many dots have voted. */
  readonly voted: number;
  readonly board: VoteBoard;
}

interface Drag {
  readonly x: number;
  readonly y: number;
  readonly isMoving: boolean;
}

/** One dot votes for all the lines through it, then every dot does. The markup is in LineVotes.astro. */
export class LineVotes extends CanvasFigure {
  #photo?: Pixels;
  #finding?: Finding;
  #on: Uint8Array = new Uint8Array();
  /** Places of the edge dots in reading order, for the pour. */
  #order: readonly Spot[] = [];
  #peaks: readonly Line[] = [];
  #most = 1;

  #dots: readonly Dot[] = [];
  /** True until the reader moves or adds a dot. */
  #isExample = true;
  #held = 0;
  /** The held line's angle, as a column of the board. */
  #column = 0;
  #meet?: Agreement;
  #hover?: Dot;
  /** Seconds since the opening began. Undefined before, and Infinity after. */
  #opening?: number;

  #pour?: Pour;
  /** Once every dot has voted: the line held on the board. */
  #picked?: Line;

  #picture?: BoardPicture;
  #edges?: { readonly blue: HTMLCanvasElement; readonly violet: HTMLCanvasElement; readonly width: number };

  protected setup() {
    const { signal } = this;
    signal.addEventListener('abort', subscribe((scan) => this.#show(scan)));
    this.#listenToPhoto();
    this.#listenToBoard();
    this.#allButton.addEventListener('click', () => (this.#pour ? this.#backToFew() : this.#startPour()), { signal });
    this.#clearButton.addEventListener('click', () => this.#clear(), { signal });
  }

  get #photoArea(): HTMLElement {
    return this.find('[data-part="photo"]');
  }
  get #boardArea(): HTMLElement {
    return this.find('[data-part="board"]');
  }
  get #allButton(): HTMLButtonElement {
    return this.find('[data-part="all"]');
  }
  get #clearButton(): HTMLButtonElement {
    return this.find('[data-part="clear"]');
  }

  #show({ photo, finding }: Scan) {
    if (!photo || !finding || finding === this.#finding) return;
    const isFirst = this.#finding === undefined;
    this.#photo = photo;
    this.#finding = finding;
    const { width } = finding.edges;
    this.#on = edgesAbove(finding.edges, finding.cutoff);
    this.#order = Array.from(this.#on.keys())
      .filter((i) => this.#on[i])
      .map((i) => ({ x: (i % width) + 0.5, y: Math.floor(i / width) + 0.5 }));
    this.#most = finding.board.votes.reduce((most, votes) => Math.max(most, votes), 1);
    this.#peaks = [];
    this.#edges = undefined;
    this.#pour = this.#picked = this.#hover = undefined;
    this.#allButton.disabled = this.#clearButton.disabled = this.#order.length === 0;
    if (!isFirst || this.prefersStill) this.#opening = Infinity;
    this.#placeStart();
    this.#update();
  }

  /** Puts the starting dots in place, one after the other unless the opening is over. */
  #placeStart() {
    if (!this.#finding) return;
    const isOver = this.#opening === Infinity;
    this.#isExample = true;
    this.#dots = startingDots(this.#finding, this.#on).map((spot, i) =>
      this.#newDot(spot, isOver ? 0 : i === 0 ? FIRST_SWEEP : NEXT_SWEEP, isOver || i === 0 ? 0 : FIRST_SWEEP + (i - 1) * NEXT_SWEEP),
    );
    this.#held = isOver ? Math.min(1, Math.max(0, this.#dots.length - 1)) : 0;
    this.#findMeeting();
    this.#column = isOver ? (this.#meet?.column ?? 0) : 0;
  }

  #newDot(spot: Spot, sweep: number, wait = 0): Dot {
    const { board, edges } = this.#finding!;
    return { spot, curve: curveOf(board, spot, edges), sweep: this.prefersStill ? 0 : sweep, wait };
  }

  #findMeeting() {
    this.#meet = this.#dots.length >= 3 ? whereCurvesMeet(this.#dots.map(({ curve }) => curve)) : undefined;
    if (this.#meet && this.#meet.count < 3) this.#meet = undefined;
  }

  // What the reader does

  /** Any touch ends the opening, and shows what it was going to. */
  #endOpening() {
    if (this.#opening === Infinity) return;
    this.#opening = Infinity;
    this.#dots = this.#dots.map((dot) => ({ ...dot, sweep: 0, wait: 0 }));
    this.#column = this.#meet?.column ?? this.#column;
  }

  #clear() {
    this.#endOpening();
    this.#pour = this.#picked = this.#hover = undefined;
    this.#dots = [];
    this.#held = 0;
    this.#findMeeting();
    this.#update();
  }

  #backToFew() {
    this.#pour = this.#picked = undefined;
    if (this.#dots.length === 0) this.#placeStart();
    this.#update();
  }

  #startPour() {
    const finding = this.#finding;
    if (!finding) return;
    this.#endOpening();
    this.#hover = undefined;
    if (this.#peaks.length === 0) this.#peaks = findLines(finding.board, PEAKS);
    if (this.prefersStill) this.#finishPour(finding);
    else this.#pour = { time: 0, voted: 0, board: emptyBoard(finding.edges.width, finding.edges.height) };
    this.#picked = this.#peaks[0];
    this.#update();
  }

  #finishPour({ board }: Finding) {
    this.#pour = { time: this.prefersStill ? Infinity : POUR_SECONDS, voted: this.#order.length, board };
    this.#picture = undefined;
  }

  /** The reader's first tap starts a set of their own, because it is rarely on the example's line. */
  #tapDot(spot: Spot) {
    if (this.#isExample) this.#dots = [];
    this.#addDot(spot);
  }

  #addDot(spot: Spot) {
    this.#endOpening();
    this.#isExample = false;
    const kept = this.#dots.length < MOST_DOTS ? this.#dots : this.#dots.slice(1);
    this.#dots = [...kept, this.#newDot(spot, ADDED_SWEEP)];
    this.#held = this.#dots.length - 1;
    this.#findMeeting();
    this.#update();
  }

  #moveDot(spot: Spot) {
    this.#isExample = false;
    this.#dots = this.#dots.map((dot, i) => (i === this.#held ? this.#newDot(spot, 0) : dot));
    this.#findMeeting();
    this.#update();
  }

  /** A place in the photo's area as a spot of the small copy, and how many CSS pixels one of its pixels takes. */
  #toSpot(event: PointerEvent): { spot: Spot; scale: number } | undefined {
    if (!this.#photo || !this.#finding) return undefined;
    const area = this.#photoArea.getBoundingClientRect();
    const box = fitInside(this.#photo, { x: 0, y: 0, width: area.width, height: area.height });
    const scale = box.width / this.#finding.small.width;
    return { spot: { x: (event.clientX - area.left - box.x) / scale, y: (event.clientY - area.top - box.y) / scale }, scale };
  }

  #listenToPhoto() {
    const { signal } = this;
    const area = this.#photoArea;
    let drag: Drag | undefined;
    const edgeNear = (event: PointerEvent): Spot | undefined => {
      const at = this.#toSpot(event);
      return at && nearestDot(this.#on, this.#finding!.edges.width, at.spot, LOOK_WITHIN / at.scale);
    };
    const holdNear = (event: PointerEvent): boolean => {
      const at = this.#toSpot(event);
      if (!at) return false;
      const away = this.#dots.map(({ spot }) => Math.hypot(spot.x - at.spot.x, spot.y - at.spot.y) * at.scale);
      const nearest = away.indexOf(Math.min(...away));
      if (nearest < 0 || away[nearest]! > HOLD_WITHIN) return false;
      this.#endOpening();
      this.#held = nearest;
      this.#update();
      return true;
    };
    area.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      drag = { x: event.clientX, y: event.clientY, isMoving: false };
      area.setPointerCapture(event.pointerId);
    }, { signal });
    area.addEventListener('pointermove', (event) => {
      if (this.#pour) return;
      if (!drag) {
        const spot = event.pointerType === 'mouse' && this.#opening === Infinity ? edgeNear(event) : undefined;
        this.#hover = spot && this.#newDot(spot, 0);
        return;
      }
      const start = drag;
      if (!start.isMoving) {
        const [across, down] = [Math.abs(event.clientX - start.x), Math.abs(event.clientY - start.y)];
        // A finger that moves up or down is scrolling the page.
        if (Math.hypot(across, down) < DRAG_AFTER || (event.pointerType === 'touch' && down > across)) return;
        this.#hover = undefined;
        drag = { ...start, isMoving: true };
        const spot = edgeNear(event);
        if (!holdNear(event) && spot) this.#tapDot(spot);
      }
      const spot = edgeNear(event);
      if (spot && this.#dots.length > 0) this.#moveDot(spot);
    }, { signal });
    area.addEventListener('pointerup', (event) => {
      if (drag && !drag.isMoving) {
        const spot = edgeNear(event);
        if (this.#pour) this.#pickNear(event);
        else if (!holdNear(event) && spot) this.#tapDot(spot);
      }
      drag = undefined;
    }, { signal });
    area.addEventListener('pointercancel', () => (drag = undefined), { signal });
    area.addEventListener('pointerleave', () => (this.#hover = undefined), { signal });
    area.addEventListener('keydown', (event) => this.#onPhotoKey(event), { signal });
  }

  #onPhotoKey(event: KeyboardEvent) {
    const ways: Record<string, Spot> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const way = ways[event.key];
    const isAdding = event.key === 'Enter' || event.key === ' ';
    const isRemoving = event.key === 'Delete' || event.key === 'Backspace';
    if (!this.#finding || (!way && !isAdding && !isRemoving)) return;
    event.preventDefault();
    if (this.#pour) {
      if (way) this.#stepPeak(way.x + way.y);
      return;
    }
    this.#endOpening();
    const { width, height } = this.#finding.edges;
    const held = this.#dots[this.#held];
    if (!held) {
      const spot = startingDots(this.#finding, this.#on)[0] ?? nearestDot(this.#on, width, { x: width / 2, y: height / 2 }, Infinity);
      if (spot && !isRemoving) this.#addDot(spot);
      return;
    }
    if (isRemoving) {
      this.#dots = this.#dots.filter((_, i) => i !== this.#held);
      this.#held = Math.max(0, this.#dots.length - 1);
      this.#findMeeting();
      return this.#update();
    }
    const spot = dotTowards(this.#on, width, held.spot, way ?? { x: 1, y: 0 }, isAdding ? KEY_STEP * 4 : KEY_STEP)
      ?? (isAdding ? dotTowards(this.#on, width, held.spot, { x: -1, y: 0 }, KEY_STEP * 4) : undefined);
    if (spot && isAdding) this.#addDot(spot);
    else if (spot) this.#moveDot(spot);
  }

  #listenToBoard() {
    const { signal } = this;
    const area = this.#boardArea;
    let drag: Drag | undefined;
    const follow = (event: PointerEvent) => {
      const board = this.#finding?.board;
      if (!board) return;
      const { left, top, width, height } = area.getBoundingClientRect();
      const column = Math.min(board.angles - 1, Math.max(0, ((event.clientX - left) / width) * board.angles - 0.5));
      const row = Math.min(board.distances - 1, Math.max(0, ((event.clientY - top) / height) * board.distances));
      if (this.#pour) this.#pickOnBoard(column, row, 12 / width);
      else this.#turnTo(column, true);
    };
    area.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const isMouse = event.pointerType === 'mouse';
      drag = { x: event.clientX, y: event.clientY, isMoving: isMouse };
      area.setPointerCapture(event.pointerId);
      if (isMouse) follow(event);
    }, { signal });
    area.addEventListener('pointermove', (event) => {
      if (!drag) return;
      if (!drag.isMoving) {
        const [across, down] = [Math.abs(event.clientX - drag.x), Math.abs(event.clientY - drag.y)];
        // A finger that moves up or down is scrolling the page, so nothing follows it.
        if (Math.hypot(across, down) < DRAG_AFTER || down > across) return;
        drag = { ...drag, isMoving: true };
      }
      follow(event);
    }, { signal });
    area.addEventListener('pointerup', (event) => {
      if (drag) follow(event);
      drag = undefined;
    }, { signal });
    area.addEventListener('pointercancel', () => (drag = undefined), { signal });
    area.addEventListener('keydown', (event) => {
      const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10 }[event.key];
      if (!by || !this.#finding) return;
      event.preventDefault();
      if (this.#pour) this.#stepPeak(Math.sign(by));
      else this.#turnTo((Math.round(this.#column) + by + 180) % 180, false);
    }, { signal });
  }

  #turnTo(column: number, isSticky: boolean) {
    this.#endOpening();
    const meet = this.#meet && this.#dots[this.#held] && this.#runsThrough(this.#dots[this.#held]!, this.#meet) ? this.#meet : undefined;
    this.#column = isSticky && meet && Math.abs(column - meet.column) <= STICKY ? meet.column : column;
    this.#update();
  }

  /** The most voted cell near a place on the board. `near` is a share of the board's width. */
  #pickOnBoard(column: number, row: number, near: number) {
    const { board } = this.#finding!;
    const [columns, rows] = [Math.ceil(near * board.angles), Math.ceil(near * board.distances)];
    const peak = this.#peaks.find((line) => {
      const cell = cellOf(board, line);
      return Math.abs(cell.column - column) <= columns * 1.5 && Math.abs(cell.row - row) <= rows * 1.5;
    });
    if (peak) {
      this.#picked = peak;
      return this.#update();
    }
    let best = lineAt(board, Math.round(column), Math.floor(row));
    for (let c = Math.max(0, Math.floor(column - columns)); c <= Math.min(board.angles - 1, column + columns); c++) {
      for (let r = Math.max(0, Math.floor(row - rows)); r <= Math.min(board.distances - 1, row + rows); r++) {
        if (board.votes[r * board.angles + c]! > best.votes) best = lineAt(board, c, r);
      }
    }
    this.#picked = best;
    this.#update();
  }

  /** Holds the bright line nearest to a tap on the photo. */
  #pickNear(event: PointerEvent) {
    const at = this.#toSpot(event);
    if (!at) return;
    const { x, y } = fromMiddle(at.spot, this.#finding!.small.width, this.#finding!.small.height);
    const away = this.#peaks.map(({ angle, distance }) => Math.abs(x * Math.cos(angle) + y * Math.sin(angle) - distance));
    const nearest = this.#peaks[away.indexOf(Math.min(...away))];
    if (nearest) this.#picked = nearest;
    this.#update();
  }

  #stepPeak(by: number) {
    const count = this.#peaks.length;
    if (count === 0) return;
    const now = this.#peaks.findIndex((peak) => peak === this.#picked);
    this.#picked = this.#peaks[(Math.max(0, now) + by + count) % count];
    this.#update();
  }

  // Words

  #runsThrough({ curve }: Dot, { column, row }: { column: number; row: number }): boolean {
    return Math.abs(this.#rowAt(curve, column) - row) <= SAME_POINT;
  }

  #rowAt(curve: Float32Array, column: number): number {
    const from = Math.min(curve.length - 1, Math.floor(column));
    const next = curve[Math.min(curve.length - 1, from + 1)]!;
    return curve[from]! + (next - curve[from]!) * (column - from);
  }

  /** How many of the reader's dots the held line runs through. */
  #sharing(): number {
    const held = this.#dots[this.#held];
    if (!held) return 0;
    const row = this.#rowAt(held.curve, this.#column);
    return this.#dots.filter((dot) => this.#runsThrough(dot, { column: this.#column, row })).length;
  }

  /** Brings the words and buttons up to date. Doesn't wait for the drawing, which pauses off screen. */
  #update() {
    this.#allButton.textContent = this.#pour ? 'Back to a few dots' : 'Let every dot vote';
    this.setText('note', this.#note());
    const board = this.#boardArea;
    const column = this.#pour && this.#picked ? cellOf(this.#finding!.board, this.#picked).column : this.#column;
    board.setAttribute('aria-valuenow', String(Math.round(column)));
    const votes = this.#pour ? `${this.#picked?.votes ?? 0} votes` : `through ${this.#sharing()} of ${this.#dots.length} dots`;
    board.setAttribute('aria-valuetext', `Leaning ${Math.round(column)} degrees from upright, ${votes}`);
  }

  #note(): string {
    if (this.#order.length === 0) return 'No edges were found in this photo.';
    if (this.#pour) return this.#pourNote();
    const count = this.#dots.length;
    const isOpening = this.#opening !== Infinity;
    if (count === 0) return 'Tap three or four dots along one straight edge.';
    if (isOpening) {
      return this.#held === 0
        ? 'Turn a line around one dot. Each line lands on the board as one point.'
        : 'More dots from the same edge draw their own curves.';
    }
    const sharing = this.#sharing();
    if (count === 1) return 'One dot, and the lines through it. Each line is one point on its curve. Tap another dot.';
    if (this.#meet && !this.#runsThrough(this.#dots[this.#held]!, this.#meet)) {
      return "This dot isn't on the line the others share, so its curve misses the point where theirs cross.";
    }
    if (sharing < 3) {
      return count === 2
        ? 'Two dots, two curves. Add a third dot from the same edge.'
        : `This line runs through ${sharing} of your ${count} dots. Move the point to where the curves cross.`;
    }
    const dots = sharing === count ? `all ${count} dots` : `${sharing} of your ${count} dots`;
    return `One line runs through ${dots}, so ${sharing} curves cross at one point.`;
  }

  #pourNote(): string {
    if (this.#pour!.time < POUR_SECONDS) return `${this.#order.length.toLocaleString('en')} edge dots are voting. Where many agree, a peak grows.`;
    const picked = this.#picked;
    if (!picked) return 'The dots share no straight line.';
    const votes = `${Math.round(picked.votes).toLocaleString('en')} dots`;
    if (picked === this.#peaks[0]) return `${votes} agree on this line, more than on any other. The winner isn't always the page. Tap another peak.`;
    return this.#peaks.includes(picked) ? `${votes} agree on this line.` : `${votes} voted for this line. It's no peak.`;
  }

  // Drawing

  protected draw({ ctx, width, height, dt }: Frame) {
    const [photo, finding] = [this.#photo, this.#finding];
    if (!photo || !finding) {
      ctx.fillStyle = this.colour('sea');
      [fitInside({ width: 3, height: 4 }, this.#boxOf(this.#photoArea)), this.#boxOf(this.#boardArea)].forEach((box) =>
        ctx.fillRect(box.x, box.y, box.width, box.height),
      );
      return;
    }
    this.#passTime(dt, finding);

    const photoPen = new PhotoPen(ctx, fitInside(photo, this.#boxOf(this.#photoArea)), finding.small);
    const boardPen = new BoardPen(ctx, this.#boxOf(this.#boardArea), finding.board);
    this.#drawPhoto(photoPen, photo, finding, width, height);
    ctx.fillStyle = this.colour('sea');
    ctx.fillRect(boardPen.box.x, boardPen.box.y, boardPen.box.width, boardPen.box.height);
    if (this.#pour) this.#drawAllVotes(photoPen, boardPen, this.#pour);
    else this.#drawFewVotes(photoPen, boardPen);
  }

  #boxOf(area: HTMLElement): Box {
    const [outer, inner] = [this.canvas.getBoundingClientRect(), area.getBoundingClientRect()];
    return { x: inner.left - outer.left, y: inner.top - outer.top, width: inner.width, height: inner.height };
  }

  #passTime(dt: number, finding: Finding) {
    if (this.#opening !== Infinity && (this.#opening !== undefined || shareOnScreen(this.canvas) >= 0.6)) this.#open(dt);
    if (this.#dots.some(({ sweep }) => sweep > 0) && this.#opening === Infinity) {
      this.#dots = this.#dots.map((dot) => ({ ...dot, wait: dot.wait - dt, sweep: dot.wait - dt <= -dot.sweep ? 0 : dot.sweep }));
    }
    if (!this.#pour) return;
    if (this.#pour.time < POUR_SECONDS) this.#pourMore(this.#pour, dt, finding);
    else this.#pour = { ...this.#pour, time: this.#pour.time + dt };
  }

  /** The opening: one dot turns a line all the way round, others follow, and the line turns to where they agree. */
  #open(dt: number) {
    const time = (this.#opening ?? 0) + dt;
    this.#opening = time;
    const all = FIRST_SWEEP + (this.#dots.length - 1) * NEXT_SWEEP;
    this.#dots = this.#dots.map((dot) => ({ ...dot, wait: dot.wait - dt }));
    if (time < all) {
      const now = time < FIRST_SWEEP ? 0 : Math.min(this.#dots.length - 1, 1 + Math.floor((time - FIRST_SWEEP) / NEXT_SWEEP));
      if (now !== this.#held) {
        this.#held = Math.max(0, now);
        this.setText('note', this.#note());
      }
      const dot = this.#dots[this.#held];
      if (dot) this.#column = this.#reached(dot) * 179;
      return;
    }
    const t = Math.min(1, (time - all) / TURN);
    const eased = t * t * (3 - 2 * t);
    this.#column = 179 + ((this.#meet?.column ?? 90) - 179) * eased;
    if (t < 1) return;
    this.#endOpening();
    this.#update();
  }

  /** How much of its curve a dot has drawn, 0 to 1. */
  #reached({ wait, sweep }: Dot): number {
    if (sweep === 0) return 1;
    const t = Math.min(1, Math.max(0, -wait / sweep));
    return t * t * (3 - 2 * t);
  }

  /** Lets the next dots vote for real, down the photo from the top. */
  #pourMore({ time, voted, board }: Pour, dt: number, finding: Finding) {
    const next = Math.min(1, (time + dt) / POUR_SECONDS);
    if (next === 1) {
      this.#finishPour(finding);
      return this.#update();
    }
    const until = Math.floor(next * this.#order.length);
    const { width, height } = finding.edges;
    for (let i = voted; i < until; i++) addVote(board, fromMiddle(this.#order[i]!, width, height));
    this.#pour = { time: time + dt, voted: until, board };
    this.#picturePainted(board);
  }

  #picturePainted(board: VoteBoard): BoardPicture {
    this.#picture ??= new BoardPicture(this.colour('sea'), this.colour('north-south'), '#ffffff');
    this.#picture.paint(board, this.#most, this.#boardArea.clientHeight);
    return this.#picture;
  }

  #drawPhoto({ ctx, box, scale }: PhotoPen, photo: Pixels, finding: Finding, width: number, height: number) {
    if (!this.#edges || Math.abs(this.#edges.width - box.width) > 0.5) this.#edges = this.#paintEdges(box, scale, finding);
    ctx.globalAlpha = 0.34;
    ctx.drawImage(asCanvas(photo), box.x, box.y, box.width, box.height);
    const pour = this.#pour;
    // Blue dots still have to vote and violet ones have.
    const front = !pour ? 0 : pour.time >= POUR_SECONDS ? finding.small.height : (this.#order[pour.voted]?.y ?? 0);
    const paint = (canvas: HTMLCanvasElement, from: number, to: number, alpha: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, box.y + from * scale, width, (to - from) * scale);
      ctx.clip();
      ctx.globalAlpha = alpha;
      ctx.drawImage(canvas, box.x, box.y, box.width, box.height);
      ctx.restore();
    };
    if (front < finding.small.height) paint(this.#edges.blue, front, height, 0.75);
    if (front > 0) paint(this.#edges.violet, 0, front, pour!.time >= POUR_SECONDS ? 0.4 : 0.9);
    ctx.globalAlpha = 1;
    if (pour && front > 0 && front < finding.small.height) {
      const y = box.y + front * scale;
      stroke(ctx, [{ x: box.x, y }, { x: box.x + box.width, y }], this.colour('north-south'), 2);
    }
  }

  #paintEdges(box: Box, scale: number, { edges }: Finding) {
    const paint = (colour: string): HTMLCanvasElement => {
      const layer = layerFor(box.width, box.height);
      layer.strokeStyle = this.colour(colour);
      layer.lineWidth = Math.max(0.8, scale * 0.9);
      strokeEdges(layer, this.#on, edges, scale);
      return layer.canvas;
    };
    return { blue: paint('sphere'), violet: paint('north-south'), width: box.width };
  }

  #drawFewVotes(photo: PhotoPen, board: BoardPen) {
    const { ctx } = photo;
    const [vote, touch, paper, ink] = [this.colour('north-south'), this.colour('touch'), this.colour('paper'), this.colour('ink')];
    const { x, y } = board.at(-0.5, board.board.reach);
    stroke(ctx, [{ x, y }, { x: x + board.box.width, y }], this.colour('sea-deep'), 1);
    const held = this.#dots[this.#held];
    if (this.#opening === undefined) return;

    this.#dots.forEach((dot, i) => {
      if (i === this.#held || dot.wait > 0) return;
      board.curve(dot.curve, this.#reached(dot) * 179, vote, 2, 0.75, false);
    });
    if (this.#hover) {
      board.curve(this.#hover.curve, 179, vote, 1.5, 0.5, false);
      disc(ctx, photo.at(this.#hover.spot), 4, touch);
    }
    if (held) {
      const reached = this.#reached(held) * 179;
      board.curve(held.curve, reached, vote, 3, 1, true);
      for (let column = 0; column <= reached; column += FAN_STEP) {
        photo.line(lineFrom(board.board, column, held.curve[column]!), vote, 1, 0.55);
      }
      this.#drawHeldLine(photo, board, this.#column, this.#rowAt(held.curve, this.#column));
    }
    if (this.#meet && this.#opening === Infinity && this.#dots.every((dot) => this.#reached(dot) === 1)) {
      ring(ctx, board.at(this.#meet.column, this.#meet.row), 17, ink, 2);
    }
    this.#dots.forEach((dot, i) => {
      if (dot.wait > 0 && this.#opening !== Infinity) return;
      const isHeld = i === this.#held;
      disc(ctx, photo.at(dot.spot), isHeld ? 8 : 5.5, isHeld ? touch : paper, isHeld ? paper : touch, isHeld ? 2 : 2.5);
    });
  }

  /** One line as the reader's amber line on the photo and as the amber point on the board. */
  #drawHeldLine(photo: PhotoPen, board: BoardPen, column: number, row: number) {
    const { ctx } = photo;
    const [touch, paper, ink] = [this.colour('touch'), this.colour('paper'), this.colour('ink')];
    const line = lineFrom(board.board, column, row);
    const { width, height } = photo.small;
    const middle = photo.at({ x: width / 2, y: height / 2 });
    const foot = photo.at({ x: width / 2 + line.distance * Math.cos(line.angle), y: height / 2 + line.distance * Math.sin(line.angle) });
    const point = board.at(column, row);
    // The same distance twice: from the photo's middle to the line, and from the board's middle row to the point.
    ctx.setLineDash([2, 5]);
    stroke(ctx, [middle, foot], ink, 1.5, 0.9);
    stroke(ctx, [board.at(column, board.board.reach), point], ink, 1.5, 0.9);
    ctx.setLineDash([]);
    disc(ctx, middle, 3, ink);
    photo.line(line, paper, 6, 0.6);
    photo.line(line, touch, 3);
    disc(ctx, point, 9, touch, paper, 2);
  }

  #drawAllVotes(photo: PhotoPen, board: BoardPen, pour: Pour) {
    const { ctx } = photo;
    const { box } = board;
    const isDone = pour.time >= POUR_SECONDS;
    const picture = this.#picture ?? this.#picturePainted(pour.board);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(picture.canvas, box.x, box.y, box.width, box.height);
    // Each peak's dot is as big as its votes so far.
    this.#peaks.forEach(({ angle, distance }) => {
      const { column, row } = cellOf(board.board, { angle, distance, votes: 0 });
      const votes = pour.board.votes[Math.round(row) * pour.board.angles + Math.round(column)] ?? 0;
      disc(ctx, board.at(column, row), (votes / this.#most) * BIGGEST_PEAK, '#ffffff');
    });
    if (!isDone) return;
    const settled = Math.min(1, (pour.time - POUR_SECONDS) / SETTLE_SECONDS);
    this.#peaks.forEach((peak) => {
      const { column, row } = cellOf(board.board, peak);
      photo.line(peak, this.colour('north-south'), 2.5, settled);
      ring(ctx, board.at(column, row), 10 + (1 - settled) * 14, this.colour('ink'), 1.5 * settled);
    });
    if (!this.#picked || settled < 1) return;
    const { column, row } = cellOf(board.board, this.#picked);
    this.#drawHeldLine(photo, board, column, row);
  }
}
