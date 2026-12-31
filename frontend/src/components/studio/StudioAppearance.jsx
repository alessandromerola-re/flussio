import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { STUDIO_THEME_STORAGE_KEY, applyStudioTheme, readStudioTheme } from '../../utils/studioTheme.js';
import { StudioThemeContext } from './StudioThemeContext.js';
import AppIcon from '../AppIcon.jsx';

const ChangeTheme = createContext(null);

// The route tree is passed as children. A theme change never changes its key,
// re-runs authentication or replaces the active form.
export function StudioAppearance({ children }) {
  const [theme, setTheme] = useState(() => readStudioTheme());

  useLayoutEffect(() => {
    applyStudioTheme(theme, { target: document.documentElement });
  }, [theme]);

  useEffect(() => {
    const sync = event => {
      if (event.key === STUDIO_THEME_STORAGE_KEY || event.key === null) setTheme(readStudioTheme());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const select = next => setTheme(applyStudioTheme(next, { target: document.documentElement, persist: true }));
  return (
    <StudioThemeContext.Provider value={theme}>
      <ChangeTheme.Provider value={select}>{children}</ChangeTheme.Provider>
    </StudioThemeContext.Provider>
  );
}

export function ThemeSwitch({ compact = false }) {
  const { t } = useTranslation();
  const theme = useContext(StudioThemeContext);
  const select = useContext(ChangeTheme);
  if (!select) return null;
  const dark = theme === 'dark';
  if (compact) {
    const label = t(dark ? 'nav.useLight' : 'nav.useDark');
    return (
      <button className="studio-theme-toggle" type="button" aria-label={label} title={label}
        onClick={() => select(dark ? 'light' : 'dark')}>
        <AppIcon name={dark ? 'sun' : 'moon'} size={23} />
      </button>
    );
  }
  return (
    <div className="studio-theme-options" role="group" aria-label={t('nav.theme')}>
      {['light', 'dark'].map(value => (
        <button type="button" key={value} aria-pressed={theme === value} onClick={() => select(value)}>
          <AppIcon name={value === 'light' ? 'sun' : 'moon'} size={20} />
          <span>{t('nav.' + value)}</span>
        </button>
      ))}
    </div>
  );
}
