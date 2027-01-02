import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { useState } from 'react';
import { Operations, ShareLines, useOutflow } from './RentalOutflows.jsx';
import { partyName } from './RentalForms.jsx';
import { balance, cashCountLabel, dayLabel, euro, periods, totalCents } from '../utils/rentalReceipts.js';
import { ownerStatement } from '../utils/rentalReview.js';
import RentalTotals, { ReceiptAmount } from './RentalTotals.jsx';
import Modal from '../components/Modal.jsx';

function Payout({group,registry,label,open,close,saved,writable,refreshConflict}) {
  const [picked,setPicked] = useState([]);
  const [note,setNote] = useState('');
  const [review,setReview] = useState(false);
  const {busy,submit,error} = useOutflow(saved,refreshConflict);
  const rows = group.rows.filter(row=>picked.includes(row.receipt_id));
  const cents = totalCents(rows);
  const post = () => submit({kind:'payout',owner_id:group.owner_id,cents,reason:note,
    selections:rows.map(({receipt_id,lines})=>({receipt_id,lines}))});
  return <Modal isOpen title={label('payoutTitle')} className="rent-modal" onClose={close} dismissible={!busy} closeOnOverlay={false}>
    <h2><AppIcon name="hand-coins" size={24} /> {label('payoutTitle')}</h2>
    <div className="lease-title">
      <strong>{group.owner}</strong>
      <span>{group.account} · {label('remaining')} {euro(totalCents(group.rows))}</span>
    </div>
    {writable && !review && <button className="rent-text" onClick={()=>setPicked(picked.length===group.rows.length ? [] : group.rows.map(r=>r.receipt_id))}>
      {label(picked.length===group.rows.length?'clearMonths':'allReceipts')}</button>}
    {(review?rows:group.rows).map(row=>{
      const r=registry.receipts.find(x=>x.id===row.receipt_id);
      return <div key={r.id} className="rent-op-slip">
        <div className="rent-line">
          {writable && !review && <input type="checkbox" aria-label={r.code} checked={picked.includes(r.id)}
            onChange={e=>setPicked(e.target.checked ? [...picked,r.id] : picked.filter(id=>id!==r.id))} />}
          <button type="button" className="rent-text" onClick={()=>open(r)}>
            <RentalUnit receipt={r}/>{r.snapshot.unit} · {r.snapshot.tenant} · {r.code}
          </button>
          <strong>{euro(row.cents)}</strong>
        </div>
        <ShareLines lines={row.lines} label={label}/>
      </div>;
    })}
    {writable && (review ? <><p>{note}</p><p className="rent-warning">{label('payoutReview')}</p></> :
      <label>{label('optionalNote')}<input maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></label>)}
    {writable && <div className="payment-total">{label('net')}<strong>{euro(cents)}</strong></div>}
    {(error || rows.length>500) && <p role="alert" className="rent-warning">{label(error || 'tooManyPayouts')}</p>}
    <div className="modal-actions">
      <button className="ghost" disabled={busy} onClick={review && !error ? ()=>setReview(false) : close}>
        {label(review && !error?'backPayment':'close')}</button>
      {writable && <button key={String(review)} className="rent-primary" disabled={busy || !cents || !!error || rows.length>500 || cents>999999999999}
        onClick={review ? post : ()=>setReview(true)}><AppIcon name={review ? 'check-circle' : 'arrow-right'} size={18} /> {label(review?'confirm_payout':'continuePayment')} · {euro(cents)}</button>}
    </div>
  </Modal>;
}

