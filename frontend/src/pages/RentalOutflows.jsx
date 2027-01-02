import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../services/api.js';
import Modal from '../components/Modal.jsx';
import { balance, centsOf, dayLabel, eligibleCash, euro, monthLabel, periods, requestKey } from '../utils/rentalReceipts.js';

export function useOutflow(saved,refreshConflict) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [key] = useState(requestKey);
  async function submit(data) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.rentalOutflow({...data,request_key:key});
      saved(result);
    } catch (reason) {
      if (['RENTAL_COMMITTED','RENTAL_STALE','RENTAL_CASH_SOURCE'].includes(reason.code)) {
        refreshConflict(reason.code);
        return;
      }
      setError(reason.code?.startsWith('RENTAL_') ? reason.code : 'verifyOutflow');
      setBusy(false);
    }
  }
  return { busy,error,submit };
}

export function ReceiptActions({receipt:r,registry,label,writable,choose}) {
  if (!writable || r.reversed || !balance(r) || !registry) return null;
  if (r.pending) return <p className="rent-note">{label('lockedBatch')}</p>;
  const manager = registry.can_adjust_month;
  const deposit = r.kind==='deposit';
  const actions = [];
  if (!deposit && registry.can_collect && eligibleCash(r,registry)) actions.push('expense');
  if (deposit && manager && (r.method==='bank' || eligibleCash(r,registry))) actions.push('refund');
  if (manager && !r.carry && r.cents===balance(r)) actions.push('reverse');
  return <div className="rent-op-actions">{actions.map(k=>
    <button className={k==='reverse'?'rent-danger':'ghost'} key={k} type="button" onClick={()=>choose(k)}>{label('do_'+k)}</button>)}</div>;
}

export function OutflowForm({registry,kind,initial,label,close,saved,refreshConflict}) {
  const [selected,setSelected] = useState(initial?.id || '');
  const [amount,setAmount] = useState(kind==='refund' ? (balance(initial)/100).toFixed(2).replace('.',',') : '');
  const [reason,setReason] = useState('');
  const [review,setReview] = useState(false);
  const {busy,submit,error} = useOutflow(saved,refreshConflict);
  const choices = initial ? [initial] : registry.receipts.filter(r=>r.kind!=='deposit' && eligibleCash(r,registry));
  const r = choices.find(x=>x.id===selected);
  const cents = kind==='reverse' ? r.cents : centsOf(amount);
  const invalid = !r || !cents || cents>balance(r) || (kind!=='refund' && !reason.trim());
  return <Modal isOpen title={label('do_'+kind)} className="rent-modal" onClose={close} dismissible={!busy} closeOnOverlay={false}>
    <h2><AppIcon name="wallet" size={24} /> {label('do_'+kind)}</h2>
    <p className="rent-note">{label(kind+'Hint')}</p>
    {!initial && !review && <label>{label('cashSource')}
      <select value={selected} onChange={e=>setSelected(Number(e.target.value))}>
        <option value="">{label('selectReceipt')}</option>
        {choices.map(x=><option key={x.id} value={x.id}>{x.snapshot.unit} · {x.snapshot.tenant} · {x.code} · {euro(balance(x))}</option>)}
      </select>
    </label>}
    {r && <div className="lease-title">
      <strong><RentalUnit receipt={r}>{r.snapshot.tenant} · {r.snapshot.unit}</RentalUnit></strong>
      <span>{r.code} · {r.kind==='deposit'?label('security'):periods(r.snapshot.lines)}</span>
      <span>{r.snapshot.account} · {label('remaining')} {euro(balance(r))}</span>
      {kind==='reverse' && r.method==='cash' && <span>{label('cashHolder')} · {
        r.holder_id===registry.operator_id ? label('myCash') : r.operator_name}</span>}
    </div>}
    {!review ? <div className="rent-fields">
      {kind!=='reverse' && <label>{label('outAmount')}
        <input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} />
      </label>}
      <label className="rent-wide">{label(kind==='refund'?'optionalNote':'operationReason')}
        <input value={reason} maxLength={300} onChange={e=>setReason(e.target.value)} />
      </label>
      {r && cents>balance(r) && <p role="alert">{label('tooHigh')}</p>}
    </div> : <>
      {reason && <p>{reason}</p>}
      <p className="rent-warning">{label('outReview')}</p>
    </>}
    <div className="payment-total">{label('do_'+kind)} <strong>{euro(cents)}</strong></div>
    {error && <p role="alert" className="rent-warning">{label(error)}</p>}
    <div className="modal-actions">
      <button className="ghost" disabled={busy} onClick={review && !error ? ()=>setReview(false) : close}>
        {label(review && !error?'backPayment':'cancel')}</button>
      <button className="rent-primary" key={String(review)} disabled={busy || invalid || !!error}
        onClick={()=>review ? submit({kind,receipt_id:r.id,cents,reason}) : setReview(true)}>
        <AppIcon name={review ? 'check-circle' : 'arrow-right'} size={18} /> {label(review?'confirm_'+kind:'continuePayment')} · {euro(cents)}
      </button>
    </div>
  </Modal>;
}

