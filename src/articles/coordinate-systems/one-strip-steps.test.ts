import { expect, test } from 'vitest';
import { aboutStrip } from './one-strip-steps';

test('describes a strip with its edges and both codes', () => {
  expect(aboutStrip(22)).toBe('Strip 22 goes from 54° west to 48° west. Its code is EPSG:32622 in the north, and EPSG:32722 in the south.');
  expect(aboutStrip(1)).toContain('EPSG:32601');
  expect(aboutStrip(31)).toContain('from 0° to 6° east');
  expect(aboutStrip(60)).toContain('from 174° east to 180° east');
});
