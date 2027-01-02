import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCompanyCapabilities } from '../../modules/CompanyCapabilities.jsx';
import { allowsFinance, allowsRentals, companyHome } from '../../modules/capabilities.js';
import { can, isRecurringEnabled } from '../../utils/permissions.js';
import { rentalHome, rentalSection } from '../../utils/rentalPaths.js';
import { DEFAULT_ICON_URL } from '../../utils/brandingIcons.js';
import AppIcon from '../AppIcon.jsx';
import Modal from '../Modal.jsx';
import { ThemeSwitch } from './StudioAppearance.jsx';

function useNavigation(t, companyId) {
  const { pathname, search } = useLocation();
  const modules = useCompanyCapabilities();
  const verified = modules.ready && String(modules.profile.company_id) === String(companyId);
  const role = verified ? modules.profile.role : '';
  const scope = verified && modules.access_scope;
  const finance = allowsFinance(scope);
  const hasRentals = allowsRentals(scope) && modules.can('properties', 'read');
  const hasJobs = finance && modules.can('jobs', 'read');
  const dashboard = finance && { path: '/dashboard', icon: 'dashboard', label: t('nav.dashboard'), mobile: t('nav.home') };
  const movements = finance && { path: '/movements', icon: 'movements', label: t('nav.firstNote'), full: t('nav.movements'), mobile: t('nav.ledgerShort') };
  const reports = finance && { path: '/reports/advanced', icon: 'reports', label: t('nav.reportsShort'), full: t('nav.reportsAdvanced') };
  const registry = finance && { path: '/registry', icon: 'registry', label: t('nav.registry') };
  const rentals = hasRentals && { path: rentalHome, icon: 'rentals', label: t('rentals.realEstate'), full: t('rentals.title'), mobile: t('nav.realEstateShort') };
  const jobs = hasJobs && { path: '/registry?tab=jobs', icon: 'briefcase', label: t('pages.registry.jobs') };
  const recurring = finance && isRecurringEnabled() && { path: '/recurring', icon: 'recurring', label: t('nav.recurring') };
  const admin = scope === 'all' && can('manage_users', null, role) ? [
    { path: '/users', icon: 'users', label: t('nav.users') },
    { path: '/modules', icon: 'squares-four', label: t('modules.title') },
    { path: '/settings', icon: 'settings', label: t('nav.settings') },
  ] : [];
  const groups = [
    { label: t('nav.firstNote'), items: [dashboard, movements, registry, recurring, reports].filter(Boolean) },
    { label: t('modules.title'), items: [rentals, jobs].filter(Boolean) },
    { label: t('nav.administration'), items: admin },
  ].filter(group => group.items.length);
  const requestedTab = new URLSearchParams(search).get('tab');
  const jobPage = pathname.startsWith('/jobs/') || (pathname === '/registry' && requestedTab === 'jobs');
  const current = (jobs && jobPage && jobs) || (rentals && rentalSection(pathname) && rentals)
    || groups.flatMap(group => group.items).find(item => pathname === item.path || pathname.startsWith(item.path + '/'));
  const desktop = [dashboard, movements, rentals, jobs, reports, registry, recurring].filter(Boolean);
  const mobile = [dashboard, movements, rentals || jobs || registry, reports].filter(Boolean);
  return { groups, desktop, mobile, current, role, home: companyHome(scope) };
}

