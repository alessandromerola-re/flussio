export const STUDIO_THEME_STORAGE_KEY = 'flussio_studio_theme_v1';
export const STUDIO_THEMES = Object.freeze(['light', 'dark']);

export function normalizeStudioTheme(theme, fallback = 'light') {
  return STUDIO_THEMES.includes(theme) ? theme : STUDIO_THEMES.includes(fallback) ? fallback : 'light';
}

function browserStorage() {
  try { return typeof window === 'undefined' ? null : window.localStorage; }
  catch { return null; }
}

export function readStudioTheme({ storage = browserStorage(), fallback = 'light' } = {}) {
  try { return normalizeStudioTheme(storage?.getItem(STUDIO_THEME_STORAGE_KEY), fallback); }
  catch { return normalizeStudioTheme(fallback); }
}

export function writeStudioTheme(theme, { storage = browserStorage() } = {}) {
  if (!STUDIO_THEMES.includes(theme)) return false;
  try {
    if (!storage) return false;
    storage.setItem(STUDIO_THEME_STORAGE_KEY, theme);
    return true;
  } catch { return false; }
}

// Call synchronously before rendering a migrated Studio surface. Importing this
// module alone has no side effects on the legacy application or its preference.
export function applyStudioTheme(theme, { target, persist = false, storage } = {}) {
  const resolved = normalizeStudioTheme(theme);
  target?.setAttribute('data-studio-theme', resolved);
  if (persist) writeStudioTheme(resolved, { storage });
  return resolved;
}

export function bootstrapStudioTheme({ target, storage, fallback = 'light' } = {}) {
  return applyStudioTheme(readStudioTheme({ storage, fallback }), { target });
}

// For a future migrated document's head, before styles paint. No script is
// installed in the production index during STU-1. The key stays centralized.
export function studioThemeHeadScript() {
  return '(function(){var t="light";try{var s=localStorage.getItem(' +
    JSON.stringify(STUDIO_THEME_STORAGE_KEY) +
    ');if(s==="light"||s==="dark")t=s;}catch(e){}document.documentElement.setAttribute("data-studio-theme",t);}());';
}
