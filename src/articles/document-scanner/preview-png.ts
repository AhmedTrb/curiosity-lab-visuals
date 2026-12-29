import type { Pixels } from './types';

/** Only for tests: writes a picture to a folder, to look at. Runs in Node. */
export async function savePng(folder: string, name: string, { width, height, data }: Pixels): Promise<void> {
  // The site has no Node types, so these are loaded by name and typed here.
  const load = (module: string): Promise<unknown> => import(/* @vite-ignore */ `node:${module}`);
  const { mkdirSync, writeFileSync } = (await load('fs')) as {
    mkdirSync(path: string, options: { recursive: boolean }): void;
    writeFileSync(path: string, data: Uint8Array): void;
  };
  const { deflateSync, crc32 } = (await load('zlib')) as {
    deflateSync(data: Uint8Array): Uint8Array;
    crc32(data: Uint8Array): number;
  };
  const rows = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    rows.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  const chunk = (type: string, body: Uint8Array): Uint8Array => {
    const out = new Uint8Array(body.length + 12);
    out.set(new TextEncoder().encode(type), 4);
    out.set(body, 8);
    new DataView(out.buffer).setUint32(0, body.length);
    new DataView(out.buffer).setUint32(body.length + 8, crc32(out.subarray(4, body.length + 8)));
    return out;
  };
  const parts = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/${name}.png`, file);
}
