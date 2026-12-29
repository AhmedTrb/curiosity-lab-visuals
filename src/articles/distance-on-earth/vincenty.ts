import type { Point } from './coordinates';

/** WGS84: the equator's radius in km, and how much the Earth is squashed. */
export const EQUATOR_KM = 6378.137;
const FLATTENING = 1 / 298.257223563;
export const POLE_KM = EQUATOR_KM * (1 - FLATTENING);

const RAD = Math.PI / 180;
const SETTLED_RAD = 1e-12;

export interface Guesses {
  /** Distance in km after each round. */
  readonly km: readonly number[];
  /** False for nearly opposite points, where this method can keep jumping about. */
  readonly settled: boolean;
}

function shortestTurn(degrees: number): number {
  return ((((degrees + 180) % 360) + 360) % 360) - 180;
}

/**
 * Vincenty's inverse method (1975), keeping the distance from every round so the reader can watch
 * it settle. The page's real answers come from GeographicLib.
 */
export function vincentyGuesses(a: Point, b: Point, maxRounds = 8): Guesses {
  const turn = shortestTurn(b.lng - a.lng) * RAD;
  const u1 = Math.atan((1 - FLATTENING) * Math.tan(a.lat * RAD));
  const u2 = Math.atan((1 - FLATTENING) * Math.tan(b.lat * RAD));
  const [sin1, cos1, sin2, cos2] = [Math.sin(u1), Math.cos(u1), Math.sin(u2), Math.cos(u2)];
  const km: number[] = [];
  let lambda = turn;

  for (let round = 0; round < maxRounds; round += 1) {
    const sinSigma = Math.hypot(
      cos2 * Math.sin(lambda),
      cos1 * sin2 - sin1 * cos2 * Math.cos(lambda),
    );
    if (sinSigma === 0) return { km: [...km, 0], settled: true };
    const cosSigma = sin1 * sin2 + cos1 * cos2 * Math.cos(lambda);
    const sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cos1 * cos2 * Math.sin(lambda)) / sinSigma;
    const cos2Alpha = 1 - sinAlpha ** 2;
    // Both points on the equator: the path never leaves it, and this term is 0.
    const cosMiddle = cos2Alpha < 1e-12 ? 0 : cosSigma - (2 * sin1 * sin2) / cos2Alpha;

    km.push(distanceKm(sigma, cos2Alpha, cosMiddle));

    const c = (FLATTENING / 16) * cos2Alpha * (4 + FLATTENING * (4 - 3 * cos2Alpha));
    const next =
      turn +
      (1 - c) *
        FLATTENING *
        sinAlpha *
        (sigma + c * sinSigma * (cosMiddle + c * cosSigma * (2 * cosMiddle ** 2 - 1)));
    if (Math.abs(next - lambda) < SETTLED_RAD) return { km, settled: true };
    lambda = next;
  }
  return { km, settled: false };
}

/** Length of the path on the ellipsoid, from its angle on a helper sphere. */
function distanceKm(sigma: number, cos2Alpha: number, cosMiddle: number): number {
  const u = (cos2Alpha * (EQUATOR_KM ** 2 - POLE_KM ** 2)) / POLE_KM ** 2;
  const bigA = 1 + (u / 16384) * (4096 + u * (-768 + u * (320 - 175 * u)));
  const bigB = (u / 1024) * (256 + u * (-128 + u * (74 - 47 * u)));
  const sinSigma = Math.sin(sigma);
  const cosSigma = Math.cos(sigma);
  const correction =
    bigB *
    sinSigma *
    (cosMiddle +
      (bigB / 4) *
        (cosSigma * (2 * cosMiddle ** 2 - 1) -
          (bigB / 6) * cosMiddle * (4 * sinSigma ** 2 - 3) * (4 * cosMiddle ** 2 - 3)));
  return POLE_KM * bigA * (sigma - correction);
}
