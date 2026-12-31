import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createPublicBrandingRouter } from '../src/routes/publicBranding.js';
import { DEFAULT_BRANDING } from '../src/utils/defaultBranding.js';

const withServer = async (t, run) => {
  const uploadsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'flussio-branding-test-'));
  const app = express(); app.use('/api/public', createPublicBrandingRouter({ uploadsRoot }));
  const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    const target = path.resolve(uploadsRoot);
    assert.ok(target.startsWith(path.resolve(os.tmpdir()) + path.sep) && path.basename(target).startsWith('flussio-branding-test-'));
    await fs.rm(target, { recursive: true, force: true });
  });
  const request = (suffix, options = {}) => fetch(`http://127.0.0.1:${server.address().port}/api/public${suffix}`, options);
  const writeCompany = async (companyId, icons, files = {}) => {
    const directory = path.join(uploadsRoot, `company_${companyId}`, 'branding');
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, 'branding.json'), JSON.stringify({ logo: null, icons }));
    for (const [fileName, bytes] of Object.entries(files)) await fs.writeFile(path.join(directory, fileName), bytes);
    return directory;
  };
  await run({ request, writeCompany });
};

test('public branding and manifest supply real default assets without uploaded files', async t => withServer(t, async ({ request }) => {
  const response = await request('/branding?company_id=12');
  const branding = await response.json();
  assert.equal(branding.company_id, 12);
  assert.equal(branding.icons.has_custom, false);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  for (const [key, variant] of Object.entries(DEFAULT_BRANDING.variants)) {
    assert.equal(branding.icons.variants[key].mode, 'default');
    assert.equal(branding.icons.variants[key].url, variant.url);
    assert.equal(branding.icons.variants[key].mime_type, variant.mime_type);
  }
  const manifestResponse = await request('/branding/manifest.webmanifest?company_id=12');
  assert.match(manifestResponse.headers.get('content-type'), /application\/manifest\+json/);
  const manifest = await manifestResponse.json();
  assert.equal(manifest.theme_color, '#087b77');
  assert.deepEqual(manifest.icons.map(icon => icon.sizes), ['192x192', '512x512']);
  assert.ok(manifest.icons.every(icon => icon.src.startsWith('/branding/studio-v1/') && icon.type === 'image/png'));
}));

test('available company variants take precedence independently, with their actual MIME and dimensions', async t => withServer(t, async ({ request, writeCompany }) => {
  const bytes = Buffer.from('custom-icon-content');
  await writeCompany(2, { source: { file_name: 'own.png' }, updated_at: '2026-12-31T12:00:00Z', dimensions: { width: 512, height: 512 }, variants: {
    favicon: { file_name: 'own.ico', mime_type: 'image/x-icon' },
    icon_192: { file_name: 'own.png', mime_type: 'image/png' },
  } }, { 'own.ico': bytes, 'own.png': bytes });
  const branding = await (await request('/branding?company_id=2')).json();
  assert.equal(branding.icons.has_custom, true);
  assert.match(branding.icons.variants.favicon.url, /company_id=2&v=/);
  assert.equal(branding.icons.variants.favicon.mime_type, 'image/x-icon');
  assert.equal(branding.icons.variants.apple_touch_icon.url, DEFAULT_BRANDING.variants.apple_touch_icon.url);
  const served = await request('/branding/icons/favicon?company_id=2');
  assert.equal(served.headers.get('content-type'), 'image/x-icon');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), bytes);
  const manifest = await (await request('/branding/manifest.webmanifest?company_id=2')).json();
  assert.equal(manifest.icons[0].sizes, '512x512');
  assert.match(manifest.icons[0].src, /company_id=2/);
  assert.equal(manifest.icons[1].src, DEFAULT_BRANDING.variants.icon_512.url);
  const otherCompany = await (await request('/branding?company_id=3')).json();
  assert.equal(otherCompany.icons.variants.favicon.mode, 'default');
}));

test('missing files fall back without rewriting company metadata, including a file removed after the summary', async t => withServer(t, async ({ request, writeCompany }) => {
  const directory = await writeCompany(4, { source: { file_name: 'lost.png' }, variants: {
    favicon: { file_name: 'lost.png', mime_type: 'image/png' },
    apple_touch_icon: { file_name: 'present.png', mime_type: 'image/png' },
  } }, { 'present.png': Buffer.from('present') });
  const original = await fs.readFile(path.join(directory, 'branding.json'), 'utf8');
  const summary = await (await request('/branding?company_id=4')).json();
  assert.equal(summary.icons.variants.favicon.mode, 'default');
  assert.equal(summary.icons.variants.favicon.mime_type, 'image/svg+xml');
  assert.equal(summary.icons.variants.apple_touch_icon.mode, 'file');
  await fs.unlink(path.join(directory, 'present.png'));
  const removed = await request('/branding/icons/apple-touch-icon?company_id=4', { redirect: 'manual' });
  assert.equal(removed.status, 302);
  assert.equal(removed.headers.get('location'), DEFAULT_BRANDING.variants.apple_touch_icon.url);
  const absent = await request('/branding/icons/icon_512?company_id=4', { redirect: 'manual' });
  assert.equal(absent.headers.get('location'), DEFAULT_BRANDING.variants.icon_512.url);
  assert.equal(await fs.readFile(path.join(directory, 'branding.json'), 'utf8'), original);
  assert.equal((await request('/branding/icons/not-a-variant?company_id=4')).status, 404);
}));

test('legacy custom icons with no dimensions omit inaccurate manifest sizes', async t => withServer(t, async ({ request, writeCompany }) => {
  await writeCompany(5, { variants: { icon_512: { file_name: 'old.png' } } }, { 'old.png': Buffer.from('legacy') });
  const manifest = await (await request('/branding/manifest.webmanifest?company_id=5')).json();
  assert.equal(manifest.icons[1].sizes, undefined);
  assert.equal(manifest.icons[1].type, 'image/png');
  assert.match(manifest.icons[1].src, /company_id=5/);
  assert.equal((await request('/branding/icons/icon_512?company_id=5')).headers.get('content-type'), 'image/png');
}));
