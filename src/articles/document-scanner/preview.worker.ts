import { cleanUp } from './clean';
import { flattenPage } from './homography';
import { cornersInPhoto, EXAMPLE_CAMERA, eveningLight, takePhoto } from './sample-photo';
import { printReceipt } from './sample-photo-receipt';
import { woodenTable } from './sample-photo-table';
import type { Pixels, Quad } from './types';

export interface PreviewPictures {
  readonly photo: Pixels;
  /** The receipt's corners, in pixels of the photo. */
  readonly corners: Quad;
  readonly flat: Pixels;
  readonly clean: Pixels;
}

/** The article's receipt, seen by a wider camera that leaves room beside it for the scan. */
const CAMERA = { ...EXAMPLE_CAMERA, width: 960, height: 720, focal: 610, shiftX: -215, shiftY: -14 };
const LONGEST_SIDE = 640;

const receipt = printReceipt();
const photo = takePhoto({ camera: CAMERA, page: receipt, table: woodenTable, light: eveningLight, warmth: 0.14, noise: 3 });
const corners = cornersInPhoto(CAMERA, receipt.width, receipt.height);
const flat = flattenPage(photo, corners, LONGEST_SIDE).page;
const clean = cleanUp(flat).page;
const pictures: PreviewPictures = { photo, corners, flat, clean };
self.postMessage(pictures);
