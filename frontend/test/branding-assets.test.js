import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { buildBrandingFiles } from '../scripts/generate-branding.mjs';
import { DEFAULT_BRANDING } from '../src/utils/defaultBranding.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicFile = url => path.join(root, 'public', url);
const pngInfo = buffer => ({ width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) });

test('committed branding derivatives match the source SVG and deterministic generator', async () => {
  const files = await buildBrandingFiles();
  for (const [file, bytes] of files) assert.deepEqual(await fs.readFile(file), Buffer.from(bytes), path.basename(file));
  const svg = await fs.readFile(publicFile(DEFAULT_BRANDING.variants.favicon.url), 'utf8');
  assert.ok(svg.toLowerCase().includes(`fill="${DEFAULT_BRANDING.themeColor}"`));
});

test('default PNGs have exact declared dimensions and Apple Touch is opaque', async () => {
  for (const [key, size] of [['apple_touch_icon', 180], ['icon_192', 192], ['icon_512', 512]]) {
    const bytes = await fs.readFile(publicFile(DEFAULT_BRANDING.variants[key].url));
    assert.deepEqual(pngInfo(bytes), { width: size, height: size });
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
    if (key === 'apple_touch_icon') {
      const blocks = [];
      for (let offset = 8; offset < bytes.length;) {
        const length = bytes.readUInt32BE(offset);
        if (bytes.toString('ascii', offset + 4, offset + 8) === 'IDAT') blocks.push(bytes.subarray(offset + 8, offset + 8 + length));
        offset += length + 12;
      }
      const raw = inflateSync(Buffer.concat(blocks));
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) assert.equal(raw[y * (size * 4 + 1) + 1 + x * 4 + 3], 255);
    }
  }
  const ico = await fs.readFile(publicFile(DEFAULT_BRANDING.shortcutIconUrl));
  assert.equal(ico.readUInt16LE(2), 1); assert.equal(ico.readUInt16LE(4), 2);
  assert.deepEqual([ico[6], ico[22]], [16, 32]);
});

test('static HTML and manifest reference shipped assets, including before React starts', async () => {
  const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
  const manifest = JSON.parse(await fs.readFile(publicFile(DEFAULT_BRANDING.manifestUrl), 'utf8'));
  for (const url of [DEFAULT_BRANDING.variants.favicon.url, DEFAULT_BRANDING.variants.apple_touch_icon.url, DEFAULT_BRANDING.shortcutIconUrl, DEFAULT_BRANDING.manifestUrl]) {
    assert.ok(html.includes(url)); assert.ok((await fs.stat(publicFile(url))).isFile());
  }
  assert.ok(html.includes(`name="theme-color" content="${DEFAULT_BRANDING.themeColor}"`));
  for (const entry of manifest.icons) {
    const info = pngInfo(await fs.readFile(publicFile(entry.src)));
    assert.equal(`${info.width}x${info.height}`, entry.sizes);
  }
});
