import StudioCsvImport from '../components/studio/StudioCsvImport.jsx';
import { rentalPaths } from '../utils/rentalPaths.js';
import { DirectoryHeader, DirectoryRow, DirectoryScope } from '../components/SharedDirectory.jsx';
import { directoryIndex, enrichRegistry } from '../utils/directory.js';
import ModuleNotice from '../modules/ModuleNotice.jsx';
import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../services/api.js';
import { canPermission } from '../utils/permissions.js';
import { getErrorMessage } from '../utils/errorMessages.js';
import AppIcon from '../components/AppIcon.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import StudioBadge from '../components/studio/StudioBadge.jsx';
import { RegistryEditor } from '../components/studio/RegistryDialogs.jsx';
import '../styles/studio-components.css';
import '../styles/studio-registry.css';
import { formatCurrency, formatCurrencyFromCents, parseEuroInputToCents } from '../utils/currency.js';
import { buildCategoryRows, filterRegistryItems } from '../utils/registryView.js';

const tabIcons = { accounts: 'wallet', categories: 'tag', contacts: 'address-book', jobs: 'briefcase', properties: 'buildings' };

const initialAccount = { name: '', type: 'cash', opening_balance: 0, is_active: true };
const initialCategory = { name: '', direction: 'income', parent_id: '', color: '#2ecc71', is_active: true };
const initialContact = { name: '', email: '', phone: '', default_category_id: '', is_active: true };
const initialProperty = { external_id: '', name: '', address: '', notes: '', contact_id: '', is_active: true };
const initialJob = {
  code: '',
  title: '',
  notes: '',
  contact_id: '',
  is_closed: false,
  is_active: true,
  expectedRevenue: '',
  expectedCost: '',
  start_date: '',
  end_date: '',
};

const RegistryPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const modules = useCompanyCapabilities();
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const tabCapability = key => key === 'jobs' ? 'jobs' : key === 'properties' ? 'properties' : 'finance';
  const tabAllowed = (key, action = 'read') => modules.can(tabCapability(key), action);
  const [searchParams, setSearchParams] = useSearchParams();
  const hasRentals = modules.access_scope === 'all' && tabAllowed('properties');
  const requested = searchParams.get('tab') || (hasRentals ? 'contacts' : 'jobs');
  const tab = ['jobs', 'properties', 'contacts', 'accounts', 'categories'].includes(requested) && tabAllowed(requested) ? requested : 'accounts';
  const setTab = key => setSearchParams({ tab: key });
  const isUnits = tab === 'properties';
  const isDirectory = isUnits || tab === 'contacts';
  const label = key => t('rentals.' + key);
  const [directoryData, setDirectoryData] = useState();
  const [directoryError, setDirectoryError] = useState(false);
  const [directoryAttempt, retryDirectory] = useState(0);
  const directory = useMemo(() => directoryIndex(directoryData), [directoryData]);
  const companyId = modules.profile?.company_id;
  useEffect(() => {
    let current = true;
    setDirectoryData(undefined);
    setDirectoryError(false);
    if (hasRentals && isDirectory) {
      api.getRentalDirectory().then(data => {
        if (current) setDirectoryData(data);
      }).catch(() => { if (current) setDirectoryError(true); });
    }
    return () => { current = false; };
  }, [companyId, hasRentals, isDirectory, directoryAttempt]);
  const [accounts, setAccounts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [properties, setProperties] = useState([]);
  const [jobs, setJobs] = useState([]);

  const [accountForm, setAccountForm] = useState(initialAccount);
  const [categoryForm, setCategoryForm] = useState(initialCategory);
  const [contactForm, setContactForm] = useState(initialContact);
  const [propertyForm, setPropertyForm] = useState(initialProperty);
  const [jobForm, setJobForm] = useState(initialJob);

  const [editingId, setEditingId] = useState(null);
  const [loadError, setLoadError] = useState('');
  const editorVersion = useRef(0);
  const [createModalTab, setCreateModalTab] = useState('');
  const linkedContact = createModalTab==='contacts' && contacts.find(c=>c.id===editingId)?.rental_party_id;
  const admin=['admin','super_admin'].includes(modules.profile?.role);
  const [importTab, setImportTab] = useState('');
  const [exportLoading, setExportLoading] = useState(false);
  const [loadedTabs, setLoadedTabs] = useState({});
  const [tabErrors, setTabErrors] = useState({});
  const [viewByTab, setViewByTab] = useState({});
  const loadedTabsRef = useRef({});
  const loadingTabsRef = useRef({});
  const translationRef = useRef(t);
  translationRef.current = t;

  const loadTabData = useCallback(async (targetTab, { force = false } = {}) => {
    if (!tabAllowed(targetTab)) return;
    if (loadingTabsRef.current[targetTab] || (!force && loadedTabsRef.current[targetTab])) return;
    loadingTabsRef.current[targetTab] = true;
    setTabErrors((current) => ({ ...current, [targetTab]: '' }));
    setLoadError('');
    try {
      const loaders = {
        accounts: async () => setAccounts(await api.getAccounts()),
        categories: async () => setCategories(await api.getCategories()),
        contacts: async () => setContacts(await api.getContacts()),
        properties: async () => setProperties(await api.getProperties()),
        jobs: async () => setJobs(await api.getJobs({ active: 0, include_closed: 1 })),
      };
      await loaders[targetTab]();
      loadedTabsRef.current[targetTab] = true;
      setLoadedTabs((current) => ({ ...current, [targetTab]: true }));
    } catch (error) {
      setTabErrors((current) => ({ ...current, [targetTab]: getErrorMessage(translationRef.current, error) }));
    } finally {
      loadingTabsRef.current[targetTab] = false;
    }
  }, []);

  useEffect(() => {
    setImportTab('');
    setCreateModalTab('');
    loadTabData(tab);
  }, [tab, loadTabData]);

  const categoryRows = useMemo(() => buildCategoryRows(categories), [categories]);

  const categoryParentOptions = useMemo(() => {
    const byId = new Map(categories.map((cat) => [cat.id, cat]));
    const blockedIds = new Set();
    if (editingId) {
      blockedIds.add(String(editingId));
      categories.forEach((cat) => {
        let cursor = cat;
        const seen = new Set();
        while (cursor?.parent_id && !seen.has(String(cursor.id))) {
          seen.add(String(cursor.id));
          if (String(cursor.parent_id) === String(editingId)) {
            blockedIds.add(String(cat.id));
            break;
          }
          cursor = byId.get(cursor.parent_id);
        }
      });
    }
    const getDepth = (cat) => {
      let depth = 0;
      let cursor = cat;
      while (cursor?.parent_id) {
        cursor = byId.get(cursor.parent_id);
        depth += 1;
        if (depth > 10) break;
      }
      return depth;
    };

    return categoryRows
      .filter((cat) => !blockedIds.has(String(cat.id)))
      .map((cat) => ({ ...cat, depth: Number.isFinite(cat.depth) ? cat.depth : getDepth(cat) }));
  }, [categories, categoryRows, editingId]);

  const currentView = viewByTab[tab] || { search: '', status: 'all', sort: 'name-asc' };
  const updateCurrentView = (patch) => setViewByTab((current) => ({
    ...current,
    [tab]: { search: '', status: 'all', sort: 'name-asc', ...(current[tab] || {}), ...patch },
  }));

  const dataForTab = {
    accounts,
    categories: categoryRows,
    contacts,
    jobs,
    properties,
  };
  const showRoles = tab === 'contacts' && hasRentals && Boolean(directoryData);
  const selectedRole = showRoles ? currentView.role || '' : '';
  const visibleItems = useMemo(() => filterRegistryItems({
    items: enrichRegistry(tab, dataForTab[tab] || [], directory),
    tab,
    ...currentView,
    role: selectedRole,
    categories,
    contacts,
  }), [tab, currentView.search, currentView.status, selectedRole, currentView.sort, accounts, categoryRows, categories, contacts, jobs, properties, directory]);

  const resetForms = () => {
    setAccountForm(initialAccount);
    setCategoryForm(initialCategory);
    setContactForm(initialContact);
    setPropertyForm(initialProperty);
    setJobForm(initialJob);
    setEditingId(null);
  };

  const ensureFormReferences = async (targetTab) => {
    const tasks = [];
    if (targetTab === 'contacts' && !loadedTabs.categories) tasks.push(loadTabData('categories'));
    if ((targetTab === 'properties' || targetTab === 'jobs') && !loadedTabs.contacts) tasks.push(loadTabData('contacts'));
    await Promise.all(tasks);
  };

  const openCreateModal = (targetTab) => {
    if (!tabAllowed(targetTab, 'write')) return;
    resetForms();
    editorVersion.current += 1;
    setCreateModalTab(targetTab);
    void ensureFormReferences(targetTab);
  };

  const openEditModal = (targetTab, id) => {
    if (!tabAllowed(targetTab, 'write')) return;
    setEditingId(id);
    editorVersion.current += 1;
    setCreateModalTab(targetTab);
    void ensureFormReferences(targetTab);
  };

  const editRecord = record => {
    if (tab === 'jobs') {
      setJobForm({
        code: record.code || '',
        title: record.title || record.name || '',
        notes: record.notes || '',
        contact_id: record.contact_id ? String(record.contact_id) : '',
        is_closed: Boolean(record.is_closed),
        is_active: Boolean(record.is_active),
        expectedRevenue: record.expectedRevenueCents != null ? (Number(record.expectedRevenueCents) / 100).toFixed(2) : '',
        expectedCost: record.expectedCostCents != null ? (Number(record.expectedCostCents) / 100).toFixed(2) : '',
        start_date: record.start_date ? String(record.start_date).slice(0, 10) : '',
        end_date: record.end_date ? String(record.end_date).slice(0, 10) : '',
      });
    } else if (tab === 'accounts') {
      setAccountForm({ name: record.name, type: record.type, opening_balance: record.opening_balance,
        is_active: record.is_active });
    } else if (tab === 'categories') {
      setCategoryForm({ name: record.name, direction: record.direction,
        parent_id: record.parent_id ? String(record.parent_id) : '', color: record.color || '#2ecc71',
        is_active: record.is_active });
    } else if (isUnits) {
      setPropertyForm({ external_id: record.external_id || '', name: record.name,
        address: record.address || '', notes: record.notes || '', contact_id: record.contact_id || '',
        is_active: record.is_active });
    } else {
      setContactForm({ name: record.name, email: record.email || '', phone: record.phone || '',
        default_category_id: record.default_category_id || '', is_active: record.is_active });
    }
    openEditModal(tab, record.id);
  };

  const closeCreateModal = () => {
    setCreateModalTab('');
    resetForms();
  };

  const handleCategoryParentChange = (value) => {
    const nextParentId = value || '';
    const selectedParent = categories.find((cat) => String(cat.id) === String(nextParentId));
    setCategoryForm((prev) => ({
      ...prev,
      parent_id: nextParentId,
      direction: selectedParent?.direction || prev.direction,
    }));
  };

  const handleAccountSubmit = async () => {
    if (editingId) {
      await api.updateAccount(editingId, accountForm);
    } else {
      await api.createAccount(accountForm);
    }
  };

  const handleCategorySubmit = async () => {
    const payload = { ...categoryForm, parent_id: categoryForm.parent_id ? Number(categoryForm.parent_id) : null };
    if (editingId) {
      await api.updateCategory(editingId, payload);
    } else {
      await api.createCategory(payload);
    }
  };

  const handleContactSubmit = async () => {
    const payload = {
      ...contactForm,
      default_category_id: contactForm.default_category_id ? Number(contactForm.default_category_id) : null,
    };
    if (editingId) {
      await api.updateContact(editingId, payload);
    } else {
      await api.createContact(payload);
    }
  };

  const handleJobSubmit = async () => {
    const payload = {
      code: jobForm.code?.trim() || null,
      title: jobForm.title?.trim(),
      notes: jobForm.notes?.trim() || null,
      contact_id: jobForm.contact_id ? Number(jobForm.contact_id) : null,
      is_closed: jobForm.is_closed,
      is_active: jobForm.is_active,
      expectedRevenueCents: parseEuroInputToCents(jobForm.expectedRevenue),
      expectedCostCents: parseEuroInputToCents(jobForm.expectedCost),
      start_date: jobForm.start_date || null,
      end_date: jobForm.end_date || null,
    };

    if (editingId) {
      await api.updateJob(editingId, payload);
    } else {
      await api.createJob(payload);
    }
  };

  const handlePropertySubmit = async () => {
    const payload = { ...propertyForm, contact_id: propertyForm.contact_id ? Number(propertyForm.contact_id) : null };
    if (editingId) {
      await api.updateProperty(editingId, payload);
    } else {
      await api.createProperty(payload);
    }
  };

  const forms = {
    accounts: { form: accountForm, setForm: setAccountForm, save: handleAccountSubmit },
    categories: { form: categoryForm, setForm: setCategoryForm, save: handleCategorySubmit },
    contacts: { form: contactForm, setForm: setContactForm, save: handleContactSubmit },
    properties: { form: propertyForm, setForm: setPropertyForm, save: handlePropertySubmit },
    jobs: { form: jobForm, setForm: setJobForm, save: handleJobSubmit },
  };

  const saveCurrentRecord = async () => {
    const version = editorVersion.current;
    await forms[tab].save();
    if (!mounted.current) return;
    // Browser Back can change tabs while a save is still in flight.
    if (version === editorVersion.current) closeCreateModal();
    await loadTabData(tab, { force: true });
  };

  const downloadBlob = (blob, filename) => {
    if (!mounted.current) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = async () => {
    setExportLoading(true);
    try {
      const entity = tab;
      const { blob, headers } = await api.exportEntityCsv(entity);
      const disposition = headers.get('content-disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const fallbackFilename = `flussio_${entity}_${new Date().toISOString().slice(0, 10)}.csv`;
      downloadBlob(blob, match?.[1] || fallbackFilename);
    } catch (error) {
      setLoadError(getErrorMessage(t, error));
    } finally {
      setExportLoading(false);
    }
  };

  const handleDelete = async (type, id) => {
    if (!window.confirm(t('modals.confirmDelete'))) return;
    const actions = {
      accounts: () => api.deleteAccount(id),
      categories: () => api.deleteCategory(id),
      contacts: () => api.deleteContact(id),
      jobs: () => api.deleteJob(id),
      properties: () => api.deleteProperty(id),
    };
    try {
      await actions[type]();
      await loadTabData(type, { force: true });
    } catch (error) {
      setLoadError(error.code === 'RENTAL_LINKED' ? t('rentals.linkedDelete') : getErrorMessage(t, error));
    }
  };

  const tabLabels = {
    accounts: t('pages.registry.accounts'),
    categories: t('pages.registry.categories'),
    contacts: t('pages.registry.contacts'),
    jobs: t('pages.registry.jobs'),
    properties: t('pages.registry.properties'),
  };
  const allItems = dataForTab[tab] || [];
  const hasActiveFilters = Boolean(currentView.search || currentView.status !== 'all' || selectedRole);
  const statusOptions = tab === 'jobs'
    ? [{ value: 'all', label: t('common.all') }, { value: 'open', label: t('labels.jobOpen') }, { value: 'closed', label: t('labels.jobClosed') }, { value: 'inactive', label: t('labels.inactive') }]
    : [{ value: 'all', label: t('common.all') }, { value: 'active', label: t('labels.active') }, { value: 'inactive', label: t('labels.inactive') }];

  const writable = canPermission('write') && tabAllowed(tab, 'write');
  const deletable = canPermission('delete_sensitive') && tabAllowed(tab, 'delete');
  const canImport = canPermission('import') && tabAllowed(tab, 'import');
  const tabs = Object.entries(tabLabels).filter(([key]) => tabAllowed(key));
  const resetFilters = () => updateCurrentView({ search: '', status: 'all', role: '' });
  const editButton = (record, text = t('buttons.edit')) =>
    <StudioButton variant="quiet" icon="pencil-simple" onClick={() => editRecord(record)}>{text}</StudioButton>;
  const deleteButton = record =>
    <StudioButton variant="danger" icon="trash" aria-label={t('buttons.delete')} title={t('buttons.delete')}
      onClick={() => handleDelete(tab, record.id)} />;

  const renderStatus = record => {
    const inactive = record.is_active === false;
    const closed = tab === 'jobs' && record.is_closed;
    return <StudioBadge tone={inactive || closed ? 'neutral' : 'success'}>
      {t(inactive ? 'labels.inactive' : tab !== 'jobs' ? 'labels.active' : closed ? 'labels.jobClosed' : 'labels.jobOpen')}
    </StudioBadge>;
  };

  const renderDirectory = () => (
    <div className="directory-general">
      <DirectoryHeader isUnits={isUnits} label={label} />
      {visibleItems.map(record => {
        const profile = isUnits ? record.unit : record.party;
        const linked = hasRentals && (isUnits ? record.in_rentals : record.rental_party_id);
        const sheet = (isUnits ? rentalPaths.units : rentalPaths.parties) + '?directory=' + record.id;
        const item = !profile ? record : isUnits ? { ...record, ...profile } :
          { ...profile, email: record.email, phone: record.phone, is_active: record.is_active };
        const canActivate = hasRentals && !linked && admin && record.is_active && tabAllowed('properties', 'write');
        const canEdit = writable && (!isUnits || !record.in_rentals || admin);
        const canDelete = deletable && !(isUnits ? record.in_rentals : record.rental_party_id);
        const details = isUnits ? '/registry/properties/' + record.id : null;
        return <div key={record.id} className="directory-record">
          <DirectoryRow {...{ isUnits, item, label }} index={directory}
            to={linked ? sheet : details} alias={!isUnits && record.name}
            fallback={hasRentals ? label(linked ? 'title' : 'generalOnly') : '—'}
            secondary={isUnits ? <>
              {record.contact_name && <small>{t('forms.referenceContact')} · {record.contact_name}</small>}
              {record.notes && <small>{record.notes}</small>}
            </> : record.default_category_name && <small>{t('forms.defaultCategory')} · {record.default_category_name}</small>} />
          <div className="directory-actions">
            {linked && isUnits && <Link to={details}><AppIcon name="notebook" />{label('ledgerSheet')}</Link>}
            {canActivate && <Link to={sheet}>{label('useInRentals')}<AppIcon name="arrow-square-out" /></Link>}
            {canEdit && editButton(record, t(!isUnits && record.rental_party_id ? 'forms.defaultCategory' : 'buttons.edit'))}
            {canDelete && deleteButton(record)}
          </div>
        </div>;
      })}
    </div>
  );

  const renderRow = record => {
    const job = tab === 'jobs';
    const category = tab === 'categories';
    const money = cents => formatCurrencyFromCents(cents) || t('common.notSet');
    const { expectedRevenueCents: revenue, expectedCostCents: cost } = record;
    return <li key={record.id} className={'registry-entry registry-entry--' + tab}>
      <div className="registry-identity" data-depth={category ? record.depth : undefined}
        style={category ? { '--registry-depth': Math.min(record.depth, 8) } : undefined}>
        <div className="registry-heading">
          {category && <span className="registry-dot" style={{ backgroundColor: record.color || '#2ecc71' }} />}
          <strong>{job ? record.title || record.name : record.name}</strong>
          {renderStatus(record)}
        </div>
        {job && <div className="studio-muted">{record.code || '—'}
          {record.is_active === false && ' · ' + t(record.is_closed ? 'labels.jobClosed' : 'labels.jobOpen')}
        </div>}
        {category && <div className="studio-muted">
          {record.depth > 0 && <span>{record.path}</span>}
          <span className="registry-direction">{t('pages.movements.' + record.direction)}</span>
        </div>}
        {tab === 'accounts' && <div className="studio-muted">{t('labels.' + record.type)}</div>}
      </div>
      {tab === 'accounts' && <dl className="registry-metrics">
        <div><dt>{t('forms.openingBalance')}</dt><dd>{formatCurrency(record.opening_balance)}</dd></div>
        <div><dt>{t('forms.currentBalance')}</dt><dd>{formatCurrency(record.balance)}</dd></div>
      </dl>}
      {job && <dl className="registry-metrics">
        <div><dt>{t('pages.jobs.expectedRevenue')}</dt><dd>{money(revenue)}</dd></div>
        <div><dt>{t('pages.jobs.expectedCost')}</dt><dd>{money(cost)}</dd></div>
        <div><dt>{t('pages.jobs.expectedMargin')}</dt>
          <dd>{money(revenue == null || cost == null ? null : Number(revenue) - Number(cost))}</dd>
        </div>
      </dl>}
      {(writable || deletable || job) && <div className="registry-actions">
        {job && <StudioButton icon="eye" onClick={() => navigate('/jobs/' + record.id)}>{t('buttons.details')}</StudioButton>}
        {writable && editButton(record)}
        {deletable && deleteButton(record)}
      </div>}
    </li>;
  };

  const renderResults = () => {
    if (tabErrors[tab]) {
      return <div className="registry-feedback" role="alert">
        <AppIcon name="warning" size={32} />
        <strong>{t('pages.registry.loadError')}</strong>
        <span>{tabErrors[tab]}</span>
        <StudioButton icon="arrows-clockwise" onClick={() => loadTabData(tab, { force: true })}>{t('buttons.retry')}</StudioButton>
      </div>;
    }
    if (!loadedTabs[tab]) {
      return <div className="registry-feedback" role="status">
        <AppIcon name="spinner-gap" className="studio-spinner" size={30} />
        {t('pages.registry.loading', { entity: tabLabels[tab] })}
      </div>;
    }
    if (!visibleItems.length) {
      return <div className="registry-feedback">
        <AppIcon name={hasActiveFilters ? 'magnifying-glass' : tabIcons[tab]} size={36} />
        <h2>{hasActiveFilters ? t('pages.registry.noResults') : t('pages.registry.emptyTitle', { entity: tabLabels[tab] })}</h2>
        <p className="studio-muted">{hasActiveFilters ? t('pages.registry.emptyFiltered') :
          t('pages.registry.emptyDescription', { entity: tabLabels[tab].toLocaleLowerCase() })}</p>
        {hasActiveFilters
          ? <StudioButton icon="arrow-counter-clockwise" onClick={resetFilters}>{t('buttons.reset')}</StudioButton>
          : writable && <StudioButton variant="primary" icon="plus" onClick={() => openCreateModal(tab)}>
            {t('pages.registry.createFirst', { entity: tabLabels[tab] })}
          </StudioButton>}
      </div>;
    }
    return isDirectory ? renderDirectory() : <ul className="registry-list">{visibleItems.map(renderRow)}</ul>;
  };

  return <div className="studio-core studio-surface studio-registry">
    <header className="studio-core-header">
      <div>
        <div className="studio-core-kicker"><AppIcon name="registry" size={18} />{t('pages.registry.title')}</div>
        <h1>{tabLabels[tab]}</h1>
      </div>
      <div className="studio-core-actions">
        {canImport && <StudioButton icon="upload-simple" variant="quiet" title={t('pages.movements.importCsv')}
          onClick={() => setImportTab(tab)}>{t('pages.movements.importCsv')}</StudioButton>}
        {canPermission('export') && tabAllowed(tab, 'export') &&
          <StudioButton icon="download-simple" onClick={handleExportCsv} loading={exportLoading} title={t('buttons.exportCsv')}>
            {t(exportLoading ? 'common.loading' : 'buttons.exportCsv')}
          </StudioButton>}
        {writable && <StudioButton icon="plus" variant="primary" title={t('buttons.new')}
          onClick={() => openCreateModal(tab)}>{t('buttons.new')}</StudioButton>}
      </div>
    </header>

    {loadError && <div role="alert" className="studio-error"><AppIcon name="warning" />{loadError}</div>}

    <nav className="registry-switch" aria-label={t('pages.registry.selectRegistry')}>
      {tabs.map(([key, text]) => <StudioButton key={key} variant="quiet" icon={tabIcons[key]} aria-pressed={tab === key}
        onClick={() => setTab(key)}>{text}</StudioButton>)}
    </nav>
    <label className="registry-picker">
      <span>{t('pages.registry.selectRegistry')}</span>
      <select value={tab} onChange={event => setTab(event.target.value)}>
        {tabs.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>

    {tab === 'jobs' && <ModuleNotice module="jobs" />}
    {isUnits && <ModuleNotice module="real_estate" />}
    {hasRentals && isDirectory && <DirectoryScope {...{ isUnits, label }} />}
    {directoryError && isDirectory && <div role="alert" className="studio-error">
      <AppIcon name="warning" /><span>{label('directoryUnavailable')}</span>
      <StudioButton icon="arrows-clockwise" onClick={() => retryDirectory(n => n + 1)}>{t('buttons.retry')}</StudioButton>
    </div>}

    <div className="studio-card registry-panel">
      <section className={'registry-controls' + (showRoles ? ' registry-roles' : '')} aria-label={t('pages.registry.tools')}>
        <label className="registry-query">
          <span><AppIcon name="magnifying-glass" size={17} />{t('forms.search')}</span>
          <input
            type="search"
            value={currentView.search}
            onChange={(event) => updateCurrentView({ search: event.target.value })}
            placeholder={showRoles ? label('directorySearch') : isUnits && directoryData ? label('searchUnits') :
              t('pages.registry.searchPlaceholder', { entity: tabLabels[tab].toLocaleLowerCase() })}
          />
        </label>
        {showRoles && <label>
          <span>{label('role')}</span>
          <select value={selectedRole} onChange={event => updateCurrentView({ role: event.target.value })}>
            <option value="">{label('allParties')}</option>
            <option value="owner">{label('owners')}</option>
            <option value="tenant">{label('tenants')}</option>
          </select>
        </label>}
        <label>
          <span>{t('pages.registry.status')}</span>
          <select value={currentView.status} onChange={(event) => updateCurrentView({ status: event.target.value })}>
            {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label>
          <span><AppIcon name="arrows-down-up" size={17} />{t('pages.registry.sort')}</span>
          <select value={currentView.sort} onChange={(event) => updateCurrentView({ sort: event.target.value })}>
            <option value="name-asc">{t('pages.registry.sortNameAsc')}</option>
            <option value="name-desc">{t('pages.registry.sortNameDesc')}</option>
            <option value="status">{t('pages.registry.sortStatus')}</option>
          </select>
        </label>
        <div className="registry-tally" aria-live="polite">
          <strong>{visibleItems.length}</strong>
          <span>{t('pages.registry.results', { count: visibleItems.length, total: allItems.length })}</span>
        </div>
      </section>
      {renderResults()}
    </div>

    {canImport && importTab === tab && <StudioCsvImport entity={tab} label={tabLabels[tab]} onClose={() => setImportTab('')}
      onImported={() => loadTabData(tab, { force: true })} />}
    {writable && createModalTab === tab && <RegistryEditor form={forms[tab].form} setForm={forms[tab].setForm} onSave={saveCurrentRecord} tab={tab} editingId={editingId}
      contacts={contacts} categories={tab === 'categories' ? categoryParentOptions : categoryRows}
      linkedContact={linkedContact} onParentChange={handleCategoryParentChange} onClose={closeCreateModal} />}
  </div>;
};

export default RegistryPage;
