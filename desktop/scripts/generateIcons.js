'use strict';
// desktop/scripts/generateIcons.js — Gera assets/icon.svg, icon.png (256x256) e icon.ico (multi-res) sem deps nativas
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ASSETS_DIR = path.resolve(__dirname, '..', 'assets');
fs.mkdirSync(ASSETS_DIR, { recursive: true });

// ── 1. SVG vetorial oficial (Opção D — Casa + Selo $) ────────────────────────
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
  <defs>
    <linearGradient id="ol-bg" x1="0" y1="0" x2="256" y2="256" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#024d5e"/>
      <stop offset="100%" stop-color="#0588A6"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" rx="56" fill="url(#ol-bg)"/>
  <!-- Casa branca sólida deslocada levemente para cima-esquerda -->
  <path d="M112 52L42 110C38.5 113 40.5 118.5 45 118.5H60V182C60 188.6 65.4 194 72 194H152C158.6 194 164 188.6 164 182V118.5H179C183.5 118.5 185.5 113 182 110L112 52Z" fill="#ffffff"/>
  <rect x="97" y="138" width="30" height="56" rx="6" fill="#036980"/>
  <!-- Selo circular verde-esmeralda com $ no canto inferior direito -->
  <circle cx="176" cy="176" r="52" fill="#10b981" stroke="#036980" stroke-width="10"/>
  <text x="176" y="199" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-weight="900" font-size="68">$</text>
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

// ── 3. Primitivas geométricas no espaço [0, 256] ─────────────────────────────
function sdRoundedBox(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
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

function dentroDoTriangulo(px, py, ax, ay, bx, by, cx, cy) {
  const s1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const s2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const s3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = (s1 < 0) || (s2 < 0) || (s3 < 0);
  const hasPos = (s1 > 0) || (s2 > 0) || (s3 > 0);
  return !(hasNeg && hasPos);
}

// Pré-computa polilinha densa do "S" do cifrão para rasterização suave sem depender de fontes
const S_POINTS = [];
function addArcPoints(cx, cy, rx, ry, aStartDeg, aEndDeg, steps) {
  for (let i = 0; i <= steps; i++) {
    const a = ((aStartDeg + (aEndDeg - aStartDeg) * (i / steps)) * Math.PI) / 180;
    S_POINTS.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
}
// Arco superior: de ~35° (direita-acima) passando por -90° (topo) e -180° (esquerda) até -270° (meio)
addArcPoints(176, 163.5, 14.5, 11.5, -22, -268, 28);
// Arco inferior: de -90° (meio) passando por 0° (direita) e 90° (base) até 158° (esquerda-abaixo)
addArcPoints(176, 187.5, 15.2, 12.0, -88, 160, 28);

function distS(px, py) {
  let minD = Infinity;
  for (let i = 0; i < S_POINTS.length - 1; i++) {
    const d = distSegmento(px, py, S_POINTS[i][0], S_POINTS[i][1], S_POINTS[i + 1][0], S_POINTS[i + 1][1]);
    if (d < minD) minD = d;
  }
  return minD;
}

function dentroDaCasa(sx, sy) {
  // Corpo: x in [60, 164], y in [114, 194], cantos inferiores arredondados r=12
  if (sx >= 60 && sx <= 164 && sy >= 114 && sy <= 194) {
    if (sy > 182 && sx < 72) {
      if (Math.hypot(sx - 72, sy - 182) <= 12) return true;
    } else if (sy > 182 && sx > 152) {
      if (Math.hypot(sx - 152, sy - 182) <= 12) return true;
    } else {
      return true;
    }
  }
  // Telhado principal + beirais arredondados (ápice 112,52 até y=118.5)
  if (sy >= 47 && sy <= 118.5) {
    const dRoofLeft = distSegmento(sx, sy, 112, 52, 44.5, 114);
    const dRoofRight = distSegmento(sx, sy, 112, 52, 179.5, 114);
    if (dRoofLeft <= 4.5 || dRoofRight <= 4.5) return true;
    if (dentroDoTriangulo(sx, sy, 112, 52, 40.5, 114.5, 183.5, 114.5)) return true;
    // Base reta dos beirais
    if (sx >= 44.5 && sx <= 179.5 && sy >= 110 && sy <= 118.5) return true;
  }
  return false;
}

function sampleColor(sx, sy) {
  // 1. Fundo rounded rect com gradiente #024d5e -> #0588A6
  const dBg = sdRoundedBox(sx, sy, 128, 128, 128, 128, 56);
  if (dBg > 0) return [0, 0, 0, 0];

  const t = Math.max(0, Math.min(1, (sx + sy) / 512));
  let r = 2 + (5 - 2) * t;
  let g = 77 + (136 - 77) * t;
  let b = 94 + (166 - 94) * t;

  // 2. Casa branca sólida
  if (dentroDaCasa(sx, sy)) {
    r = 255; g = 255; b = 255;

    // 3. Porta (#036980)
    const dDoor = sdRoundedBox(sx, sy, 112, 166, 15, 28, 6);
    if (dDoor <= 0 && sy <= 194) {
      r = 3; g = 105; b = 128;
    }
  }

  // 4. Selo circular verde-esmeralda com borda #036980 no canto inferior direito
  const dBadge = Math.hypot(sx - 176, sy - 176);
  if (dBadge <= 57) {
    if (dBadge > 47) {
      r = 3; g = 105; b = 128; // #036980
    } else {
      r = 16; g = 185; b = 129; // #10b981
      // 5. Símbolo $ vetorial branco
      const dBar = distSegmento(sx, sy, 176, 143, 176, 209);
      const dCurve = distS(sx, sy);
      if (dBar <= 3.8 || dCurve <= 4.8) {
        r = 255; g = 255; b = 255;
      }
    }
  }

  return [r, g, b, 255];
}

function gerarPngIcone(size = 256) {
  const ss = size <= 64 ? 6 : 4; // supersampling extra para tamanhos pequenos (16/24/32/48/64)
  const pixels = Buffer.alloc(size * size * 4, 0);
  const invCount = 1 / (ss * ss);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0, accG = 0, accB = 0, accA = 0;
      for (let syi = 0; syi < ss; syi++) {
        const py = ((y + (syi + 0.5) / ss) / size) * 256;
        for (let sxi = 0; sxi < ss; sxi++) {
          const px = ((x + (sxi + 0.5) / ss) / size) * 256;
          const [r, g, b, a] = sampleColor(px, py);
          if (a > 0) {
            const af = a / 255;
            accR += r * af;
            accG += g * af;
            accB += b * af;
            accA += af;
          }
        }
      }
      const idx = (y * size + x) * 4;
      const outA = accA * invCount;
      if (outA > 0) {
        pixels[idx]     = Math.round(accR / accA);
        pixels[idx + 1] = Math.round(accG / accA);
        pixels[idx + 2] = Math.round(accB / accA);
        pixels[idx + 3] = Math.round(outA * 255);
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

// ── 4. Container ICO multi-resolução contendo PNGs 16..256 ───────────────────
function gerarIcoMultiRes(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (icon)
  header.writeUInt16LE(frames.length, 4);

  const entries = [];
  let offset = 6 + frames.length * 16;

  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry[0] = frame.size >= 256 ? 0 : frame.size;
    entry[1] = frame.size >= 256 ? 0 : frame.size;
    entry[2] = 0; // palette count
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(frame.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += frame.png.length;
  }

  return Buffer.concat([header, ...entries, ...frames.map((f) => f.png)]);
}

const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const frames = ICO_SIZES.map((size) => ({ size, png: gerarPngIcone(size) }));
const png256 = frames.find((f) => f.size === 256).png;
const icoBuf = gerarIcoMultiRes(frames);

fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), png256);
fs.writeFileSync(path.join(ASSETS_DIR, 'icon.ico'), icoBuf);
console.log(
  `[icons] Gerados em ${ASSETS_DIR}: icon.svg, icon.png (${png256.length} B), icon.ico (${icoBuf.length} B, ${frames.length} tamanhos: ${ICO_SIZES.join(', ')})`
);
