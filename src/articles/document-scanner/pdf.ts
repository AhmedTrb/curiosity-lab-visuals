/** Named after the local date and time. */
export function fileName(now: Date): string {
  const two = (value: number): string => String(value).padStart(2, '0');
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return `scan-${day}-${two(now.getHours())}${two(now.getMinutes())}.pdf`;
}

/** The long side of an A4 page, in points of 1/72 inch. */
const A4_LONG = 841.89;

/**
 * A PDF with one page that is filled by one picture. A PDF can hold a JPEG as it is (the DCTDecode
 * filter in ISO 32000), so nothing is compressed again.
 */
export function buildPdf(jpeg: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const scale = A4_LONG / Math.max(width, height);
  const wide = (width * scale).toFixed(2);
  const tall = (height * scale).toFixed(2);
  const draw = `q ${wide} 0 0 ${tall} 0 0 cm /Scan Do Q`;
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const places: number[] = [];
  let size = 0;
  const add = (part: string | Uint8Array): void => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    parts.push(bytes);
    size += bytes.length;
  };
  const addObject = (...body: (string | Uint8Array)[]): void => {
    places.push(size);
    add(`${places.length} 0 obj\n`);
    body.forEach(add);
    add('\nendobj\n');
  };

  add('%PDF-1.4\n');
  // Bytes above 127 tell programs that move files around that this isn't plain text.
  add(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  addObject('<< /Type /Catalog /Pages 2 0 R >>');
  addObject('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  addObject(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wide} ${tall}] /Contents 4 0 R /Resources << /XObject << /Scan 5 0 R >> >> >>`,
  );
  addObject(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  addObject(
    `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg,
    '\nendstream',
  );
  const table = size;
  add(`xref\n0 ${places.length + 1}\n0000000000 65535 f \n`);
  places.forEach((place) => add(`${String(place).padStart(10, '0')} 00000 n \n`));
  add(`trailer\n<< /Size ${places.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);

  const pdf = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    pdf.set(part, at);
    at += part.length;
  }
  return pdf;
}
