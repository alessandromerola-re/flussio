import { useTranslation } from 'react-i18next';
import { formatCurrencyFromCents } from '../utils/currency.js';
import { formatDateIT } from '../utils/date.js';
import { StudioButton } from './studio/index.js';
import AppIcon from './AppIcon.jsx';
import ReportChart from './ReportChart.jsx';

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

const formatEuro = (cents) => formatCurrencyFromCents(Number(cents || 0)) || formatCurrencyFromCents(0);

const totalsLabels = [
  ['income_sum_cents', 'pages.dashboard.income', 'hand-coins', 'success'],
  ['expense_sum_cents', 'pages.dashboard.expense', 'receipt', 'danger'],
  ['net_sum_cents', 'pages.dashboard.net', 'chart-line-up', 'brand'],
  ['count', 'pages.reportsAdvanced.metrics.count', 'stack', 'info'],
];
const isNumeric = col => col.includes('cents') || col.endsWith('_pct') || col.endsWith('count');

export default function ReportResult({ result, suggestion, onDrilldown, showSnapshot }) {
  const { t, i18n } = useTranslation();
  const { rows = [], spec, totals, reconciliation, export_snapshot: snapshot } = result;
  const locale = i18n?.language === 'en' ? 'en-GB' : 'it-IT';
  const timeZone = 'Europe/Rome';
  const comparison = ['yoy', 'mom'].includes(spec.reportKind);
  const allowDetails = spec.reportKind !== 'quality';
  const dimensions = Object.keys(dimensionLabelKey).filter(key => Object.hasOwn(rows[0] || {}, key));
  const columns = result.columns || [...dimensions, ...spec.metrics];
  const preview = ['current_cents', 'net_sum_cents', 'missing_count', ...columns]
    .find(key => columns.includes(key) && key !== columns[0] && isNumeric(key));
  const missingDimensions = row => spec.groupBy.some(dimension =>
    ['category', 'account', 'contact', 'job', 'property'].includes(dimension) && row[`${dimension}_id`] == null);
  const columnLabel = col => result.columns ? t(`reportComparison.${col}`, col)
    : t(dimensionLabelKey[col] || `pages.reportsAdvanced.metrics.${col}`, col);
  const cell = (row, col) => {
    const value = row[col];
    if (value == null) return '—';
    if (col.includes('cents')) return formatEuro(value);
    if (col.endsWith('_pct')) return `${value}%`;
    if (col.endsWith('_from') || col.endsWith('_to')) return formatDateIT(value);
    if (col === 'dimension') return t(`pages.reportsAdvanced.groupOptions.${value}`, value);
    if (col === 'type') return t(`pages.movements.${value}`, value);
    if (col === 'recurring') return t(value ? 'pages.reportsAdvanced.recurringYes' : 'pages.reportsAdvanced.recurringNo');
    return String(value);
  };
  const deltas = Object.entries(reconciliation || {}).filter(([, delta]) => String(delta) !== '0');
  const drilldown = (row, index, desktop) => <div className="rp-actions">
    <StudioButton variant="quiet" icon="notebook" onClick={() => onDrilldown(row)}
      aria-label={desktop ? t('pages.reportsAdvanced.openRow', { number: index + 1 }) : undefined}>
      {t('reportComparison.openCurrent')}
    </StudioButton>
    {comparison && <StudioButton icon="clock-counter-clockwise" onClick={() => onDrilldown(row, true)}>
      {t('reportComparison.openPrevious')}
    </StudioButton>}
  </div>;

  return <section className="rp-result" aria-label={t('pages.reportsAdvanced.results')}>
    <div className="rp-result-head">
      <h2>{result.source.titleKey ? t(result.source.titleKey) : result.source.savedName || t('pages.reportsAdvanced.results')}</h2>
      {spec.reportKind !== 'budget' && <div>
        <AppIcon name="calendar" />
        <span>{t('reportsIntegrity.period')} · {formatDateIT(spec.dateFrom) || '—'} – {formatDateIT(spec.dateTo) || '—'}</span>
      </div>}
      <p className="studio-muted">{t('reportsIntegrity.received')} · {new Date(result.receivedAt).toLocaleString(locale, { timeZone })}</p>
    </div>
    {totals && <dl className="rp-totals">{totalsLabels.map(([key, label, icon, tone]) =>
      <div key={key} className={`rp-${tone}`}>
        <dt><AppIcon name={icon} />{t(label)}</dt>
        <dd>{key === 'count' ? totals.count : formatEuro(totals[key])}</dd>
      </div>)}</dl>}
    {result.report_note && <p role="note" className="rp-note">{t(`reportComparison.${result.report_note}`)}</p>}
    {result.amount_basis === 'account_allocations' && <p className="rp-note">{t('reportsIntegrity.accountBasis')}</p>}
    {Boolean(Object.keys(reconciliation || {}).length) && (deltas.length
      ? <div className="rp-note rp-warning" role="alert">
        <p>{t('reportsIntegrity.difference')}</p>
        {deltas.map(([metric, delta]) => <p key={metric}>{columnLabel(metric)} · {formatEuro(delta)}</p>)}
      </div>
      : <p className="rp-note rp-success" role="status"><AppIcon name="check-circle" /> {t('reportsIntegrity.reconciled')}</p>)}
    {(result.truncated ?? (rows.length >= spec.limit)) &&
      <p className="rp-note rp-warning">{t('reportsIntegrity.limitHint', { limit: spec.limit })}</p>}
    {showSnapshot && snapshot && <p className="rp-export-hint">
      <AppIcon name="file-xls" />
      <span>{t('reportsSnapshot.hint')} {new Date(snapshot.expires_at).toLocaleTimeString(locale, { timeZone })}</span>
    </p>}
    <ReportChart key={result.receivedAt} result={result} suggestion={suggestion} />
    <div className="rp-table" tabIndex={0} role="region" aria-label={t('pages.reportsAdvanced.results')}>
      <table className={comparison || spec.reportKind === 'budget' ? 'rp-wide' : undefined}>
        <thead><tr>
          {columns.map(col => <th key={col} scope="col" className={isNumeric(col) ? 'rp-number' : undefined}>{columnLabel(col)}</th>)}
          {allowDetails && <th scope="col" className="rp-actions-column">{t('pages.users.actions')}</th>}
        </tr></thead>
        <tbody>
          {rows.map((row, index) => <tr key={index} style={missingDimensions(row) ? { backgroundColor: 'var(--studio-warning-soft)' } : undefined}>
            {columns.map(col => <td key={col} className={isNumeric(col) ? 'rp-number' : undefined}>{cell(row, col)}</td>)}
            {allowDetails && <td className="rp-actions-column">{drilldown(row, index, true)}</td>}
          </tr>)}
          {!rows.length && <tr><td colSpan={columns.length + Number(allowDetails) || 1}>{t('common.none')}</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="rp-cards" aria-label={t('reportChart.mobileResults')}>
      {!rows.length && <p>{t('common.none')}</p>}
      {rows.map((row, index) =>
        <details key={index} className="report-result-card" data-missing={missingDimensions(row) || undefined}>
          <summary>
            <strong>{columns.length ? cell(row, columns[0]) : index + 1}</strong>
            {preview && <b>{columnLabel(preview)} · {cell(row, preview)}</b>}
            <span>{t('reportChart.rowDetails', { number: index + 1 })}</span>
            <AppIcon name="caret-down" />
          </summary>
          <dl>{columns.map(col => <div key={col}><dt>{columnLabel(col)}</dt><dd>{cell(row, col)}</dd></div>)}</dl>
          {allowDetails && drilldown(row, index, false)}
        </details>)}
    </div>
  </section>;
}
