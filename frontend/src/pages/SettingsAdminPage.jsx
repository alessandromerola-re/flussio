import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { api, getIsSuperAdmin, getRole, getActiveCompanyId, setActiveCompanyId, setRole } from '../services/api.js';
import { writeCompanies } from '../utils/companyStorage.js';
import { getErrorMessage } from '../utils/errorMessages.js';
import { DEFAULT_BRANDING } from '../utils/defaultBranding.js';
import AppIcon from '../components/AppIcon.jsx';
import { StudioBadge, StudioButton, StudioCard, StudioField, StudioModal } from '../components/studio/index.js';
import { AdminHeader, AdminNotice } from '../components/studio/StudioAdmin.jsx';
import { ThemeSwitch } from '../components/studio/StudioAppearance.jsx';
import '../styles/studio-settings.css';

const maxMb = 20;
const iconVariants = [
  ['favicon', 'favicon', 'pages.settings.variantDefaultFallback'],
  ['apple_touch_icon', 'apple-touch-icon', 'pages.settings.variantDefaultFallback'],
  ['icon_192', '192 × 192', 'pages.settings.variantLogicalFallback'],
  ['icon_512', '512 × 512', 'pages.settings.variantLogicalFallback'],
];

function IconSample({ name, url, fallback, size }) {
  const { t } = useTranslation();
  return <figure>
    <img alt="" src={url || fallback} width={size} height={size} />
    <figcaption>{name}{!url && <small>{t('pages.settings.defaultActive')}</small>}</figcaption>
  </figure>;
}

