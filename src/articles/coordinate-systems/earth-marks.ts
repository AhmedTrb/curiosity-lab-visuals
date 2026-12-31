import { flatness, isRound, partShown, placeOnCanvas } from './earth-shape';
import type { EarthView, Place, Placed, Ring } from './types';

/** Lines, shapes and words on top of the Earth. Colours are CSS colours, such as `this.colour('touch')`. */

export interface Spot {
  readonly x: number;
  readonly y: number;
}

const DEGREES_APART = 2;

function between(from: number, to: number): readonly number[] {
  const count = Math.max(1, Math.ceil(Math.abs(to - from) / DEGREES_APART));
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

/** A line from south to north. */
export function meridian(lng: number, south = -90, north = 90): readonly Place[] {
  return between(south, north).map((lat) => ({ lat, lng }));
}

/** A circle round the Earth, or a part of one. */
export function parallel(lat: number, west = -180, east = 180): readonly Place[] {
  return between(west, east).map((lng) => ({ lat, lng }));
}

/** Cuts a line where it leaves a map that is centred on `middleLng`, and goes on at the other side. */
export function cutAtEdge(places: readonly Place[], middleLng: number): readonly (readonly Place[])[] {
  // Half turns belong to the side where the line already is, so a line that ends on the edge isn't cut.
  const turnsOf = (lng: number, near: number) => {
    const from = lng - middleLng;
    return Math.abs(from - near * 360) <= 180 + 1e-9 ? near : Math.round(from / 360);
  };
  const pieces: Place[][] = [];
  let turns = 0;
  places.forEach((place, i) => {
    const before = places[i - 1];
    const now = turnsOf(place.lng, turns);
    if (!before) pieces.push([]);
    else if (now !== turns) {
      const edge = middleLng + (now > turns ? 180 : -180);
      const share = (edge + turns * 360 - before.lng) / (place.lng - before.lng);
      const lat = before.lat + (place.lat - before.lat) * share;
      pieces.at(-1)!.push({ lat, lng: edge });
      pieces.push([{ lat, lng: 2 * middleLng - edge }]);
    }
    turns = now;
    pieces.at(-1)!.push({ lat: place.lat, lng: place.lng - turns * 360 });
  });
  return pieces.filter((piece) => piece.length > 1);
}

/** The pieces of a line that lie in the part of the Earth that a view shows. */
export function cutToPart(places: readonly Place[], view: EarthView): readonly (readonly Place[])[] {
  const { south, north, west, east } = partShown(view);
  const pieces: Place[][] = [];
  for (const piece of cutAtEdge(places, view.middleLng)) {
    let wasInside = false;
    for (const place of piece) {
      const isInside = place.lat >= south && place.lat <= north && place.lng >= west && place.lng <= east;
      if (isInside && !wasInside) pieces.push([]);
      if (isInside) pieces.at(-1)!.push(place);
      wasInside = isInside;
    }
  }
  return pieces.filter((piece) => piece.length > 1);
}

export interface PathLook {
  readonly colour: string;
  readonly width?: number;
  readonly dash?: readonly number[];
  /** How strongly the part on the far side shows, 0 to 1. Hidden when left out. */
  readonly farAlpha?: number;
}

/** A line on the Earth. The part on the far side is hidden, unless `farAlpha` says otherwise. */
export function drawPath(ctx: CanvasRenderingContext2D, view: EarthView, places: readonly Place[], look: PathLook) {
  const { colour, width = 2, dash = [], farAlpha = 0 } = look;
  const pieces = cutAtEdge(places, view.middleLng).map((piece) => piece.map((place) => placeOnCanvas(place, view)));
  const trace = (isNear: boolean) => {
    ctx.beginPath();
    for (const spots of pieces) {
      let isDrawing = false;
      for (const { x, y, isNear: isSpotNear } of spots) {
        if (isSpotNear !== isNear) isDrawing = false;
        else if (isDrawing) ctx.lineTo(x, y);
        else {
          ctx.moveTo(x, y);
          isDrawing = true;
        }
      }
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash([...dash]);
  trace(true);
  if (farAlpha > 0) {
    ctx.globalAlpha *= farAlpha;
    trace(false);
  }
  ctx.restore();
}

export interface ShapeLook {
  readonly fill?: string;
  /** 0 to 1. */
  readonly fillAlpha?: number;
  readonly line?: PathLook;
}

/** Fills outlines on the Earth, and draws round them. On a round Earth, only the part that can be seen is filled. */
export function drawShape(ctx: CanvasRenderingContext2D, view: EarthView, rings: readonly Ring[], { fill, fillAlpha = 1, line }: ShapeLook) {
  ctx.save();
  if (fill) {
    ctx.beginPath();
    for (const ring of rings) traceFill(ctx, view, ring);
    ctx.globalAlpha *= fillAlpha;
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.restore();
  if (line) rings.forEach((ring) => drawPath(ctx, view, ring, line));
}

function traceFill(ctx: CanvasRenderingContext2D, view: EarthView, ring: Ring) {
  // The whole ring moves by whole turns, to the side of the map where most of it is.
  const average = ring.reduce((sum, { lng }) => sum + lng, 0) / ring.length;
  const turns = Math.round((average - view.middleLng) / 360) * 360;
  const spots = ring.map(({ lat, lng }) => placeOnCanvas({ lat, lng: lng - turns }, view));
  if (!spots.some(({ isNear }) => isNear)) return;
  // Places behind the globe are pushed out to its edge, so that the filling ends there.
  const seen = isRound(view.flattening) ? spots.map((spot) => (spot.isNear ? spot : onEdge(spot, view))) : spots.filter(({ isNear }) => isNear);
  seen.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function onEdge({ x, y }: Placed, { centre, radius }: EarthView): Spot {
  const [dx, dy] = [x - centre.x, y - centre.y];
  const far = radius / (Math.hypot(dx, dy) || 1);
  return { x: centre.x + dx * far, y: centre.y + dy * far };
}

/** The thin edge around a round Earth. It fades as the Earth gets flat. */
export function drawRim(ctx: CanvasRenderingContext2D, { flattening, centre, radius, lats, lngs }: EarthView, colour: string) {
  const started = flattening.kind === 'roll' ? flattening.barrel : flatness(flattening);
  const alpha = 1 - started * 8;
  if (alpha <= 0 || lats || lngs) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

/** A line on the canvas itself. */
export function line(ctx: CanvasRenderingContext2D, spots: readonly Spot[], { colour, width = 2, dash = [] }: PathLook) {
  if (spots.length < 2) return;
  ctx.save();
  ctx.beginPath();
  spots.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash([...dash]);
  ctx.stroke();
  ctx.restore();
}

export function arrow(ctx: CanvasRenderingContext2D, from: Spot, to: Spot, { colour, width = 3 }: PathLook) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const head = Math.min(width * 4, Math.hypot(to.x - from.x, to.y - from.y));
  const back = (turn: number, length: number): Spot => ({ x: to.x - length * Math.cos(angle + turn), y: to.y - length * Math.sin(angle + turn) });
  line(ctx, [from, back(0, head * 0.7)], { colour, width });
  ctx.beginPath();
  [to, back(0.45, head), back(-0.45, head)].forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
}

/** A dot with a ring in the colour of the background, so that it stands out on any ground. */
export function dot(ctx: CanvasRenderingContext2D, { x, y }: Spot, radius: number, colour: string, ring: string) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.strokeStyle = ring;
  ctx.lineWidth = 2;
  ctx.stroke();
}

export interface LabelLook {
  readonly colour: string;
  /** Painted behind the letters, so that lines don't cut through them. */
  readonly halo: string;
  readonly align?: 'left' | 'center' | 'right';
  readonly size?: number;
  readonly bold?: boolean;
}

const LABEL_MARGIN = 4;

/** Words on the canvas. A label that would stick out at the side is moved inwards. */
export function label(ctx: CanvasRenderingContext2D, text: string, spot: Spot, look: LabelLook) {
  const { colour, halo, align = 'center', size = 15, bold = false } = look;
  ctx.save();
  ctx.font = `${bold ? 600 : 400} ${size}px ${getComputedStyle(ctx.canvas).fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const width = ctx.measureText(text).width;
  const left = spot.x - width * { left: 0, center: 0.5, right: 1 }[align];
  const room = ctx.canvas.width / ctx.getTransform().a - width - LABEL_MARGIN;
  const x = Math.max(LABEL_MARGIN, Math.min(room, left));
  ctx.strokeStyle = halo;
  ctx.lineWidth = 5;
  ctx.strokeText(text, x, spot.y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, spot.y);
  ctx.restore();
}
