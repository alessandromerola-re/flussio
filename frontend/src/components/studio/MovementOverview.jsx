import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api.js';
import { buildDashboardRange } from '../../utils/dashboardRange.js';
import { formatCurrencyFromCents } from '../../utils/currency.js';
import { formatDateIT } from '../../utils/date.js';
import AppIcon from '../AppIcon.jsx';
import StudioButton from './StudioButton.jsx';

// Account balances include opening balances. Neither balances nor dashboard
// cash flows can be reconstructed by summing a single page of transactions.
function accountBalance(accounts) {
  if (!accounts?.length) return null;
  let total = 0;
  for (const { balance } of accounts) {
    if (balance == null || balance === '' || !Number.isFinite(Number(balance))) return null;
    total += Math.round(Number(balance) * 100);
  }
  return total;
}

function Metric({ icon, label, value, note, tone }) {
  return <div className={'ledger-metric ' + (tone || '')}>
    <dt><span className="ledger-metric-symbol"><AppIcon name={icon} size={23} /></span>{label}</dt>
    <dd>{formatCurrencyFromCents(value) ?? '—'}<small>{note}</small></dd>
  </div>;
}

export default function MovementOverview({ accounts, revision }) {
  const { t } = useTranslation();
  const [snapshot, setSnapshot] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const { from, to } = buildDashboardRange('currentmonth');

  useEffect(() => {
    let current = true;
    setSnapshot(null);
    const load = async () => {
      try {
        const data = await api.getDashboardSummary({ from, to, period: 'currentmonth' });
        if (current) setSnapshot({ data });
      } catch {
        if (current) setSnapshot({ error: true });
      }
    };
    load();
    return () => { current = false; };
  }, [from, to, revision, attempt]);

  const data = snapshot?.data;
  const period = formatDateIT(from).slice(0, 5) + ' – ' + formatDateIT(to);
  return <section aria-label={t('pages.movements.overview')} className="ledger-overview">
    <dl aria-busy={!snapshot} className="ledger-metrics">
      <Metric icon="wallet" label={t('pages.movements.balance')} value={accountBalance(accounts)}
        note={t('pages.movements.openingIncluded')} />
      <Metric icon="hand-coins" label={t('pages.movements.inflows')} tone="is-in"
        value={data?.income_sum_cents} note={period} />
      <Metric icon="receipt" label={t('pages.movements.outflows')} tone="is-out"
        value={data?.expense_sum_cents == null ? null : Math.abs(data.expense_sum_cents)} note={period} />
      <Metric icon="chart-line-up" label={t('pages.movements.netFlow')} value={data?.net_sum_cents}
        tone={data?.net_sum_cents < 0 ? 'is-out' : data?.net_sum_cents > 0 ? 'is-in' : ''} note={period} />
    </dl>
    {snapshot?.error && <div className="ledger-notice" role="status">
      <AppIcon name="info" />{t('pages.movements.overviewError')}
      <StudioButton variant="quiet" onClick={() => setAttempt(n => n + 1)}>{t('buttons.retry')}</StudioButton>
    </div>}
  </section>;
}
