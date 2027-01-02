import { CompanyCapabilitiesProvider, useCompanyCapabilities } from './modules/CompanyCapabilities.jsx';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import routes from './routes.jsx';
import StudioShell from './components/studio/StudioShell.jsx';
import { StudioAppearance, ThemeSwitch } from './components/studio/StudioAppearance.jsx';
import {
  api,
  clearToken,
  getActiveCompanyId,
  getCurrentUser,
  getToken,
  setActiveCompanyId,
  setRole,
} from './services/api.js';
import { setLanguage } from './i18n/index.js';
import StudioButton from './components/studio/StudioButton.jsx';
import StudioNotice from './components/studio/StudioNotice.jsx';
import PageLoader from './components/PageLoader.jsx';
import { applyBrandingIconsToHead } from './utils/brandingIcons.js';
import { bootstrapPublicBrandingIcons } from './services/publicBranding.js';
import { readCompanies } from './utils/companyStorage.js';

const App = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const brandingRequestIdRef = useRef(0);
  const brandingUrlsRef = useRef({ logo: '', favicon: '', appleTouch: '' });
  const [token, setTokenState] = useState(getToken());
  const language = i18n?.resolvedLanguage || i18n?.language || 'it';
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const [brandLogoUrl, setBrandLogoUrl] = useState('');
  const [faviconUrl, setFaviconUrl] = useState(() => document.head.querySelector('link[data-branding-icon="icon"]')?.getAttribute('href') || '');
  const [appleTouchUrl, setAppleTouchUrl] = useState(() => document.head.querySelector('link[data-branding-icon="apple"]')?.getAttribute('href') || '');
  const [manifestUrl, setManifestUrl] = useState(() => document.head.querySelector('link[data-branding-icon="manifest"]')?.getAttribute('href') || '');
  const [companies, setCompanies] = useState(readCompanies);
  const [activeCompanyId, setActiveCompanyIdState] = useState(() => getActiveCompanyId() || '');
  const currentUser = getCurrentUser();
  const modules = useCompanyCapabilities();
  // A new capabilities version remounts Routes. Keep only the saved result across that remount.
  const moduleFeedback = useState(null);
  const [, clearModuleFeedback] = moduleFeedback;
  useEffect(() => { clearModuleFeedback(null); }, [location.pathname, token, activeCompanyId, modules.profile?.role]);

  const loadBrandingAssets = async () => {
    const requestId = ++brandingRequestIdRef.current;
    const requestedToken = getToken();
    const requestedCompanyId = getActiveCompanyId() || '';
    if (!requestedToken) return;

    const isCurrentRequest = () => (
      requestId === brandingRequestIdRef.current
      && getToken() === requestedToken
      && String(getActiveCompanyId() || '') === String(requestedCompanyId)
    );
    const nextUrls = { logo: '', favicon: '', appleTouch: '' };
    const revokeNextUrls = () => {
      Object.values(nextUrls).forEach((url) => {
        if (url) URL.revokeObjectURL?.(url);
      });
    };
    const replaceUrl = (key, url, setter) => {
      const previous = brandingUrlsRef.current[key];
      if (previous && previous !== url) URL.revokeObjectURL?.(previous);
      brandingUrlsRef.current[key] = url;
      setter(url);
    };

    try {
      const branding = await api.getBranding();
      if (!isCurrentRequest()) return;

      const downloads = await Promise.allSettled([
        branding?.has_logo ? api.downloadBrandLogo() : null,
        branding?.icons?.variants?.favicon?.available ? api.downloadBrandIcon('favicon') : null,
        branding?.icons?.variants?.apple_touch_icon?.available ? api.downloadBrandIcon('apple-touch-icon') : null,
      ]);
      const [logoBlob, faviconBlob, appleTouchBlob] = downloads.map(result => result.status === 'fulfilled' ? result.value : null);

      if (logoBlob) nextUrls.logo = URL.createObjectURL(logoBlob);
      if (faviconBlob) nextUrls.favicon = URL.createObjectURL(faviconBlob);
      if (appleTouchBlob) nextUrls.appleTouch = URL.createObjectURL(appleTouchBlob);
      if (!isCurrentRequest()) {
        revokeNextUrls();
        return;
      }

      replaceUrl('logo', nextUrls.logo, setBrandLogoUrl);
      replaceUrl('favicon', nextUrls.favicon, setFaviconUrl);
      replaceUrl('appleTouch', nextUrls.appleTouch, setAppleTouchUrl);

      const version = branding?.icons?.updated_at ? `${requestedCompanyId ? '&' : '?'}v=${encodeURIComponent(branding.icons.updated_at)}` : '';
      setManifestUrl(`/api/public/branding/manifest.webmanifest${requestedCompanyId ? `?company_id=${requestedCompanyId}` : ''}${version}`);
    } catch {
      revokeNextUrls();
      if (!isCurrentRequest()) return;
      replaceUrl('logo', '', setBrandLogoUrl);
      replaceUrl('favicon', '', setFaviconUrl);
      replaceUrl('appleTouch', '', setAppleTouchUrl);
      setManifestUrl('');
    }
  };

  useEffect(() => {
    const changed = () => { setTokenState(getToken()); setCompanies(readCompanies()); setActiveCompanyIdState(getActiveCompanyId() || ''); };
    const companiesChanged = () => setCompanies(readCompanies());
    const storedCompaniesChanged = event => { if (event.key === 'flussio_companies') companiesChanged(); };
    window.addEventListener('flussio-context-change', changed);
    window.addEventListener('flussio-companies-change', companiesChanged);
    window.addEventListener('storage', storedCompaniesChanged);
    return () => {
      window.removeEventListener('flussio-context-change', changed);
      window.removeEventListener('flussio-companies-change', companiesChanged);
      window.removeEventListener('storage', storedCompaniesChanged);
    };
  }, []);

  useEffect(() => {
    loadBrandingAssets();
  }, [token, activeCompanyId]);

  useEffect(() => {
    applyBrandingIconsToHead({ faviconUrl, appleTouchUrl, manifestUrl });
  }, [faviconUrl, appleTouchUrl, manifestUrl]);

  useEffect(() => () => {
    brandingRequestIdRef.current += 1;
    Object.values(brandingUrlsRef.current).forEach((url) => {
      if (url) URL.revokeObjectURL?.(url);
    });
    brandingUrlsRef.current = { logo: '', favicon: '', appleTouch: '' };
  }, []);

  useEffect(() => {
    if (!token) {
      setCompanies([]);
      setActiveCompanyIdState('');
      return;
    }
    setCompanies(readCompanies());
    setActiveCompanyIdState(getActiveCompanyId() || '');
  }, [token]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } finally {
      clearToken();
      setTokenState(null);
      bootstrapPublicBrandingIcons();
      navigate('/login');
    }
  };

  const handleCompanyChange = (event) => {
    const nextCompanyId = event.target.value;
    if (!nextCompanyId || String(nextCompanyId) === String(activeCompanyId)) return;
    const selectedCompany = companies.find((company) => String(company.id) === String(nextCompanyId));
    setActiveCompanyId(nextCompanyId);
    setRole(selectedCompany?.role || 'viewer');
    setActiveCompanyIdState(nextCompanyId);
    // Let the new company's verified profile choose the destination.
    navigate('/');
  };

  const appRoutes = token && !modules.ready ? (
    modules.error ? <StudioNotice tone="danger" action={
      <StudioButton icon="arrow-counter-clockwise" onClick={modules.refresh}>{t('buttons.retry')}</StudioButton>
    }>{t('modules.ui.loadError')}</StudioNotice> : <PageLoader />
  ) : (
    <Suspense fallback={<PageLoader />}>
      <Routes key={token ? modules.scope : 'public'}>
        {routes({ setTokenState, token, profile: modules.profile, moduleFeedback, onBrandingChanged: loadBrandingAssets, brandLogoUrl }).map((route) => (
          <Route key={route.path} path={route.path} element={route.element} />
        ))}
      </Routes>
    </Suspense>
  );

  return (
    <div className="app">
      {token ? (
        <StudioShell companies={companies} companyId={activeCompanyId} onCompanyChange={handleCompanyChange}
          language={language} onLanguageChange={event => setLanguage(event.target.value)}
          email={currentUser.email} logoUrl={brandLogoUrl} onLogout={handleLogout}>
          {appRoutes}
        </StudioShell>
      ) : (
        <>
          <div className="studio-public-theme"><ThemeSwitch /></div>
          {appRoutes}
        </>
      )}
    </div>
  );
};

export default function AppRoot() {
  return <CompanyCapabilitiesProvider><StudioAppearance><App /></StudioAppearance></CompanyCapabilitiesProvider>;
}
