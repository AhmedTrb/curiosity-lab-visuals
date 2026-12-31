import type { CountryFacts, CountryName, Place, System, SystemName } from './types';

/** The town that the article follows, in Greenland. */
export const ILULISSAT: Place = { lat: 69.2198, lng: -51.0986 };
/** The strip that the town is in. */
export const HOME_STRIP = 22;

/** Where to pick a country up when it is carried over the Earth, and where to put its name. */
export const MIDDLES: Readonly<Record<CountryName, Place>> = {
  Greenland: { lat: 74.8, lng: -41.5 },
  Algeria: { lat: 28.2, lng: 2.6 },
  Sweden: { lat: 62.8, lng: 16.7 },
  'Dem. Rep. Congo': { lat: -2.8, lng: 23.6 },
  Madagascar: { lat: -19.4, lng: 46.7 },
  Brazil: { lat: -10.8, lng: -53.1 },
};

/** The strip's code is the one of the town's strip. Use `epsgOfStrip` for another one. */
export const SYSTEMS: Readonly<Record<SystemName, System>> = {
  degrees: { name: 'degrees', title: 'Degrees', epsg: 'EPSG:4326', colour: 'north-south' },
  web: { name: 'web', title: 'Web Mercator', epsg: 'EPSG:3857', colour: 'flat' },
  strip: { name: 'strip', title: 'UTM strip', epsg: 'EPSG:32622', colour: 'sphere' },
  equalArea: { name: 'equalArea', title: 'Equal area', epsg: 'EPSG:6933', colour: 'east-west' },
  polar: { name: 'polar', title: 'Polar sheet', epsg: 'EPSG:3413', colour: 'ellipsoid' },
};

/**
 * Calculated with PROJ on WGS 84, from the coarse outlines that are drawn here.
 * They are fixed because the drawings use a perfect ball, which gives slightly different numbers.
 */
export const FACTS: Readonly<Record<CountryName, CountryFacts>> = {
  Greenland: { title: 'Greenland', millionKm2: 2.21, timesTooBig: { degrees: 3.8, web: 16.44, equalArea: 1, polar: 0.99 }, strips: 11, strip: 22 },
  Algeria: { title: 'Algeria', millionKm2: 2.32, timesTooBig: { degrees: 1.14, web: 1.3, equalArea: 1, polar: 1.75 }, strips: 4, strip: 31 },
  Sweden: { title: 'Sweden', millionKm2: 0.45, timesTooBig: { degrees: 2.19, web: 4.86, equalArea: 1, polar: 1.06 }, strips: 3, strip: 33 },
  'Dem. Rep. Congo': { title: 'DR Congo', millionKm2: 2.32, timesTooBig: { degrees: 1.01, web: 1.02, equalArea: 1, polar: 4.21 }, strips: 4, strip: 34 },
  Madagascar: { title: 'Madagascar', millionKm2: 0.59, timesTooBig: { degrees: 1.07, web: 1.13, equalArea: 1, polar: 8.44 }, strips: 2, strip: 38 },
  Brazil: { title: 'Brazil', millionKm2: 8.51, timesTooBig: { degrees: 1.03, web: 1.07, equalArea: 1, polar: 6.12 }, strips: 8, strip: 21 },
};
