import { coastLines, countryShape, landShapes } from './country-shapes';
import type { CountryName, Ring } from './types';

/** Which countries stand out on the painted Earth, each with the name of a colour from global.css. */
export interface Skin {
  readonly lit: Readonly<Partial<Record<CountryName, string>>>;
}

/** The countries of a skin with their colours as CSS. */
export function litCountries({ lit }: Skin): readonly { readonly name: string; readonly rings: readonly Ring[]; readonly colour: string }[] {
  return Object.entries(lit).map(([name, colour]) => ({ name, rings: countryShape(name as CountryName), colour: themeColour(colour) }));
}

/** A colour from global.css, such as `themeColour('land')`. */
export function themeColour(name: string): string {
  const colour = getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
  if (!colour) throw new Error(`There is no colour called "${name}" in global.css`);
  return colour;
}

const GRID_DEGREES = 30;
/** Line widths are for a map this wide, and grow with it. */
const DRAWN_WIDTH = 4096;
/** Pixels across and down. Small enough to be painted in a few milliseconds. */
const PIECE = 512;
/** Free pixels around a country, for its line and for the smaller copies that are used from far away. */
const COUNTRY_MARGIN = 12;

/** A rectangle of the painted map, in pixels from its upper left corner. */
export interface Piece {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The pieces that make up a whole map, which is twice as wide as high. */
export function groundPieces(mapWidth: number): readonly Piece[] {
  const [across, down] = [mapWidth / PIECE, mapWidth / 2 / PIECE];
  return Array.from({ length: across * down }, (_, i) => ({
    left: (i % across) * PIECE,
    top: Math.floor(i / across) * PIECE,
    width: PIECE,
    height: PIECE,
  }));
}

interface Box {
  readonly west: number;
  readonly east: number;
  readonly south: number;
  readonly north: number;
}

function boxAround(places: Ring): Box {
  const box = { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity };
  for (const { lat, lng } of places) {
    box.west = Math.min(box.west, lng);
    box.east = Math.max(box.east, lng);
    box.south = Math.min(box.south, lat);
    box.north = Math.max(box.north, lat);
  }
  return box;
}

/** The piece that a country gets for itself. Its sides are powers of 2, because older graphics need that for smaller copies. */
export function pieceAround(rings: readonly Ring[], mapWidth: number): Piece {
  const degree = mapWidth / 360;
  const { west, east, south, north } = boxAround(rings.flat());
  const sideOf = (degrees: number) => 2 ** Math.ceil(Math.log2(degrees * degree + 2 * COUNTRY_MARGIN));
  const [width, height] = [sideOf(east - west), sideOf(north - south)];
  return {
    left: Math.round(((west + east) / 2 + 180) * degree - width / 2),
    top: Math.round((90 - (south + north) / 2) * degree - height / 2),
    width,
    height,
  };
}

/** The piece's middle on the map, from 0 to 1, and how many times it fits into the map: across and down. */
export function placeOnMap({ left, top, width, height }: Piece, mapWidth: number): readonly [number, number, number, number] {
  const mapHeight = mapWidth / 2;
  return [(left + width / 2) / mapWidth, (top + height / 2) / mapHeight, mapWidth / width, mapHeight / height];
}

/** An outline that is moved by whole turns, and the room it takes. */
interface Turned {
  readonly ring: Ring;
  readonly turn: number;
  readonly box: Box;
}

/** Some outlines pass 180°, so each one also belongs a turn to the left and to the right. */
function turned(rings: readonly Ring[]): readonly Turned[] {
  return rings.flatMap((ring) => {
    const box = boxAround(ring);
    return [-360, 0, 360]
      .map((turn) => ({ ring, turn, box: { ...box, west: box.west + turn, east: box.east + turn } }))
      .filter((outline) => outline.box.east >= -181 && outline.box.west <= 181);
  });
}

function trace(ctx: CanvasRenderingContext2D, outlines: readonly Pick<Turned, 'ring' | 'turn'>[], degree: number) {
  ctx.beginPath();
  for (const { ring, turn } of outlines) {
    ring.forEach(({ lat, lng }, i) => {
      const [x, y] = [(lng + turn + 180) * degree, (90 - lat) * degree];
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  }
}

const lineWidth = (thickness: number, mapWidth: number) => (thickness * mapWidth) / DRAWN_WIDTH;

/**
 * Gets ready to paint sea, land and grid as a flat map, on which degrees are squares.
 * The map is painted piece by piece, so that the page can go on between two of them.
 */
export function groundPainter(mapWidth: number): (ctx: CanvasRenderingContext2D, piece: Piece) => void {
  const degree = mapWidth / 360;
  const [land, coasts] = [turned(landShapes()), turned(coastLines())];
  const [sea, seaDeep, landColour, ink] = ['sea', 'sea-deep', 'land', 'ink'].map(themeColour) as [string, string, string, string];

  return (ctx, { left, top, width, height }) => {
    // One degree more on every side, for lines that reach in from outside.
    const [west, east] = [left / degree - 181, (left + width) / degree - 179];
    const [north, south] = [91 - top / degree, 89 - (top + height) / degree];
    const isHere = ({ box }: Turned) => box.west <= east && box.east >= west && box.south <= north && box.north >= south;

    ctx.setTransform(1, 0, 0, 1, -left, -top);
    ctx.lineJoin = 'round';
    ctx.fillStyle = sea;
    ctx.fillRect(left, top, width, height);

    ctx.beginPath();
    for (let lng = 0; lng <= 360; lng += GRID_DEGREES) {
      ctx.moveTo(lng * degree, 0);
      ctx.lineTo(lng * degree, 180 * degree);
    }
    for (let lat = GRID_DEGREES; lat < 180; lat += GRID_DEGREES) {
      ctx.moveTo(0, lat * degree);
      ctx.lineTo(360 * degree, lat * degree);
    }
    ctx.strokeStyle = seaDeep;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = lineWidth(4, mapWidth);
    ctx.stroke();
    ctx.globalAlpha = 1;

    trace(ctx, land.filter(isHere), degree);
    ctx.fillStyle = landColour;
    ctx.fill();
    // A little paler than the theme's land, so that it still stands out in the shade of the globe.
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.globalAlpha = 1;
    trace(ctx, coasts.filter(isHere), degree);
    ctx.lineWidth = lineWidth(3, mapWidth);
    ctx.stroke();
  };
}

/** Paints one country on an empty piece, to be laid over the ground. */
export function paintCountry(ctx: CanvasRenderingContext2D, rings: readonly Ring[], colour: string, { left, top }: Piece, mapWidth: number) {
  ctx.setTransform(1, 0, 0, 1, -left, -top);
  ctx.lineJoin = 'round';
  trace(ctx, rings.map((ring) => ({ ring, turn: 0 })), mapWidth / 360);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.strokeStyle = themeColour('ink');
  ctx.lineWidth = lineWidth(3, mapWidth);
  ctx.stroke();
}
