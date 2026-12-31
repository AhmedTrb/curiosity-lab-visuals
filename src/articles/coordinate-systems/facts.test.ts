import { expect, test } from 'vitest';
import { FACTS, HOME_STRIP, ILULISSAT, SYSTEMS } from './facts';
import { epsgOfStrip, stripOf } from './flat-maps';

test('the town lies in the strip that is named after it', () => {
  expect(stripOf(ILULISSAT.lng)).toBe(HOME_STRIP);
  expect(SYSTEMS.strip.epsg).toBe(epsgOfStrip(HOME_STRIP, ILULISSAT.lat));
  expect(FACTS.Greenland.strip).toBe(HOME_STRIP);
});

test('Greenland is drawn 12 times bigger than Algeria on a web map', () => {
  const drawn = ({ millionKm2, timesTooBig }: (typeof FACTS)['Greenland']) => millionKm2 * timesTooBig.web;
  expect(Math.round(drawn(FACTS.Greenland) / drawn(FACTS.Algeria))).toBe(12);
});

test('every system has its own name and colour', () => {
  for (const [name, system] of Object.entries(SYSTEMS)) expect(system.name).toBe(name);
  expect(new Set(Object.values(SYSTEMS).map(({ colour }) => colour)).size).toBe(5);
});
