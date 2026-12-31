import { expect, test } from 'vitest';
import { during, fillMesh, flatness, MESH_FLOATS, MESH_PLACES, placeAt, placeOnCanvas, shapeAt, vecOnCanvas } from './earth-shape';
import { flatten } from './flat-maps';
import type { EarthView, Flattening, Place, Vec3 } from './types';

const viewOf = (flattening: Flattening, middleLng = 0, tilt = 0): EarthView => ({
  flattening,
  middleLng,
  tilt,
  centre: { x: 200, y: 150 },
  radius: 100,
});
const PLACES: readonly Place[] = [-75, -30, 0, 12, 69.2198, 84].flatMap((lat) => [-170, -51, 0, 33, 120].map((lng) => ({ lat, lng })));

function expectSame(a: Vec3, b: Vec3) {
  expect(a.x).toBeCloseTo(b.x, 3);
  expect(a.y).toBeCloseTo(b.y, 3);
  expect(a.z).toBeCloseTo(b.z, 3);
}

test('a round Earth is a ball of radius 1 with the middle facing the viewer', () => {
  expectSame(shapeAt({ lat: 0, lng: -51 }, viewOf({ kind: 'round' }, -51)), { x: 0, y: 0, z: 1 });
  expectSame(shapeAt({ lat: 90, lng: 10 }, viewOf({ kind: 'round' }, -51)), { x: 0, y: 1, z: 0 });
  expectSame(shapeAt({ lat: 0, lng: 39 }, viewOf({ kind: 'round' }, -51)), { x: 1, y: 0, z: 0 });
});

test('every way of flattening starts from the same ball', () => {
  const kinds: Flattening[] = [
    { kind: 'roll', barrel: 0, open: 0, up: 0, press: 0 },
    { kind: 'strip', flat: 0 },
    { kind: 'cap', flat: 0 },
  ];
  for (const kind of kinds) {
    for (const place of PLACES) expectSame(shapeAt(place, viewOf(kind, 20)), shapeAt(place, viewOf({ kind: 'round' }, 20)));
  }
});

test('ends as the finished flat maps', () => {
  const roll = { kind: 'roll', barrel: 1, open: 1, up: 0, press: 0 } as const;
  for (const place of PLACES) {
    for (const [system, kind] of [['degrees', roll], ['web', { ...roll, up: 1 }], ['equalArea', { ...roll, press: 1 }]] as const) {
      const [shape, map] = [shapeAt(place, viewOf(kind)), flatten(place, system)];
      expect(shape.x).toBeCloseTo(map.x, 3);
      expect(shape.y).toBeCloseTo(map.y, 6);
    }
    const cap = shapeAt(place, viewOf({ kind: 'cap', flat: 1 }, -45));
    const polar = flatten(place, 'polar');
    expect(cap.x).toBeCloseTo(polar.x, 6);
    expect(-cap.z).toBeCloseTo(polar.y, 6);
  }
  for (const place of [{ lat: 69, lng: -54 }, { lat: -80, lng: -48 }]) {
    const [shape, map] = [shapeAt(place, viewOf({ kind: 'strip', flat: 1 }, -51)), flatten(place, 'strip', -51)];
    expect(shape.x).toBeCloseTo(map.x, 6);
    expect(shape.y).toBeCloseTo(map.y, 3);
  }
});

test('tilts the pole towards the viewer', () => {
  const pole = placeOnCanvas({ lat: 90, lng: 0 }, viewOf({ kind: 'round' }, 0, 90));
  expect([pole.x, pole.y]).toEqual([200, 150]);
  expect(vecOnCanvas({ x: 0, y: 1, z: 0 }, viewOf({ kind: 'round' }, 0, 0))).toMatchObject({ x: 200, y: 50 });
});

