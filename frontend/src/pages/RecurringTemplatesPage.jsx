import StudioCsvImport from '../components/studio/StudioCsvImport.jsx';
import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { canPermission } from '../utils/permissions.js';
import AppIcon from '../components/AppIcon.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import StudioBadge from '../components/studio/StudioBadge.jsx';
import RecurringEditor from '../components/studio/RecurringEditor.jsx';
import '../styles/studio-recurring.css';
import RecurringHistory from '../components/RecurringHistory.jsx';
import { formatTimestampDateIT, formatDateInTimeZone } from '../utils/date.js';
import { getErrorMessage } from '../utils/errorMessages.js';
import { formatCurrency } from '../utils/currency.js';

const initialForm = {
  title: '',
  frequency: 'monthly',
  interval: 1,
  start_date: '',
  end_date: '',
  amount: '',
  movement_type: 'expense',
  account_id: '',
  category_id: '',
  contact_id: '',
  property_id: '',
  job_id: '',
  notes: '',
  is_active: true,
  weekly_anchor_dow: 1,
  yearly_anchor_mm: 1,
  yearly_anchor_dd: 1,
};

const RecurringTemplatesPage = () => {
  const { t } = useTranslation();
  const modules = useCompanyCapabilities();
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [showForm, setShowForm] = useState(false);
  const [history, setHistory] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [generatorEnabled, setGeneratorEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const actionLock = useRef(false);
  const requestId = useRef(0);
  const [templates, setTemplates] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [properties, setProperties] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [pendingTemplateId, setPendingTemplateId] = useState(null);

  const optionalModuleList = promise => promise.catch(failure => {
    if (failure.code === 'MODULE_DISABLED') return [];
    throw failure;
  });

  const loadData = async () => {
    const request = ++requestId.current;
    setLoading(true); setLoadError(null);
    try {
      const [templatesData, categoriesData, contactsData, propertiesData, jobsData, accountsData, generator] = await Promise.all([
        api.getRecurringTemplates(), api.getCategories(), api.getContacts(), modules.can('properties') ? optionalModuleList(api.getProperties()) : Promise.resolve([]),
        modules.can('jobs') ? optionalModuleList(api.getJobs({ active: 0, include_closed: 1 })) : Promise.resolve([]), api.getAccounts(), api.getRecurringStatus(),
      ]);
      if (request !== requestId.current) return;
      setTemplates(templatesData); setCategories(categoriesData); setContacts(contactsData);
      setProperties(propertiesData); setJobs(jobsData); setAccounts(accountsData);
      setGeneratorEnabled(generator.generator_enabled === true);
    } catch (failure) { if (request === requestId.current) setLoadError(failure); }
    finally { if (request === requestId.current) setLoading(false); }
  };

  useEffect(() => {
    loadData();
    return () => { requestId.current += 1; };
  }, []);

  const runAction = async (action) => {
    if (actionLock.current) return;
    actionLock.current = true; setBusy(true); setError(''); setMessage('');
    try { await action(); }
    catch (failure) { setError(getErrorMessage(t, failure)); }
    finally { actionLock.current = false; setBusy(false); }
  };
  const openNew = () => {
    setEditingId(null); setForm({ ...initialForm, start_date: formatDateInTimeZone(new Date()) });
    setError(''); setMessage(''); setShowForm(true);
  };
  const visibleTemplates = templates.filter((item) => {
    const incomplete = !item.account_id || !item.account_name || item.account_is_active === false;
    const matchesStatus = status === 'all' || (status === 'active' && item.is_active) || (status === 'inactive' && !item.is_active) || (status === 'incomplete' && incomplete) || (status === 'suspended' && item.module_suspension);
    return matchesStatus && [item.title, item.account_name, item.contact_name, item.property_name, item.job_title].join(' ').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  });

  const resetForm = () => {
    setForm(initialForm);
    setEditingId(null);
    setShowForm(false);
  };

  const handleSave = async () => {
    setError('');
    setMessage('');

    const payload = {
      ...form,
      interval: Number(form.interval),
      amount: Number(form.amount),
      account_id: form.account_id ? Number(form.account_id) : null,
      category_id: form.category_id ? Number(form.category_id) : null,
      contact_id: form.contact_id ? Number(form.contact_id) : null,
      property_id: form.property_id ? Number(form.property_id) : null,
      job_id: form.job_id ? Number(form.job_id) : null,
      weekly_anchor_dow: form.frequency === 'weekly' ? Number(form.weekly_anchor_dow) : null,
      yearly_anchor_mm: form.frequency === 'yearly' ? Number(form.yearly_anchor_mm) : null,
      yearly_anchor_dd: form.frequency === 'yearly' ? Number(form.yearly_anchor_dd) : null,
    };

    try {
      if (!modules.can('property_links', 'write')) delete payload.property_id;
      if (!modules.can('job_links', 'write')) delete payload.job_id;
      if (editingId) {
        await api.updateRecurringTemplate(editingId, payload);
      } else {
        await api.createRecurringTemplate(payload);
      }
      await loadData();
      resetForm();
      setMessage(t('pages.recurring.saveSuccess'));
    } catch (saveError) {
      setError(getErrorMessage(t, saveError));
    }
  };

  const handleGenerateNow = async (id) => {
    try {
      const result = await api.generateRecurringTemplateNow(id);
      if (result.status === 'skipped') {
        setMessage(result.code && (result.reason === 'module_suspended' || result.reason === 'generator_disabled') ? getErrorMessage(t, { code: result.code }) : t('pages.recurring.skipped'));
      } else {
        setMessage(t('pages.recurring.generated'));
      }
      await loadData();
    } catch (generateError) {
      setError(getErrorMessage(t, generateError));
    }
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
    try {
      const blob = await api.exportEntityCsv('recurring_templates');
      downloadBlob(blob, 'recurring_templates.csv');
    } catch (exportError) {
      setError(getErrorMessage(t, exportError));
    }
  };

  const handleGenerateDue = async () => {
    try {
      const result = await api.generateRecurringDue();
      setMessage(result.code ? getErrorMessage(t, { code: result.code }) : `${t('pages.recurring.generatedDue')}: ${result.created_count} / ${result.skipped_count}`);
      await loadData();
    } catch (generateError) {
      setError(getErrorMessage(t, generateError));
    }
  };

  const handleActiveChange = async (template) => {
    const nextActive = !template.is_active;
    setPendingTemplateId(template.id);
    setError('');
    setTemplates((current) => current.map((item) => item.id === template.id ? { ...item, is_active: nextActive } : item));
    try {
      const updated = await api.setRecurringTemplateActive(template.id, nextActive);
      setTemplates((current) => current.map((item) => item.id === template.id ? { ...item, ...updated } : item));
      setMessage(t(nextActive ? 'pages.recurring.activated' : 'pages.recurring.deactivated'));
    } catch (activeError) {
      setTemplates((current) => current.map((item) => item.id === template.id ? { ...item, is_active: template.is_active } : item));
      setError(getErrorMessage(t, activeError));
    } finally {
      setPendingTemplateId(null);
    }
  };

  const writable = canPermission('write');
  const edit = template => {
    setError('');
    setEditingId(template.id);
    setForm({
      title: template.title || '',
      frequency: template.frequency,
      interval: template.interval,
      start_date: template.start_date ? String(template.start_date).slice(0, 10) : '',
      end_date: template.end_date ? String(template.end_date).slice(0, 10) : '',
      amount: template.amount,
      movement_type: template.movement_type,
      account_id: template.account_id || '',
      category_id: template.category_id || '',
      contact_id: template.contact_id || '',
      property_id: template.property_id || '',
      job_id: template.job_id || '',
      notes: template.notes || '',
      is_active: template.is_active,
      weekly_anchor_dow: template.weekly_anchor_dow || 1,
      yearly_anchor_mm: template.yearly_anchor_mm || 1,
      yearly_anchor_dd: template.yearly_anchor_dd || 1,
    });
    setShowForm(true);
  };

  const confirmGeneration = action => {
    if (window.confirm(t('pages.recurring.confirmGenerate'))) runAction(action);
  };

  return (
    <div className="studio-core studio-surface studio-recurring">
      <header className="studio-core-header">
        <div>
          <div className="studio-core-kicker"><AppIcon name="recurring" size={18} />{t('nav.firstNote')}</div>
          <h1>{t('pages.recurring.title')}</h1>
        </div>
        <div className="studio-core-actions">
          {canPermission('import') && <StudioButton icon="upload-simple" variant="quiet" aria-haspopup="dialog"
            title={t('pages.movements.importCsv')} disabled={busy} onClick={() => setImportOpen(true)}>{t('pages.movements.importCsv')}</StudioButton>}
          {canPermission('export') && <StudioButton icon="download-simple" title={t('buttons.exportCsv')} disabled={busy}
            onClick={() => runAction(handleExportCsv)}>{t('buttons.exportCsv')}</StudioButton>}
          {writable && <StudioButton variant="primary" icon="plus" title={t('buttons.new')} onClick={openNew}
            disabled={loading || Boolean(loadError) || busy}>{t('buttons.new')}</StudioButton>}
        </div>
      </header>

      {message && <div className="recurring-notice" role="status"><AppIcon name="info" />{message}</div>}
      {error && !showForm && <div className="studio-error" role="alert"><AppIcon name="warning" />{error}</div>}
      {importOpen && canPermission('import') && <StudioCsvImport entity="recurring_templates" label={t('pages.recurring.title')}
        onClose={() => setImportOpen(false)} onImported={loadData} />}

      {loading && <p className="studio-status" role="status">{t('common.loading')}</p>}
      {loadError && <div role="alert" className="studio-error">
        <span>{getErrorMessage(t, loadError)}</span>
        <StudioButton icon="arrow-counter-clockwise" onClick={loadData}>{t('buttons.retry')}</StudioButton>
      </div>}
      {!loading && !loadError && <div className="card recurring-generator">
        <div role="status" className={generatorEnabled ? 'positive' : 'muted'}>
          <AppIcon name={generatorEnabled ? 'check-circle' : 'info'} size={23} />
          {t(generatorEnabled ? 'pages.recurring.generatorOn' : 'pages.recurring.generatorOff')}
        </div>
        {writable && <StudioButton icon="arrows-clockwise" disabled={busy || !generatorEnabled}
          onClick={() => confirmGeneration(handleGenerateDue)}>{t('buttons.generateDue')}</StudioButton>}
      </div>}

      <section className="card recurring-list">
        <div className="recurring-tools" role="region" aria-label={t('pages.recurring.filters')}>
          <label>{t('forms.search')}
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <label>{t('pages.registry.status')}
            <select value={status} onChange={event => setStatus(event.target.value)}>
              <option value="all">{t('common.all')}</option>
              <option value="active">{t('labels.active')}</option>
              <option value="inactive">{t('labels.inactive')}</option>
              <option value="incomplete">{t('pages.recurring.incomplete')}</option>
              <option value="suspended">{t('pages.recurring.suspended')}</option>
            </select>
          </label>
          <StudioButton icon="arrow-counter-clockwise" variant="quiet" disabled={!search && status === 'all'}
            onClick={() => { setSearch(''); setStatus('all'); }}>{t('buttons.reset')}</StudioButton>
        </div>
        {!loading && !loadError && <>
          <div className="recurring-heading">
            <h2>{t('pages.recurring.list')}</h2>
            <StudioBadge tone="brand" aria-live="polite">{visibleTemplates.length} / {templates.length}</StudioBadge>
          </div>
          <ul className="recurring-items">
            {visibleTemplates.map(template => {
              const suspended = template.module_suspension;
              const accountUnavailable = !template.account_id || template.account_is_active === false;
              return <li key={template.id}>
                <div className="recurring-info">
                  <div>
                    <h3>{template.title}</h3>
                    <StudioBadge tone={template.is_active ? 'success' : 'neutral'}>{t(template.is_active ? 'labels.active' : 'labels.inactive')}</StudioBadge>
                    {template.recurring_template_id && <span className="muted">#{template.recurring_template_id}</span>}
                  </div>
                  <span><AppIcon name="calendar" size={18} />{t('pages.recurring.' + template.frequency)} · {t('forms.interval')} {template.interval}</span>
                  <span><AppIcon name="clock" size={18} />{t('pages.recurring.nextRun')}: {formatTimestampDateIT(template.next_run_at) || t('common.notSet')}</span>
                </div>
                <div className="recurring-money">
                  <strong className={template.movement_type === 'income' ? 'positive' : 'negative'}>{formatCurrency(template.amount)}</strong>
                  <span>{t('pages.movements.' + template.movement_type)} · {template.account_name || t('pages.recurring.accountMissing')}</span>
                </div>
                {suspended && <div role="status" className="recurring-wide">
                  <p className="error">{t('pages.recurring.suspended')}: {t('modules.names.' + suspended.module)} — {getErrorMessage(t, suspended)}</p>
                  <p className="muted">{t('pages.recurring.moduleSuspensionHint')}</p>
                </div>}
                {(accountUnavailable || !template.account_name) && <p className="error recurring-wide">{t('pages.recurring.incompleteHint')}</p>}
                <div className="recurring-actions recurring-wide">
                  <StudioButton icon="clock-counter-clockwise" onClick={() => setHistory(template)}>{t('pages.recurring.history')}</StudioButton>
                  <Link className="button" to={'/movements?recurring_template_id=' + template.id}>
                    <AppIcon name="movements" />{t('nav.movements')}
                  </Link>
                  {writable && <StudioButton icon="pencil-simple" disabled={busy} onClick={() => edit(template)}>{t('buttons.edit')}</StudioButton>}
                  {writable && <StudioButton icon="arrows-clockwise" disabled={busy || Boolean(suspended) || !generatorEnabled || !template.is_active || accountUnavailable}
                    onClick={() => confirmGeneration(() => handleGenerateNow(template.id))}>{t('buttons.generateNow')}</StudioButton>}
                  {canPermission('delete_sensitive') && <StudioButton variant={template.is_active ? 'danger' : 'quiet'}
                    icon={template.is_active ? 'x-circle' : 'check-circle'} disabled={busy || (!template.is_active && Boolean(suspended))}
                    onClick={() => runAction(() => handleActiveChange(template))}>
                    {pendingTemplateId === template.id ? t('common.loading') : template.is_active ? t('buttons.deactivate') : t('buttons.activate')}
                  </StudioButton>}
                </div>
              </li>;
            })}
          </ul>
          {!visibleTemplates.length && <p className="muted">{t(templates.length ? 'pages.registry.noResults' : 'pages.recurring.empty')}</p>}
        </>}
      </section>
      {showForm && writable && <RecurringEditor editing={Boolean(editingId)} form={form} setForm={setForm} busy={busy} error={error}
        accounts={accounts} categories={categories} contacts={contacts} properties={properties} jobs={jobs}
        onClose={resetForm} onSubmit={event => { event.preventDefault(); runAction(handleSave); }} />}
      {history && <RecurringHistory key={history.id} template={history} onClose={() => setHistory(null)} />}
    </div>
  );
};

export default RecurringTemplatesPage;
