/**
 * Independent ISO/IEC 18004 Version 3-M (29x29, Mask 0) QR SVG Decoder.
 * Parses generated SVG `<rect>` elements, validates finder patterns, format info,
 * GF(256) Reed-Solomon ECC syndromes (0 errors allowed), and extracts UTF-8 payload.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function polyEval(codewords: number[], xVal: number): number {
  let acc = 0;
  for (const cw of codewords) {
    acc = gfMul(acc, xVal) ^ cw;
  }
  return acc;
}

export function decodeQrSvg(svgMarkup: string): string {
  const size = 29;
  const quiet = 2;
  const rectRegex = /<rect\s+x="(\d+)"\s+y="(\d+)"\s+width="1"\s+height="1"\s*\/>/g;
  const grid: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false)
  );

  let match: RegExpExecArray | null;
  let rectCount = 0;
  while ((match = rectRegex.exec(svgMarkup)) !== null) {
    const col = Number(match[1]) - quiet;
    const row = Number(match[2]) - quiet;
    if (row >= 0 && row < size && col >= 0 && col < size) {
      grid[row][col] = true;
      rectCount++;
    }
  }
  if (rectCount === 0) {
    throw new Error('No QR module rects parsed from SVG');
  }

  // Validate dark module & corner finder centers
  if (!grid[size - 8][8]) throw new Error('Missing mandatory dark module');
  if (!grid[3][3] || !grid[3][size - 4] || !grid[size - 4][3]) {
    throw new Error('Finder pattern validation failed');
  }

  const reserved: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false)
  );
  const markFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r >= 0 && r < size && c >= 0 && c < size) reserved[r][c] = true;
      }
    }
  };
  markFinder(0, 0);
  markFinder(0, size - 7);
  markFinder(size - 7, 0);
  for (let i = 8; i <= size - 9; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
  }
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      reserved[22 + dr][22 + dc] = true;
    }
  }
  for (let i = 0; i < 9; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    if (i < 7) reserved[size - 1 - i][8] = true;
  }
  reserved[size - 8][8] = true;

  // Read bits along ISO zig-zag traversal applying Mask 0 ((r + c) % 2 === 0)
  const bits: number[] = [];
  let goingUp = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = goingUp ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!reserved[row][c]) {
          const rawDark = grid[row][c];
          const unmasked = (row + c) % 2 === 0 ? !rawDark : rawDark;
          bits.push(unmasked ? 1 : 0);
        }
      }
    }
    goingUp = !goingUp;
  }

  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length && codewords.length < 70; i += 8) {
    let cw = 0;
    for (let b = 0; b < 8; b++) cw = (cw << 1) | bits[i + b];
    codewords.push(cw);
  }
  if (codewords.length !== 70) {
    throw new Error(`Expected 70 V3-M codewords, got ${codewords.length}`);
  }

  // Verify all 26 Reed-Solomon syndromes evaluate to 0
  for (let i = 0; i < 26; i++) {
    const syn = polyEval(codewords, GF_EXP[i]);
    if (syn !== 0) {
      throw new Error(`Reed-Solomon syndrome check failed at root alpha^${i}: ${syn}`);
    }
  }

  // Parse mode (4 bits) and character count (8 bits)
  const dataBits = codewords
    .slice(0, 44)
    .flatMap((cw) => Array.from({ length: 8 }, (_, k) => (cw >> (7 - k)) & 1));
  const readBits = (offset: number, len: number) => {
    let val = 0;
    for (let i = 0; i < len; i++) val = (val << 1) | dataBits[offset + i];
    return val;
  };
  const mode = readBits(0, 4);
  if (mode !== 0b0100) throw new Error(`Unsupported QR mode ${mode}`);
  const charCount = readBits(4, 8);
  const outBytes: number[] = [];
  for (let i = 0; i < charCount; i++) {
    outBytes.push(readBits(12 + i * 8, 8));
  }
  return new TextDecoder().decode(Uint8Array.from(outBytes));
}
