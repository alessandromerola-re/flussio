import { useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../services/api.js';
import RentalHandovers from './RentalHandovers.jsx';
import Modal from '../components/Modal.jsx';
import { matches } from '../utils/rentalLocations.js';
import { Operations, ReceiptActions } from './RentalOutflows.jsx';
import { amountInWords, balance, eligibleCash, dayLabel, euro, monthLabel, periods } from '../utils/rentalReceipts.js';

function PrintedCopy({ receipt, archive, label }) {
  const { snapshot:s, code, issued_on, cents, method, internal_number, operator_name } = receipt;
  return <section className="rent-copy">
    <header>
      <div><small>{label(archive?'officeCopy':'clientCopy')}</small><h2>{label('receipt')} · {code}</h2></div>
      <div><strong>{dayLabel(issued_on)}</strong><small>{s.company}</small></div>
    </header>
    <p>{label('receivedFrom')} <b>{s.tenant}</b></p>
    <p>{label(receipt.kind==='deposit'?'depositFor':'rentFor')} <b>{s.unit}</b> {s.location}</p>
    {s.owners && <p>{label('owners')} · {s.owners}</p>}
    {receipt.kind!=='deposit' && <p>{label('periods')} · {periods(s.lines)}</p>}
    <div className="copy-amount"><div><b>{label('method_'+method)}</b> · {amountInWords(cents)}</div>
      <strong>{euro(cents)}</strong></div>
    <footer><span>{archive ? label('internalNumber')+' '+internal_number+' · '+operator_name : label('stampSpace')}</span>
      <span>{label('signature')} __________________________</span></footer>
  </section>;
}

export function ReceiptDialog({ receipt, label, close, registry, writable, choose, inspect }) {
  const linked = (registry?.outflows || []).filter(f=>f.items.some(i=>i.receipt_id===receipt.id));
  const { snapshot:s } = receipt;
  return <>
    <Modal isOpen title={label('receipt')} className="rent-modal" onClose={close}>
      <h2>{label('receipt')} · {receipt.code}</h2>
      <div className="lease-title">
        <strong>{s.tenant} · {s.unit}</strong>
        <span>{s.location}</span>
        <span>{dayLabel(receipt.issued_on)} · {label('method_'+receipt.method)} · {s.account}</span>
      </div>
      {receipt.reversed && <p className="rent-warning">{label('reversed')}</p>}
      {receipt.kind==='deposit' && <p>{label('held')} · {euro(balance(receipt))}</p>}
      <div className="payment-lines">{s.lines.map(l=><div key={l.month}><span>{monthLabel(l.month)}</span><b>{euro(l.cents)}</b></div>)}</div>
      <div className="payment-total">{label('total')} <strong>{euro(receipt.cents)}</strong></div>
      <p className="rent-note">{receipt.operator_name} · {label('internalNumber')} {receipt.internal_number}
        {' · '}{label('movement')} #{receipt.movement_id}</p>
      {linked.map(f=><button type="button" className="payment-option" key={f.id} onClick={()=>inspect(f)}>
        <strong>{label('op_'+f.kind)} · {euro(f.items.find(i=>i.receipt_id===receipt.id).cents)}</strong>
        <small>{dayLabel(f.issued_on)} · {f.owner_name || f.reason} · {label('movement')} #{f.movement_id}</small>
      </button>)}
      <ReceiptActions {...{receipt,registry,label,writable,choose}}/>
      <div className="modal-actions">
        <button type="button" className="ghost" onClick={close}>{label('close')}</button>
        {!receipt.reversed && <button type="button" className="rent-primary" onClick={()=>window.print()}>{label('printCopies')}</button>}
      </div>
    </Modal>
    {!receipt.reversed && createPortal(<div className="rent-print-sheet" aria-hidden="true">
      <PrintedCopy {...{receipt,label}} /><PrintedCopy {...{receipt,label}} archive />
    </div>,document.body)}
  </>;
}

function Operator({ operator, label, saved }) {
  const [name,setName] = useState(operator.name);
  const [enabled,setEnabled] = useState(operator.enabled);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try { saved(await api.saveRentalOperator(operator.id,{name,enabled})); }
    catch { setError(label('saveError')); }
    finally { setBusy(false); }
  }
  return <form className="cash-operator" onSubmit={save}>
    <label>{label('operatorName')} #{operator.id}
      <input value={name} onChange={e=>setName(e.target.value)} required maxLength={100} /></label>
    <label><input type="checkbox" checked={enabled} disabled={operator.manager}
      onChange={e=>setEnabled(e.target.checked)} /> {label('canCollect')}</label>
    <button className="ghost" disabled={busy || !name.trim() || (operator.name===name && enabled===operator.enabled)}>{label('save')}</button>
    {error && <span role="alert">{error}</span>}
  </form>;
}

