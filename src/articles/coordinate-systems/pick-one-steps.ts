import type { CountryName, Step, SystemName } from './types';

export const STEPS: readonly Step[] = [
  { sentence: 'The same Greenland in all five systems, at the same scale.', seconds: 4 },
  { sentence: 'To say where something is: latitude and longitude. EPSG:4326.', seconds: 2.5 },
  { sentence: 'To show it on a zoomable web map: Web Mercator. EPSG:3857.', seconds: 3 },
  { sentence: 'To measure one town or glacier in a satellite photo: its UTM strip. Here, EPSG:32622.', seconds: 2.5 },
  { sentence: 'To compare areas anywhere: equal area. EPSG:6933.', seconds: 3 },
  { sentence: 'To follow ice around the North Pole: the polar sheet. EPSG:3413.', seconds: 3 },
  { sentence: 'Now try another country. This is Algeria: closer to the Equator, the web map lies much less.', seconds: 3.5 },
];

/** The card that lights up in each step. */
export const FOCUS: readonly (SystemName | undefined)[] = [undefined, 'degrees', 'web', 'strip', 'equalArea', 'polar', undefined];

/** The country that the last step changes to by itself. */
export const SHOWN_AT_END: CountryName = 'Algeria';

/** What is said when the reader chooses a country, in the order of the buttons. */
export const REMARKS: Readonly<Record<CountryName, string>> = {
  Greenland: 'Greenland is far north. The web map draws it 16 times too big, and the polar sheet gets its size right.',
  Algeria: 'Algeria is closer to the Equator, so the web map lies much less: 1.3 times too big.',
  Sweden: 'Sweden is almost as far north as Greenland. The web map draws it 4.9 times too big.',
  'Dem. Rep. Congo': 'DR Congo is on the Equator. The web map is almost right, but the polar sheet draws it 4.2 times too big.',
  Madagascar: 'Madagascar is far from the North Pole, so the polar sheet draws it 8.4 times too big. Southern strips start with 327.',
  Brazil: 'Brazil is so wide that it lies in 8 strips. One strip shows only a slice of it.',
};
