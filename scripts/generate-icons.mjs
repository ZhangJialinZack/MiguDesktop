#!/usr/bin/env node
/**
 * MiguDesktop original icon generator.
 *
 * Zero native dependencies: shapes are rendered with supersampled signed-distance
 * style sampling in pure JavaScript and encoded as PNG/ICO with Node's zlib.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'assets');

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const lerp = (a, b, t) => a + (b - a) * t;

function inRoundedRect(px, py, x, y, w, h, r) {
  const cx = clamp(px, x + r, x + w - r);
  const cy = clamp(py, y + r, y + h - r);
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r;
}

function inTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * Sample the master icon in a 512x512 design space.
 * Returns [r, g, b, a] with straight alpha (a is 0 or 255 per sample).
 */
function sampleMasterIcon(x, y) {
  if (!inRoundedRect(x, y, 12, 12, 488, 488, 104)) return [0, 0, 0, 0];

  // Magenta -> coral-orange diagonal gradient.
  const t = clamp((x - 12 + y - 12) / 976, 0, 1);
  let r = lerp(255, 255, t);
  let g = lerp(46, 122, t);
  let b = lerp(99, 69, t);

  // Soft top-left sheen.
  const d = Math.hypot(x - 110, y - 80) / 520;
  const hi = Math.max(0, 1 - d) * 0.1;
  r = lerp(r, 255, hi);
  g = lerp(g, 255, hi);
  b = lerp(b, 255, hi);

  // Subtle bottom vignette for depth.
  const vg = clamp((y - 320) / 300, 0, 1) * 0.12;
  r *= 1 - vg;
  g *= 1 - vg;
  b *= 1 - vg;

  const dx = x - 218;
  const dy = y - 256;
  const dist = Math.hypot(dx, dy);

  if (dist <= 132) {
    // Crisp white vinyl disc.
    r = 255;
    g = 253;
    b = 252;

    const ring = (radius, width) => Math.abs(dist - radius) <= width / 2;
    if (ring(102, 7) || ring(80, 7) || ring(58, 7)) {
      const ringAlpha = 0.26;
      r = lerp(r, 255, ringAlpha);
      g = lerp(g, 92, ringAlpha);
      b = lerp(b, 112, ringAlpha);
    }

    if (dist <= 40) {
      const lt = clamp((x - 178) / 80, 0, 1);
      r = 255;
      g = lerp(59, 122, lt);
      b = lerp(116, 69, lt);
      if (dist >= 34 && dist <= 37) {
        r = lerp(r, 255, 0.22);
        g = lerp(g, 255, 0.22);
        b = lerp(b, 255, 0.22);
      }
    }
    if (dist <= 11) {
      r = 255;
      g = 253;
      b = 252;
    }
  } else {
    // Three rounded soundwave bars.
    const bars = [
      [362, 203, 30, 106],
      [410, 168, 30, 176],
      [458, 213, 30, 86],
    ];
    for (const [bx, by, bw, bh] of bars) {
      if (inRoundedRect(x, y, bx, by, bw, bh, 15)) {
        r = 255;
        g = 254;
        b = 253;
        break;
      }
    }
  }

  return [r, g, b, 255];
}

function renderMasterIcon(size) {
  const rgba = new Uint8ClampedArray(size * size * 4);
  const ss = size <= 32 ? 8 : 4;
  const inv = 1 / (ss * ss);
  const scale = 512 / size;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let opaque = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const fx = (px + (sx + 0.5) / ss) * scale;
          const fy = (py + (sy + 0.5) / ss) * scale;
          const [r, g, b, a] = sampleMasterIcon(fx, fy);
          if (a > 0) {
            sr += r;
            sg += g;
            sb += b;
            opaque++;
          }
        }
      }
      const idx = (py * size + px) * 4;
      if (opaque > 0) {
        rgba[idx] = Math.round(sr / opaque);
        rgba[idx + 1] = Math.round(sg / opaque);
        rgba[idx + 2] = Math.round(sb / opaque);
        rgba[idx + 3] = Math.round((opaque / (ss * ss)) * 255);
      }
    }
  }
  return rgba;
}

function sampleGlyph(kind, x, y) {
  switch (kind) {
    case 'prev':
      if (inRoundedRect(x, y, 4.5, 7, 3.5, 18, 1.5)) return 255;
      if (inTriangle(x, y, 27.5, 6, 27.5, 26, 11.5, 16)) return 255;
      return 0;
    case 'next':
      if (inRoundedRect(x, y, 24, 7, 3.5, 18, 1.5)) return 255;
      if (inTriangle(x, y, 4.5, 6, 4.5, 26, 20.5, 16)) return 255;
      return 0;
    case 'play':
      // Slightly optical-centered triangle.
      if (inTriangle(x, y, 10.5, 4.5, 10.5, 27.5, 28.5, 16)) return 255;
      return 0;
    case 'pause':
      if (inRoundedRect(x, y, 8, 5, 5.5, 22, 2)) return 255;
      if (inRoundedRect(x, y, 18.5, 5, 5.5, 22, 2)) return 255;
      return 0;
    default:
      return 0;
  }
}

