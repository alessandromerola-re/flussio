import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { formatDateIT } from '../../utils/date.js';
import { formatCurrency } from '../../utils/currency.js';
import AppIcon from '../AppIcon.jsx';
import StudioButton from './StudioButton.jsx';
import StudioPagination from './StudioPagination.jsx';
import '../../styles/studio-detail.css';

export function DetailHeader({ tab, title, createUrl }) {
  const { t } = useTranslation();
  return <header className="studio-core-header">
    <div>
      <Link to={'/registry?tab=' + tab} className="studio-core-kicker detail-back">
        <AppIcon name="arrow-left" size={17} />{t('pages.registry.' + tab)}
      </Link>
      <h1>{title}</h1>
    </div>
    {createUrl && <Link className="studio-button studio-button--primary" to={createUrl}>
      <AppIcon name="plus" />{t('pages.movements.new')}
    </Link>}
  </header>;
}

export function RecordInfo({ title, icon, fields, notes }) {
  const { t } = useTranslation();
  return <section className="card detail-record" aria-label={title}>
    <div className="detail-emblem"><AppIcon name={icon} size={28} /></div>
    <dl>{fields.map(([label, value]) => <div key={label}>
      <dt>{t(label)}</dt><dd>{value || t('common.notSet')}</dd>
    </div>)}</dl>
    {notes && <div className="detail-notes"><strong>{t('forms.notes')}</strong><p>{notes}</p></div>}
  </section>;
}

// Dates in the controls are drafts. Only the applied period can describe totals,
// links or downloads, including when a user edits a date without applying it.
export function PeriodFilter({ draft, setDraft, period, apply, property = false }) {
  const { t } = useTranslation();
  const invalid = Boolean(draft.date_from && draft.date_to && draft.date_to < draft.date_from);
  const allTime = t('pages.property.allTime');
  const label = period.date_from || period.date_to
    ? (formatDateIT(period.date_from) || '…') + ' – ' + (formatDateIT(period.date_to) || '…') : allTime;
  return <form className="card detail-period" onSubmit={event => {
    event.preventDefault();
    if (!invalid) apply({ ...draft });
  }}>
    <label>{t(property ? 'pages.property.from' : 'pages.movements.dateFrom')}
      <input type="date" value={draft.date_from} onChange={event => setDraft({ ...draft, date_from: event.target.value })} />
    </label>
    <label>{t(property ? 'pages.property.to' : 'pages.movements.dateTo')}
      <input type="date" value={draft.date_to} min={draft.date_from || undefined} aria-invalid={invalid || undefined}
        onChange={event => setDraft({ ...draft, date_to: event.target.value })} />
    </label>
    <StudioButton variant="primary" icon="funnel" type="submit" disabled={invalid}>{t(property ? 'pages.property.apply' : 'buttons.apply')}</StudioButton>
    <StudioButton variant="quiet" icon="clock-counter-clockwise" onClick={() => {
      const blank = { date_from: '', date_to: '' };
      setDraft(blank);
      apply(blank);
    }}>{allTime}</StudioButton>
    {invalid && <p role="alert" className="error">{t('pages.property.invalidPeriod')}</p>}
    <p className="detail-range"><AppIcon name="calendar" size={18} />{t('pages.jobs.appliedPeriod')} · {label}</p>
  </form>;
}

// Values have already been formatted by each page: properties use euros,
// whereas the job summary supplies integer cents. Never sum the visible rows.
export function CashflowSummary({ income, expense, net }) {
  const { t } = useTranslation();
  const items = [
    ['income', income, 'positive', 'hand-coins'],
    ['expense', expense, 'negative', 'receipt'],
    ['net', net, '', 'chart-line-up'],
  ];
  return <dl className="detail-totals">{items.map(([name, value, tone, icon]) =>
    <div className="card" key={name}>
      <dt><AppIcon name={icon} />{t('pages.dashboard.' + name)}</dt>
      <dd className={tone}>{value}</dd>
    </div>
  )}</dl>;
}

export function LinkedMovements({ rows, count, movementsUrl, pagination, property = false, children }) {
  const { t } = useTranslation();
  const title = t(property ? 'pages.property.movements' : 'pages.jobs.linkedMovements');
  return <section className="card detail-linked" aria-label={title}>
    <div className="detail-section-title">
      <h2>{title} ({count})</h2>
      <div className="studio-core-actions">
        {children}
        <Link className="button" to={movementsUrl}>
          <AppIcon name="movements" />{t(property ? 'pages.property.openMovements' : 'buttons.goToMovements')}<AppIcon name="arrow-right" size={17} />
        </Link>
      </div>
    </div>
    {!rows.length ? <p className="muted">{t(property ? 'pages.property.empty' : 'pages.jobs.emptyPeriod')}</p> : (
      <ul className="detail-rows">
        {rows.map(row => <li key={row.id}>
          <div>
            <strong>{row.description || t('pages.movements.' + row.type)}</strong>
            <div className="muted">{formatDateIT(row.date)} · {t('pages.movements.' + row.type)}</div>
            {row.category_name && <div className="muted">{row.category_name}</div>}
          </div>
          <strong className={row.type === 'income' ? 'positive' : row.type === 'expense' ? 'negative' : ''}>
            {formatCurrency(row.amount_total)}
          </strong>
        </li>)}
      </ul>
    )}
    <StudioPagination label={t(property ? 'pages.property.pagination' : 'pages.jobs.pagination')} {...pagination} />
  </section>;
}
