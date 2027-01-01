import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateIT } from '../../utils/date.js';
import { formatCurrency } from '../../utils/currency.js';
import AppIcon from '../AppIcon.jsx';
import StudioButton from './StudioButton.jsx';
import StudioBadge from './StudioBadge.jsx';
import { StudioMovementAttachments } from './StudioAttachments.jsx';

function Amount({ row }) {
  return <strong className={'ledger-amount ledger-amount--' + row.type}>
    {row.type === 'income' && Number(row.amount_total) > 0 ? '+' : ''}{formatCurrency(row.amount_total)}
  </strong>;
}

function Kind({ type }) {
  const { t } = useTranslation();
  const tone = type === 'income' ? 'success' : type === 'expense' ? 'danger' : 'info';
  return <StudioBadge tone={tone} icon={type === 'transfer' ? 'arrows-left-right' : undefined}>
    {t('pages.movements.' + type)}
  </StudioBadge>;
}

function Links({ row }) {
  return <>
    {row.property_name && <span className="ledger-reference"><AppIcon name="buildings" size={16} />{row.property_name}</span>}
    {row.job_name && <span className="ledger-reference"><AppIcon name="briefcase" size={16} />{row.job_name}</span>}
    {row.rental_code && <span className="ledger-reference"><AppIcon name="lock-key" size={16} />{row.rental_code}</span>}
    {row.recurring_template_title && <span className="ledger-reference"><AppIcon name="recurring" size={16} />{row.recurring_template_title}</span>}
  </>;
}

function Accounts({ row }) {
  const { t } = useTranslation();
  const legs = row.accounts || [];
  if (row.type === 'transfer') {
    const names = direction => legs.filter(leg => leg.direction === direction).map(leg => leg.account_name).filter(Boolean).join(' · ');
    const from = names('out');
    const to = names('in');
    if (from && to) return <>{from}<span className="ledger-reference">
      <AppIcon name="arrow-right" size={16} /><span className="sr-only">{t('pages.movements.accountTo')}</span>{to}
    </span></>;
  }
  return legs.map(leg => leg.account_name).filter(Boolean).join(' · ') || t('common.none');
}

function Description({ row }) {
  const { t } = useTranslation();
  const info = [row.contact_name, row.category_name].filter(Boolean).join(' · ');
  return <>
    <strong className="ledger-description">{row.description || t('pages.movements.' + row.type)}</strong>
    {info && <span className="ledger-subtext">{info}</span>}
  </>;
}

export default function MovementList({ rows, selectedId, onOpen, total, filters, hasNext, onPage, loading }) {
  const { t } = useTranslation();
  const { offset, limit } = filters;
  const dialogHost = useRef(null);
  const attachments = row => <StudioMovementAttachments movement={row} dialogHost={dialogHost}
    emptyLabel={t('pages.movements.noAttachments')} />;
  const detailTrigger = row => ({
    'data-focus-peer': 'detail-' + row.id,
    onClick: event => onOpen(row, event.currentTarget),
  });
  return <>
    {rows.length > 0 && <>
      {/* Neither responsive branch may hide a dialog during rotation. */}
      <div className="studio-attachments" ref={dialogHost} />
      <table className="movements-table ledger-table">
        <caption className="sr-only">{t('pages.movements.title')}</caption>
        <thead><tr>
          <th scope="col">{t('pages.movements.date')}</th>
          <th scope="col">{t('rentals.movement')}</th>
          <th scope="col">{t('pages.movements.account')} / {t('pages.movements.links')}</th>
          <th scope="col" className="ledger-kind">{t('pages.movements.type')}</th>
          <th scope="col" className="ledger-figure">{t('pages.movements.amount')}</th>
          <th scope="col" className="ledger-files">{t('pages.movements.attachments')}</th>
          <th scope="col"><span className="sr-only">{t('pages.movements.open')}</span></th>
        </tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id} className={selectedId === row.id ? 'is-selected' : undefined}>
              <td>{formatDateIT(row.date)}</td>
              <td>
                <button type="button" className="ledger-open" {...detailTrigger(row)}>
                  <Description row={row} />
                </button>
                <span className="ledger-tablet-kind"><Kind type={row.type} /></span>
              </td>
              <td><Accounts row={row} /><Links row={row} /></td>
              <td className="ledger-kind"><Kind type={row.type} /></td>
              <td className="ledger-figure"><Amount row={row} /></td>
              <td className="ledger-files">{attachments(row)}</td>
              <td><StudioButton variant="quiet" icon="caret-right" aria-label={t('pages.movements.open')}
                title={t('pages.movements.open')} {...detailTrigger(row)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ledger-cards">
        {rows.map(row => (
          <article className="movement-mobile-card" key={row.id}>
            <button type="button" className="movement-mobile-open" {...detailTrigger(row)}>
              <span className="ledger-card-meta"><Kind type={row.type} />{formatDateIT(row.date)}</span>
              <Amount row={row} />
              <span className="ledger-card-copy"><Description row={row} /></span>
              <span className="ledger-card-accounts"><Accounts row={row} /><Links row={row} /></span>
            </button>
            {Number(row.attachment_count || row.attachments_count) > 0 && attachments(row)}
          </article>
        ))}
      </div>
    </>}
    {total > 0 && <nav className="ledger-pages" aria-label={t('pages.movements.pagination')}>
      <StudioButton variant="quiet" icon="arrow-left" disabled={!offset || loading} onClick={() => onPage(Math.max(0, offset - limit))}>
        {t('pages.movements.previous')}
      </StudioButton>
      <span>{offset + (rows.length ? 1 : 0)}–{Math.min(offset + rows.length, total)} / {total}</span>
      <StudioButton variant="quiet" icon="arrow-right" disabled={!hasNext || loading} onClick={() => onPage(offset + limit)}>
        {t('pages.movements.next')}
      </StudioButton>
    </nav>}
  </>;
}
