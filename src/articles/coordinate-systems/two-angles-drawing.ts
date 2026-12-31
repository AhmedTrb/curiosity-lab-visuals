import { dot, drawPath, label, line, meridian, parallel, type Spot } from './earth-marks';
import { during, mix, placeOnCanvas } from './earth-shape';
import { ILULISSAT } from './facts';
import { BAND, EQUATOR_BAR_KM, latitudeText, longitudeText, signed, TOWN_BAR_KM } from './two-angles-look';
import type { EarthView, Place } from './types';
import { sizeToFit, textWidth } from './which-earth-fit';

/** CSS colours, and the size of the words. */
export interface Look {
  readonly angle: string;
  readonly touch: string;
  readonly ink: string;
  readonly soft: string;
  readonly paper: string;
  readonly size: number;
}

/** Draws something see-through, or not at all. */
export function faded(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  draw();
  ctx.restore();
}

/** The two lines that everything is counted from. `drawn` lets them grow from the spot where they meet. */
export function drawZeroLines(ctx: CanvasRenderingContext2D, view: EarthView, drawn: number, { soft }: Look) {
  if (drawn <= 0) return;
  const look = { colour: soft, width: 1.5 };
  drawPath(ctx, view, parallel(0, -180 * drawn, 0), look);
  drawPath(ctx, view, parallel(0, 0, 180 * drawn), look);
  drawPath(ctx, view, meridian(0, -90 * drawn, 90 * drawn), look);
}

export function drawZeroNames(ctx: CanvasRenderingContext2D, view: EarthView, { soft, paper, size }: Look) {
  const equator = placeOnCanvas({ lat: 0, lng: -58 }, view);
  const greenwich = placeOnCanvas({ lat: 32, lng: 0 }, view);
  const look = { colour: soft, halo: paper, size };
  label(ctx, 'Equator', { x: equator.x, y: equator.y + size * 1.6 }, look);
  label(ctx, 'Greenwich line', { x: greenwich.x + size * 0.7, y: greenwich.y }, { ...look, align: 'left' });
}