test('knows which side of the Earth is near', () => {
  const near = (place: Place, view: EarthView) => placeOnCanvas(place, view).isNear;
  const round = viewOf({ kind: 'round' }, 0, 20);
  expect(near({ lat: 0, lng: 20 }, round)).toBe(true);
  expect(near({ lat: 0, lng: 170 }, round)).toBe(false);
  expect(near({ lat: 85, lng: 170 }, round)).toBe(true);
  const barrel = viewOf({ kind: 'roll', barrel: 1, open: 0, up: 0, press: 0 });
  expect(near({ lat: 30, lng: 20 }, barrel)).toBe(true);
  expect(near({ lat: 30, lng: 170 }, barrel)).toBe(false);
  expect(near({ lat: 30, lng: 170 }, viewOf({ kind: 'roll', barrel: 1, open: 1, up: 0, press: 0 }))).toBe(true);
  expect(near({ lat: 90, lng: 0 }, viewOf({ kind: 'roll', barrel: 1, open: 1, up: 1, press: 0 }))).toBe(true);
  expect(near({ lat: 10, lng: 170 }, viewOf({ kind: 'cap', flat: 1 }, -45, 90))).toBe(true);
});

test('finds the place under a finger', () => {
  const views = [
    viewOf({ kind: 'round' }, -22, 24),
    viewOf({ kind: 'roll', barrel: 1, open: 1, up: 1, press: 0 }),
    viewOf({ kind: 'roll', barrel: 1, open: 1, up: 0, press: 1 }),
  ];
  for (const view of views) {
    for (const place of [{ lat: 69.2198, lng: -51.0986 }, { lat: 28, lng: 3 }, { lat: -10, lng: 20 }]) {
      const found = placeAt(placeOnCanvas(place, view), view);
      expect(found?.lat).toBeCloseTo(place.lat, 2);
      expect(found?.lng).toBeCloseTo(place.lng, 2);
    }
  }
  const beside = placeAt({ x: 900, y: 150 }, viewOf({ kind: 'round' }, 0));
  expect(beside?.lat).toBeCloseTo(0, 6);
  expect(beside?.lng).toBeCloseTo(90, 6);
  expect(placeAt({ x: 200, y: 150 }, viewOf({ kind: 'cap', flat: 1 }))).toBeUndefined();
});

test('measures how flat the Earth is', () => {
  expect(flatness({ kind: 'round' })).toBe(0);
  expect(flatness({ kind: 'cap', flat: 0.4 })).toBe(0.4);
  expect(flatness({ kind: 'roll', barrel: 1, open: 0.2, up: 0, press: 0 })).toBe(0.2);
});

test('fills the mesh that is drawn with the same places', () => {
  const view: EarthView = { ...viewOf({ kind: 'round' }, -51, 30), lats: [0, 60], lngs: [-54, -48] };
  const mesh = fillMesh(new Float32Array(MESH_PLACES * MESH_FLOATS), view, 400, 300);
  const first = placeOnCanvas({ lat: 0, lng: -54 }, view);
  const last = placeOnCanvas({ lat: 60, lng: -48 }, view);
  const onCanvas = (i: number) => [((mesh[i]! + 1) / 2) * 400, ((1 - mesh[i + 1]!) / 2) * 300];
  const end = mesh.length - MESH_FLOATS;
  expect(onCanvas(0)[0]).toBeCloseTo(first.x, 3);
  expect(onCanvas(0)[1]).toBeCloseTo(first.y, 3);
  expect(onCanvas(end)[0]).toBeCloseTo(last.x, 3);
  expect(onCanvas(end)[1]).toBeCloseTo(last.y, 3);
  expect(mesh[end + 4]).toBeCloseTo((-48 + 180) / 360, 6);
  expect(mesh[end + 5]).toBeCloseTo((90 - 60) / 180, 6);
});

test('plays a part of a movement', () => {
  expect([0, 0.2, 0.5, 0.8, 1].map((progress) => Number(during(progress, 0.2, 0.8).toFixed(6)))).toEqual([0, 0, 0.5, 1, 1]);
});
