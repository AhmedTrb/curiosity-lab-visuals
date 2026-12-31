import { expect, test } from 'vitest';
import { COAST_EDGES } from './disko-bay';
import { ILULISSAT } from './facts';
import { flatten } from './flat-maps';
import { CLOSE_RADIUS, TOWN_AT_HOME, zoomAt } from './one-strip-zoom';

const DRAWN_HEIGHT = 360;
const heightOf = (lat: number, lng: number) => flatten({ lat, lng }, 'strip', -51).y;

test('the edges of the detailed coast are never on the drawing', () => {
  let shown = 0;
  for (let progress = 0; progress <= 1; progress += 0.002) {
    const { town, radius, detail } = zoomAt(progress);
    if (detail === 0) continue;
    shown++;
    const y = (lat: number, lng: number) => town.y - (heightOf(lat, lng) - heightOf(ILULISSAT.lat, ILULISSAT.lng)) * radius;
    for (const lng of [-54, -51, -48]) {
      expect(y(COAST_EDGES.north, lng), `north edge at ${progress}`).toBeLessThan(0);
      expect(y(COAST_EDGES.south, lng), `south edge at ${progress}`).toBeGreaterThan(DRAWN_HEIGHT);
    }
  }
  expect(shown).toBeGreaterThan(200);
});

test('ends on the close-up, with all its details', () => {
  expect(zoomAt(1)).toEqual({ near: 1, town: TOWN_AT_HOME, radius: CLOSE_RADIUS, shapes: 1, detail: 1 });
});

test('the painted globe is gone before its pixels show', () => {
  const PAINTED_PIXELS_PER_DEGREE = 4096 / 360;
  for (let progress = 0; progress <= 1; progress += 0.002) {
    const { radius, shapes, detail } = zoomAt(progress);
    if (shapes < 1) {
      expect((radius * Math.PI) / 180 / PAINTED_PIXELS_PER_DEGREE).toBeLessThan(1);
      expect(detail).toBe(0);
    }
  }
});

test('the globe’s coast as shapes appears once South America has left the drawing', () => {
  for (let progress = 0; progress <= 1; progress += 0.002) {
    const { town, radius, shapes } = zoomAt(progress);
    if (shapes === 0) continue;
    const lowest = heightOf(ILULISSAT.lat, ILULISSAT.lng) - (DRAWN_HEIGHT - town.y) / radius;
    expect(lowest).toBeGreaterThan(heightOf(6, -51));
  }
});
