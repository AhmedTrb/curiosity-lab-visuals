import type { Spot } from './earth-marks';

/**
 * A small town by the sea, made up for the drawing. Distances are in metres from the pin:
 * x to the east, y to the north.
 */
export interface Metres {
  readonly x: number;
  readonly y: number;
}

/** Where the town map is on the canvas. */
export interface TownView {
  /** Canvas pixels of the pin. */
  readonly pin: Spot;
  readonly pixelsPerMetre: number;
}

export interface TownColours {
  readonly land: string;
  readonly road: string;
  readonly sea: string;
  readonly shore: string;
  readonly ice: string;
}

type Line = readonly (readonly [number, number])[];

const EDGE = { west: -1000, south: -800, east: 1300, north: 800 };
const SHORE: Line = [
  [-60, -800], [-40, -420], [-18, -330], [22, -268], [14, -226], [58, -196], [88, -150], [82, -118], [120, -88], [168, -74],
  [196, -46], [250, -34], [282, 2], [340, 18], [402, 12], [448, 46], [540, 60], [640, 52], [780, 96], [1300, 140],
];
const ROADS: readonly Line[] = [
  [[-1000, -120], [-480, -66], [-260, -30], [-120, -46], [20, -38], [100, 0], [200, 58], [330, 112], [560, 156], [1300, 260]],
  [[-1000, 210], [-480, 150], [-200, 122], [0, 112], [140, 150], [330, 256], [420, 380], [520, 800]],
  [[-90, 800], [-64, 220], [-30, 113], [-42, -42], [-92, -180], [-110, -800]],
  [[250, 800], [196, 330], [160, 164], [112, 6]],
  [[-330, 800], [-272, 130], [-258, -31], [-330, -400], [-360, -800]],
  [[430, 800], [470, 420], [452, 134]],
];
const ICE: readonly Line[] = [
  [[300, -96], [318, -78], [342, -84], [350, -104], [326, -118]],
  [[128, -232], [140, -220], [156, -226], [152, -242]],
  [[262, -226], [292, -198], [330, -206], [340, -238], [304, -256], [274, -250]],
  [[420, -60], [432, -48], [446, -58], [434, -72]],
  [[70, -330], [92, -308], [116, -322], [104, -350]],
  [[470, -190], [508, -160], [548, -184], [530, -226], [488, -222]],
  [[640, -80], [668, -58], [700, -78], [676, -104]],
];
/** The painted wooden houses of Greenland, in muted colours. Never amber, which is only for things to follow. */
const PAINTS = ['#a8503f', '#4d7599', '#5f8f62', '#8c5a6e'] as const;
const ROAD_WIDTH = 9;

interface House {
  readonly x: number;
  readonly y: number;
  /** In radians. */
  readonly turn: number;
  readonly paint: string;
}

/** Steps along a road, with the direction it goes there. */
function walk(road: Line, stride: number) {
  return road.slice(1).flatMap(([x, y], i) => {
    const [fromX, fromY] = road[i]!;
    const length = Math.hypot(x - fromX, y - fromY);
    const turn = Math.atan2(y - fromY, x - fromX);
    return Array.from({ length: Math.floor(length / stride) }, (_, step) => {
      const along = (step + 0.5) * stride;
      return { x: fromX + Math.cos(turn) * along, y: fromY + Math.sin(turn) * along, turn };
    });
  });
}