function renderGlyph(kind, size = 32) {
  const rgba = new Uint8ClampedArray(size * size * 4);
  const ss = 8;
  const scale = 32 / size;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let opaque = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const fx = (px + (sx + 0.5) / ss) * scale;
          const fy = (py + (sy + 0.5) / ss) * scale;
          if (sampleGlyph(kind, fx, fy) > 0) opaque++;
        }
      }
      if (opaque > 0) {
        const idx = (py * size + px) * 4;
        rgba[idx] = 255;
        rgba[idx + 1] = 255;
        rgba[idx + 2] = 255;
        rgba[idx + 3] = Math.round((opaque / (ss * ss)) * 255);
      }
    }
  }
  return rgba;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const out = y * (stride + 1);
    raw[out] = 0; // filter: None
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, out + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildIco(frames) {
  const count = frames.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;
  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry[0] = frame.size >= 256 ? 0 : frame.size;
    entry[1] = frame.size >= 256 ? 0 : frame.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(frame.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += frame.png.length;
  }
  return Buffer.concat([header, ...entries, ...frames.map((f) => f.png)]);
}

const MASTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="MiguDesktop">
  <title>MiguDesktop</title>
  <defs>
    <linearGradient id="badge" x1="12" y1="12" x2="500" y2="500" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FF2E63"/>
      <stop offset="1" stop-color="#FF7A45"/>
    </linearGradient>
    <radialGradient id="sheen" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(110 80) rotate(48) scale(440)">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.13"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="label" x1="178" y1="226" x2="258" y2="300" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FF3B74"/>
      <stop offset="1" stop-color="#FF7A45"/>
    </linearGradient>
  </defs>
  <rect x="12" y="12" width="488" height="488" rx="104" fill="url(#badge)"/>
  <rect x="12" y="12" width="488" height="488" rx="104" fill="url(#sheen)"/>
  <circle cx="218" cy="256" r="132" fill="#FFFDFC"/>
  <g fill="none" stroke="#FF4A66" stroke-opacity="0.28" stroke-width="7">
    <circle cx="218" cy="256" r="102"/>
    <circle cx="218" cy="256" r="80"/>
    <circle cx="218" cy="256" r="58"/>
  </g>
  <circle cx="218" cy="256" r="40" fill="url(#label)"/>
  <circle cx="218" cy="256" r="35.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.2" stroke-width="3"/>
  <circle cx="218" cy="256" r="11" fill="#FFFDFC"/>
  <g fill="#FFFEFD">
    <rect x="362" y="203" width="30" height="106" rx="15"/>
    <rect x="410" y="168" width="30" height="176" rx="15"/>
    <rect x="458" y="213" width="30" height="86" rx="15"/>
  </g>
</svg>
`;

function main() {
  fs.mkdirSync(ASSETS, { recursive: true });

  fs.writeFileSync(path.join(ASSETS, 'icon.svg'), MASTER_SVG, 'utf8');

  const frameSizes = [16, 24, 32, 48, 64, 128, 256];
  const cache = new Map();
  const iconPngFor = (size) => {
    if (!cache.has(size)) {
      const rgba = renderMasterIcon(size);
      cache.set(size, encodePng(size, size, rgba));
    }
    return cache.get(size);
  };

  // 512x512 window/about/master raster.
  const icon512 = iconPngFor(512);
  fs.writeFileSync(path.join(ASSETS, 'icon.png'), icon512);

  // Multi-resolution Windows ICO (PNG-compressed frames).
  const icoFrames = frameSizes.map((size) => ({ size, png: iconPngFor(size) }));
  fs.writeFileSync(path.join(ASSETS, 'icon.ico'), buildIco(icoFrames));

  // Crisp tray variants.
  fs.writeFileSync(path.join(ASSETS, 'tray-icon.png'), iconPngFor(32));
  fs.writeFileSync(
    path.join(ASSETS, 'tray-icon.ico'),
    buildIco([
      { size: 16, png: iconPngFor(16) },
      { size: 32, png: iconPngFor(32) },
    ]),
  );

  // Windows taskbar thumbnail toolbar glyphs: white on transparent 32x32.
  const glyphs = {
    prev: 'thumbar-prev.png',
    play: 'thumbar-play.png',
    pause: 'thumbar-pause.png',
    next: 'thumbar-next.png',
  };
  for (const [kind, filename] of Object.entries(glyphs)) {
    const rgba = renderGlyph(kind, 32);
    fs.writeFileSync(path.join(ASSETS, filename), encodePng(32, 32, rgba));
  }

  const expected = [
    'icon.svg',
    'icon.png',
    'icon.ico',
    'tray-icon.png',
    'tray-icon.ico',
    'thumbar-prev.png',
    'thumbar-play.png',
    'thumbar-pause.png',
    'thumbar-next.png',
  ];
  console.log('Generated MiguDesktop visual assets:');
  for (const file of expected) {
    const full = path.join(ASSETS, file);
    const stat = fs.statSync(full);
    if (stat.size === 0) throw new Error(`Generated empty asset: ${file}`);
    console.log(`  ${file.padEnd(20)} ${String(stat.size).padStart(8)} bytes`);
  }
}

main();
