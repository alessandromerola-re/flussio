import { balance, totalCents } from './rentalReceipts.js';
import { rentAt } from './rentalRegister.js';

// Receipts measure actual collections (including advances). The balance is
// independent and follows the register, including the opening book rules.
export function leaseFigures(position, receipts, today) {
  const {contract, lines, review} = position;
  const valid = receipts.filter(r=>r.contract_id===contract.id && !r.reversed);
  const rent = valid.filter(r=>!r.carry && r.kind!=='deposit');
  const held = valid.filter(r=>r.kind==='deposit').reduce((n,r)=>n+balance(r),0);
  const first = contract.first_due?.slice(0,7);
  const end = contract.end_date?.slice(0,7);
  const current = today?.slice(0,7);
  const month = !first || !current ? null : today < contract.start_date || current < first
    ? first : contract.end_date && contract.end_date < today ? end : current;
  const rateLabel = month && (today < contract.start_date || current < first) ? 'firstManagedRate'
    : contract.end_date && contract.end_date < today ? 'lastManagedRate' : 'currentRent';
  return {
    month, rateLabel, rate:month && !review ? rentAt(contract,month) : null,
    collected:totalCents(rent), held,
    due:review || !today ? null : totalCents(lines),
    overdue:review || !today ? null : totalCents(lines.filter(l=>!l.current)),
    current:review || !today ? null : totalCents(lines.filter(l=>l.current)),
  };
}