function ReceiptList({ rows,label,open,cash=false }) {
  const [filter,setFilter] = useState('');
  const visible = rows.filter(r=>!filter || (filter==='reversed' ? r.reversed : !r.reversed && (r.kind || 'rent')===filter));
  const [search,setSearch] = useState('');
  const filtered = visible.filter(r=>matches(search,[r.code,r.operator_name,r.snapshot.tenant,r.snapshot.unit,
    r.snapshot.location,dayLabel(r.issued_on),...r.snapshot.lines.map(l=>monthLabel(l.month))]));
  return <div className="rent-panel">
    <div className="rent-tools">
      <input type="search" aria-label={label('search')} placeholder={label('searchReceipts')}
        value={search} onChange={e=>setSearch(e.target.value)} />
      {!cash && <select aria-label={label('filter')} value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="">{label('allDocuments')}</option>
        <option value="rent">{label('rentKind')}</option>
        <option value="deposit">{label('security')}</option>
        <option value="reversed">{label('reversed')}</option>
      </select>}
      <strong>{filtered.length} · {euro(filtered.reduce((sum,r)=>sum+(cash?balance(r):r.reversed?0:r.cents),0))}</strong>
    </div>
    {!filtered.length && <div className="rent-empty">{label('noReceipts')}</div>}
    {filtered.map(r=><button className="receipt-row" type="button" key={r.id} onClick={()=>open(r)}>
      <span><b>{r.code}</b><small>{dayLabel(r.issued_on)} · {label('method_'+r.method)}</small></span>
      <span><b>{r.snapshot.tenant}</b><small>{r.snapshot.unit} · {r.kind==='deposit'?label('security'):periods(r.snapshot.lines)}</small></span>
      <span>{r.operator_name}<small>{label('movement')} #{r.movement_id}</small></span>
      <strong>{r.reversed ? label('reversed') : euro(cash?balance(r):r.cents)} ›
        {cash && r.cents!==balance(r) && <small>{label('gross')} {euro(r.cents)}</small>}
        {!cash && r.kind==='deposit' && !r.reversed && <small>{label('held')} {euro(balance(r))}</small>}</strong>
    </button>)}
  </div>;
}

export default function RentalReceipts({ registry, label, tab, open, writable, saved, spend, inspect }) {
  const { operators=[],operator_id,receipts=[],manage_cash } = registry;
  const [selected,setSelected] = useState(operator_id);
  const history=(registry.outflows || []).filter(f=>manage_cash || f.actor_id===operator_id);
  if (tab==='receipts') return <>
    <ReceiptList rows={receipts} {...{label,open}} />
    <Operations rows={history} {...{label,inspect}}/>
  </>;
  const handed = new Map((registry.handovers || []).filter(h=>h.status==='received').map(h=>[h.id,h.resolved_by]));
  const holder = r=>r.holder_id ?? handed.get(r.handover_id) ?? r.operator_id;
  const cash = receipts.filter(r=>r.method==='cash' && balance(r)>0 && (manage_cash || holder(r)===operator_id));
  const names = new Map(operators.filter(o=>o.enabled || o.id===operator_id).map(o=>[o.id,o.name]));
  for (const r of cash) if (!names.has(r.operator_id)) names.set(r.operator_id,r.operator_name);
  for (const r of cash) if (!names.has(holder(r))) names.set(holder(r),label('operator')+' #'+holder(r));
  const owners = manage_cash ? [...names] : [...names].filter(([id])=>id===operator_id);
  const filtered = cash.filter(r=>holder(r)===selected);
  return <>
    {manage_cash && writable && <details className="rent-panel cash-settings">
      <summary>{label('manageOperators')}</summary>
      {operators.map(o=><Operator key={o.id} operator={o} {...{label,saved}} />)}
    </details>}
    <div className="rent-line"><p className="rent-note">{label('cashHint')}</p>
      {writable && selected===operator_id && registry.can_collect && cash.some(r=>r.kind!=='deposit' && eligibleCash(r,registry)) &&
        <button className="ghost" onClick={spend}>{label('do_expense')}</button>}
    </div>
    <div className="cash-cards">
      {owners.map(([id,name])=>{
        const entries=cash.filter(r=>holder(r)===id);
        return <button type="button" key={id} onClick={()=>setSelected(id)} aria-pressed={id===selected}>
          <span>{id===operator_id ? label('myCash')+' · ' : ''}{name}</span>
          <strong>{euro(entries.reduce((sum,r)=>sum+balance(r),0))}</strong>
          <small>{label(entries.length===1?'receipt':'receipts')} · {entries.length}</small>
          {entries.some(r=>r.kind==='deposit') && <small>{label('ofDeposits')} · {euro(entries.filter(r=>r.kind==='deposit').reduce((s,r)=>s+balance(r),0))}</small>}
        </button>;
      })}
    </div>
    <RentalHandovers {...{registry,label,writable,open}} saved={data=>saved(data,'batchSaved')} />
    {names.has(selected) && <ReceiptList cash key={selected} rows={filtered} {...{label,open}} />}
    <Operations rows={history.filter(f=>f.actor_id===selected)} {...{label,inspect}}/>
  </>;
}