const SettingsAdminPage = ({ onBrandingChanged }) => {
  const { t } = useTranslation();
  const companyIdPrefix = useId();
  const deleteFormId = useId();
  const [brandingReady, setBrandingReady] = useState(false);
  const [hasLogo, setHasLogo] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const previewUrlRef = useRef('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedIconFile, setSelectedIconFile] = useState(null);
  const [message, setMessage] = useState('');
  const [iconMessage, setIconMessage] = useState('');
  const [error, setError] = useState('');
  const [iconError, setIconError] = useState('');
  const [brandingLoading, setBrandingLoading] = useState(false);
  const [iconsLoading, setIconsLoading] = useState(false);
  const [iconsMeta, setIconsMeta] = useState(null);
  const [faviconPreviewUrl, setFaviconPreviewUrl] = useState('');
  const [applePreviewUrl, setApplePreviewUrl] = useState('');
  const faviconPreviewRef = useRef('');
  const applePreviewRef = useRef('');
  const logoInputRef = useRef(null);
  const iconInputRef = useRef(null);
  const [companies, setCompanies] = useState([]);
  const [companyName, setCompanyName] = useState('');
  const [companySeedDefaults, setCompanySeedDefaults] = useState(true);
  const [companyMessage, setCompanyMessage] = useState('');
  const [companyError, setCompanyError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const actionLock = useRef(false);
  const loadGeneration = useRef(0);
  const lifecycle = useRef(0);
  const mounted = useRef(false);
  const [deletingCompany, setDeletingCompany] = useState(null);
  const [deleteName, setDeleteName] = useState('');
  const isSuperAdmin = getRole() === 'super_admin' || getIsSuperAdmin();

  const loadBranding = async () => {
    if (!mounted.current) return;
    const current = ++loadGeneration.current;
    const data = await api.getBranding();
    if (current !== loadGeneration.current) return;
    const [logo, favicon, apple] = await Promise.all([
      data?.has_logo ? api.downloadBrandLogo() : null,
      data?.icons?.variants?.favicon?.available ? api.downloadBrandIcon('favicon') : null,
      data?.icons?.variants?.apple_touch_icon?.available ? api.downloadBrandIcon('apple-touch-icon') : null,
    ]);
    if (current !== loadGeneration.current) return;
    setHasLogo(Boolean(data?.has_logo));
    setIconsMeta(data?.icons || null);
    for (const [blob, ref, setter] of [[logo, previewUrlRef, setPreviewUrl], [favicon, faviconPreviewRef, setFaviconPreviewUrl], [apple, applePreviewRef, setApplePreviewUrl]]) {
      if (ref.current) URL.revokeObjectURL(ref.current);
      ref.current = blob ? URL.createObjectURL(blob) : '';
      setter(ref.current);
    }
    setBrandingReady(true);
  };

  const loadAll = async () => {
    const current = lifecycle.current;
    setLoading(true);
    setError(''); setCompanyError('');
    await Promise.all([
      loadBranding().catch((loadError) => { if (current === lifecycle.current) setError(getErrorMessage(t, loadError)); }),
      loadCompanies().catch((loadError) => { if (current === lifecycle.current) setCompanyError(getErrorMessage(t, loadError)); }),
    ]);
    if (current === lifecycle.current) setLoading(false);
  };

  const runAction = async (action) => {
    if (actionLock.current) return;
    actionLock.current = true; setBusy(true);
    try { await action(); }
    finally { actionLock.current = false; setBusy(false); }
  };

  useEffect(() => {
    mounted.current = true;
    loadAll();
    return () => {
      mounted.current = false;
      lifecycle.current += 1;
      loadGeneration.current += 1;
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (faviconPreviewRef.current) URL.revokeObjectURL(faviconPreviewRef.current);
      if (applePreviewRef.current) URL.revokeObjectURL(applePreviewRef.current);
    };
  }, []);

  const handleUpload = async () => {
    setError('');
    setMessage('');

    if (!selectedFile) {
      setError(t('errors.NO_FILE'));
      return;
    }

    if (selectedFile.size > maxMb * 1024 * 1024) {
      setError(t('errors.FILE_TOO_LARGE', { maxMb }));
      return;
    }

    setBrandingLoading(true);
    try {
      await api.uploadBrandLogo(selectedFile);
      await loadBranding();
      setSelectedFile(null);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
      setMessage(t('pages.settings.saved'));
      onBrandingChanged?.();
    } catch (uploadError) {
      setError(getErrorMessage(t, uploadError));
    } finally {
      setBrandingLoading(false);
    }
  };


  const loadCompanies = async () => {
    if (!mounted.current || !isSuperAdmin) return;
    const current = lifecycle.current;
    const list = await api.getCompanies();
    if (current !== lifecycle.current) return;
    const available = (list || []).map(company => ({ ...company, role: 'super_admin' }));
    setCompanies(available);
    writeCompanies(available);
    const activeId = getActiveCompanyId();
    if (activeId && !available.some(company => String(company.id) === String(activeId))) {
      setRole(available[0]?.role || 'viewer');
      setActiveCompanyId(available[0]?.id);
    }
  };

  const handleCreateCompany = async () => {
    setCompanyError('');
    setCompanyMessage('');
    if (!companyName.trim()) {
      setCompanyError(t('errors.VALIDATION_MISSING_FIELDS'));
      return;
    }

    try {
      await api.createCompany({ name: companyName.trim(), seed_defaults: companySeedDefaults });
      setCompanyName('');
      await loadCompanies();
      setCompanyMessage(t('pages.settings.companyCreated'));
    } catch (createError) {
      setCompanyError(getErrorMessage(t, createError));
    }
  };


  const handleDeleteCompany = async (company) => {
    setCompanyError('');
    setCompanyMessage('');

    if (deleteName !== company.name) return;

    try {
      await api.deleteCompany(company.id);
      setDeletingCompany(null); setDeleteName('');
      await loadCompanies();
      setCompanyMessage(t('pages.settings.companyDeleted', { name: company.name }));
    } catch (deleteError) {
      setCompanyError(getErrorMessage(t, deleteError));
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(t('adminUx.removeLogoConfirm'))) return;
    setError('');
    setMessage('');
    setBrandingLoading(true);
    try {
      await api.deleteBrandLogo();
      await loadBranding();
      setSelectedFile(null);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
      setMessage(t('pages.settings.deleted'));
      onBrandingChanged?.();
    } catch (deleteError) {
      setError(getErrorMessage(t, deleteError));
    } finally {
      setBrandingLoading(false);
    }
  };

  const handleIconUpload = async () => {
    setIconError('');
    setIconMessage('');
    if (!selectedIconFile) {
      setIconError(t('errors.NO_FILE'));
      return;
    }
    if (selectedIconFile.size > maxMb * 1024 * 1024) {
      setIconError(t('errors.FILE_TOO_LARGE', { maxMb }));
      return;
    }

    setIconsLoading(true);
    try {
      await api.uploadBrandIcons(selectedIconFile);
      await loadBranding();
      setSelectedIconFile(null);
      if (iconInputRef.current) iconInputRef.current.value = '';
      setIconMessage(t('pages.settings.iconSaved'));
      onBrandingChanged?.();
    } catch (uploadError) {
      setIconError(getErrorMessage(t, uploadError));
    } finally {
      setIconsLoading(false);
    }
  };

  const handleIconReset = async () => {
    if (!window.confirm(t('adminUx.resetIconsConfirm'))) return;
    setIconError('');
    setIconMessage('');
    setIconsLoading(true);
    try {
      await api.deleteBrandIcons();
      await loadBranding();
      setSelectedIconFile(null);
      if (iconInputRef.current) iconInputRef.current.value = '';
      setIconMessage(t('pages.settings.iconReset'));
      onBrandingChanged?.();
    } catch (deleteError) {
      setIconError(getErrorMessage(t, deleteError));
    } finally {
      setIconsLoading(false);
    }
  };

  const closeDelete = () => { setDeletingCompany(null); setDeleteName(''); };
  const submit = handler => event => {
    event.preventDefault();
    runAction(handler);
  };
  const retry = <StudioButton icon="arrows-clockwise" onClick={loadAll} disabled={busy || loading}>
    {t('buttons.retry')}
  </StudioButton>;
  const activeCompanyId = getActiveCompanyId();

  return (
    <div className="studio-core studio-surface studio-admin studio-settings">
      <AdminHeader icon="settings" title={t('pages.settings.title')} />
      {loading && <div className="studio-status" role="status">
        <AppIcon name="spinner-gap" className="studio-spinner" />{t('common.loading')}
      </div>}
      <fieldset className="studio-admin-fields settings-layout" disabled={busy || loading}
        aria-label={t('pages.settings.title')}>
        <div className="settings-branding">
          <StudioCard title={<span className="studio-admin-title">
            <AppIcon name="image" />{t('pages.settings.branding')}
          </span>}>
            {brandingReady && <div className="settings-preview settings-logo">
              {previewUrl ? <img src={previewUrl} alt={t('nav.companyLogo')} /> :
                <div className="settings-wordmark">
                  <img src={DEFAULT_BRANDING.variants.favicon.url} width="36" height="36" alt="" />
                  <span>Flussio<b>.</b></span>
                </div>}
            </div>}
            <form onSubmit={submit(handleUpload)}>
              <StudioField label="Logo" ref={logoInputRef} type="file" hint={t('pages.settings.logoHint')}
                accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                onChange={event => setSelectedFile(event.target.files?.[0] || null)} />
              <div className="settings-actions">
                <StudioButton type="submit" variant="primary" icon="upload-simple"
                  disabled={!selectedFile} loading={brandingLoading}>
                  {brandingLoading ? t('common.loading') : t('pages.settings.uploadLogo')}
                </StudioButton>
                {hasLogo && <StudioButton variant="danger" icon="trash" onClick={() => runAction(handleDelete)}
                  disabled={brandingLoading}>{t('pages.settings.removeLogo')}</StudioButton>}
              </div>
            </form>
            {message && <AdminNotice tone="success">{message}</AdminNotice>}
            {error && <AdminNotice tone="danger" action={retry}>{error}</AdminNotice>}
          </StudioCard>

          <StudioCard title={<span className="studio-admin-title">
            <AppIcon name="squares-four" />{t('pages.settings.faviconSectionTitle')}
          </span>} actions={brandingReady && <StudioBadge tone={iconsMeta?.has_custom ? 'brand' : 'neutral'}>
            {t('pages.settings.iconStatus', { status: t(iconsMeta?.has_custom ? 'pages.settings.custom' : 'pages.settings.defaultLabel') })}
          </StudioBadge>}>
            {brandingReady && <div className="settings-preview settings-icons">
              <IconSample url={faviconPreviewUrl} fallback={DEFAULT_BRANDING.variants.favicon.url}
                name={t('pages.settings.browserFavicon')} size={32} />
              <IconSample url={applePreviewUrl} fallback={DEFAULT_BRANDING.variants.apple_touch_icon.url}
                name={t('pages.settings.appleTouchIcon')} size={54} />
            </div>}
            <form onSubmit={submit(handleIconUpload)}>
              <StudioField label={t('pages.settings.iconFile')} hint={t('pages.settings.faviconHint')}
                ref={iconInputRef} type="file" accept="image/png,image/x-icon,.png,.ico"
                onChange={event => setSelectedIconFile(event.target.files?.[0] || null)} />
              <div className="settings-actions">
                <StudioButton type="submit" variant="primary" icon="upload-simple" loading={iconsLoading}
                  disabled={!selectedIconFile}>
                  {iconsLoading ? t('common.loading') : iconsMeta?.has_custom ? t('pages.settings.replaceIcons') : t('pages.settings.uploadIcons')}
                </StudioButton>
                <StudioButton icon="arrow-counter-clockwise" onClick={() => runAction(handleIconReset)}
                  disabled={iconsLoading || !iconsMeta?.has_custom}>{t('pages.settings.restoreDefaultIcons')}</StudioButton>
              </div>
            </form>
            {iconMessage && <AdminNotice tone="success">{iconMessage}</AdminNotice>}
            {iconError && <AdminNotice tone="danger">{iconError}</AdminNotice>}
            {brandingReady && <details className="settings-source">
              <summary>{t('adminUx.advanced')}</summary>
              <dl>
                <div><dt>{t('pages.settings.currentSourceFile')}</dt>
                  <dd>{iconsMeta?.source_file_name || t('pages.settings.noneSourceFile')}</dd></div>
                {iconVariants.map(([id, name, fallback]) => <div key={id}>
                  <dt>{name}</dt>
                  <dd>{t(iconsMeta?.variants?.[id]?.mode === 'file' ? 'pages.settings.variantRealFile' : fallback)}</dd>
                </div>)}
              </dl>
            </details>}
          </StudioCard>
        </div>

        <StudioCard className="settings-import" title={<span className="studio-admin-title">
          <AppIcon name="file-xls" />{t('pages.settings.importMovements')}
        </span>} description={t('adminUx.importHint')} actions={
          <Link className="button" to="/movements"><span>{t('nav.movements')}</span><AppIcon name="arrow-right" /></Link>
        } />

        {isSuperAdmin && <StudioCard className="settings-companies" title={<span className="studio-admin-title">
          <AppIcon name="buildings" />{t('pages.settings.companiesTitle')}
        </span>} description={t('adminUx.companiesHint')}>
          <div className="settings-company-layout">
            <form onSubmit={submit(handleCreateCompany)}>
              <StudioField label={t('pages.settings.companyName')} type="text" value={companyName}
                onChange={event => setCompanyName(event.target.value)} required />
              <label className="settings-seed">
                <input type="checkbox" checked={companySeedDefaults}
                  onChange={event => setCompanySeedDefaults(event.target.checked)} />
                <span>{t('pages.settings.seedDefaults')}</span>
              </label>
              <StudioButton icon="plus" variant="primary" type="submit">{t('pages.settings.createCompany')}</StudioButton>
            </form>
            <div className="settings-company-list">
              {companyMessage && <AdminNotice tone="success">{companyMessage}</AdminNotice>}
              {companyError && !deletingCompany && <AdminNotice tone="danger" action={retry}>{companyError}</AdminNotice>}
              {!loading && !companyError && !companies.length &&
                <AdminNotice tone="info">{t('pages.settings.noCompanies')}</AdminNotice>}
              {companies.length > 0 && <ul>
                {companies.map(company => {
                  const nameId = companyIdPrefix + '-' + company.id;
                  return <li key={company.id}>
                    <div className="settings-company-name">
                      <strong id={nameId}>{company.name}</strong>
                      <span className="studio-muted">#{company.id}</span>
                      {String(activeCompanyId) === String(company.id) &&
                        <StudioBadge tone="brand" icon="check-circle">{t('modules.currentCompany')}</StudioBadge>}
                    </div>
                    <StudioButton variant="danger" icon="trash" aria-haspopup="dialog" aria-describedby={nameId}
                      onClick={() => { setCompanyError(''); setDeletingCompany(company); setDeleteName(''); }}>
                      {t('buttons.delete')}
                    </StudioButton>
                  </li>;
                })}
              </ul>}
            </div>
          </div>
        </StudioCard>}
      </fieldset>
      {isSuperAdmin && deletingCompany && <StudioModal isOpen title={t('buttons.delete')}
        closeLabel={t('pages.movements.closeDialog')} dismissible={!busy} onClose={closeDelete}
        actions={<>
          <StudioButton variant="quiet" disabled={busy} onClick={closeDelete}>{t('buttons.close')}</StudioButton>
          <StudioButton icon="trash" type="submit" form={deleteFormId} variant="danger" loading={busy}
            disabled={deleteName !== deletingCompany.name}>{t('buttons.delete')}</StudioButton>
        </>}>
        <ThemeSwitch compact />
        <form id={deleteFormId} onSubmit={submit(() => handleDeleteCompany(deletingCompany))}>
          <div className="settings-company-name">
            <strong>{deletingCompany.name}</strong><span className="studio-muted">#{deletingCompany.id}</span>
          </div>
          <p className="settings-warning"><AppIcon name="warning" />{t('adminUx.deleteCompanyWarning')}</p>
          <StudioField label={t('adminUx.typeCompanyName')} value={deleteName}
            onChange={event => setDeleteName(event.target.value)} autoComplete="off" disabled={busy} />
          {companyError && <AdminNotice tone="danger">{companyError}</AdminNotice>}
        </form>
      </StudioModal>}
    </div>
  );
};

export default SettingsAdminPage;
