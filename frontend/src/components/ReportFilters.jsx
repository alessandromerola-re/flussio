import { useTranslation } from 'react-i18next';
import { StudioButton, StudioField } from './studio/index.js';

const metricOptions = ['income_sum_cents', 'expense_sum_cents', 'net_sum_cents', 'count', 'avg_abs_cents'];
const groupOptions = ['month', 'day', 'week', 'quarter', 'year', 'category', 'account', 'contact', 'job', 'property', 'type', 'recurring'];
const timeBuckets = new Set(['month', 'day', 'week', 'quarter', 'year']);

const toBooleanFilterValue = (value) => {
  if (value === '1') return true;
  if (value === '0') return false;
  return null;
};
const toBooleanFilterSelect = (value) => (value === true ? '1' : value === false ? '0' : '');

const lookupsByDimension = {
  account: 'accounts', category: 'categories', contact: 'contacts', job: 'jobs', property: 'properties',
};

export default function ReportFilters({ spec, setSpec, lookups, dimensionAllowed, presets, onCustom, onRun, disabled, loading }) {
  const { t } = useTranslation();
  const { filters, groupBy, metrics, reportKind, qualityDimensions = ['account', 'category'] } = spec;
  const special = Boolean(reportKind && reportKind !== 'standard');
  const budget = reportKind === 'budget';
  const dimensions = Object.keys(lookupsByDimension).filter(dimensionAllowed);
  const grouping = groupOptions.filter(dimensionAllowed);
  const compatible = (a, b) => a !== b && !(timeBuckets.has(a) && timeBuckets.has(b));
  const groupLabel = key => t(`pages.reportsAdvanced.groupOptions.${key}`);
  const update = patch => setSpec(prev => ({ ...prev, ...patch }));
  const filter = (key, value) => setSpec(prev => ({ ...prev, filters: { ...prev.filters, [key]: value } }));
  const toggleMetric = metric => {
    const next = metrics.includes(metric) ? metrics.filter(m => m !== metric) : [...metrics, metric];
    update({ metrics: next.length ? next : ['count'] });
  };

  return <div className="rp-fields">
    {special && <div className="rp-mode">
      <strong>{t(`reportComparison.mode.${reportKind}`)}</strong>
      <StudioButton variant="quiet" icon="arrow-counter-clockwise" onClick={onCustom}>
        {t('reportComparison.custom')}
      </StudioButton>
    </div>}
    {reportKind === 'quality' && <fieldset className="rp-checks">
      <legend>{t('reportComparison.dimensions')}</legend>
      {dimensions.map(key => <label key={key}>
        <input type="checkbox" checked={qualityDimensions.includes(key)}
          onChange={e => update({ qualityDimensions: e.target.checked
            ? [...qualityDimensions, key] : qualityDimensions.filter(value => value !== key) })} />
        {groupLabel(key)}
      </label>)}
    </fieldset>}
    <div className="rp-presets">
      {Object.entries(presets).map(([name, range]) => <StudioButton key={name} disabled={budget}
        onClick={() => update(range())}>{t(`pages.reportsAdvanced.datePresets.${name}`)}</StudioButton>)}
    </div>
    <div className="rp-field-grid">
      {['dateFrom', 'dateTo'].map(key => <StudioField key={key} type="date" disabled={budget}
        label={t(`pages.movements.${key}`)} value={spec[key] || ''} onChange={e => update({ [key]: e.target.value })} />)}
      <StudioField as="select" label={t('pages.movements.type')} disabled={budget || ['yoy', 'mom'].includes(reportKind)}
        value={filters.type} onChange={e => filter('type', e.target.value)}>
        <option value="all">{t('common.all')}</option>
        {['income', 'expense', 'transfer'].map(key => <option key={key} value={key}>{t(`pages.movements.${key}`)}</option>)}
      </StudioField>
      {dimensions.map(key => <StudioField key={key} as="select" label={t(`pages.movements.${key}`)}
        disabled={budget && key !== 'job'} value={filters[key + 'Id'] || ''}
        onChange={e => filter(key + 'Id', e.target.value ? Number(e.target.value) : null)}>
        <option value="">{t('common.all')}</option>
        {lookups[lookupsByDimension[key]].map(item =>
          <option key={item.id} value={item.id}>{key === 'job' ? item.title || item.name : item.name}</option>)}
      </StudioField>)}
      <StudioField label={t('pages.movements.searchText')} disabled={budget} value={filters.text || ''}
        onChange={e => filter('text', e.target.value)} />
      {['isRecurring', 'hasAttachments'].map(key => <StudioField key={key} as="select" disabled={budget}
        label={t(key === 'isRecurring' ? 'pages.reportsAdvanced.recurring' : 'pages.reportsAdvanced.hasAttachments')}
        value={toBooleanFilterSelect(filters[key])} onChange={e => filter(key, toBooleanFilterValue(e.target.value))}>
        <option value="">{t('common.all')}</option>
        <option value="1">{t('common.yes')}</option>
        <option value="0">{t('common.no')}</option>
      </StudioField>)}
      {filters.categoryId != null && <label className="rp-check">
        <input type="checkbox" checked={Boolean(filters.includeCategoryChildren)}
          onChange={e => filter('includeCategoryChildren', e.target.checked)} />
        {t('pages.reportsAdvanced.includeCategoryChildren')}
      </label>}
    </div>
    <div className="rp-field-grid">
      {[0, 1].map(level => <StudioField as="select" key={level} disabled={special}
        label={t(`pages.reportsAdvanced.groupBy${level + 1}`)} value={groupBy[level] || ''}
        onChange={e => {
          const value = e.target.value;
          const next = level === 0 ? [value, compatible(value, groupBy[1]) && groupBy[1]] : [groupBy[0], value];
          update({ groupBy: next.filter(Boolean) });
        }}>
        <option value="">{t('common.none')}</option>
        {grouping.filter(key => level === 0 || compatible(groupBy[0], key))
          .map(key => <option key={key} value={key}>{groupLabel(key)}</option>)}
      </StudioField>)}
    </div>
    <fieldset className="rp-checks">
      <legend>{t('pages.reportsAdvanced.measures')}</legend>
      {metricOptions.map(metric => <label key={metric}>
        <input type="checkbox" disabled={special} checked={metrics.includes(metric)} onChange={() => toggleMetric(metric)} />
        {t(`pages.reportsAdvanced.metrics.${metric}`)}
      </label>)}
    </fieldset>
    <StudioButton variant="primary" icon="reports" onClick={onRun} loading={loading} disabled={disabled}>
      {t('buttons.runReport')}
    </StudioButton>
  </div>;
}
