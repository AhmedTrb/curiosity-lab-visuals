import type { Spot } from './earth-marks';
import { during, mix } from './earth-shape';
import { ILULISSAT } from './facts';
import { EARTH_METRES } from './one-strip-grid';
import { flatHome, onCanvas } from './one-strip-map';

/** The way from the whole flat strip to the close-up, on a drawing 480 wide and 360 high. */

export const DRAWN_WIDTH = 480;
/** The strip hangs a little north of the Equator, so it is moved down to stay in the middle. */
export const FLAT_STRIP = { centre: { x: 368, y: 184 }, radius: 122 };
const KM_WIDE = 375;
export const CLOSE_RADIUS = (DRAWN_WIDTH * EARTH_METRES) / (KM_WIDE * 1000);
/** Where the town is in the close-up. */
export const TOWN_AT_HOME: Spot = { x: 235, y: 158 };

const START = onCanvas(flatHome(ILULISSAT), FLAT_STRIP);

export function zoomAt(progress: number) {
  const near = during(progress, 0, 0.55);
  return {
    /** 0 to 1, how far the zoom is. */
    near,
    town: { x: mix(START.x, TOWN_AT_HOME.x, near), y: mix(START.y, TOWN_AT_HOME.y, near) },
    radius: near === 1 ? CLOSE_RADIUS : FLAT_STRIP.radius * (CLOSE_RADIUS / FLAT_STRIP.radius) ** near,
    /** How far the painted globe has faded into the same coast as shapes, 0 to 1. Later, its pixels would show. */
    shapes: during(near, 0.2, 0.34),
    /**
     * How far the globe's coarse coast has faded into the detailed one, 0 to 1. The detailed coast is only a piece,
     * so this waits until its edges have left the drawing.
     */
    detail: during(progress, 0.46, 0.6),
  };
}
