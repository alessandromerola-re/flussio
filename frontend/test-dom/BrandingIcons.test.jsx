import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { applyBrandingIconsToHead } from '../src/utils/brandingIcons.js';
import { DEFAULT_BRANDING } from '../src/utils/defaultBranding.js';
import { bootstrapPublicBrandingIcons } from '../src/services/publicBranding.js';

const icon = key => document.head.querySelector(`link[data-branding-icon="${key}"]`);

beforeEach(() => {
  document.head.querySelectorAll('[data-branding-icon]').forEach(node => node.remove());
  localStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Studio branding defaults and company overrides', () => {
  it('retains the ICO shortcut after public bootstrap explicitly supplies the default SVG', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ icons: { variants: DEFAULT_BRANDING.variants }, manifest_url: DEFAULT_BRANDING.manifestUrl }) }));
    await bootstrapPublicBrandingIcons();
    expect(icon('icon').getAttribute('href')).toBe(DEFAULT_BRANDING.variants.favicon.url);
    expect(icon('icon').getAttribute('type')).toBe('image/svg+xml');
    expect(icon('shortcut').getAttribute('href')).toBe(DEFAULT_BRANDING.shortcutIconUrl);
    expect(icon('shortcut').getAttribute('type')).toBe('image/x-icon');
  });

  it('creates one set of real defaults and keeps the Apple icon independent of a custom ICO', () => {
    applyBrandingIconsToHead();
    expect(icon('icon').getAttribute('href')).toBe(DEFAULT_BRANDING.variants.favicon.url);
    expect(icon('apple').getAttribute('href')).toMatch(/apple-touch-icon\.png$/);
    expect(icon('manifest').getAttribute('href')).toMatch(/manifest\.webmanifest$/);
    applyBrandingIconsToHead({ faviconUrl: '/own.ico' });
    expect(icon('icon').getAttribute('type')).toBe('image/x-icon');
    expect(icon('shortcut').getAttribute('href')).toBe('/own.ico');
    expect(icon('apple').getAttribute('href')).toBe(DEFAULT_BRANDING.variants.apple_touch_icon.url);
    expect(document.head.querySelectorAll('[data-branding-icon]').length).toBe(4);
  });

  it('uses the supplied PNG MIME for public URLs and removes stale SVG hints for blob URLs', () => {
    applyBrandingIconsToHead();
    applyBrandingIconsToHead({ faviconUrl: '/api/public/branding/icons/favicon?company_id=2', faviconType: 'image/png', appleTouchUrl: '/apple.png' });
    expect(icon('icon').getAttribute('type')).toBe('image/png');
    expect(icon('apple').getAttribute('href')).toBe('/apple.png');
    expect(icon('apple').hasAttribute('sizes')).toBe(false);
    applyBrandingIconsToHead({ faviconUrl: 'blob:http://localhost/custom' });
    expect(icon('icon').hasAttribute('type')).toBe(false);
    applyBrandingIconsToHead();
    expect(icon('icon').getAttribute('type')).toBe('image/svg+xml');
    expect(icon('apple').getAttribute('sizes')).toBe('180x180');
  });

  it('preserves public company selection and uses independently supplied variants', async () => {
    localStorage.setItem('flussio_company_id', '8');
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ icons: { variants: {
      favicon: { url: '/api/custom/favicon', mime_type: 'image/png' },
    } }, manifest_url: '/api/public/branding/manifest.webmanifest?company_id=8' }) });
    vi.stubGlobal('fetch', request);
    await bootstrapPublicBrandingIcons();
    expect(request).toHaveBeenCalledWith('/api/public/branding?company_id=8');
    expect(icon('icon').getAttribute('type')).toBe('image/png');
    expect(icon('apple').getAttribute('href')).toBe(DEFAULT_BRANDING.variants.apple_touch_icon.url);
    expect(icon('manifest').getAttribute('href')).toContain('company_id=8');
  });

  it.each(['HTTP error', 'network error'])('restores complete static defaults after %s', async mode => {
    applyBrandingIconsToHead({ faviconUrl: '/custom.ico', appleTouchUrl: '/custom.png', manifestUrl: '/old-manifest' });
    vi.stubGlobal('fetch', mode === 'HTTP error' ? vi.fn().mockResolvedValue({ ok: false }) : vi.fn().mockRejectedValue(new Error('offline')));
    await bootstrapPublicBrandingIcons();
    expect(icon('icon').getAttribute('href')).toBe(DEFAULT_BRANDING.variants.favicon.url);
    expect(icon('apple').getAttribute('href')).toBe(DEFAULT_BRANDING.variants.apple_touch_icon.url);
    expect(icon('manifest').getAttribute('href')).toBe(DEFAULT_BRANDING.manifestUrl);
  });

  it('retains the existing default company behavior when no valid company is stored', async () => {
    localStorage.setItem('flussio_company_id', 'invalid');
    const request = vi.fn().mockResolvedValue({ ok: false }); vi.stubGlobal('fetch', request);
    await bootstrapPublicBrandingIcons();
    expect(request).toHaveBeenCalledWith('/api/public/branding');
  });
});