function distanceTo(line: Line, { x, y }: Metres): number {
  return Math.min(
    ...line.slice(1).map(([toX, toY], i) => {
      const [fromX, fromY] = line[i]!;
      const [dx, dy] = [toX - fromX, toY - fromY];
      const share = Math.max(0, Math.min(1, ((x - fromX) * dx + (y - fromY) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(x - fromX - share * dx, y - fromY - share * dy);
    }),
  );
}

/** South-east of the shore is the sea. */
export function isInSea({ x, y }: Metres): boolean {
  const corners: Line = [...SHORE, [EDGE.east, EDGE.south]];
  return corners.reduce((isInside, [ax, ay], i) => {
    const [bx, by] = corners.at(i - 1)!;
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !isInside : isInside;
  }, false);
}

/** Houses on both sides of the roads, always the same ones. */
function buildHouses(): readonly House[] {
  const pinned: House = { x: 0, y: 0, turn: 0.06, paint: PAINTS[0] };
  const places = ROADS.flatMap((road, r) =>
    walk(road, 27).flatMap(({ x, y, turn }, i) =>
      [-1, 1].map((side, s) => {
        const mixed = i * 7 + r * 5 + s * 3;
        const away = side * (17 + (mixed % 3) * 3);
        const house = { x: x - Math.sin(turn) * away, y: y + Math.cos(turn) * away, turn, paint: PAINTS[(mixed * 3 + i) % PAINTS.length]! };
        return { house, isGap: mixed % 5 === 0 };
      }),
    ),
  );
  return places.reduce<readonly House[]>(
    (houses, { house, isGap }) => {
      const isFree =
        !isGap && !isInSea(house) && distanceTo(SHORE, house) > 14 && ROADS.every((road) => distanceTo(road, house) > 12) &&
        houses.every(({ x, y }) => Math.hypot(x - house.x, y - house.y) > 19);
      return isFree ? [...houses, house] : houses;
    },
    [pinned],
  );
}

let houses: readonly House[] | undefined;

export const townSpot = ({ x, y }: Metres, { pin, pixelsPerMetre }: TownView): Spot => ({ x: pin.x + x * pixelsPerMetre, y: pin.y - y * pixelsPerMetre });

/** Draws the map. Zoomed far out, it is only a small patch. */
export function drawTownMap(ctx: CanvasRenderingContext2D, view: TownView, colours: TownColours) {
  const { pixelsPerMetre: scale } = view;
  const trace = (line: Line, isClosed = false) => {
    ctx.beginPath();
    line.forEach(([x, y], i) => {
      const spot = townSpot({ x, y }, view);
      if (i === 0) ctx.moveTo(spot.x, spot.y);
      else ctx.lineTo(spot.x, spot.y);
    });
    if (isClosed) ctx.closePath();
  };
  const fill = (line: Line, colour: string) => {
    trace(line, true);
    ctx.fillStyle = colour;
    ctx.fill();
  };
  const edge: Line = [[EDGE.west, EDGE.south], [EDGE.east, EDGE.south], [EDGE.east, EDGE.north], [EDGE.west, EDGE.north]];
  ctx.save();
  // Roads and shores end at the edge of the map.
  trace(edge, true);
  ctx.clip();
  fill(edge, colours.land);
  fill([...SHORE, [EDGE.east, EDGE.south]], colours.sea);
  trace(SHORE);
  ctx.strokeStyle = colours.shore;
  ctx.lineWidth = Math.max(1, 2.5 * scale);
  ctx.stroke();
  for (const road of ROADS) {
    trace(road);
    ctx.strokeStyle = colours.road;
    ctx.lineWidth = ROAD_WIDTH * scale;
    ctx.stroke();
  }
  ICE.forEach((ice) => fill(ice, colours.ice));
  houses ??= buildHouses();
  // Too small to see from far away.
  if (scale > 0.15) for (const house of houses) drawHouse(ctx, house, view);
  // An edge, so that the small patch on the globe looks like a sheet of paper map.
  trace(edge, true);
  ctx.strokeStyle = colours.ice;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** A roof from above: one side in the light, one in the shade. */
function drawHouse(ctx: CanvasRenderingContext2D, { x, y, turn, paint }: House, view: TownView) {
  const { x: left, y: top } = townSpot({ x, y }, view);
  const size = view.pixelsPerMetre;
  const [wide, high] = [ctx.canvas.width, ctx.canvas.height].map((pixels) => pixels / ctx.getTransform().a) as [number, number];
  const margin = 10 * size;
  if (left < -margin || top < -margin || left > wide + margin || top > high + margin) return;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const corner = (along: number, across: number) => [left + (along * cos + across * sin) * size, top + (-along * sin + across * cos) * size] as const;
  const [half, deep] = [8, 5.5];
  for (const [from, to, shade] of [[-deep, 0, 0], [0, deep, 0.35]] as const) {
    ctx.beginPath();
    [corner(-half, from), corner(half, from), corner(half, to), corner(-half, to)].forEach(([cx, cy], i) => (i === 0 ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy)));
    ctx.closePath();
    ctx.fillStyle = paint;
    ctx.fill();
    if (shade === 0) continue;
    ctx.save();
    ctx.globalAlpha *= shade;
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
  }
}