function CompanyPicker({ companies, companyId, onChange }) {
  const { t } = useTranslation();
  const company = companies.find(item => String(item.id) === String(companyId));
  const multiple = companies.length > 1;
  const name = company?.name || (companyId ? t('common.company') + ' ' + companyId : t('common.company'));
  return (
    <div className={'studio-company' + (multiple ? ' is-selectable' : '')} title={name}>
      <AppIcon name="stack" size={21} />
      <span className="active-company-label">{name}</span>
      {multiple && <>
        <AppIcon name="chevron" size={17} />
        <select aria-label={t('common.company')} value={String(companyId || '')} onChange={onChange}>
          {companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </>}
    </div>
  );
}

function Destination({ item, current, label, onNavigate }) {
  return (
    <Link to={item.path} aria-current={current === item ? 'page' : undefined} onClick={onNavigate}
      className="studio-destination" data-section={item.icon}>
      <AppIcon name={item.icon} size={22} />
      <span>{label || item.label}</span>
    </Link>
  );
}

export default function StudioShell({
  children, companies, companyId, onCompanyChange, language, onLanguageChange, onLogout, logoUrl, email,
}) {
  const { t } = useTranslation();
  const location = useLocation();
  const [panel, setPanel] = useState(null);
  const { groups, desktop, mobile, current, role, home } = useNavigation(t, companyId);
  const close = () => setPanel(null);
  useEffect(() => { setPanel(null); }, [location.key, companyId]);

  const picker = <CompanyPicker companies={companies} companyId={companyId} onChange={event => {
    close();
    onCompanyChange(event);
  }} />;
  const user = <>
    <span className="studio-avatar" aria-hidden="true">{(email || 'F').trim()[0]?.toUpperCase()}</span>
    <span className="studio-profile-copy"><strong>{email || t('common.user')}</strong><small>{role}</small></span>
  </>;
  const menuButton = (mobileBar = false) => (
    <button type="button" className={'studio-destination studio-more' + (current && !(mobileBar ? mobile : desktop).includes(current) ? ' is-current' : '')}
      aria-label={t(mobileBar ? 'nav.more' : 'nav.openMenu')} aria-expanded={panel === 'menu'}
      aria-haspopup="dialog" onClick={() => setPanel('menu')}>
      <AppIcon name={mobileBar ? 'menu' : 'dots-three'} size={22} />
      <span>{t('nav.more')}</span>
    </button>
  );

  const sections = <nav aria-label={t('nav.sections')} className="studio-sections">
    {groups.map(group => <section key={group.label}>
      <h3>{group.label}</h3>
      {group.items.map(item => <Destination key={item.path} item={item} current={current}
        label={item.full || item.label} onNavigate={close} />)}
    </section>)}
  </nav>;
  const account = <section className="studio-preferences">
    <h3>{t('nav.preferences')}</h3>
    {picker}
    <div className="studio-preference-row">
      <span>{t('nav.theme')}</span>
      <ThemeSwitch />
    </div>
    <label className="studio-preference-row">
      {t('common.language')}
      <select value={language} onChange={onLanguageChange}>
        <option value="it">Italiano</option>
        <option value="en">English</option>
      </select>
    </label>
    <button className="studio-sign-out" type="button" onClick={onLogout}>
      <AppIcon name="logout" />{t('nav.logout')}
    </button>
  </section>;

  return (
    <div className="studio-shell">
      <a href="#studio-main" className="studio-skip">{t('nav.skip')}</a>
      <div className="studio-chrome">
        <header className="studio-header">
          <div className="studio-header-inner">
            <Link className="studio-wordmark" to={home} aria-label="Flussio">
              {logoUrl ? <img className="studio-company-logo" src={logoUrl} alt={t('nav.companyLogo')} /> : <>
                <img src={DEFAULT_ICON_URL} width="36" height="36" alt="" />
                <span>Flussio<b>.</b></span>
              </>}
            </Link>
            {picker}
            <div className="studio-header-tools">
              <ThemeSwitch />
              <ThemeSwitch compact />
              <button type="button" className="studio-profile" onClick={() => setPanel('account')}
                aria-label={t('nav.openAccountMenu')} aria-expanded={panel === 'account'} aria-haspopup="dialog">
                {user}<AppIcon name="chevron" size={16} />
              </button>
            </div>
          </div>
        </header>
        <nav className="studio-nav-bar" aria-label={t('nav.sections')}>
          <div className="studio-nav-inner">
            {desktop.map(item => <Destination key={item.path} item={item} current={current} />)}
            {menuButton()}
          </div>
        </nav>
      </div>
      <main className="content studio-page" id="studio-main" tabIndex={-1}
        aria-label={current?.full || current?.label || t('nav.mainContent')}>{children}</main>
      <nav className="studio-bottom" aria-label={t('nav.quickNavigation')}>
        {mobile.map(item => <Destination key={item.path} item={item} current={current} label={item.mobile} />)}
        {menuButton(true)}
      </nav>
      <Modal isOpen={Boolean(panel)} onClose={close} title={t('nav.mainMenu')}
        className="studio-menu" closeLabel={t('nav.closeMenu')} overlayClassName="studio-menu-backdrop">
        <div className="studio-menu-heading">{user}</div>
        {panel === 'account' ? <>{account}{sections}</> : <>{sections}{account}</>}
      </Modal>
    </div>
  );
}
