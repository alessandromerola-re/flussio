import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import {
  STUDIO_THEME_STORAGE_KEY, readStudioTheme, writeStudioTheme,
  applyStudioTheme, bootstrapStudioTheme, studioThemeHeadScript,
} from '../src/utils/studioTheme.js';

test('theme survives a later bootstrap without touching other storage keys', () => {
  const entries = new Map([['flussio_lang', 'en']]);
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const attributes = new Map();
  const target = { setAttribute: (key, value) => attributes.set(key, value) };
  applyStudioTheme('dark', { target, persist: true, storage });
  assert.equal(bootstrapStudioTheme({ target, storage }), 'dark');
  assert.equal(attributes.get('data-studio-theme'), 'dark');
  assert.equal(entries.get(STUDIO_THEME_STORAGE_KEY), 'dark');
  assert.equal(entries.get('flussio_lang'), 'en');
  assert.equal(writeStudioTheme('unexpected', { storage }), false);
  assert.equal(entries.get(STUDIO_THEME_STORAGE_KEY), 'dark');
});

test('blocked storage, missing storage and invalid stored values remain usable', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  assert.equal(readStudioTheme({ storage: blocked }), 'light');
  assert.equal(readStudioTheme({ storage: null, fallback: 'dark' }), 'dark');
  assert.equal(readStudioTheme({ storage: { getItem: () => 'purple' } }), 'light');
  assert.equal(writeStudioTheme('dark', { storage: blocked }), false);
  assert.equal(writeStudioTheme('dark', { storage: null }), false);
  const values = {};
  assert.equal(applyStudioTheme('dark', { target: { setAttribute: (key, value) => { values[key] = value; } }, persist: true, storage: blocked }), 'dark');
  assert.equal(values['data-studio-theme'], 'dark');
});

test('head initializer applies the preference before render and tolerates a throwing storage getter', () => {
  for (const stored of ['dark', 'light', 'invalid', null]) {
    const values = {};
    runInNewContext(studioThemeHeadScript(), {
      localStorage: { getItem: () => stored },
      document: { documentElement: { setAttribute: (key, value) => { values[key] = value; } } },
    });
    assert.equal(values['data-studio-theme'], stored === 'dark' ? 'dark' : 'light');
  }
  const values = {};
  const scope = { document: { documentElement: { setAttribute: (key, value) => { values[key] = value; } } } };
  Object.defineProperty(scope, 'localStorage', { get() { throw new Error('denied'); } });
  assert.doesNotThrow(() => runInNewContext(studioThemeHeadScript(), scope));
  assert.equal(values['data-studio-theme'], 'light');
});

test('both entry points apply the saved theme before rendering', async () => {
  const preview = await readFile(new URL('../dev/studio.html', import.meta.url), 'utf8');
  const production = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(preview.includes(studioThemeHeadScript()));
  assert.ok(production.includes(studioThemeHeadScript()));
  assert.ok(production.indexOf(studioThemeHeadScript()) < production.indexOf('<body>'));
});
