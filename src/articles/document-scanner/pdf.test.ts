import { expect, test } from 'vitest';
import { buildPdf, fileName } from './pdf';

const JPEG = Uint8Array.from({ length: 300 }, (_, i) => (i * 7) % 256);
const pdf = buildPdf(JPEG, 1000, 2000);
const text = Array.from(pdf, (byte) => String.fromCharCode(byte)).join('');

test('starts and ends like a PDF', () => {
  expect(text.startsWith('%PDF-1.4')).toBe(true);
  expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
});

test('holds the JPEG as it is', () => {
  const at = text.indexOf('/DCTDecode');
  const start = text.indexOf('stream\n', at) + 7;
  expect(pdf.slice(start, start + JPEG.length)).toEqual(JPEG);
  expect(text).toContain(`/Length ${JPEG.length}`);
});

test('its table of contents points at every object', () => {
  const start = Number(/startxref\n(\d+)/.exec(text)![1]);
  expect(text.slice(start, start + 4)).toBe('xref');
  const places = [...text.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map(([, place]) => Number(place));
  expect(places.length).toBe(5);
  places.forEach((place, i) => expect(text.slice(place, place + 7)).toBe(`${i + 1} 0 obj`));
});

test('the page keeps the picture\'s proportions, as tall as A4', () => {
  expect(text).toContain('/MediaBox [0 0 420.94 841.89]');
});

test('names the file after the local date and time', () => {
  expect(fileName(new Date(2026, 11, 8, 9, 5))).toBe('scan-2026-12-08-0905.pdf');
});