export default function RentalSettlements({registry,label,open,inspect,saved,writable,owner,setOwner,editUnit,shortcut,refreshConflict}) {
  const [selected,setSelected] = useState(null);
  const [query,setQuery] = useState('');
  const groups = new Map();
  const accounts = new Map(registry.payment_accounts.map(a=>[a.id,a.name]));
  const owners = new Map(registry.parties.filter(p=>p.role!=='tenant').map(p=>[p.id,partyName(p)])
    .sort((a,b)=>a[1].localeCompare(b[1],'it')));
  const matchesOwner = id => (owners.get(id) || '').toLowerCase().includes(query.trim().toLowerCase());
  const {due,history,costsOnly,items,gross,expenses,paid,net} = ownerStatement(registry,owner,matchesOwner);
  const receipts = new Map(registry.receipts.map(r=>[r.id,r]));
  for (const row of due) {
    const key=row.owner_id+'-'+row.account_id;
    if (!groups.has(key)) groups.set(key,{key,owner_id:row.owner_id,owner:owners.get(row.owner_id),
      account:accounts.get(row.account_id) || label('RENTAL_ACCOUNT'),rows:[]});
    groups.get(key).rows.push(row);
  }
  const pending = registry.receipts.filter(r=>r.missing_shares);
  const period = label('throughToday')+' '+dayLabel(registry.today);
  return <>
    <div className="rent-panel">
      <div className="rent-tools">
        <input type="search" aria-label={label('findOwner')} placeholder={label('findOwner')} value={query}
          onChange={e=>{setQuery(e.target.value); setOwner('');}}/>
        <select aria-label={label('allOwners')} value={owner} onChange={e=>{setOwner(e.target.value); setQuery('');}}>
          <option value="">{label('allOwners')}</option>
          {[...owners].filter(([id])=>matchesOwner(id)).map(([id,name])=><option key={id} value={id}>{name} · #{id}</option>)}
        </select>
        <strong>{period}</strong>
      </div>
      <RentalTotals label={label} initial={shortcut==='toPay' ? shortcut : null}
        amounts={{collectedShare:gross, costs:expenses, paidOut:paid, toPay:net}}>
        {key=>items.filter(item=>item[key]>0).map(item=>{
          const r=receipts.get(item.receipt_id);
          const ownerName=item.payout?.owner_name || owners.get(item.owner_id);
          const lines=item.lines.filter(line=>key==='paidOut' ? line.paid || (item.payout && line.cents)
            : line[key==='costs'?'expense':key==='collectedShare'?'gross':'cents']>0);
          return <div key={item.owner_id+'-'+r.id}>
            <ReceiptAmount receipt={r} lines={lines} caption={ownerName+' #'+item.owner_id}
              cents={item[key]} open={open} label={label}/>
            <details>
              <summary>{label('monthShare')}</summary>
              <ShareLines lines={lines} label={label}/>
            </details>
            {item.payout && <button type="button" className="rent-text" onClick={()=>inspect(item.payout)}>
              {label('op_payout')} #{item.payout.movement_id}
            </button>}
          </div>;
        })}
      </RentalTotals>
    </div>
    <p className="rent-note">{label('allocationHint')}</p>
    {!!pending.length && <details className="rent-panel cash-settings" open={shortcut==='missingShares'}>
      <summary>{label('unassigned')} · {dayLabel(registry.today)} · {euro(pending.reduce((n,r)=>n+balance(r),0))}</summary>
      <p>{label('setOwnership')}</p>
      {pending.map(r=>{
        const unit = registry.units.find(u=>u.property_id===r.snapshot.property_id);
        return <div key={r.id} className="rent-line rent-op-slip">
          <button className="rent-text" onClick={()=>open(r)}><RentalUnit receipt={r}/>{r.snapshot.unit} · {r.code} · {euro(balance(r))}
            {balance(r)===0 && r.expenses>0 && <small>{label('unassignedCosts')} · {euro(r.expenses)}</small>}
            <small>{r.snapshot.tenant} · {label('competence')} {periods(r.snapshot.lines)}</small></button>
          {unit && <button className="ghost" onClick={()=>editUnit(unit)}>{label(writable?'editShares':'openProperty')}</button>}
        </div>;
      })}
    </details>}
    <div className="rent-panel">
      {!groups.size && <div className="rent-empty">{label('noPayouts')}</div>}
      {[...groups.values()].map(g=><button type="button" key={g.key} className="payment-option"
        onClick={()=>setSelected(g)}>
        <strong>{g.owner} · {euro(totalCents(g.rows))} <AppIcon name="caret-right" size={16} /></strong>
        <small>{g.account} · {g.rows.length} {label(cashCountLabel(g.rows.length,g.rows.some(r=>receipts.get(r.receipt_id)?.carry)))}</small>
      </button>)}
    </div>
    {costsOnly.map(row=>{
      const r=receipts.get(row.receipt_id);
      return <details className="rent-panel cash-settings" key={row.owner_id+'-'+r.id}>
        <summary>{owners.get(row.owner_id)} · <RentalUnit receipt={r}/>{r.snapshot.unit} · {label('costs')} · {euro(row.lines.reduce((n,l)=>n+l.expense,0))}
          {row.lines.some(l=>l.paid) && ' · '+label('carryPaid')+' · '+euro(row.lines.reduce((n,l)=>n+(l.paid || 0),0))}</summary>
        <button className="rent-text" onClick={()=>open(r)}>{r.code}</button>
        <ShareLines lines={row.lines} label={label}/>
      </details>;
    })}
    <Operations rows={history} {...{label,inspect}} />
    {selected && <Payout group={selected} {...{registry,label,open,writable,refreshConflict}} close={()=>setSelected(null)}
      saved={data=>{setSelected(null);saved(data);}} />}
  </>;
}
