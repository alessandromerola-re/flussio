import ModuleNotice from '../modules/ModuleNotice.jsx';
import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import { canPermission } from '../utils/permissions.js';
import { formatCurrency } from '../utils/currency.js';
import { DetailHeader, RecordInfo, PeriodFilter, CashflowSummary, LinkedMovements } from '../components/studio/StudioDetail.jsx';
import StudioButton from '../components/studio/StudioButton.jsx';
import StudioBadge from '../components/studio/StudioBadge.jsx';
import { getErrorMessage } from '../utils/errorMessages.js';

const pageSize = 20;
const emptyPeriod = { date_from: '', date_to: '' };

export default function PropertyDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const modules = useCompanyCapabilities();
  const [draft, setDraft] = useState(emptyPeriod);
  const [period, setPeriod] = useState(emptyPeriod);
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    setResult(null);
    async function load() {
      try {
        // Check property visibility before loading its movements.
        const property = await api.getProperty(id, period);
        if (!current) return;
        const response = await api.getTransactions({ property_id: id, ...period, limit: pageSize, offset, sort_by: 'date', sort_dir: 'desc' });
        if (!current) return;
        setResult({ property, rows: response.data ?? response, hasMore: response.headers?.get('X-Has-More') === 'true' });
      } catch (failure) {
        if (current) setError(failure);
      } finally {
        if (current) setLoading(false);
      }
    }
    load();
    return () => { current = false; };
  }, [id, period, offset, retry]);

  const movementsUrl = `/movements?${new URLSearchParams({ property_id: id, ...period })}`;
  const property = result?.property;
  return (
    <div className="studio-surface studio-core studio-detail">
      <DetailHeader tab="properties" title={property?.name || t('pages.property.title')}
        createUrl={property && canPermission('write') && modules.can('property_links', 'write') && `/movements?property_id=${id}&new=1`} />
      <ModuleNotice module="real_estate" />
      {loading && <p className="studio-status" role="status">{t('common.loading')}</p>}
      {error && <div className="studio-error" role="alert">
        <span>{getErrorMessage(t, error)}</span>
        <StudioButton icon="arrow-counter-clockwise" onClick={() => setRetry(value => value + 1)}>{t('buttons.retry')}</StudioButton>
      </div>}
      {!loading && property && <RecordInfo title={t('pages.property.data')} icon="buildings" notes={property.notes}
        fields={[
          ['forms.propertyCode', property.external_id],
          ['pages.registry.status', <StudioBadge tone={property.is_active ? 'success' : 'neutral'}>
            {t(property.is_active ? 'labels.active' : 'labels.inactive')}
          </StudioBadge>],
          ['forms.address', property.address || t('common.none')],
          ['forms.referenceContact', <>
            {property.contact_name || t('common.none')}
            {property.contact_email && <span className="detail-contact">{property.contact_email}</span>}
            {property.contact_phone && <span className="detail-contact">{property.contact_phone}</span>}
          </>],
        ]} />}
      <section className="detail-block" aria-label={t('pages.property.cashflow')}>
        {!loading && property && <div>
          <h2>{t('pages.property.cashflow')}</h2>
          <p className="muted">{t('pages.property.cashflowHint')}</p>
        </div>}
        <PeriodFilter property draft={draft} setDraft={setDraft} period={period} apply={next => {
          setOffset(0);
          setPeriod(next);
        }} />
        {!loading && property && <CashflowSummary income={formatCurrency(property.income)}
          expense={formatCurrency(property.expense)} net={formatCurrency(property.net)} />}
      </section>
      {!loading && property && <LinkedMovements property rows={result.rows} count={property.movement_count}
        movementsUrl={movementsUrl} pagination={{ offset, setOffset, pageSize, hasMore: result.hasMore }} />}
    </div>
  );
}
