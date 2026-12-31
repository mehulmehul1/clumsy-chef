// Compact ISO/IEC 18004 QR Code Generator (Version 3 / 4 Byte Mode with Reed-Solomon ECC)
// Zero external dependencies so Phone-as-Controller (Mode C) renders crisp scannable QR matrices on canvas!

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
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < ecCount; i++) {
    const factor = new Uint8Array([1, GF_EXP[i]]);
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], factor[0]);
      next[j + 1] ^= gfMul(poly[j], factor[1]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Level-L capacities: V3 (29x29, 55 data + 15 ec = 70), V5 (37x37, 108 data + 26 ec = 134)
const SPECS = [
  { version: 3, size: 29, dataCap: 55, ecLen: 15, align: 22 },
  { version: 5, size: 37, dataCap: 108, ecLen: 26, align: 30 },
] as const;

export function generateQrMatrix(text: string): boolean[][] {
  const encoder = new TextEncoder();
  let trimmed = text;
  let bytes = encoder.encode(trimmed);
  if (bytes.length > 106) {
    trimmed = trimmed.slice(0, 106);
    bytes = encoder.encode(trimmed);
    while (bytes.length > 106) {
      trimmed = trimmed.slice(0, -1);
      bytes = encoder.encode(trimmed);
    }
  }
  const spec = bytes.length + 2 <= SPECS[0].dataCap ? SPECS[0] : SPECS[1];
  const { size, dataCap, ecLen, align } = spec;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  pushBits(0, Math.min(4, dataCap * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(dataCap);
  for (let i = 0; i < bits.length; i += 8) {
    let byteVal = 0;
    for (let b = 0; b < 8; b++) byteVal = (byteVal << 1) | (bits[i + b] ?? 0);
    codewords[i >> 3] = byteVal;
  }
  for (let i = bits.length >> 3, pad = 0; i < dataCap; i++, pad++) {
    codewords[i] = pad % 2 === 0 ? 0xec : 0x11;
  }

  const ecc = rsEncode(codewords, ecLen);
  const fullBits: number[] = [];
  for (const b of codewords) for (let i = 7; i >= 0; i--) fullBits.push((b >>> i) & 1);
  for (const b of ecc) for (let i = 7; i >= 0; i--) fullBits.push((b >>> i) & 1);
  while (fullBits.length < size * size) fullBits.push(0);

  const mod: (boolean | null)[][] = Array.from({ length: size }, () => Array(size).fill(null));
  const func: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFixed = (r: number, c: number, v: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mod[r][c] = v;
      func[r][c] = true;
    }
  };

  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const border = inside && (r === 0 || r === 6 || c === 0 || c === 6);
        const core = inside && r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setFixed(r0 + r, c0 + c, border || core);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment pattern at (align - 2 .. align + 2)
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      setFixed(align + dr, align + dc, Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0));
    }
  }

  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }
  setFixed(size - 8, 8, true);

  // Reserve format info strips
  for (let i = 0; i <= 8; i++) {
    if (!func[8][i]) setFixed(8, i, false);
    if (!func[i][8]) setFixed(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    setFixed(8, size - 1 - i, false);
    if (i < 7) setFixed(size - 1 - i, 8, false);
  }

  // Place data bits in upward/downward zigzag
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!func[r][c]) {
          const bit = bitIdx < fullBits.length ? fullBits[bitIdx++] === 1 : false;
          // Apply standard QR Mask Pattern 0 ((r + c) % 2 === 0)
          mod[r][c] = (r + c) % 2 === 0 ? !bit : bit;
        }
      }
    }
  }

  // Format bits for EC=Level L (01), Mask 0 (000) -> BCH 15-bit precomputed 0x77c4
  // ISO/IEC 18004: Copy 1 places bit 14 MSB at (8,0) down to bit 0 LSB at (0,8), matching Copy 2.
  const fmt = 0x77c4;
  for (let i = 0; i <= 5; i++) setFixed(8, i, ((fmt >>> (14 - i)) & 1) === 1);
  setFixed(8, 7, ((fmt >>> 8) & 1) === 1);
  setFixed(8, 8, ((fmt >>> 7) & 1) === 1);
  setFixed(7, 8, ((fmt >>> 6) & 1) === 1);
  for (let r = 0; r <= 5; r++) setFixed(r, 8, ((fmt >>> r) & 1) === 1);
  for (let i = 0; i < 8; i++) setFixed(8, size - 1 - i, ((fmt >>> i) & 1) === 1);
  for (let i = 8; i < 15; i++) setFixed(size - 15 + i, 8, ((fmt >>> i) & 1) === 1);

  return mod.map((row) => row.map((v) => Boolean(v)));
}

export function drawQrCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  sizePx: number
): void {
  const mat = generateQrMatrix(text);
  const n = mat.length;
  const quiet = 4;
  const cell = sizePx / (n + quiet * 2);

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, sizePx, sizePx);
  ctx.fillStyle = '#0F172A';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        const px = Math.floor(x + (c + quiet) * cell);
        const py = Math.floor(y + (r + quiet) * cell);
        const pw = Math.max(1, Math.ceil(x + (c + quiet + 1) * cell) - px);
        const ph = Math.max(1, Math.ceil(y + (r + quiet + 1) * cell) - py);
        ctx.fillRect(px, py, pw, ph);
      }
    }
  }
  ctx.restore();
}
