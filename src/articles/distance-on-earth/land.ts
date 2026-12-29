import type { MultiLineString, MultiPolygon, Position } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';

/** Land outlines in degrees, cut cleanly at ±180° so that they also work on a flat map. */
export interface Land {
  readonly shapes: MultiPolygon;
  /** The same outlines without the artificial cuts along ±180° and the South Pole. */
  readonly coasts: MultiLineString;
}

const CUT_LONGITUDE = 179.99;
const CUT_LATITUDE = -89.99;

let pending: Promise<Land> | undefined;

/** Downloads the outlines the first time a visual asks for them. */
export function loadLand(): Promise<Land> {
  pending ??= buildLand();
  return pending;
}

const isCut = (from: Position, to: Position) =>
  (Math.abs(from[0]) > CUT_LONGITUDE && Math.abs(to[0]) > CUT_LONGITUDE) ||
  (from[1] < CUT_LATITUDE && to[1] < CUT_LATITUDE);

function coastLines(ring: Position[]): Position[][] {
  const lines: Position[][] = [[]];
  ring.forEach((point, i) => {
    if (i > 0 && isCut(ring[i - 1], point)) lines.push([]);
    lines[lines.length - 1].push(point);
  });
  return lines.filter((line) => line.length > 1);
}

async function buildLand(): Promise<Land> {
  const [{ default: atlas }, { feature }, { geoEquirectangular, geoPath }] = await Promise.all([
    import('world-atlas/land-110m.json'),
    import('topojson-client'),
    import('d3-geo'),
  ]);
  const topology = atlas as unknown as Topology<{ land: GeometryCollection }>;
  // One unit per degree, so drawing the map writes down cut-up longitudes and latitudes.
  const toDegrees = geoEquirectangular().scale(180 / Math.PI).translate([0, 0]).precision(0.05);

  const shapes: Position[][][] = feature(topology, topology.objects.land).features.flatMap(({ geometry }) => {
    if (geometry.type !== 'MultiPolygon') return [];
    return geometry.coordinates.map((coordinates) => {
      const rings: Position[][] = [];
      geoPath(toDegrees, {
        beginPath: () => {},
        arc: () => {},
        moveTo: (x, y) => rings.push([[x, -y]]),
        lineTo: (x, y) => rings[rings.length - 1].push([x, -y]),
        closePath: () => {
          const ring = rings[rings.length - 1];
          ring.push(ring[0]);
        },
      })({ type: 'Polygon', coordinates });
      return rings;
    });
  });

  return {
    shapes: { type: 'MultiPolygon', coordinates: shapes },
    coasts: { type: 'MultiLineString', coordinates: shapes.flat().flatMap(coastLines) },
  };
}