function OperationCopy({entry,registry,label,open}) {
  const payout = entry.kind==='payout';
  const byId = new Map(registry.receipts.map(r=>[r.id,r]));
  const first = byId.get(entry.items[0].receipt_id);
  return <section className="rent-operation-copy">
    <small>{first.snapshot.company} · {dayLabel(entry.issued_on)}</small>
    <h2>{label('op_'+entry.kind)}</h2>
    <div className="lease-title">
      <strong>{entry.owner_name || first.snapshot.tenant}</strong>
      <span>{entry.code} · {first.snapshot.account}{entry.movement_id && <> · {label('movement')} #{entry.movement_id}</>}</span>
    </div>
    {entry.items.map(item=>{
      const r=byId.get(item.receipt_id);
      const source=<RentalUnit receipt={r}>{r.snapshot.unit} · {r.snapshot.tenant} · {r.code}</RentalUnit>;
      return <div className="rent-op-slip" key={r.id}>
        {open ? <button className="rent-text" onClick={()=>open(r)}>{source}</button> : <strong>{source}</strong>}
        {payout ? <ShareLines lines={item.lines} label={label}/> :
          <p>{r.kind==='deposit'?label('security'):periods(item.lines)} · {euro(item.cents)}</p>}
      </div>;
    })}
    {entry.till && (!payout || open) && <p>{label('cashHolder')} · {entry.tillName} #{entry.till}</p>}
    {entry.reason && <p>{entry.reason}</p>}
    <div className="payment-total">{label('total')} <strong>{euro(entry.cents)}</strong></div>
    <p>{label('operator')} · {entry.actor_name} #{entry.actor_id} · {new Date(entry.created_at).toLocaleTimeString('it-IT',{timeZone:'Europe/Rome'})}</p>
    <p>{label('signature')} __________________________</p>
  </section>;
}

export function ShareLines({lines,label}) {
  const prior=lines.some(l=>l.paid>0);
  return <div className={prior?'rent-share-lines with-prior':'rent-share-lines'}>
    <div><small>{label('monthShare')}</small><small>{label('gross')}</small><small>{label('costs')}</small>
      {prior && <small>{label('carryPaid')}</small>}<small>{label('net')}</small></div>
    {lines.map(l=><div key={l.month}>
      <span>{monthLabel(l.month)} · {Number(l.share)}%</span>
      <span>{euro(l.gross)}</span><span>{euro(l.expense)}</span>
      {prior && <span>{euro(l.paid || 0)}</span>}<b>{euro(l.cents)}</b>
    </div>)}
  </div>;
}

export function OperationDialog({entry,registry,label,open,close}) {
  return <>
    <Modal isOpen title={label('op_'+entry.kind)} className="rent-modal" onClose={close}>
      <OperationCopy {...{entry,registry,label,open}} />
      <div className="modal-actions">
        <button className="ghost" onClick={close}>{label('close')}</button>
        <button className="rent-primary" onClick={()=>window.print()}><AppIcon name="printer" size={18} /> {label(entry.kind==='payout'?'printStatement':'print')}</button>
      </div>
    </Modal>
    {createPortal(<div className="rent-print-sheet studio-surface" aria-hidden="true">
      <OperationCopy {...{entry,registry,label}} />
    </div>,document.body)}
  </>;
}

export function Operations({rows,label,inspect,expanded=false}) {
  if (!rows.length) return null;
  return <details className="rent-panel cash-settings" open={expanded}>
    <summary>{label('outHistory')} · {rows.length}</summary>
    {rows.map(f=><button type="button" key={f.id} className="payment-option" onClick={()=>inspect(f)}>
      <strong>{label('op_'+f.kind)} · {euro(f.cents)} {f.owner_name && ' · '+f.owner_name}</strong>
      <small>{dayLabel(f.issued_on)} · {f.reason || f.code} · {f.till && label('cashHolder')+' '+f.tillName+' · '}{label('operator')} {f.actor_name}{f.movement_id && <> · {label('movement')} #{f.movement_id}</>}</small>
    </button>)}
  </details>;
}
