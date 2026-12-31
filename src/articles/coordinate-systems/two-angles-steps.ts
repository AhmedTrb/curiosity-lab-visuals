import type { Step } from './types';

export const STEPS: readonly Step[] = [
  { sentence: 'Start with the round Earth. How would you tell somebody exactly where this town is?', seconds: 4 },
  { sentence: 'Start where the Greenwich line meets the Equator, and turn 51.10° west. That is the longitude.', seconds: 3.5 },
  { sentence: 'Now climb 69.22° north. That is the latitude.', seconds: 3.5 },
  { sentence: 'Two angles name one spot. Good for: GPS, phone pins, and saying where any satellite picture is.', seconds: 2.5 },
  { sentence: 'The problem: a degree is not a length. The same 10° is 1,113 km at the Equator, but only 396 km up here.', seconds: 7 },
];
