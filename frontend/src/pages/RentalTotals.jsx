import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { useId, useState } from 'react';
import { dayLabel, euro, periods } from '../utils/rentalReceipts.js';

// Keep the breakdown in place when a receipt or a payout is opened and closed.
export default function RentalTotals({ label, amounts, initial, children }) {
  const [detail,setDetail] = useState(initial);
  const panel = useId();
  return <>
    <div className="rent-metrics rent-totals">
      {Object.entries(amounts).map(([key,cents])=>
        <button key={key} type="button" aria-expanded={detail===key} aria-controls={panel}
          onClick={()=>setDetail(detail===key ? null : key)}>
          <span>{label(key)} <AppIcon name="chevron" size={16} /></span><strong>{euro(cents)}</strong>
        </button>)}
    </div>
    <section id={panel} className="rent-open-list" hidden={!detail} aria-label={detail && label(detail)}>
      {detail && <>
        <div className="rent-line">
          <strong>{label(detail)} · {euro(amounts[detail])}</strong>
          <button type="button" className="rent-text" onClick={()=>setDetail(null)}>{label('close')}</button>
        </div>
        {amounts[detail] ? <div className="rent-total-items">{children(detail)}</div>
          : <p className="rent-note">{label('noReceipts')}</p>}
      </>}
    </section>
  </>;
}

export function ReceiptAmount({ receipt, lines=receipt.snapshot.lines, caption, cents, open, label }) {
  return <button type="button" className="rent-total-receipt" onClick={()=>open(receipt)}>
    <span>
      <b><RentalUnit receipt={receipt}>{receipt.snapshot.tenant} · {receipt.snapshot.unit}</RentalUnit></b>
      <small>{caption} · {receipt.kind==='deposit' ? label('security') : periods(lines)}</small>
      <small>{receipt.code} · {dayLabel(receipt.issued_on)}{receipt.movement_id!==undefined && <> · {receipt.movement_id ? '#'+receipt.movement_id : label('carryBalance')}</>}</small>
    </span>
    <strong>{euro(cents)} <AppIcon name="caret-right" size={16} /></strong>
  </button>;
}
