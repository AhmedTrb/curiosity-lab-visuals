/** A till printer's font: 5 dots wide and 8 high, with tails such as the one on "g" in the last row. */
export const GLYPH_WIDTH = 5;
export const GLYPH_HEIGHT = 8;
/** One empty column between letters. */
export const ADVANCE = GLYPH_WIDTH + 1;

/** Five columns per letter, two hex digits each. The lowest bit is the top dot. */
const GLYPHS: Readonly<Record<string, string>> = {
  ' ': '0000000000', '!': '00005f0000', "'": '0000070000', '(': '001c224100', ')': '0041221c00',
  '*': '2a1c7f1c2a', '+': '08083e0808', ',': '0080703000', '-': '0808080808', '.': '0000606000',
  '/': '2010080402', ':': '0000360000', ';': '0040340000', '?': '0201590906', '%': '2313086462',
  '&': '3649562050', '#': '147f147f14', '=': '1414141414',
  '0': '3e4141413e', '1': '00427f4000', '2': '7249494946', '3': '2141494d33', '4': '1814127f10',
  '5': '2745454539', '6': '3c4a494931', '7': '4121110907', '8': '3649494936', '9': '464949291e',
  A: '7c1211127c', B: '7f49494936', C: '3e41414122', D: '7f4141413e', E: '7f49494941', F: '7f09090901',
  G: '3e41415173', H: '7f0808087f', I: '00417f4100', J: '2040413f01', K: '7f08142241', L: '7f40404040',
  M: '7f021c027f', N: '7f0408107f', O: '3e4141413e', P: '7f09090906', Q: '3e4151215e', R: '7f09192946',
  S: '2649494932', T: '01017f0101', U: '3f4040403f', V: '1f2040201f', W: '3f4038403f', X: '6314081463',
  Y: '0304780403', Z: '6151494543',
  a: '2054545478', b: '7f28444438', c: '3844444428', d: '384444287f', e: '3854545418', f: '00087e0902',
  g: '18a4a49c78', h: '7f08040478', i: '00447d4000', j: '2040403d00', k: '7f10284400', l: '00417f4000',
  m: '7c04780478', n: '7c08040478', o: '3844444438', p: 'fc18242418', q: '18242418fc', r: '7c08040408',
  s: '4854545424', t: '04043f4424', u: '3c4040207c', v: '1c2040201c', w: '3c4030403c', x: '4428102844',
  y: '4c9090907c', z: '4464544c44',
};

export const hasGlyph = (letter: string): boolean => letter in GLYPHS;

/** Whether the printer leaves a dot there. Unknown letters are blank. */
export function isInked(letter: string, column: number, row: number): boolean {
  const glyph = GLYPHS[letter];
  if (!glyph || column < 0 || column >= GLYPH_WIDTH || row < 0 || row >= GLYPH_HEIGHT) return false;
  return ((parseInt(glyph.slice(column * 2, column * 2 + 2), 16) >> row) & 1) === 1;
}

/** How wide the text is when each dot is `dot` wide. */
export function textWidth(text: string, dot: number): number {
  return Math.max(0, text.length * ADVANCE - 1) * dot;
}
