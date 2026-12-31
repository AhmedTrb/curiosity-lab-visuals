import { expect, test } from 'vitest';
import { momentAt } from './preview-moments';

test('starts as a globe, and has shown everything well before the end', () => {
  expect(momentAt(0)).toMatchObject({ barrel: 0, open: 0, realSize: 0 });
  expect(momentAt(4.3)).toEqual({ barrel: 1, open: 1, middleLng: 0, tilt: 0, tooBig: 1, realSize: 1 });
});
