import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const BRANDING_VERSION = 'studio-v1';
const directory = path.join(root, 'frontend/public/branding', BRANDING_VERSION);
const publicRoot = `/branding/${BRANDING_VERSION}`;
const backgroundColor = '#f5f8f9';

// The SVG is the sole geometry source. This intentionally supports only the four
// rounded rectangles in this mark, rather than adding a general SVG renderer.
export function parseMark(svg) {
  if (!/<svg\b[^>]*viewBox="0 0 40 40"/.test(svg)) throw new Error('Expected the 40 × 40 Studio mark.');
  const rects = [...svg.matchAll(/<rect\s+([^>]+)\/>/g)].map(([, attrs]) => {
    const values = Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
    const rect = Object.fromEntries(['x', 'y', 'width', 'height', 'rx'].map(k => [k, Number(values[k] || 0)]));
    if (!/^#[a-f\d]{6}$/i.test(values.fill) || !Object.values(rect).every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) {
      throw new Error('Unsupported mark geometry.');
    }
    rect.color = [1, 3, 5].map(i => Number.parseInt(values.fill.slice(i, i + 2), 16));
    return rect;
  });
  if (rects.length !== 4 || /<(?:path|circle|image|use|g)\b/.test(svg)) throw new Error('Expected exactly four rounded rectangles.');
  return rects;
}

const contains = (rect, x, y) => {
  if (x < rect.x || x > rect.x + rect.width || y < rect.y || y > rect.y + rect.height) return false;
  const radius = Math.min(rect.rx, rect.width / 2, rect.height / 2);
  const dx = x - Math.max(rect.x + radius, Math.min(x, rect.x + rect.width - radius));
  const dy = y - Math.max(rect.y + radius, Math.min(y, rect.y + rect.height - radius));
  return dx * dx + dy * dy <= radius * radius;
};

const crcTable = Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
const crc32 = buffer => {
  let value = 0xffffffff;
  for (const byte of buffer) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
};
const chunk = (name, data) => {
  const type = Buffer.from(name), output = Buffer.alloc(data.length + 12);
  output.writeUInt32BE(data.length); type.copy(output, 4); data.copy(output, 8);
  output.writeUInt32BE(crc32(Buffer.concat([type, data])), output.length - 4);
  return output;
};

export function renderPng(rects, size, opaque = false) {
  const samples = 4, stride = size * 4 + 1, raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const channels = [0, 0, 0]; let coverage = 0;
      for (let sy = 0; sy < samples; sy++) for (let sx = 0; sx < samples; sx++) {
        const px = (x + (sx + .5) / samples) * 40 / size;
        const py = (y + (sy + .5) / samples) * 40 / size;
        let color = opaque ? rects[0].color : null;
        for (const rect of rects) if (contains(rect, px, py)) color = rect.color;
        if (color) { coverage++; color.forEach((v, i) => { channels[i] += v; }); }
      }
      const index = y * stride + 1 + x * 4;
      channels.forEach((v, i) => { raw[index + i] = coverage ? Math.round(v / coverage) : 0; });
      raw[index + 3] = Math.round(coverage * 255 / (samples * samples));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  // Fixed chunk order, filter and compression; no timestamps or host metadata.
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ihdr), chunk('sRGB', Buffer.from([0])), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export function renderIco(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16;
    header[entry] = size; header[entry + 1] = size;
    header.writeUInt16LE(1, entry + 4); header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8); header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(image => image.png)]);
}

export async function buildBrandingFiles() {
  const source = await fs.readFile(path.join(directory, 'mark.svg'), 'utf8');
  const rects = parseMark(source);
  const themeColor = '#' + rects[0].color.map(value => value.toString(16).padStart(2, '0')).join('');
  const png16 = renderPng(rects, 16), png32 = renderPng(rects, 32);
  const variants = {
    favicon: { url: `${publicRoot}/mark.svg`, mime_type: 'image/svg+xml', sizes: 'any' },
    apple_touch_icon: { url: `${publicRoot}/apple-touch-icon.png`, mime_type: 'image/png', sizes: '180x180' },
    icon_192: { url: `${publicRoot}/icon-192.png`, mime_type: 'image/png', sizes: '192x192' },
    icon_512: { url: `${publicRoot}/icon-512.png`, mime_type: 'image/png', sizes: '512x512' },
  };
  const metadata = { version: BRANDING_VERSION, themeColor, backgroundColor, shortcutIconUrl: `${publicRoot}/favicon.ico`, manifestUrl: `${publicRoot}/manifest.webmanifest`, variants };
  const generatedModule = '// Generated by frontend/scripts/generate-branding.mjs. Do not edit by hand.\nexport const DEFAULT_BRANDING = Object.freeze(' + JSON.stringify(metadata, null, 2) + ');\n';
  const manifest = { name: 'Flussio', short_name: 'Flussio', start_url: '/', display: 'standalone', background_color: backgroundColor, theme_color: themeColor, icons: ['icon_192', 'icon_512'].map(key => ({ src: variants[key].url, sizes: variants[key].sizes, type: variants[key].mime_type, purpose: 'any' })) };
  return new Map([
    [path.join(directory, 'favicon-16.png'), png16],
    [path.join(directory, 'favicon-32.png'), png32],
    [path.join(directory, 'favicon.ico'), renderIco([{ size: 16, png: png16 }, { size: 32, png: png32 }])],
    [path.join(directory, 'apple-touch-icon.png'), renderPng(rects, 180, true)],
    [path.join(directory, 'icon-192.png'), renderPng(rects, 192)],
    [path.join(directory, 'icon-512.png'), renderPng(rects, 512)],
    [path.join(directory, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n'],
    [path.join(root, 'frontend/src/utils/defaultBranding.js'), generatedModule],
    [path.join(root, 'backend/src/utils/defaultBranding.js'), generatedModule],
  ]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'), files = await buildBrandingFiles();
  for (const [file, content] of files) {
    if (check) {
      const existing = await fs.readFile(file);
      if (!existing.equals(Buffer.from(content))) throw new Error(`Stale branding output: ${path.relative(root, file)}`);
    } else await fs.writeFile(file, content);
  }
  console.log(`${check ? 'Verified' : 'Generated'} ${files.size} Studio branding files.`);
}
