import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import ReportChart from '../components/ReportChart.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getErrorMessage } from '../utils/errorMessages.js';
import { api } from '../services/api.js';
import { canPermission } from '../utils/permissions.js';
import { ADV_REPORT_TEMPLATES } from '../utils/advancedReportTemplates.js';
import { reportDrilldownParams } from '../utils/reportDrilldown.js';
import { formatCurrencyFromCents } from '../utils/currency.js';
import { formatDateInTimeZone, formatDateIT } from '../utils/date.js';

const metricOptions = ['income_sum_cents', 'expense_sum_cents', 'net_sum_cents', 'count', 'avg_abs_cents'];
const groupOptions = ['month', 'day', 'week', 'quarter', 'year', 'category', 'account', 'contact', 'job', 'property', 'type', 'recurring'];
const timeBuckets = new Set(['month', 'day', 'week', 'quarter', 'year']);

const toIsoDate = formatDateInTimeZone;
const getLast30Range = () => {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 30);
  return { dateFrom: toIsoDate(from), dateTo: toIsoDate(to) };
};
const getCurrentMonthRange = () => {
  const now = new Date();
  return { dateFrom: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)), dateTo: toIsoDate(now) };
};
const getYtdRange = () => {
  const now = new Date();
  return { dateFrom: toIsoDate(new Date(now.getFullYear(), 0, 1)), dateTo: toIsoDate(now) };
};

const applyPreset = (preset) => {
  if (preset === 'current_month') return getCurrentMonthRange();
  if (preset === 'ytd') return getYtdRange();
  return getLast30Range();
};

const baseSpec = {
  ...getLast30Range(),
  filters: {
    type: 'all',
    accountId: null,
    categoryId: null,
    includeCategoryChildren: true,
    contactId: null,
    jobId: null,
    propertyId: null,
    text: '',
    isRecurring: null,
    hasAttachments: null,
  },
  groupBy: ['month'],
  metrics: ['income_sum_cents', 'expense_sum_cents', 'net_sum_cents', 'count'],
  limit: 200,
};

const dimensionLabelKey = {
  bucket: 'pages.reportsAdvanced.columns.bucket',
  category_name: 'pages.reportsAdvanced.columns.category',
  account_name: 'pages.reportsAdvanced.columns.account',
  contact_name: 'pages.reportsAdvanced.columns.contact',
  job_title: 'pages.reportsAdvanced.columns.job',
  property_name: 'pages.reportsAdvanced.columns.property',
  type: 'pages.reportsAdvanced.columns.type',
  recurring: 'pages.reportsAdvanced.columns.recurring',
};

const toBooleanFilterValue = (value) => {
  if (value === '1') return true;
  if (value === '0') return false;
  return null;
};
const toBooleanFilterSelect = (value) => (value === true ? '1' : value === false ? '0' : '');

const formatEuro = (cents) => formatCurrencyFromCents(Number(cents || 0)) || formatCurrencyFromCents(0);

