import { DEFAULT_BRANDING } from './defaultBranding.js';

export const DEFAULT_ICON_URL = DEFAULT_BRANDING.variants.favicon.url;
// Kept as a compatibility alias for callers of the previous helper.
export const DEFAULT_ICON_DATA_URL = DEFAULT_ICON_URL;

const iconMime = (url, supplied = '') => {
  const allowed = new Set(['image/svg+xml', 'image/png', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/ico']);
  if (allowed.has(supplied)) return supplied;
  if (/^data:image\/(svg\+xml|png|x-icon|vnd\.microsoft\.icon|ico)[;,]/i.test(url)) return url.slice(5).split(/[;,]/)[0];
  if (/\.svg(?:[?#]|$)/i.test(url)) return 'image/svg+xml';
  if (/\.png(?:[?#]|$)/i.test(url)) return 'image/png';
  if (/\.ico(?:[?#]|$)/i.test(url)) return 'image/x-icon';
  return '';
};

export const applyBrandingIconsToHead = ({ faviconUrl = '', appleTouchUrl = '', manifestUrl = '', faviconType = '', appleTouchType = '' } = {}) => {
  const head = document.head;
  if (!head) return;
  const favicon = faviconUrl || DEFAULT_ICON_URL;
  const hasCustomFavicon = Boolean(faviconUrl && faviconUrl !== DEFAULT_ICON_URL);
  const apple = appleTouchUrl || DEFAULT_BRANDING.variants.apple_touch_icon.url;
  const links = [
    { key: 'icon', rel: 'icon', href: favicon, type: iconMime(favicon, faviconType) },
    { key: 'shortcut', rel: 'shortcut icon', href: hasCustomFavicon ? faviconUrl : DEFAULT_BRANDING.shortcutIconUrl, type: hasCustomFavicon ? iconMime(faviconUrl, faviconType) : 'image/x-icon' },
    { key: 'apple', rel: 'apple-touch-icon', href: apple, type: iconMime(apple, appleTouchType) },
    { key: 'manifest', rel: 'manifest', href: manifestUrl || DEFAULT_BRANDING.manifestUrl, type: 'application/manifest+json' },
  ];

  links.forEach(({ key, rel, href, type }) => {
    let node = head.querySelector(`link[data-branding-icon="${key}"]`);
    if (!node) {
      node = document.createElement('link');
      node.setAttribute('data-branding-icon', key);
      head.appendChild(node);
    }
    node.setAttribute('rel', rel);
    node.setAttribute('href', href);
    // Unknown protected blob/public URLs must not be labelled as SVG.
    if (type) node.setAttribute('type', type);
    else node.removeAttribute('type');
    if (key === 'apple' && apple === DEFAULT_BRANDING.variants.apple_touch_icon.url) node.setAttribute('sizes', '180x180');
    else node.removeAttribute('sizes');
  });
};
