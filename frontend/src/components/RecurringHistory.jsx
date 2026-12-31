import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import { getErrorMessage } from '../utils/errorMessages.js';
import { formatTimestampDateIT } from '../utils/date.js';
import StudioModal from './studio/StudioModal.jsx';
import StudioButton from './studio/StudioButton.jsx';
import StudioPagination from './studio/StudioPagination.jsx';
import { ThemeSwitch } from './studio/StudioAppearance.jsx';
import AppIcon from './AppIcon.jsx';

export default function RecurringHistory({ template, onClose }) {
  const { t } = useTranslation();
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let current = true;
    setData(null); setError(null);
    api.getRecurringRuns(template.id, offset).then((result) => { if (current) setData(result); })
      .catch((failure) => { if (current) setError(failure); });
    return () => { current = false; };
  }, [template.id, offset, retry]);
  return <StudioModal isOpen onClose={onClose} className="recurring-dialog" closeLabel={t('pages.movements.closeDialog')}
    title={t('pages.recurring.history')} description={template.title}>
    <ThemeSwitch compact />
    {error ? <div role="alert" className="studio-error">
      <span>{getErrorMessage(t, error)}</span>
      <StudioButton icon="arrow-counter-clockwise" onClick={() => setRetry(value => value + 1)}>{t('buttons.retry')}</StudioButton>
    </div> : !data ? <p role="status">{t('common.loading')}</p> : <>
      {!data.rows.length ? <p>{t('pages.recurring.noRuns')}</p> : <ul className="recurring-runs">
        {data.rows.map(run => <li key={run.id}>
          <div>
            <strong>{formatTimestampDateIT(run.run_at)}</strong>
            <div className="muted">{run.cycle_key} · {t('pages.recurring.run.' + run.run_type)}</div>
          </div>
          {run.generated_movement_id ? <Link className="button" to={'/movements?transaction_id=' + run.generated_movement_id}>
            <AppIcon name="movements" />{t('pages.movements.open')} #{run.generated_movement_id}
          </Link> : <span className="muted">{t('pages.recurring.movementUnavailable')}</span>}
        </li>)}
      </ul>}
      <StudioPagination label={t('pages.recurring.history')} offset={offset} setOffset={setOffset}
        pageSize={20} hasMore={data.has_more} />
    </>}
  </StudioModal>;
}