const AdvancedReportsPage = () => {
  const { t } = useTranslation();
  const modules = useCompanyCapabilities();
  const dimensionAllowed = dimension => dimension === 'job' ? modules.can('job_reports') : dimension === 'property' ? modules.can('property_reports') : true;
  const navigate = useNavigate();

  const [spec, setSpec] = useState(baseSpec);
  const [result, setResult] = useState(null);
  const [savedReports, setSavedReports] = useState([]);
  const [savedSearch, setSavedSearch] = useState('');
  const [selectedSavedId, setSelectedSavedId] = useState('');
  const [savedName, setSavedName] = useState('');
  const [savedShared, setSavedShared] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lookups, setLookups] = useState({ accounts: [], categories: [], contacts: [], jobs: [], properties: [] });
  const [chartConfig, setChartConfig] = useState({ type: 'line', x: 'month', series: ['net_sum_cents'] });
  const requestGeneration = useRef(0);
  const exportLock = useRef(false);
  const [exporting, setExporting] = useState(false);
  useEffect(() => () => { requestGeneration.current += 1; }, []);

  const canExport = canPermission('export');

  const optionalList = promise => promise.catch(error => { if (error.code === 'MODULE_DISABLED') return []; throw error; });
  const loadLookups = async () => {
    const [accounts, categories, contacts, jobs, properties] = await Promise.all([
      api.getAccounts(),
      api.getCategories(),
      api.getContacts(),
      modules.can('jobs') ? optionalList(api.getJobs()) : Promise.resolve([]),
      modules.can('properties') ? optionalList(api.getProperties()) : Promise.resolve([]),
    ]);
    setLookups({ accounts, categories, contacts, jobs, properties });
  };

  const loadSaved = async () => {
    const list = await api.listSavedReports();
    setSavedReports(Array.isArray(list) ? list : []);
  };

  useEffect(() => {
    const init = async () => {
      const [lookupsResult, savedResult] = await Promise.allSettled([loadLookups(), loadSaved()]);
      if (lookupsResult.status === 'rejected') setError(t('errors.SERVER_ERROR'));
      if (savedResult.status === 'rejected') setError(t('errors.SERVER_ERROR'));
    };
    init();
  }, [t]);

  const runReport = async (nextSpec = spec, nextChart = chartConfig) => {
    if (!modules.reportAllowed(nextSpec)) { setError(t('errors.MODULE_DISABLED')); return; }
    const current = ++requestGeneration.current;
    const submitted = JSON.parse(JSON.stringify(nextSpec));
    setError('');
    setLoading(true);
    setResult(null);
    try {
      const response = await api.runAdvancedReport(submitted);
      if (current !== requestGeneration.current) return;
      setSpec((draft) => JSON.stringify(draft) === JSON.stringify(submitted) ? response.spec : draft);
      setChartConfig(nextChart);
      setResult({ ...response, receivedAt: new Date().toISOString() });
    } catch (error) {
      if (current === requestGeneration.current) setError(error.code === 'REPORT_SNAPSHOT_EXPIRED' || error.message === 'snapshot' ? t('reportsSnapshot.expired') : getErrorMessage(t, error));
    } finally {
      if (current === requestGeneration.current) setLoading(false);
    }
  };

  const applyReadyTemplate = async (template) => {
    const range = applyPreset(template.defaultPreset);
    const nextSpec = {
      ...template.spec,
      dateFrom: template.spec.dateFrom === '__START__' ? range.dateFrom : template.spec.dateFrom,
      dateTo: template.spec.dateTo === '__END__' ? range.dateTo : template.spec.dateTo,
      filters: { ...baseSpec.filters, ...(template.spec.filters || {}) },
      sort: { by: template.tableDefaults.sortBy, dir: template.tableDefaults.sortDir },
      limit: template.tableDefaults.limit,
    };

    setSpec(nextSpec);
    await runReport(nextSpec, template.chart);
  };

  const handleMetricToggle = (metric) => {
    setSpec((prev) => {
      const has = prev.metrics.includes(metric);
      const nextMetrics = has ? prev.metrics.filter((m) => m !== metric) : [...prev.metrics, metric];
      return { ...prev, metrics: nextMetrics.length ? nextMetrics : ['count'] };
    });
  };

  const handleDrilldown = (row, previous = false) => {
    if (!result) return;
    try { navigate(`/movements?${reportDrilldownParams(result.spec, row, previous).toString()}`); }
    catch { setError(t('errors.SERVER_ERROR')); }
  };

  const exportCsv = async () => {
    if (!result || loading || exportLock.current) return;
    const current = requestGeneration.current;
    exportLock.current = true;
    setExporting(true); setError('');
    try {
    if (!result.export_snapshot?.id) throw new Error('snapshot');
    const { blob, headers } = await api.exportAdvancedReportCsv({ snapshot_id: result.export_snapshot.id });
    if (current !== requestGeneration.current) return;
    const disposition = headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const filename = match?.[1] || `flussio_report_advanced_${new Date().toISOString().slice(0, 10)}.csv`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    } catch (error) {
      if (current === requestGeneration.current) setError(error.code === 'REPORT_SNAPSHOT_EXPIRED' || error.message === 'snapshot' ? t('reportsSnapshot.expired') : getErrorMessage(t, error));
    } finally {
      exportLock.current = false;
      setExporting(false);
    }
  };

  const saveReport = async () => {
    if (!savedName.trim()) return;
    try {
    const payload = { name: savedName.trim(), spec_json: spec, is_shared: savedShared };
    if (selectedSavedId) {
      if (!window.confirm('Aggiornare consapevolmente il report selezionato?')) return;
      await api.updateSavedReport(selectedSavedId, payload);
    }
    else await api.createSavedReport(payload);
    await loadSaved();
    } catch (error) { setError(getErrorMessage(t, error)); }
  };

  const startNewReport = () => {
    setSelectedSavedId('');
    setSavedName('');
    setSavedShared(false);
  };

  const loadSavedSpec = async (saved) => {
    if (saved.module_access?.allowed === false || !modules.reportAllowed(saved.spec_json)) { setError(getErrorMessage(t, saved.module_access || { code: 'MODULE_DISABLED' })); return; }
    setSelectedSavedId(saved.id);
    setSavedName(saved.name);
    setSavedShared(Boolean(saved.is_shared));
    setSpec(saved.spec_json || baseSpec);
    if (saved.spec_json) await runReport(saved.spec_json);
  };

  const deleteSaved = async () => {
    if (!selectedSavedId || !window.confirm(t('modals.confirmDelete'))) return;
    try {
    await api.deleteSavedReport(selectedSavedId);
    setSelectedSavedId('');
    setSavedName('');
    setSavedShared(false);
    await loadSaved();
    } catch (error) { setError(getErrorMessage(t, error)); }
  };

  const rows = result?.rows || [];
  const totals = result?.totals;
  const appliedSpec = result?.spec;
  const unappliedChanges = Boolean(result && JSON.stringify(spec) !== JSON.stringify(appliedSpec));
  const missingDimensions = (row) => (appliedSpec?.groupBy || []).some((dimension) => ['category', 'account', 'contact', 'job', 'property'].includes(dimension) && row[`${dimension}_id`] == null);
  const groupBy1 = spec.groupBy[0] || '';
  const groupBy2Options = useMemo(
    () => groupOptions.filter(dimensionAllowed).filter((option) => option !== groupBy1 && !(timeBuckets.has(groupBy1) && timeBuckets.has(option))),
    [groupBy1, modules.scope]
  );

  const columns = useMemo(() => {
    if (result?.columns) return result.columns;
    const dims = [];
    if (rows[0]?.bucket != null) dims.push('bucket');
    if (rows[0]?.category_name != null) dims.push('category_name');
    if (rows[0]?.account_name != null) dims.push('account_name');
    if (rows[0]?.contact_name != null) dims.push('contact_name');
    if (rows[0]?.job_title != null) dims.push('job_title');
    if (rows[0]?.property_name != null) dims.push('property_name');
    if (rows[0]?.type != null) dims.push('type');
    if (rows[0]?.recurring != null) dims.push('recurring');
    return [...dims, ...(appliedSpec?.metrics || [])];
  }, [rows, appliedSpec, result]);

  const renderGroupOptionLabel = (value) => t(`pages.reportsAdvanced.groupOptions.${value}`, value);
  const renderMetricLabel = (value) => t(`pages.reportsAdvanced.metrics.${value}`, value);
  const renderColumnLabel = (value) => result?.columns ? t(`reportComparison.${value}`, value) : (value.includes('cents') || value === 'count' ? renderMetricLabel(value) : t(dimensionLabelKey[value] || value, value));

  const special = spec.reportKind && spec.reportKind !== 'standard';
  const budget = spec.reportKind === 'budget';
  const renderCell = (row, col) => row[col] == null ? '—' : col.includes('cents') ? formatEuro(row[col]) : col.endsWith('_pct') ? `${row[col]}%` : col === 'dimension' ? renderGroupOptionLabel(row[col]) : col.endsWith('_from') || col.endsWith('_to') ? formatDateIT(row[col]) : String(row[col]);

  return (
    <div className="page reports-page">
      <div className="page-header"><h1>{t('pages.reportsAdvanced.title')}</h1></div>
      {error && <div className="error" role="alert">{error}</div>}
      {loading && <p role="status">{t('common.loading')}</p>}
      {unappliedChanges && <p className="warning" role="status">{t('reportsIntegrity.unapplied')}</p>}

      <div className="card report-ready-card">
        <h2>{t('pages.reportsAdvanced.readyReports')}</h2>
        <div className="list report-template-grid">
          {ADV_REPORT_TEMPLATES.map((template) => (
            <button key={template.key} type="button" disabled={!modules.reportAllowed(template.spec)} title={!modules.reportAllowed(template.spec) ? t('modules.ui.unavailable') : undefined} className="list-item" onClick={() => applyReadyTemplate(template)} style={{ textAlign: 'left' }}>
              <strong>{t(template.titleKey)}</strong>
              <small style={{ display: 'block' }}>{t(template.descriptionKey)}</small>
              {!template.spec.reportKind && <small className="muted">{t('pages.reportsAdvanced.chartType')}: {t(`pages.reportsAdvanced.chartTypes.${template.chart.type}`)}</small>}
            </button>
          ))}
        </div>
      </div>

      <div className="report-layout">
      <div className="report-sidebar">
      <details className="card report-builder" open>
        <summary><strong>{t('pages.movements.filters')}</strong></summary>
        {special && <p>{t(`reportComparison.mode.${spec.reportKind}`)} <button type="button" className="ghost" onClick={() => setSpec({...baseSpec, ...getLast30Range(), reportKind:'standard'})}>{t('reportComparison.custom')}</button></p>}
        {spec.reportKind === 'quality' && <fieldset><legend>{t('reportComparison.dimensions')}</legend>{['account','category','contact','job','property'].filter(dimensionAllowed).map((dimension) => <label key={dimension}><input type="checkbox" checked={(spec.qualityDimensions || ['account','category']).includes(dimension)} onChange={(e) => setSpec((prev) => ({...prev,qualityDimensions:e.target.checked ? [...(prev.qualityDimensions || ['account','category']),dimension] : (prev.qualityDimensions || ['account','category']).filter((d) => d !== dimension)}))} />{renderGroupOptionLabel(dimension)}</label>)}</fieldset>}
        <div className="row-actions" style={{ marginTop: '1rem', flexWrap: 'wrap' }}>
          <button type="button" disabled={budget} className="ghost" onClick={() => setSpec((p) => ({ ...p, ...getCurrentMonthRange() }))}>{t('pages.reportsAdvanced.datePresets.currentMonth')}</button>
          <button type="button" disabled={budget} className="ghost" onClick={() => setSpec((p) => ({ ...p, ...getLast30Range() }))}>{t('pages.reportsAdvanced.datePresets.last30Days')}</button>
          <button type="button" disabled={budget} className="ghost" onClick={() => setSpec((p) => ({ ...p, ...getYtdRange() }))}>{t('pages.reportsAdvanced.datePresets.currentYear')}</button>
        </div>

        <div className="form-grid" style={{ marginTop: '1rem' }}>
          <label>{t('pages.movements.dateFrom')}<input type="date" disabled={budget} value={spec.dateFrom || ''} onChange={(e) => setSpec((p) => ({ ...p, dateFrom: e.target.value }))} /></label>
          <label>{t('pages.movements.dateTo')}<input type="date" disabled={budget} value={spec.dateTo || ''} onChange={(e) => setSpec((p) => ({ ...p, dateTo: e.target.value }))} /></label>
          <label>{t('pages.movements.type')}<select disabled={budget || ['yoy','mom'].includes(spec.reportKind)} value={spec.filters.type} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, type: e.target.value } }))}><option value="all">{t('common.all')}</option><option value="income">{t('pages.movements.income')}</option><option value="expense">{t('pages.movements.expense')}</option><option value="transfer">{t('pages.movements.transfer')}</option></select></label>
          <label>{t('pages.movements.account')}<select disabled={budget} value={spec.filters.accountId || ''} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, accountId: e.target.value ? Number(e.target.value) : null } }))}><option value="">{t('common.all')}</option>{lookups.accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label>{t('pages.movements.category')}<select disabled={budget} value={spec.filters.categoryId || ''} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, categoryId: e.target.value ? Number(e.target.value) : null } }))}><option value="">{t('common.all')}</option>{lookups.categories.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label>{t('pages.movements.contact')}<select disabled={budget} value={spec.filters.contactId || ''} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, contactId: e.target.value ? Number(e.target.value) : null } }))}><option value="">{t('common.all')}</option>{lookups.contacts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          {!(!modules.can('job_reports')) && <label>{t('pages.movements.job')}<select value={spec.filters.jobId || ''} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, jobId: e.target.value ? Number(e.target.value) : null } }))}><option value="">{t('common.all')}</option>{lookups.jobs.map((x) => <option key={x.id} value={x.id}>{x.title || x.name}</option>)}</select></label>}
          {!(!modules.can('property_reports')) && <label>{t('pages.movements.property')}<select disabled={budget} value={spec.filters.propertyId || ''} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, propertyId: e.target.value ? Number(e.target.value) : null } }))}><option value="">{t('common.all')}</option>{lookups.properties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
          <label>{t('pages.movements.searchText')}<input disabled={budget} value={spec.filters.text || ''} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, text: e.target.value } }))} /></label>
          <label>{t('pages.reportsAdvanced.recurring')}<select disabled={budget} value={toBooleanFilterSelect(spec.filters.isRecurring)} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, isRecurring: toBooleanFilterValue(e.target.value) } }))}><option value="">{t('common.all')}</option><option value="1">{t('common.yes')}</option><option value="0">{t('common.no')}</option></select></label>
          <label>{t('pages.reportsAdvanced.hasAttachments')}<select disabled={budget} value={toBooleanFilterSelect(spec.filters.hasAttachments)} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, hasAttachments: toBooleanFilterValue(e.target.value) } }))}><option value="">{t('common.all')}</option><option value="1">{t('common.yes')}</option><option value="0">{t('common.no')}</option></select></label>
          <label>{t('pages.reportsAdvanced.groupBy1')}<select disabled={Boolean(special)} value={spec.groupBy[0] || ''} onChange={(e) => setSpec((p) => ({ ...p, groupBy: [e.target.value || '', p.groupBy[1]].filter(Boolean) }))}><option value="">{t('common.none')}</option>{groupOptions.filter(dimensionAllowed).map((opt) => <option key={opt} value={opt}>{renderGroupOptionLabel(opt)}</option>)}</select></label>
          <label>{t('pages.reportsAdvanced.groupBy2')}<select disabled={Boolean(special)} value={spec.groupBy[1] || ''} onChange={(e) => setSpec((p) => ({ ...p, groupBy: [p.groupBy[0], e.target.value || ''].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i) }))}><option value="">{t('common.none')}</option>{groupBy2Options.map((opt) => <option key={opt} value={opt}>{renderGroupOptionLabel(opt)}</option>)}</select></label>
        </div>

        {spec.filters.categoryId && <div className="row-actions" style={{ marginTop: '1rem' }}><label style={{ margin: 0 }}><input type="checkbox" checked={Boolean(spec.filters.includeCategoryChildren)} onChange={(e) => setSpec((p) => ({ ...p, filters: { ...p.filters, includeCategoryChildren: e.target.checked } }))} /> {t('pages.reportsAdvanced.includeCategoryChildren')}</label></div>}

        <div className="row-actions" style={{ marginTop: '1rem', flexWrap: 'wrap' }}>{metricOptions.map((metric) => <label key={metric} style={{ margin: 0 }}><input type="checkbox" disabled={Boolean(special)} checked={spec.metrics.includes(metric)} onChange={() => handleMetricToggle(metric)} /> {renderMetricLabel(metric)}</label>)}</div>

        <div className="row-actions" style={{ marginTop: '1rem' }}><button type="button" onClick={() => runReport()} disabled={loading || !modules.reportAllowed(spec)}>{t('buttons.runReport')}</button>{canExport && <button type="button" className="ghost" onClick={exportCsv} disabled={!result || loading || exporting || !modules.reportAllowed(result?.spec, 'export')}>{t('buttons.exportCsv')}</button>}</div>
      </details>

      {canExport && <div className="card report-saved"><h2>{t('pages.reportsAdvanced.savedReports')}</h2><div className="row-actions" style={{ flexWrap: 'wrap' }}><input aria-label="Nome report" placeholder={t('pages.reportsAdvanced.savedName')} value={savedName} onChange={(e) => setSavedName(e.target.value)} /><label style={{ margin: 0 }}><input type="checkbox" checked={savedShared} onChange={(e) => setSavedShared(e.target.checked)} /> {t('pages.reportsAdvanced.shared')}</label><button type="button" onClick={saveReport} disabled={!modules.reportAllowed(spec, 'write') || (selectedSavedId && (!savedReports.find(item => String(item.id) === String(selectedSavedId))?.spec_json || !modules.reportAllowed(savedReports.find(item => String(item.id) === String(selectedSavedId))?.spec_json, 'write')))}>{selectedSavedId ? 'Aggiorna report' : 'Crea report'}</button><button type="button" className="ghost" onClick={startNewReport}>Nuovo report</button><button type="button" className="danger" onClick={deleteSaved} disabled={!selectedSavedId || !modules.reportAllowed(savedReports.find(item => String(item.id) === String(selectedSavedId))?.spec_json, 'delete')}>{t('buttons.delete')}</button></div><label>{t('reportsSnapshot.search')}<input value={savedSearch} onChange={e => setSavedSearch(e.target.value)} /></label>{!savedReports.some(item => item.name.toLocaleLowerCase().includes(savedSearch.trim().toLocaleLowerCase())) && <p className="muted">{t('reportsSnapshot.noSaved')}</p>}<ul className="list" style={{ marginTop: '1rem' }}>{savedReports.filter(item => item.name.toLocaleLowerCase().includes(savedSearch.trim().toLocaleLowerCase())).map((item) => <li key={item.id}><button type="button" className="list-item" disabled={item.module_access?.allowed === false || !modules.reportAllowed(item.spec_json)} onClick={() => loadSavedSpec(item)} aria-label={`Apri report ${item.name}`}><span>{item.name}</span><small>{item.module_access?.allowed === false ? getErrorMessage(t, item.module_access) : item.is_shared ? t('common.yes') : t('common.no')}</small></button></li>)}</ul></div>}

      </div>
      {result && (
        <div className="card report-result">
          <h2>{t('pages.reportsAdvanced.results')}</h2>
          {result.report_note && <p role="note">{t(`reportComparison.${result.report_note}`)}</p>}
          {appliedSpec.reportKind !== 'budget' && <p>{t('reportsIntegrity.period')}: {formatDateIT(appliedSpec.dateFrom) || '—'} – {formatDateIT(appliedSpec.dateTo) || '—'}</p>}
          <p className="muted">{t('reportsIntegrity.received')}: {new Date(result.receivedAt).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}</p>
          <p className="muted">{t('reportsIntegrity.exportHint')}</p>
          {result.amount_basis === 'account_allocations' && <p className="muted">{t('reportsIntegrity.accountBasis')}</p>}
          {result.reconciliation && Object.keys(result.reconciliation).length > 0 && (
            Object.values(result.reconciliation).every((delta) => String(delta) === '0')
              ? <p className="success" role="status">{t('reportsIntegrity.reconciled')}</p>
              : <div className="warning" role="alert"><p>{t('reportsIntegrity.difference')}</p>{Object.entries(result.reconciliation).filter(([,delta]) => String(delta) !== '0').map(([metric,delta]) => <p key={metric}>{renderMetricLabel(metric)}: {formatEuro(delta)}</p>)}</div>
          )}
          {(result.truncated ?? (rows.length >= appliedSpec.limit)) && <p className="warning">{t('reportsIntegrity.limitHint', { limit: appliedSpec.limit })}</p>}
          {totals && <div className="row-actions" style={{ marginBottom: '1rem', flexWrap: 'wrap' }}><span>{t('pages.dashboard.income')}: {formatEuro(totals.income_sum_cents)}</span><span>{t('pages.dashboard.expense')}: {formatEuro(totals.expense_sum_cents)}</span><span>{t('pages.dashboard.net')}: {formatEuro(totals.net_sum_cents)}</span><span>{t('pages.reportsAdvanced.metrics.count')}: {totals.count}</span></div>}
          <p className="muted">{t('reportsSnapshot.hint')}{result.export_snapshot && ` (${new Date(result.export_snapshot.expires_at).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome' })})`}</p>
          <ReportChart key={result.receivedAt} result={result} suggestion={chartConfig} />
          <div className="table-scroll report-desktop-table"><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr>{columns.map((col) => <th key={col} align={col.includes('cents') || col === 'count' ? 'right' : 'left'}>{renderColumnLabel(col)}</th>)}<th><span className="sr-only">Azioni</span></th></tr></thead><tbody>{rows.map((row, idx) => <tr key={idx} style={{ backgroundColor: missingDimensions(row) ? 'var(--report-missing, #fff7ed)' : undefined }}>{columns.map((col) => <td key={col} align={col.includes('cents') || col === 'count' ? 'right' : 'left'}>{renderCell(row,col)}</td>)}<td>{appliedSpec.reportKind !== 'quality' && <button type="button" className="ghost report-drilldown" onClick={() => handleDrilldown(row)} aria-label={`Apri movimenti riga ${idx + 1}`}>{t('reportComparison.openCurrent')}</button>}{['yoy','mom'].includes(appliedSpec.reportKind) && <button type="button" className="ghost" onClick={() => handleDrilldown(row,true)}>{t('reportComparison.openPrevious')}</button>}</td></tr>)}{rows.length === 0 && <tr><td colSpan={columns.length + 1 || 1} className="muted">{t('common.none')}</td></tr>}</tbody></table></div>
          <div className="report-mobile-results" aria-label={t('reportChart.mobileResults')}>
            {rows.length === 0 && <p>{t('common.none')}</p>}
            {rows.map((row,idx)=><details key={idx} className="report-result-card">
              <summary><strong>{columns[0] ? renderCell(row,columns[0]) : idx+1}</strong><span>{t('reportChart.rowDetails', {number:idx+1})}</span></summary>
              <dl>{columns.map(col=><div key={col}><dt>{renderColumnLabel(col)}</dt><dd>{renderCell(row,col)}</dd></div>)}</dl>
              {appliedSpec.reportKind !== 'quality'&&<div className="row-actions"><button type="button" onClick={()=>handleDrilldown(row)}>{t('reportComparison.openCurrent')}</button>{['yoy','mom'].includes(appliedSpec.reportKind)&&<button type="button" className="ghost" onClick={()=>handleDrilldown(row,true)}>{t('reportComparison.openPrevious')}</button>}</div>}
            </details>)}
          </div>
        </div>
      )}
      </div>
    </div>
  );
};

export default AdvancedReportsPage;
