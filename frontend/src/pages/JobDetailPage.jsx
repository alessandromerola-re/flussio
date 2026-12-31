import ModuleNotice from '../modules/ModuleNotice.jsx';
import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import { canPermission } from '../utils/permissions.js';
import { formatCurrencyFromCents } from '../utils/currency.js';
import AppIcon from '../components/AppIcon.jsx';
import { DetailHeader, RecordInfo, PeriodFilter, CashflowSummary, LinkedMovements } from '../components/studio/StudioDetail.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import StudioBadge from '../components/studio/StudioBadge.jsx';
import { formatDateIT } from '../utils/date.js';
import { getCostVariancePresentation } from '../utils/jobCostVariance.js';
import { getErrorMessage } from '../utils/errorMessages.js';

const emptyPeriod = { date_from: '', date_to: '' };
const pageSize = 20;
const varianceClass = (value) => value == null || value === 0 ? '' : value > 0 ? 'positive' : 'negative';

function JobDetail({ id }) {
  const { t } = useTranslation();
  const modules = useCompanyCapabilities();
  const [draft, setDraft] = useState(emptyPeriod);
  const [period, setPeriod] = useState(emptyPeriod);
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exportError, setExportError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const exportLock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setResult(null);
    setError(null);
    async function load() {
      try {
        const job = await api.getJob(id);
        if (!current) return;
        const [summary, response] = await Promise.all([
          api.getJobReportSummary(id, period),
          api.getTransactions({ job_id: id, ...period, limit: pageSize, offset, sort_by: 'date', sort_dir: 'desc' }),
        ]);
        if (current) setResult({ job, summary, rows: response.data ?? response,
          hasMore: response.headers?.get('X-Has-More') === 'true',
          count: Number(response.headers?.get('X-Total-Count') ?? (response.data ?? response).length) });
      } catch (failure) {
        if (current) setError(failure);
      } finally {
        if (current) setLoading(false);
      }
    }
    load();
    return () => { current = false; };
  }, [id, period, offset, retry]);

  const exportCsv = async (scope) => {
    if (exportLock.current) return;
    exportLock.current = true;
    setExporting(true);
    setExportError(null);
    try {
      // The budget report is always lifetime; the period export contains movements only.
      const { blob } = scope === 'lifetime'
        ? await api.exportJobReportCsv(id, {})
        : await api.exportJobReportCsv(id, { ...period, scope: 'movements' });
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `flussio_commessa_${id}_${scope}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally { URL.revokeObjectURL(url); }
    } catch (failure) { if (mounted.current) setExportError(failure); }
    finally { exportLock.current = false; if (mounted.current) setExporting(false); }
  };

  const money = (value) => formatCurrencyFromCents(value) ?? t('common.notSet');
  const pct = (value) => value == null ? t('common.notSet') : `${Number(value).toFixed(1)}%`;
  const job = result?.job;
  const status = !job?.is_active ? 'labels.inactive' : job.is_closed ? 'labels.jobClosed' : 'labels.jobOpen';
  const movementsUrl = `/movements?${new URLSearchParams({ job_id: id, ...period })}`;
  const comparison = job ? [
    ['revenue', job.expectedRevenueCents, job.totalIncomeCents, job.revenueVarianceCents],
    ['cost', job.expectedCostCents, job.totalExpenseCents, job.costVarianceCents],
    ['margin', job.expectedMarginCents, job.actualMarginCents, job.marginVarianceCents],
  ] : [];

  const canExport = canPermission('export') && modules.can('job_reports', 'export');
  const totals = result?.summary.totals;

  return <div className="studio-surface studio-core studio-detail">
    <DetailHeader tab="jobs" title={job?.title || t('pages.jobs.headerTitle')}
      createUrl={job && canPermission('write') && modules.can('job_links', 'write') && `/movements?job_id=${id}&new=1`} />
    {loading && <p className="studio-status" role="status">{t('common.loading')}</p>}
    <ModuleNotice module="jobs" />
    {error && <div className="studio-error" role="alert">
      <span>{getErrorMessage(t, error)}</span>
      <StudioButton icon="arrow-counter-clockwise" onClick={() => setRetry(value => value + 1)}>{t('buttons.retry')}</StudioButton>
    </div>}
    {exportError && <p role="alert" className="studio-error">{getErrorMessage(t, exportError)}</p>}
    {!loading && job && <>
      <RecordInfo title={t('pages.jobs.headerTitle')} icon="briefcase" notes={job.notes} fields={[
        ['forms.jobCode', job.code],
        ['forms.jobStatus', <StudioBadge tone={job.is_active && !job.is_closed ? 'success' : 'neutral'}>{t(status)}</StudioBadge>],
        ['forms.referenceContact', job.contact_name],
        ['forms.jobStartDate', formatDateIT(job.start_date)],
        ['forms.jobEndDate', formatDateIT(job.end_date)],
      ]} />
      <section className="detail-block" aria-label={t('pages.jobs.lifetime')}>
        <div>
          <div className="detail-section-title">
            <h2>{t('pages.jobs.lifetime')}</h2>
            {canExport && <StudioButton icon="download-simple" disabled={exporting}
              onClick={() => exportCsv('lifetime')}>{t('pages.jobs.exportLifetime')}</StudioButton>}
          </div>
          <p className="muted">{t('pages.jobs.lifetimeHint')}</p>
        </div>
        <div className="detail-comparison">{comparison.map(([kind, expected, actual, variance]) => {
          const cost = kind === 'cost' ? getCostVariancePresentation(variance) : null;
          const label = t('pages.jobs.metric.' + kind);
          return <article className="card" key={kind} aria-label={label}>
            <h3><AppIcon name={kind === 'cost' ? 'receipt' : kind === 'margin' ? 'chart-line-up' : 'hand-coins'} />{label}</h3>
            <dl>
              <div><dt>{t('pages.jobs.budget')}</dt><dd>{money(expected)}</dd></div>
              <div><dt>{t('pages.jobs.recorded')}</dt><dd>{money(actual)}</dd></div>
              <div><dt>{t('pages.jobs.difference')}</dt>
                <dd className={cost?.className ?? varianceClass(variance)} aria-label={cost?.label}>{money(variance)}</dd>
              </div>
            </dl>
          </article>;
        })}</div>
        <p className="muted detail-hint"><AppIcon name="info" size={18} />{t('pages.jobs.costHint')}</p>
        <details className="card detail-disclosure">
          <summary>{t('pages.jobs.progressSection')}<AppIcon name="caret-down" /></summary>
          <dl>{[
            ['pages.jobs.revenueCompletionPct', job.revenueCompletionPct],
            ['pages.jobs.costConsumptionPct', job.costConsumptionPct],
            ['pages.jobs.marginVsTargetPct', job.marginVsTargetPct],
          ].map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{pct(value)}</dd></div>)}</dl>
        </details>
      </section>
    </>}
    <section className="detail-block" aria-label={t('pages.jobs.period')}>
      <div>
        <h2>{t('pages.jobs.period')}</h2>
        <p className="muted">{t('pages.jobs.periodHint')}</p>
      </div>
      <PeriodFilter draft={draft} setDraft={setDraft} period={period} apply={next => {
        setPeriod(next);
        setOffset(0);
      }} />
      {!loading && result && <>
        <CashflowSummary income={money(totals.income_cents)} expense={money(totals.expense_cents)} net={money(totals.margin_cents)} />
        <details className="card detail-disclosure">
          <summary>{t('pages.jobs.breakdownByCategory')}<AppIcon name="caret-down" /></summary>
          {!result.summary.by_category.length ? <p>{t('common.none')}</p> : <ul className="detail-rows">
            {result.summary.by_category.map((row, index) => <li key={`${row.category_id}-${row.direction}-${index}`}>
              <div>{row.category_name}<div className="muted">{t('pages.movements.' + row.direction)}</div></div>
              <strong>{money(row.amount_cents)}</strong>
            </li>)}
          </ul>}
        </details>
        <LinkedMovements rows={result.rows} count={result.count} movementsUrl={movementsUrl}
          pagination={{ offset, setOffset, pageSize, hasMore: result.hasMore }}>
          {canExport && <StudioButton icon="download-simple" disabled={exporting}
            onClick={() => exportCsv('period')}>{t('pages.jobs.exportPeriod')}</StudioButton>}
        </LinkedMovements>
      </>}
    </section>
  </div>;
}

export default function JobDetailPage() {
  const { id } = useParams();
  return <JobDetail key={id} id={id} />;
}
