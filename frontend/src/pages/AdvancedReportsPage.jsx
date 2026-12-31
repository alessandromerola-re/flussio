import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import AppIcon from '../components/AppIcon.jsx';
import ReportFilters from '../components/ReportFilters.jsx';
import ReportResult from '../components/ReportResult.jsx';
import { StudioBadge, StudioButton, StudioField } from '../components/studio/index.js';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getErrorMessage } from '../utils/errorMessages.js';
import { api } from '../services/api.js';
import { canPermission } from '../utils/permissions.js';
import { ADV_REPORT_TEMPLATES } from '../utils/advancedReportTemplates.js';
import { reportDrilldownParams } from '../utils/reportDrilldown.js';
import { formatDateInTimeZone } from '../utils/date.js';
import '../styles/studio-reports.css';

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

const presets = { currentMonth: getCurrentMonthRange, last30Days: getLast30Range, currentYear: getYtdRange };
const templateIcons = {
  pnlMonthlyNet: 'chart-bar', cashflowNetTrend: 'chart-line-up', categoryTopExpenses: 'tag',
  jobsActualsNet: 'briefcase', jobsBudgetVsActual: 'wallet', propertiesTotals: 'buildings',
  contactsTotals: 'address-book', dataQualityMissingLinks: 'shield-check', recurringVsNonRecurring: 'recurring',
  yoyMonthlyNet: 'calendar', momMonthlyExpenses: 'clock-counter-clockwise',
};

