import { during, mix } from './earth-shape';

/** What the home page scene looks like after some seconds. */
export function momentAt(time: number) {
  const barrel = during(time, 1, 2.1);
  const open = during(time, 1.9, 3.5);
  return {
    barrel,
    open,
    middleLng: mix(70, 0, during(time, 0, 2)),
    tilt: mix(38, 0, during(time, 0.8, 3.2)),
    /** How strongly the words show. */
    tooBig: during(time, 3.4, 3.7),
    realSize: during(time, 3.8, 4.2),
  };
}
