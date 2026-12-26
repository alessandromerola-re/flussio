import { leaseFigures } from '../utils/rentalContractSummary.js';
import { dayLabel, euro, monthLabel } from '../utils/rentalReceipts.js';

export function leaseStatus(contract, today) {
  if (!contract.start_date || !today || (contract.end_date && contract.end_date < contract.start_date)) return 'toCheck';
  if (contract.end_date && contract.end_date < today) return 'ended';
  return contract.start_date > today ? 'futureLease' : 'activeLease';
}

export function LeaseStatus({ contract, today, label }) {
  const state = leaseStatus(contract, today);
  return <b className={'rent-lease-status '+state}>{label(state)}</b>;
}

export default function RentalLeaseFigures({position,registry,label}) {
  if (!position) return null;
  const {month,rateLabel,rate,collected,held,due,overdue,current} =
    leaseFigures(position,registry.receipts || [],registry.today);
  const show = cents => cents==null ? label('toCheck') : euro(cents);
  return <section className="rent-wide lease-figures">
    <dl className="lease-summary">
      <div><dt>{label(rateLabel)} {month && monthLabel(month)}</dt><dd>{show(rate)}</dd></div>
      <div><dt>{label('held')}</dt><dd>{show(held)}</dd></div>
      <div><dt>{label('leaseCollected')}</dt><dd>{show(collected)}</dd></div>
      <div><dt>{label('balanceToday')} {registry.today && dayLabel(registry.today)}</dt><dd>{show(due)}</dd></div>
    </dl>
    {due!=null && <p>{label('contractArrears')} <b>{show(overdue)}</b> · {label('currentOpen')} <b>{show(current)}</b></p>}
    <small>{label('leaseCollectedHint')}</small>
    {position.pendingOpening && <p className="rent-check">{label('pendingOpeningNotice')}</p>}
    {position.review && <p className="rent-check">{label(position.reason || 'toCheck')}</p>}
  </section>;
}
