import type { Step } from './types';

export const STEPS: readonly Step[] = [
  { sentence: 'Near the pole the strips shrink to slivers and stop at 84°. The web map stops at 85°.', seconds: 4 },
  { sentence: 'So lay a flat sheet on top of the world.', seconds: 4.5 },
  { sentence: 'Flatten only the top onto it. The pole is now an ordinary spot in the middle, and Greenland looks right.', seconds: 7 },
  { sentence: 'Good for: sea ice. The whole Arctic fits in one picture, without a cut.', seconds: 3.5 },
  { sentence: 'The problem: far from the pole everything swells. DR Congo, on the Equator, is drawn 4 times too big.', seconds: 5 },
];

/** Said when the reader turns the map. */
export const TURNED = 'From the pole, every way out is south, so any side of the map can point down. EPSG:3413 has 45° west there.';