const focusSection = element => {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView?.({ block: 'start' });
};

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
  const templatesRef = useRef(null);
  const filtersRef = useRef(null);
  const savedRef = useRef(null);
  const outcomeRef = useRef(null);
  const initiator = useRef(null);
  const [filtersOpen, setFiltersOpen] = useState(() => !window.matchMedia?.('(max-width: 899px)').matches);

  // A run can start far down the page. Reveal its outcome without stealing
  // focus when someone has already started editing the next report.
  useEffect(() => {
    if (loading || !initiator.current || (!result && !error)) return;
    if (document.activeElement === initiator.current || document.activeElement === document.body) {
      focusSection(outcomeRef.current);
    }
    initiator.current = null;
  }, [loading, result, error]);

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

  const runReport = async (nextSpec = spec, nextChart = chartConfig, source = {}) => {
    if (!modules.reportAllowed(nextSpec)) { setError(t('errors.MODULE_DISABLED')); return; }
    initiator.current = document.activeElement;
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
      setResult({ ...response, source, receivedAt: new Date().toISOString() });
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
    await runReport(nextSpec, template.chart, { titleKey: template.titleKey });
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
        if (!window.confirm(t('pages.reportsAdvanced.confirmUpdate'))) return;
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
    if (saved.spec_json) await runReport(saved.spec_json, chartConfig, { savedName: saved.name });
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

  const selected = savedReports.find(item => String(item.id) === String(selectedSavedId));
  const matches = savedReports.filter(item => item.name.toLocaleLowerCase().includes(savedSearch.trim().toLocaleLowerCase()));
  const canSave = modules.reportAllowed(spec, 'write') &&
    (!selectedSavedId || (selected?.spec_json && modules.reportAllowed(selected.spec_json, 'write')));
  const canDelete = selected?.spec_json && modules.reportAllowed(selected.spec_json, 'delete');
  const canExportResult = canExport && result && modules.reportAllowed(result.spec, 'export');
  const unappliedChanges = result && JSON.stringify(spec) !== JSON.stringify(result.spec);

  return (
    <div className="studio-core studio-surface studio-reports">
      <header className="studio-core-header">
        <div>
          <div className="studio-core-kicker"><AppIcon name="reports" size={18} />{t('nav.firstNote')}</div>
          <h1>{t('pages.reportsAdvanced.title')}</h1>
        </div>
        <div className="studio-core-actions rp-shortcuts">
          <StudioButton variant="quiet" icon="squares-four" onClick={() => focusSection(templatesRef.current)}>
            {t('pages.reportsAdvanced.readyReports')}
          </StudioButton>
          <StudioButton variant="quiet" icon="funnel" onClick={() => {
            setFiltersOpen(true);
            focusSection(filtersRef.current);
          }}>{t('pages.movements.filters')}</StudioButton>
          {canExport && <StudioButton variant="quiet" icon="floppy-disk" onClick={() => focusSection(savedRef.current)}>
            {t('pages.reportsAdvanced.savedReports')}
          </StudioButton>}
          {canExport && <StudioButton icon="download-simple" onClick={exportCsv} disabled={!canExportResult || loading} loading={exporting}>
            {t('buttons.exportCsv')}
          </StudioButton>}
        </div>
      </header>

      <div className="rp-workspace">
        <div className="rp-sidebar">
          <details className="studio-card rp-builder" open={filtersOpen}
            onToggle={event => setFiltersOpen(event.currentTarget.open)}>
            <summary ref={filtersRef}>
              <AppIcon name="funnel" /> {t('pages.movements.filters')}
              <AppIcon name="caret-down" />
            </summary>
            <ReportFilters spec={spec} setSpec={setSpec} lookups={lookups} presets={presets}
              dimensionAllowed={dimensionAllowed} loading={loading} disabled={!modules.reportAllowed(spec)}
              onCustom={() => setSpec({ ...baseSpec, ...getLast30Range(), reportKind: 'standard' })}
              onRun={() => runReport()} />
          </details>
          {canExport && <section ref={savedRef} className="studio-card rp-saved" tabIndex={-1}
            aria-label={t('pages.reportsAdvanced.savedReports')}>
            <h2><AppIcon name="floppy-disk" />{t('pages.reportsAdvanced.savedReports')}</h2>
            <StudioField label={t('pages.reportsAdvanced.savedName')} value={savedName} onChange={e => setSavedName(e.target.value)} />
            <label className="rp-check">
              <input type="checkbox" checked={savedShared} onChange={e => setSavedShared(e.target.checked)} />
              {t('pages.reportsAdvanced.shared')}
            </label>
            <div className="rp-actions">
              <StudioButton variant="primary" icon="floppy-disk" onClick={saveReport} disabled={!canSave || !savedName.trim()}>
                {t(selectedSavedId ? 'pages.reportsAdvanced.update' : 'pages.reportsAdvanced.create')}
              </StudioButton>
              <StudioButton icon="plus" onClick={startNewReport}>{t('pages.reportsAdvanced.new')}</StudioButton>
              <StudioButton variant="danger" icon="trash" onClick={deleteSaved} disabled={!canDelete}>{t('buttons.delete')}</StudioButton>
            </div>
            <StudioField type="search" label={t('reportsSnapshot.search')} value={savedSearch}
              onChange={e => setSavedSearch(e.target.value)} />
            {!matches.length && <p className="studio-muted">{t('reportsSnapshot.noSaved')}</p>}
            <ul>
              {matches.map(item => {
                const blocked = item.module_access?.allowed === false || !modules.reportAllowed(item.spec_json);
                return <li key={item.id}>
                  <button type="button" className="rp-option" disabled={blocked}
                    aria-current={selected?.id === item.id || undefined} onClick={() => loadSavedSpec(item)}
                    aria-label={t('pages.reportsAdvanced.openSaved', { name: item.name })}>
                    <AppIcon name={blocked ? 'lock-key' : item.is_shared ? 'users' : 'user-circle'} />
                    <span><strong>{item.name}</strong>
                      <small>{item.module_access?.allowed === false ? getErrorMessage(t, item.module_access) :
                        t(item.is_shared ? 'pages.reportsAdvanced.sharedLabel' : 'pages.reportsAdvanced.private')}</small>
                    </span>
                    <AppIcon name="caret-right" />
                  </button>
                </li>;
              })}
            </ul>
          </section>}
        </div>

        <div className="rp-main">
          {(error || loading || result) && <div ref={outcomeRef} tabIndex={-1} className="studio-card rp-outcome">
            {error && <div className="studio-error" role="alert"><AppIcon name="warning" />{error}</div>}
            {loading && <p className="studio-status" role="status"><AppIcon className="studio-spinner" name="spinner-gap" />{t('common.loading')}</p>}
            {unappliedChanges && <p className="rp-note rp-warning" role="status"><AppIcon name="info" /> {t('reportsIntegrity.unapplied')}</p>}
            {result && <ReportResult result={result} suggestion={chartConfig} onDrilldown={handleDrilldown} showSnapshot={canExportResult} />}
          </div>}
          <section ref={templatesRef} tabIndex={-1} className="studio-card rp-templates" aria-label={t('pages.reportsAdvanced.readyReports')}>
            <h2><AppIcon name="squares-four" />{t('pages.reportsAdvanced.readyReports')}
              <StudioBadge tone="brand">{ADV_REPORT_TEMPLATES.length}</StudioBadge>
            </h2>
            <div className="rp-template-grid">
              {ADV_REPORT_TEMPLATES.map(template => {
                const allowed = modules.reportAllowed(template.spec);
                return <button key={template.key} type="button" disabled={!allowed} className="rp-option"
                  title={!allowed ? t('modules.ui.unavailable') : undefined}
                  aria-current={result?.source.titleKey === template.titleKey || undefined} onClick={() => applyReadyTemplate(template)}>
                  <AppIcon name={allowed ? templateIcons[template.key] : 'lock-key'} size={24} />
                  <span><strong>{t(template.titleKey)}</strong>
                    <small>{t(template.descriptionKey)}</small>
                    {!template.spec.reportKind && <small className="rp-chart-type">
                      {t('pages.reportsAdvanced.chartType')} · {t(`pages.reportsAdvanced.chartTypes.${template.chart.type}`)}
                    </small>}
                  </span>
                  <AppIcon name="caret-right" />
                </button>;
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default AdvancedReportsPage;
