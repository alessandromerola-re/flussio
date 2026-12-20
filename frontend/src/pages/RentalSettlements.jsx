import { useState } from 'react';
import { Operations, ShareLines, useOutflow } from './RentalOutflows.jsx';
import { partyName } from './RentalForms.jsx';
import { euro, totalCents } from '../utils/rentalReceipts.js';
import Modal from '../components/Modal.jsx';

function Payout({group,registry,label,open,close,saved}) {
  const [picked,setPicked] = useState([]);
  const [note,setNote] = useState('');
  const [review,setReview] = useState(false);
  const {busy,submit,error} = useOutflow(saved);
  const rows = group.rows.filter(row=>picked.includes(row.receipt_id));
  const cents = totalCents(rows);
  const post = () => submit({kind:'payout',owner_id:group.owner_id,cents,reason:note,
    selections:rows.map(({receipt_id,lines})=>({receipt_id,lines}))});
  return <Modal isOpen title={label('payoutTitle')} className="rent-modal" onClose={close} dismissible={!busy} closeOnOverlay={false}>
    <h2>{label('payoutTitle')}</h2>
    <div className="lease-title">
      <strong>{group.owner}</strong>
      <span>{group.account} · {label('remaining')} {euro(totalCents(group.rows))}</span>
    </div>
    {!review && <button className="rent-text" onClick={()=>setPicked(picked.length===group.rows.length ? [] : group.rows.map(r=>r.receipt_id))}>
      {label(picked.length===group.rows.length?'clearMonths':'allReceipts')}</button>}
    {(review?rows:group.rows).map(row=>{
      const r=registry.receipts.find(x=>x.id===row.receipt_id);
      return <div key={r.id} className="rent-op-slip">
        <div className="rent-line">
          {!review && <input type="checkbox" aria-label={r.code} checked={picked.includes(r.id)}
            onChange={e=>setPicked(e.target.checked ? [...picked,r.id] : picked.filter(id=>id!==r.id))} />}
          <button type="button" className="rent-text" onClick={()=>open(r)}>
            {r.snapshot.unit} · {r.snapshot.tenant} · {r.code}
          </button>
          <strong>{euro(row.cents)}</strong>
        </div>
        <ShareLines lines={row.lines} label={label}/>
      </div>;
    })}
    {review ? <><p>{note}</p><p className="rent-warning">{label('payoutReview')}</p></> :
      <label>{label('optionalNote')}<input maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></label>}
    <div className="payment-total">{label('net')}<strong>{euro(cents)}</strong></div>
    {(error || rows.length>500) && <p role="alert" className="rent-warning">{label(error || 'tooManyPayouts')}</p>}
    <div className="modal-actions">
      <button className="ghost" disabled={busy} onClick={review && !error ? ()=>setReview(false) : close}>
        {label(review && !error?'backPayment':'close')}</button>
      <button key={String(review)} className="rent-primary" disabled={busy || !cents || !!error || rows.length>500 || cents>999999999999}
        onClick={review ? post : ()=>setReview(true)}>{label(review?'confirm_payout':'continuePayment')} · {euro(cents)}</button>
    </div>
  </Modal>;
}

export default function RentalSettlements({registry,label,open,inspect,saved,writable}) {
  const [selected,setSelected] = useState(null);
  const [query,setQuery] = useState('');
  const groups = new Map();
  const accounts = new Map(registry.payment_accounts.map(a=>[a.id,a.name]));
  const owners = new Map(registry.parties.map(p=>[p.id,partyName(p)]));
  for (const row of registry.owner_due || []) {
    const key=row.owner_id+'-'+row.account_id;
    if (!groups.has(key)) groups.set(key,{key,owner_id:row.owner_id,owner:owners.get(row.owner_id),
      account:accounts.get(row.account_id) || label('RENTAL_ACCOUNT'),rows:[]});
    groups.get(key).rows.push(row);
  }
  const matches = text => text.toLowerCase().includes(query.trim().toLowerCase());
  const pending = registry.receipts.filter(r=>r.missing_shares);
  const history = registry.outflows.filter(f=>f.kind==='payout' && matches(f.owner_name));
  return <>
    <p className="rent-note">{label('allocationHint')}</p>
    {!!pending.length && <details className="rent-panel cash-settings">
      <summary>{label('unassigned')} · {euro(totalCents(pending.map(r=>({cents:r.balance_cents}))))}</summary>
      <p>{label('setOwnership')}</p>
      {pending.map(r=><button key={r.id} className="payment-option" onClick={()=>open(r)}>
        {r.snapshot.unit} · {r.code} · {euro(r.balance_cents)}</button>)}
    </details>}
    <div className="rent-panel">
      <div className="rent-tools">
        <input type="search" aria-label={label('findOwner')} placeholder={label('findOwner')} value={query} onChange={e=>setQuery(e.target.value)} />
        <strong>{label('toPay')} · {euro(totalCents((registry.owner_due || []).filter(r=>matches(owners.get(r.owner_id)))))}</strong>
      </div>
      {![...groups.values()].some(g=>matches(g.owner)) && <div className="rent-empty">{label('noPayouts')}</div>}
      {[...groups.values()].filter(g=>matches(g.owner)).map(g=><button type="button" key={g.key} className="payment-option"
        disabled={!writable} onClick={()=>setSelected(g)}>
        <strong>{g.owner} · {euro(totalCents(g.rows))} ›</strong>
        <small>{g.account} · {g.rows.length} {label(g.rows.length===1?'receipt':'receipts')}</small>
      </button>)}
    </div>
    <Operations rows={history} {...{label,inspect}} />
    {selected && <Payout group={selected} {...{registry,label,open}} close={()=>setSelected(null)}
      saved={data=>{setSelected(null);saved(data);}} />}
  </>;
}
