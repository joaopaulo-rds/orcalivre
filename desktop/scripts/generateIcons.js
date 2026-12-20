'use strict';
// desktop/scripts/generateIcons.js — Gera assets/icon.svg, icon.png (256x256) e icon.ico sem deps nativas
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ASSETS_DIR = path.resolve(__dirname, '..', 'assets');
fs.mkdirSync(ASSETS_DIR, { recursive: true });

// ── 1. SVG vetorial ──────────────────────────────────────────────────────────
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
  <defs>
    <linearGradient id="om-bg" x1="0" y1="0" x2="256" y2="256" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#025a6e" />
      <stop offset="100%" stop-color="#0588A6" />
    </linearGradient>
  </defs>
  <rect width="256" height="256" rx="56" fill="url(#om-bg)" />
  <path d="M64 192V96L128 56L192 96V192" stroke="#ffffff" stroke-width="16" stroke-linejoin="round" stroke-linecap="round" />
  <path d="M96 192V136H160V192" stroke="#a3dce8" stroke-width="14" stroke-linejoin="round" />
  <path d="M48 192H208" stroke="#ffffff" stroke-width="16" stroke-linecap="round" />
  <rect x="112" y="92" width="32" height="24" rx="6" fill="#ffffff" />
</svg>
`;
fs.writeFileSync(path.join(ASSETS_DIR, 'icon.svg'), svgContent, 'utf8');

// ── 2. Helper CRC32 para chunks PNG ──────────────────────────────────────────
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function distSegmento(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function blendPixel(pixels, width, x, y, r, g, b, a) {
  if (a <= 0) return;
  const idx = (y * width + x) * 4;
  const srcA = Math.min(1, a);
  const dstA = pixels[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  pixels[idx]     = Math.round((r * srcA + pixels[idx] * dstA * (1 - srcA)) / outA);
  pixels[idx + 1] = Math.round((g * srcA + pixels[idx + 1] * dstA * (1 - srcA)) / outA);
  pixels[idx + 2] = Math.round((b * srcA + pixels[idx + 2] * dstA * (1 - srcA)) / outA);
  pixels[idx + 3] = Math.round(outA * 255);
}

function gerarPngIcone(size = 256) {
  const pixels = Buffer.alloc(size * size * 4, 0);
  const rx = 56 * (size / 256);

  // Fundo rounded rect com gradiente #025a6e -> #0588A6
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.max(rx, Math.min(size - 1 - rx, x));
      const cy = Math.max(rx, Math.min(size - 1 - rx, y));
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= rx + 0.7) {
        const alpha = dist <= rx - 0.5 ? 1 : Math.max(0, Math.min(1, (rx + 0.7 - dist) / 1.2));
        const t = (x + y) / (2 * (size - 1));
        const r = Math.round(2 + (5 - 2) * t);
        const g = Math.round(90 + (136 - 90) * t);
        const b = Math.round(110 + (166 - 110) * t);
        blendPixel(pixels, size, x, y, r, g, b, alpha);
      }

      // Desenho do telhado/estrutura (coordenadas escaladas de 256x256)
      const sx = (x / size) * 256;
      const sy = (y / size) * 256;

      // Porta interna (#a3dce8)
      const dDoor = Math.min(
        distSegmento(sx, sy, 96, 192, 96, 136),
        distSegmento(sx, sy, 96, 136, 160, 136),
        distSegmento(sx, sy, 160, 136, 160, 192)
      );
      if (dDoor <= 7.8) {
        const a = dDoor <= 6.2 ? 1 : Math.max(0, (7.8 - dDoor) / 1.6);
        blendPixel(pixels, size, x, y, 163, 220, 232, a);
      }

      // Estrutura externa + base (#ffffff)
      const dMain = Math.min(
        distSegmento(sx, sy, 64, 192, 64, 96),
        distSegmento(sx, sy, 64, 96, 128, 56),
        distSegmento(sx, sy, 128, 56, 192, 96),
        distSegmento(sx, sy, 192, 96, 192, 192),
        distSegmento(sx, sy, 48, 192, 208, 192)
      );
      if (dMain <= 8.8) {
        const a = dMain <= 7.2 ? 1 : Math.max(0, (8.8 - dMain) / 1.6);
        blendPixel(pixels, size, x, y, 255, 255, 255, a);
      }

      // Janela superior (#ffffff)
      if (sx >= 111 && sx <= 145 && sy >= 91 && sy <= 117) {
        const jcx = Math.max(117, Math.min(139, sx));
        const jcy = Math.max(97, Math.min(111, sy));
        const dj = Math.hypot(sx - jcx, sy - jcy);
        if (dj <= 6.8) {
          const a = dj <= 5.2 ? 1 : Math.max(0, (6.8 - dj) / 1.6);
          blendPixel(pixels, size, x, y, 255, 255, 255, a);
        }
      }
    }
  }

  // Raw scanlines com filter byte 0
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── 3. Container ICO válido envolvendo PNG 256x256 ───────────────────────────
function gerarIcoAPartirPng(pngBuf) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (icon)
  header.writeUInt16LE(1, 4); // count = 1

  const entry = Buffer.alloc(16);
  entry[0] = 0; // 0 = 256px width
  entry[1] = 0; // 0 = 256px height
  entry[2] = 0; // palette count
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12); // offset = 6 + 16

  return Buffer.concat([header, entry, pngBuf]);
}

const pngBuf = gerarPngIcone(256);
const icoBuf = gerarIcoAPartirPng(pngBuf);
fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), pngBuf);
fs.writeFileSync(path.join(ASSETS_DIR, 'icon.ico'), icoBuf);
console.log(`[icons] Gerados em ${ASSETS_DIR}: icon.svg, icon.png (${pngBuf.length} B), icon.ico (${icoBuf.length} B)`);
