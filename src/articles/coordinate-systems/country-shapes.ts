import type { Position } from 'geojson';
import type { GeometryCollection, GeometryObject, Topology } from 'topojson-specification';
import { FACTS } from './facts';
import { withoutJumps } from './flat-maps';
import type { CountryName, Place, Ring } from './types';

/** Long straight sides get extra places this many degrees apart, so that they bend with the Earth. */
const SIDE_DEGREES = 1;

interface Shapes {
  readonly land: readonly Ring[];
  readonly coasts: readonly Ring[];
  readonly countries: ReadonlyMap<string, readonly Ring[]>;
}

let shapes: Shapes | undefined;
let pending: Promise<void> | undefined;
let getReady: (() => Promise<void>) | undefined;

/** Lets the page answer the reader, and goes on right after that. Long work calls it often. */
export function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Something else that has to be done with the outlines before `loadShapes()` is finished. */
export function whenLoaded(task: () => Promise<void>) {
  getReady = task;
}

/**
 * Downloads the outlines the first time it is called. When it has finished, the Earth can be drawn too.
 * A failed download is tried again on the next call.
 */
export function loadShapes(): Promise<void> {
  pending ??= build().then(
    (built) => {
      shapes = built;
      return getReady?.();
    },
    (error: unknown) => {
      pending = undefined;
      throw error;
    },
  );
  return pending;
}

function loaded(): Shapes {
  if (!shapes) throw new Error('The outlines are not here yet. Wait for loadShapes() first.');
  return shapes;
}

/** A country's outlines, ready to be drawn or carried. */
export function countryShape(name: CountryName): readonly Ring[] {
  const rings = loaded().countries.get(name);
  if (!rings) throw new Error(`There is no outline for ${name}`);
  return rings;
}

/** All land, for filling. Antarctica is closed along the South Pole. Holes such as the Caspian Sea go the other way round. */
export function landShapes(): readonly Ring[] {
  return loaded().land;
}

/** All land, for drawing as lines: without the closing line along the South Pole. */
export function coastLines(): readonly Ring[] {
  return loaded().coasts;
}

/** A ring that goes all the way round the Earth ends a whole turn from its start. It is closed along the South Pole. */
function closed(ring: Ring): Ring {
  const [first, last] = [ring[0]!, ring.at(-1)!];
  if (Math.abs(last.lng - first.lng) < 180) return [...ring.slice(0, -1), first];
  return [...ring, { lat: -90, lng: last.lng }, { lat: -90, lng: first.lng }, first];
}

function withSidesFilled(ring: Ring): Ring {
  const places = ring.slice(0, -1).flatMap((from, i): Place[] => {
    const to = ring[i + 1]!;
    if (from.lat === -90 || to.lat === -90) return [from];
    const count = Math.max(1, Math.ceil(Math.hypot(to.lat - from.lat, to.lng - from.lng) / SIDE_DEGREES));
    return Array.from({ length: count }, (_, k) => ({
      lat: from.lat + ((to.lat - from.lat) * k) / count,
      lng: from.lng + ((to.lng - from.lng) * k) / count,
    }));
  });
  return [...places, ring.at(-1)!];
}

const toRing = (positions: readonly Position[]): Ring =>
  withSidesFilled(closed(withoutJumps(positions.map(([lng, lat]) => ({ lat: lat!, lng: lng! })))));

async function build(): Promise<Shapes> {
  const [{ default: atlas }, { feature }] = await Promise.all([import('world-atlas/countries-110m.json'), import('topojson-client')]);
  await pause();
  const topology = atlas as unknown as Topology<{ land: GeometryCollection; countries: GeometryCollection<{ name: string }> }>;
  const ringsOf = (object: GeometryObject): readonly Ring[] => {
    const found = feature(topology, object);
    return ('features' in found ? found.features : [found]).flatMap(({ geometry }) => {
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
      return polygons.flat().map(toRing);
    });
  };

  const land = ringsOf(topology.objects.land);
  const coasts = land.map((ring) => ring.filter(({ lat }) => lat > -90)).map((ring, i) => (ring.length < land[i]!.length ? ring.slice(0, -1) : ring));
  await pause();
  // Only the countries that the article is about, because the others are never drawn on their own.
  const countries = new Map<string, readonly Ring[]>();
  for (const country of topology.objects.countries.geometries) {
    const { name } = country.properties as { name: string };
    if (name in FACTS) countries.set(name, ringsOf(country));
  }
  await pause();
  return { land, coasts, countries };
}
