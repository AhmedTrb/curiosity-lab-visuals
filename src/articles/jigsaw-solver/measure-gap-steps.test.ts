import { expect, test } from 'vitest';
import { remarkOnBest, STEPS } from './measure-gap-steps';

test('the sentences as they were approved', () => {
  expect(STEPS.map(({ sentence }) => sentence)).toEqual([
    'Which blank fits this tab? Comparing lengths, corner to corner, picks the wrong one for 68 of the 76 sides.',
    'So use the whole curve. Lay the blank over the tab, then turn and slide it until the gap is as small as it gets.',
    'For the real partner, 0.3 pixels of gap are left, on a side about 200 pixels long.',
    'The look-alike was just as long. But its gap is five times bigger.',
    'Do this for every pair that could fit, 658 of them. On these clean scans, the smallest gap is right every time.',
  ]);
});

test('the best fit is compared with what the reader reached', () => {
  expect(remarkOnBest('partner', 0.28, undefined)).toBe('Best fit for the real partner: 0.3 pixels of gap.');
  expect(remarkOnBest('partner', 0.28, 2.34)).toBe('Best fit for the real partner: 0.3 pixels of gap. You got it down to 2.3.');
  expect(remarkOnBest('partner', 0.28, 0.31)).toBe('Best fit for the real partner: 0.3 pixels of gap. And you found it by hand!');
  expect(remarkOnBest('lookAlike', 1.48, 2.34)).toBe('Even the best fit leaves the look-alike with 1.5 pixels of gap. You got it down to 2.3.');
});
