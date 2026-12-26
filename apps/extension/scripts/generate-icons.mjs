import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outDir = path.resolve(__dirname, '..', 'public', 'icon');

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function blendPixel(buf, idx, r, g, b, a) {
  const srcA = clamp(a);
  if (srcA <= 0) return;
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function roundedRectCoverage(x, y, rx, ry, rw, rh, radius) {
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;
  const qx = Math.abs(x - cx) - (rw / 2 - radius);
  const qy = Math.abs(y - cy) - (rh / 2 - radius);
  const dist =
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    radius;
  return clamp(0.5 - dist);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = size * 0.04;
  const boxSize = size - pad * 2;
  const radius = size * 0.22;

  const framePad = size * 0.21;
  const frameThickness = Math.max(1.2, size * 0.075);
  const cornerLen = size * 0.21;

  // Inner note lines (white/cyan bars centered inside the viewfinder frame)
  const lineLeft = size * 0.35;
  const lineRight1 = size * 0.65;
  const lineRight2 = size * 0.59;
  const lineRight3 = size * 0.51;
  const lineH = Math.max(1, size * 0.068);

  const supersample = size <= 32 ? 2 : 1;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;

      for (let sy = 0; sy < supersample; sy++) {
        for (let sx = 0; sx < supersample; sx++) {
          const x = px + (sx + 0.5) / supersample;
          const y = py + (sy + 0.5) / supersample;
          const sample = Buffer.alloc(4);

          const bgCov = roundedRectCoverage(x, y, pad, pad, boxSize, boxSize, radius);
          if (bgCov > 0) {
            const t = clamp((x / size) * 0.45 + (y / size) * 0.55);
            // Dark indigo gradient (#171636 -> #0f172a)
            const r = 23 + (15 - 23) * t;
            const g = 22 + (23 - 22) * t;
            const b = 54 + (42 - 54) * t;
            blendPixel(sample, 0, r, g, b, bgCov);

            // Subtle top-left indigo glow
            const glowDist = Math.hypot((x - size * 0.3) / size, (y - size * 0.25) / size);
            const glow = clamp(1 - glowDist * 1.9) * 0.28 * bgCov;
            blendPixel(sample, 0, 99, 102, 241, glow);

            // Crisp border rim
            const innerCov = roundedRectCoverage(
              x,
              y,
              pad + Math.max(1, size * 0.02),
              pad + Math.max(1, size * 0.02),
              boxSize - Math.max(2, size * 0.04),
              boxSize - Math.max(2, size * 0.04),
              Math.max(1, radius - size * 0.02)
            );
            const rim = clamp(bgCov - innerCov) * 0.45;
            blendPixel(sample, 0, 129, 140, 248, rim);
          }

          // Viewfinder frame corner brackets (cyan #22d3ee)
          const fx1 = framePad;
          const fx2 = size - framePad;
          const fy1 = framePad;
          const fy2 = size - framePad;
          const inOuter =
            x >= fx1 && x <= fx2 && y >= fy1 && y <= fy2;
          const inInner =
            x >= fx1 + frameThickness &&
            x <= fx2 - frameThickness &&
            y >= fy1 + frameThickness &&
            y <= fy2 - frameThickness;
          const inCornerX = x <= fx1 + cornerLen || x >= fx2 - cornerLen;
          const inCornerY = y <= fy1 + cornerLen || y >= fy2 - cornerLen;

          if (inOuter && !inInner && (inCornerX && inCornerY)) {
            const ct = clamp((x + y) / (size * 2));
            blendPixel(sample, 0, 34 + (165 - 34) * ct, 211 + (243 - 211) * ct, 238 + (252 - 238) * ct, 1);
          }

          // Three structured note bars centered vertically inside frame
          const bar1 = roundedRectCoverage(x, y, lineLeft, size * 0.365, lineRight1 - lineLeft, lineH, lineH / 2);
          const bar2 = roundedRectCoverage(x, y, lineLeft, size * 0.466, lineRight2 - lineLeft, lineH, lineH / 2);
          const bar3 = roundedRectCoverage(x, y, lineLeft, size * 0.567, lineRight3 - lineLeft, lineH, lineH / 2);

          if (bar1 > 0) blendPixel(sample, 0, 248, 250, 252, bar1 * 0.96);
          if (bar2 > 0) blendPixel(sample, 0, 224, 242, 254, bar2 * 0.85);
          if (bar3 > 0) blendPixel(sample, 0, 56, 189, 248, bar3 * 0.92);

          sumR += sample[0];
          sumG += sample[1];
          sumB += sample[2];
          sumA += sample[3];
        }
      }

      const denom = supersample * supersample;
      const idx = (py * size + px) * 4;
      rgba[idx] = Math.round(sumR / denom);
      rgba[idx + 1] = Math.round(sumG / denom);
      rgba[idx + 2] = Math.round(sumB / denom);
      rgba[idx + 3] = Math.round(sumA / denom);
    }
  }

  // Build raw PNG scanlines with filter byte 0
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(outDir, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const png = renderIcon(size);
  const filePath = path.join(outDir, `${size}.png`);
  fs.writeFileSync(filePath, png);
  console.log(`[generate-icons] Wrote ${path.relative(process.cwd(), filePath)} (${png.length} bytes)`);
}
