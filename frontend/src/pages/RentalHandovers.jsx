import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { useState } from 'react';
import { api } from '../services/api.js';
import Modal from '../components/Modal.jsx';
import { balance, cashCountLabel, euro, periods } from '../utils/rentalReceipts.js';
import { countCash } from '../utils/rentalCashCount.js';
import { Denominations } from './RentalCashCount.jsx';

function TransferDialog({ batch, receipts, costs, label, open, close, saved, canReceive, canCancel, changed, refresh }) {
  const [ids,setIds] = useState(batch?.receipt_ids || []);
  const [actual,setActual] = useState('');
  const [quantities,setQuantities] = useState(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const items = batch ? receipts.filter(r=>ids.includes(r.id)) : receipts;
  const net = r=>batch?.net_lines?.[r.id] ?? balance(r);
  const selected = batch ? items : items.filter(r=>ids.includes(r.id));
  const total = batch ? batch.cents : selected.reduce((sum,r)=>sum+net(r),0);
  const manual = /^\d{1,10}([.,]\d{1,2})?$/.test(actual) ? Math.round(Number(actual.replace(',','.'))*100) : null;
  const counted = quantities ? countCash(quantities).total : manual;
  const title = batch ? label('handover')+' #'+batch.id : label('prepare');
  const pending = batch?.status==='pending';
  const stale = changed || error==='RENTAL_STALE';
  async function submit(action) {
    if (busy || stale || (action==='received' && counted!==total)) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.saveHandover(batch?.id,batch ? {action,cents:action==='received' ? counted : total}
        : {receipt_ids:ids,cents:total});
      saved(result);
      close();
    } catch (reason) {
      setError(reason.code?.startsWith('RENTAL_') ? reason.code : 'verifyHandover');
      if (reason.code==='RENTAL_STALE') refresh();
      setBusy(false);
    }
  }
  return <Modal isOpen title={title} className="rent-modal" onClose={close} dismissible={!busy} closeOnOverlay={false}>
    <h2><AppIcon name="handshake" size={24} /> {title}</h2>
    {!batch && <div className="rent-line"><span>{label(items.some(r=>r.carry)?'carryPick':'chooseReceipts')}</span>
      <button className="rent-text" disabled={busy || stale} onClick={()=>setIds(ids.length===items.length ? [] : items.map(r=>r.id))}>
        {label(ids.length===items.length?'clearMonths':'allReceipts')}</button></div>}
    {batch && <p>{label('batch_'+batch.status)} · {new Date(batch.prepared_at).toLocaleString('it-IT',{timeZone:'Europe/Rome'})}</p>}
    <div className="custody-lines">
      {items.map(r=><div key={r.id}>
        {!batch && <input type="checkbox" aria-label={r.code} checked={ids.includes(r.id)} disabled={busy || stale}
          onChange={e=>setIds(e.target.checked ? [...ids,r.id] : ids.filter(id=>id!==r.id))} />}
        <button type="button" className="rent-text" disabled={busy || stale} onClick={()=>open(r)}>
          <RentalUnit receipt={r}>{r.snapshot.tenant} · {r.snapshot.unit}</RentalUnit>
          <small>{r.kind==='deposit'?label('security'):periods(r.snapshot.lines)} · {r.code}</small>
          {net(r)<r.cents && <small>{label('gross')} {euro(r.cents)} · {label('costs')} {euro(r.cents-net(r))} · {label('net')} {euro(net(r))}
            {costs.filter(f=>f.items.some(i=>i.receipt_id===r.id) && (!batch || new Date(f.created_at)<=new Date(batch.prepared_at)))
              .map(f=><small key={f.id}>{f.reason} · {euro(f.cents)}</small>)}</small>}</button>
        <b>{euro(net(r))}</b>
      </div>)}
    </div>
    <div className="payment-total">{ids.length} {label(cashCountLabel(ids.length,selected.some(r=>r.carry)))} <strong>{euro(total)}</strong></div>
    {pending && canReceive && <>
      <button className="rent-text" type="button" disabled={busy || stale} aria-pressed={!!quantities}
        onClick={()=>{setActual('');setQuantities(quantities ? null : {});}}>
        {label(quantities?'manualCount':'countByValue')}
      </button>
      {quantities ? <Denominations label={label} expected={stale ? null : total} disabled={busy || stale}
        quantities={quantities} change={setQuantities}/> : <>
        <label>{label('counted')}<input value={actual} inputMode="decimal" disabled={busy || stale}
          onChange={e=>setActual(e.target.value)} /></label>
        {actual && total!==counted && <p className="rent-warning">{label('RENTAL_COUNT')}</p>}
      </>}
    </>}
    {batch?.resolved_at && <p className="rent-note">{batch.resolved_name || label('operator')} #{batch.resolved_by} · {new Date(batch.resolved_at).toLocaleString('it-IT',{timeZone:'Europe/Rome'})}</p>}
    {(stale || error) && <p role="alert" className="rent-warning">{label(stale?'cashHandoverChanged':error)}</p>}
    <div className="modal-actions">
      <button className="ghost" onClick={close} disabled={busy}>{label('close')}</button>
      {!batch && <button className="rent-primary" onClick={()=>submit('prepare')} disabled={busy || stale || !total || total>999999999999}><AppIcon name="handshake" size={18} /> {label('prepare')}</button>}
      {pending && canCancel && <button className="ghost" onClick={()=>submit('cancelled')} disabled={busy || stale}>{label('cancelBatch')}</button>}
      {pending && canReceive && <button className="rent-primary" disabled={busy || stale || counted!==total}
        onClick={()=>submit('received')}>{label('receivedCash')}</button>}
    </div>
  </Modal>;
}

export default function RentalHandovers({ registry, writable, label, open, saved, collect, spend, initial, refresh }) {
  const { receipts=[],handovers=[],operator_id,can_adjust_month:manager,can_collect } = registry;
  const [dialog,setDialog] = useState(()=>{
    const batch=handovers.find(h=>h.id===initial && h.status==='pending');
    return manager && batch ? {batch} : null;
  });
  const available = receipts.filter(r=>r.method==='cash' && r.operator_id===operator_id && !r.handover_id &&
    !r.reversed && !r.pending && balance(r)>0 && !r.settled);
  const prepare = writable && !manager && can_collect && available.length>0;
  if (!dialog && !prepare && !handovers.length && !collect && !spend) return null;
  // Keep the draft and its count visible. Never silently accept a changed
  // selection or allow a second action on a batch resolved elsewhere.
  const batch = dialog?.batch;
  const current = batch && handovers.find(h=>h.id===batch.id);
  const balances = dialog?.choices && new Map(available.map(r=>[r.id,balance(r)]));
  const changed = batch ? current?.status!==batch.status || current?.cents!==batch.cents :
    dialog && (!prepare || dialog.choices.length!==available.length ||
      dialog.choices.some(r=>balances.get(r.id)!==balance(r)));
  const log = handovers.map(batch=>{
    const first = receipts.find(r=>r.id===batch.receipt_ids[0]);
    const includesOpening = receipts.some(r=>r.carry && batch.receipt_ids.includes(r.id));
    return <button className="payment-option" key={batch.id} onClick={()=>setDialog({batch})}>
      <strong>{first?.operator_name} · {euro(batch.cents)} · {label('batch_'+batch.status)}</strong>
      <small>{label('handover')} #{batch.id} · {new Date(batch.prepared_at).toLocaleDateString('it-IT',{timeZone:'Europe/Rome'})} · {batch.receipt_ids.length} {label(cashCountLabel(batch.receipt_ids.length,includesOpening))}</small>
    </button>;
  });
  return <>
    {(prepare || collect || spend) && <div className="rent-cash-actions" role="group" aria-label={label('cashActions')}>
      {collect && <button type="button" className="rent-primary" onClick={()=>collect({})}><AppIcon name="hand-coins" size={18} /> {label('collect')}</button>}
      {spend && <button type="button" className="ghost" onClick={spend}><AppIcon name="wallet" size={18} /> {label('do_expense')}</button>}
      {prepare && <button type="button" className="ghost" onClick={()=>setDialog({choices:available})}><AppIcon name="handshake" size={18} /> {label('prepare')}</button>}
    </div>}
    {handovers.length>0 && <section className="rent-panel cash-settings">
      <div className="rent-line"><b>{label('handovers')}</b></div>
      {log.filter((_,i)=>handovers[i].status==='pending')}
      {handovers.some(b=>b.status!=='pending') && <details><summary>{label('batchHistory')}</summary>
        {log.filter((_,i)=>handovers[i].status!=='pending')}</details>}
    </section>}
    {dialog && <TransferDialog {...{label,open,saved,changed,refresh}} costs={(registry.outflows || []).filter(f=>f.kind==='expense')} batch={dialog.batch} close={()=>setDialog(null)}
      canReceive={writable && manager && dialog.batch?.sender_id!==operator_id}
      canCancel={writable && (manager || dialog.batch?.sender_id===operator_id)}
      receipts={dialog.batch ? receipts : dialog.choices} />}
  </>;
}