/** A slice from the middle of the Earth out to a line on its surface. */
function drawSlice(ctx: CanvasRenderingContext2D, view: EarthView, places: readonly Place[], { angle }: Look) {
  const { centre } = view;
  const spots = places.map((place) => placeOnCanvas(place, view));
  faded(ctx, 0.3, () => {
    ctx.beginPath();
    ctx.moveTo(centre.x, centre.y);
    spots.forEach(({ x, y }) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.fillStyle = angle;
    ctx.fill();
  });
  line(ctx, [centre, spots[0]!], { colour: angle, width: 1.5 });
  line(ctx, [centre, spots.at(-1)!], { colour: angle, width: 1.5 });
  drawPath(ctx, view, places, { colour: angle, width: 4, farAlpha: 0.35 });
}

/** Closer to the Equator than this, the two angles have no room for their words next to each other. */
const LOW_LATITUDE = 25;

/**
 * Both angles of a place. It may lie part of the way: first round the Equator, then up.
 * `isFree` is for places that the reader chose, which can be anywhere.
 */
export function drawAngles(ctx: CanvasRenderingContext2D, view: EarthView, { lat, lng }: Place, isFree: boolean, look: Look) {
  const { angle, paper, size } = look;
  const words = { colour: angle, halo: paper, size: size * 1.1, bold: true };
  if (lng !== 0) drawSlice(ctx, view, parallel(0, 0, lng), look);
  if (lat !== 0) drawSlice(ctx, view, meridian(lng, 0, lat), look);
  if (lng !== 0) {
    const middle = placeOnCanvas({ lat: 0, lng: lng * 0.55 }, view);
    label(ctx, longitudeText(lng), { x: middle.x, y: middle.y + size * (lat < 0 ? -1.4 : 1.5) }, words);
  }
  if (isFree && Math.abs(lat) < LOW_LATITUDE) {
    const end = placeOnCanvas({ lat, lng }, view);
    label(ctx, latitudeText(lat), { x: end.x, y: end.y + (lat < 0 ? 1 : -1) * size * 1.9 }, words);
  } else if (lat !== 0) {
    const middle = placeOnCanvas({ lat: lat / 2, lng }, view);
    const isLeft = middle.x < view.centre.x;
    label(ctx, latitudeText(lat), { x: middle.x + size * (isLeft ? -0.7 : 0.7), y: middle.y }, { ...words, align: isLeft ? 'right' : 'left' });
  }
}

/** Where the words of both angles are, so that the numbers can start from there. */
function wordSpots(view: EarthView, { lat, lng }: Place, size: number): readonly [Spot, Spot] {
  const up = placeOnCanvas({ lat: lat / 2, lng }, view);
  const across = placeOnCanvas({ lat: 0, lng: lng * 0.55 }, view);
  return [{ x: up.x - size, y: up.y }, { x: across.x, y: across.y + size * 1.5 }];
}

/** The box is always wide enough for these, so that it doesn't change while the dot is dragged. */
const WIDEST_NUMBERS = '−88.88, −188.88';

/** The two numbers, written the way a phone writes them. `joined` moves them there from the two angles. */
export function drawNumbers(ctx: CanvasRenderingContext2D, view: EarthView, place: Place, joined: number, at: Spot, look: Look) {
  if (joined <= 0) return;
  const { angle, ink, paper, size } = look;
  const letters = size * 1.15;
  const [height, half] = [letters * 1.9, textWidth(ctx, WIDEST_NUMBERS, letters, true) / 2 + 12];
  faded(ctx, during(joined, 0.55, 1), () => {
    ctx.beginPath();
    ctx.rect(at.x - half, at.y - height / 2, half * 2, height);
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.strokeStyle = angle;
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  const move = during(joined, 0, 0.75);
  const words = { colour: ink, halo: paper, size: letters, bold: true };
  const [first, second] = [textWidth(ctx, `${signed(place.lat)},`, letters, true), textWidth(ctx, signed(place.lng), letters, true)];
  const space = letters * 0.3;
  // They meet at the comma, with both together in the middle of the box.
  const comma = at.x + (first - second - space) / 2;
  const [up, across] = wordSpots(view, place, size);
  faded(ctx, during(joined, 0, 0.15), () => {
    label(ctx, `${signed(place.lat)}${move === 1 ? ',' : ''}`, { x: mix(up.x, comma, move), y: mix(up.y, at.y, move) }, { ...words, align: 'right' });
    label(ctx, signed(place.lng), { x: mix(across.x, comma + space, move), y: mix(across.y, at.y, move) }, { ...words, align: 'left' });
  });
}

/** The dot that the reader follows. The ring says that it can be picked up. */
export function drawTown(ctx: CanvasRenderingContext2D, spot: Spot, ring: number, { touch, paper }: Look) {
  faded(ctx, ring, () => {
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, 13, 0, Math.PI * 2);
    ctx.strokeStyle = paper;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = touch;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  });
  dot(ctx, spot, 6.5, touch, paper);
}

const BAR_HEIGHT = 20;
/** How long the Equator's bar gets, as a share of the drawing's width. The other one is enlarged by just as much. */
const BAR_SHARE = 0.6;

/** A bar on its way from the globe to its place under it. `lift` 0 is on the globe, 1 is straight. */
function drawBar(ctx: CanvasRenderingContext2D, onGlobe: readonly Spot[], left: Spot, length: number, lift: number, { ink, paper }: Look) {
  const spots = onGlobe.map(({ x, y }, i) => ({
    x: mix(x, left.x + (length * i) / (onGlobe.length - 1), lift),
    y: mix(y, left.y, lift),
  }));
  const width = mix(7, BAR_HEIGHT, lift);
  ctx.save();
  // Square ends, so that a thick bar is exactly as long as it should be.
  ctx.lineCap = 'butt';
  line(ctx, spots, { colour: paper, width: width + 4 });
  line(ctx, spots, { colour: ink, width });
  ctx.restore();
}

/**
 * The 10° wide band. `climb` moves a bar from the Equator up to the town's latitude.
 * `lift` then takes a copy of both bars off the globe, and lays them one above the other.
 */
export function drawBand(ctx: CanvasRenderingContext2D, view: EarthView, climb: number, lift: number, floor: number, look: Look) {
  const { angle, ink, soft, paper, size } = look;
  const { width } = ctx.canvas;
  const wide = width / ctx.getTransform().a;
  const barAt = (lat: number) => parallel(lat, BAND.west, BAND.east).map((place) => placeOnCanvas(place, view));
  const top = ILULISSAT.lat * climb;

  const west = meridian(BAND.west, 0, 90).map((place) => placeOnCanvas(place, view));
  const east = meridian(BAND.east, 0, 90).map((place) => placeOnCanvas(place, view));
  faded(ctx, 0.28, () => {
    ctx.beginPath();
    [...west, ...east.reverse()].forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = angle;
    ctx.fill();
  });
  for (const lng of [BAND.west, BAND.east]) drawPath(ctx, view, meridian(lng, 0, 90), { colour: angle, width: 2 });

  const beside = placeOnCanvas({ lat: 24, lng: BAND.east }, view);
  label(ctx, '10° wide', { x: beside.x + 8, y: beside.y }, { colour: angle, halo: paper, size: size * 1.1, bold: true, align: 'left' });

  const letters = size * 1.1;
  const equatorWords = `${EQUATOR_BAR_KM.toLocaleString('en-US')} km`;
  const x = Math.max(12, wide * 0.08);
  // The long bar leaves room for the words after it.
  const longest = Math.min(wide * BAR_SHARE, wide - x - textWidth(ctx, equatorWords, letters, true) - 16);
  const shortest = (longest * TOWN_BAR_KM) / EQUATOR_BAR_KM;
  const rows = [{ x, y: floor + 24 }, { x, y: floor + 60 }] as const;
  const [upper, equator] = [barAt(top), barAt(0)];
  drawBar(ctx, equator, rows[1], longest, 0, look);
  drawBar(ctx, upper, rows[0], shortest, 0, look);
  if (lift <= 0) return;
  drawBar(ctx, equator, rows[1], longest, lift, look);
  drawBar(ctx, upper, rows[0], shortest, lift, look);

  faded(ctx, during(lift, 0.8, 1), () => {
    const end = x + shortest;
    line(ctx, [{ x: end, y: rows[0].y + BAR_HEIGHT / 2 }, { x: end, y: rows[1].y + BAR_HEIGHT / 2 }], { colour: angle, width: 2, dash: [3, 4] });
    const words = { colour: ink, halo: paper, size: letters, align: 'left', bold: true } as const;
    label(ctx, `${TOWN_BAR_KM} km`, { x: end + 10, y: rows[0].y }, words);
    label(ctx, 'up here', { x: end + 10 + textWidth(ctx, `${TOWN_BAR_KM} km`, letters, true) + size * 0.5, y: rows[0].y }, { ...words, colour: soft, bold: false });
    label(ctx, equatorWords, { x: x + longest + 10, y: rows[1].y }, words);
    const inBar = 'at the Equator';
    const inBarSize = sizeToFit(Math.min(size, 14), longest - shortest - 12, (each) => textWidth(ctx, inBar, each));
    label(ctx, inBar, { x: end + 7, y: rows[1].y }, { colour: paper, halo: ink, size: inBarSize, align: 'left' });
  });
}
