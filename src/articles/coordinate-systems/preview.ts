import { ArticlePreview } from '../../lib/article-preview';
import type { Frame } from '../../lib/canvas-figure';
import { countryShape, loadShapes } from './country-shapes';
import { drawShape, label } from './earth-marks';
import { during, mix, placeOnCanvas } from './earth-shape';
import { drawEarth, warmSkin } from './earth-sheet';
import type { Skin } from './earth-skin';
import { MIDDLES } from './facts';
import { WEB_EDGE } from './flat-maps';
import { webMapSouth } from './map-lies-moments';
import { momentAt } from './preview-moments';
import type { EarthView } from './types';
import { flatShape } from './unroll-earth-areas';
import { drawRealSize, faded } from './unroll-earth-marks';
import { boundsOf, fitView, letterSize } from './unroll-earth-views';

const SKIN: Skin = { lit: {} };
const EDGE = 3;
/** Open sea near the Equator, where the map draws everything at its real size. */
const REAL_SIZE_AT = { lat: -4, lng: -26 };

/** The globe is unrolled into a web map, and Greenland swells. */
export class CoordinateSystemsPreview extends ArticlePreview {
  protected readonly duration = 4.6;
  #realShape: ReturnType<typeof flatShape> = [];

  protected async prepare() {
    await loadShapes();
    warmSkin(SKIN);
    this.#realShape = flatShape(countryShape('Greenland'), MIDDLES.Greenland);
  }

  protected drawAt({ ctx, width, height }: Frame, time: number) {
    const { realSize, tooBig, ...pose } = momentAt(time);
    const view = this.#viewOf(width, height, pose);
    const [touch, ink, sea] = [this.colour('touch'), this.colour('ink'), this.colour('sea')];
    drawEarth(ctx, view, SKIN);
    drawShape(ctx, view, countryShape('Greenland'), { fill: touch, line: { colour: ink, width: 1.5 } });

    const look = { colour: ink, halo: sea, size: letterSize(width, height), bold: true };
    faded(ctx, tooBig, () => {
      const { right, top, bottom } = boundsOf(countryShape('Greenland'), view);
      label(ctx, 'on the map', { x: right + look.size * 0.4, y: mix(top, bottom, 0.55) }, { ...look, align: 'left' });
    });
    faded(ctx, realSize, () => {
      const at = placeOnCanvas(REAL_SIZE_AT, view);
      drawRealSize(ctx, this.#realShape, at, view.radius, { fill: touch, line: ink });
      label(ctx, 'real size', { x: at.x, y: at.y + view.radius * 0.24 + look.size * 0.6 }, look);
    });
  }

  #viewOf(width: number, height: number, { barrel, open, middleLng, tilt }: Pick<ReturnType<typeof momentAt>, 'barrel' | 'open' | 'middleLng' | 'tilt'>): EarthView {
    const box = { x: EDGE, y: EDGE, width: width - 2 * EDGE, height: height - 2 * EDGE };
    return fitView(box, {
      flattening: { kind: 'roll', barrel, open, up: open, press: 0 },
      middleLng,
      tilt,
      ...(open > 0 && { lats: [mix(-90, webMapSouth(box.width, box.height), open), mix(90, WEB_EDGE, open)] as const }),
    });
  }
}
