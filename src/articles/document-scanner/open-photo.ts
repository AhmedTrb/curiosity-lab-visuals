import type { Pixels } from './types';

const LONGEST = 3000;
/** Smaller than this and there is nothing to find. */
const SHORTEST = 80;
const MOST_MEGABYTES = 25;
const TYPES = /^image\/(jpeg|png|webp|heic|heif)$/;
const NAMES = /\.(jpe?g|png|webp|heic|heif)$/i;
const HEIC = /hei[cf]$/i;

/** Its message is written for the reader. */
export class PhotoProblem extends Error {}

/** Why a file can't be used, in words for the reader, or undefined when it looks fine. */
export function problemWith({ name, type, size }: Pick<File, 'name' | 'type' | 'size'>): string | undefined {
  // Some browsers don't know HEIC and leave the type empty.
  const isPhoto = type === '' ? NAMES.test(name) : TYPES.test(type);
  if (!isPhoto) return "That file isn't a photo I can read. Try a JPEG, PNG or WebP.";
  if (size === 0) return 'That file is empty. Try another photo.';
  if (size > MOST_MEGABYTES * 1024 * 1024) return `That photo is over ${MOST_MEGABYTES} MB. Try a smaller one.`;
  return undefined;
}

export function fitWithin(width: number, height: number, longest: number): { width: number; height: number } {
  const by = Math.min(1, longest / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * by)), height: Math.max(1, Math.round(height * by)) };
}

/** Lets an image element open it. Safari reads HEIC this way. */
async function openAsImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function open(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Not every browser can make a bitmap from every photo it can show, so try the other way too.
    return openAsImage(file);
  }
}

/** Reads a photo the right way up, at most 3,000 pixels long. It never leaves the device. Throws a `PhotoProblem`. */
export async function readPhoto(file: File): Promise<Pixels> {
  const problem = problemWith(file);
  if (problem) throw new PhotoProblem(problem);
  let image: ImageBitmap | HTMLImageElement;
  try {
    image = await open(file);
  } catch {
    const isHeic = HEIC.test(file.type) || HEIC.test(file.name);
    throw new PhotoProblem(
      isHeic
        ? "This browser can't open HEIC photos. Try a JPEG, or open this page in Safari."
        : "That photo can't be opened. It may be damaged. Try another one.",
    );
  }
  const [fullWidth, fullHeight] =
    image instanceof HTMLImageElement ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
  try {
    const { width, height } = fitWithin(fullWidth, fullHeight, LONGEST);
    if (Math.min(width, height) < SHORTEST) throw new PhotoProblem('That picture is too small to scan. Try a bigger one.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    if (!pen) throw new PhotoProblem("This browser didn't leave room for that photo. Close some tabs and try again.");
    // See-through parts of a PNG count as white paper.
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, width, height);
    const { data } = pen.getImageData(0, 0, width, height);
    return { width, height, data: new Uint8ClampedArray(data) };
  } finally {
    if (!(image instanceof HTMLImageElement)) image.close();
  }
}
