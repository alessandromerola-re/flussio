import AppIcon from '../components/AppIcon.jsx';
import RentalUnit, { RentalUnitSelect } from '../components/RentalUnit.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../services/api.js';
import Modal from '../components/Modal.jsx';
import { partyName } from './RentalForms.jsx';
import { sharesAt } from '../utils/rentalRegister.js';
import { centsOf, dayLabel, euro, monthLabel, requestKey, totalCents } from '../utils/rentalReceipts.js';
import '../styles/rentalCarryovers.css';

const money = n=>n==null ? '' : (n/100).toFixed(2).replace('.',',');
const valid = value=>value==='' || /^\d{1,10}([.,]\d{1,2})?$/.test(value);
const dateTime = value=>new Date(value).toLocaleString('it-IT',{timeZone:'Europe/Rome'});
const ownerName = (registry,id)=>partyName(registry.parties.find(p=>p.id===id) || {});
const statusKey = {draft:'openingDraft',confirmed:'openingConfirmed',cancelled:'carryCancelled'};
const periodName = (period,label)=>period==='deposit'?label('security'):monthLabel(period);

function Summary({row:r,registry,label}) {
  const d=r.details;
  return <section className="carry-summary">
    <strong>SI-{r.id} · <RentalUnit id={r.snapshot.property_id}>{r.snapshot.unit}</RentalUnit> · {r.snapshot.tenant} · {periodName(r.period,label)}</strong>
    <p>{label(statusKey[r.status])} · {r.actor_name} · {dateTime(r.updated_at)}</p>
    <p>{label('carrySource')} · {d.source || '—'}{r.snapshot.paper && r.snapshot.paper!==d.source && ' · '+r.snapshot.paper}</p>
    {r.period==='deposit' && <p>{label('carryDeposit')} · {euro(r.snapshot.limit)}</p>}
    <p>{label('carryGross')} {euro(d.gross)} · {r.period==='deposit'
      ? label('carryReturned')+' '+euro(d.returned)
      : label('costs')+' '+euro(d.expense)+(d.expense_note?' · '+d.expense_note:'')}</p>
    {r.snapshot.distribution.map(s=><p key={s.party_id}>{ownerName(registry,s.party_id)} · {Number(s.share)}%
      {' · '}{euro(s.gross)} − {euro(s.expense)} · {label('carryPaid')} {euro(s.paid)} · {label('toPay')} {euro(s.cents)}</p>)}
    <p><b>{label('carryNet')} {euro(r.cents)}</b> · {label('carryCount')} {d.counted==null?'—':euro(d.counted)}
      {' · '}{label('carryDiff')} {d.counted==null?'—':euro(d.counted-r.cents)}</p>
    {!!r.cents && <p>{r.operator_name || '—'} · {r.snapshot.account || '—'} · {d.mode==='movement'
      ? label('movement')+' #'+(d.movement_id || '—') : d.mode==='balance'?label('carryBalance'):'—'}</p>}
    {r.reason && <p>{label('reason')} · {r.reason}</p>}
    {r.status==='draft' && r.snapshot.problems.map(k=><p key={k} className="rent-warning">{label(k)}</p>)}
  </section>;
}

function fields(d={}) {
  return {period:d.period || '',gross:money(d.gross),returned:money(d.returned),expense:money(d.expense),
    settled:Object.fromEntries(Object.entries(d.settled || {}).map(([id,v])=>[id,money(v)])),
    source:d.source || '',expense_note:d.expense_note || '',counted:money(d.counted),mode:d.mode || 'none',
    account_id:d.account_id || '',holder_id:d.holder_id || '',movement_id:d.movement_id || ''};
}

function MovementPicker({company,contract,account,net,value,onChange,label}) {
  const [search,setSearch]=useState('');
  const [result,setResult]=useState(null);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    if (!account) return;
    let active=true;
    const timer=setTimeout(async()=>{
      try {
        const data=await api.rentalCarryMovements({contract_id:contract,account_id:account,cents:net,search});
        if (active) setResult(data.company_id===company ? data : {error:true});
      } catch {
        if (active) setResult({error:true});
      }
    },search ? 250 : 0);
    return ()=>{active=false;clearTimeout(timer);};
  },[company,contract,account,net,search,attempt]);
  if (!account) return <p className="rent-note">{label('carryPickAccount')}</p>;
  return <div className="carry-picker">
    <label>{label('carrySearch')}<input type="search" maxLength={100} value={search}
      onChange={e=>{setSearch(e.target.value);setResult(null);onChange('');}}/></label>
    {!result ? <p role="status">{label('loading')}</p>
      : result.error ? <p role="alert">{label('loadError')} <button type="button" className="ghost"
          onClick={()=>{setResult(null);retry(n=>n+1);}}>{label('retry')}</button></p>
      : <>
        <label>{label('carryPickMovement')} · {euro(net)}
          <select value={value} onChange={e=>onChange(e.target.value)}>
            <option value="">—</option>
            {value && !result.items.some(m=>m.id===Number(value)) &&
              <option value={value} disabled>#{value} · {label('carryCheckLink')}</option>}
            {result.items.map(m=><option key={m.id} value={m.id}>
              {dayLabel(m.date)} · #{m.id}{m.description && ' · '+m.description}
            </option>)}
          </select>
        </label>
        {!result.items.length && <p role="status">{label('carryNoMatch')}</p>}
        {result.more && <small>{label('carryMore')}</small>}
      </>}
  </div>;
}

function Editor({row,registry,positions,label,canPost,close,saved,openReceipt}) {
  const manager=canPost && registry.can_adjust_month;
  const [id,setId]=useState(row?.contract_id || '');
  const [f,set]=useState(()=>fields(row?.details));
  const [stage,setStage]=useState(row?'view':'edit');
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  const attempt=useRef();
  const options=positions.filter(p=>p.contract.tenant_id && p.contract.first_due);
  const {contract:c,unit}=options.find(p=>p.contract.id===Number(id)) || {};
  const deposit=f.period==='deposit';
  const months=c?.opening?.status==='confirmed' ? Object.entries(c.opening.entries)
    .filter(([,entry])=>entry.state==='paid').sort(([a],[b])=>a.localeCompare(b)) : [];
  const occupied=period=>registry.carryovers.some(r=>r.id!==row?.id && r.contract_id===c?.id &&
    r.period===period && r.status!=='cancelled');
  const owners=unit && f.period && !deposit ? sharesAt(unit,f.period) : [];
  const amounts=[f.gross,f.returned,f.expense,f.counted,...Object.values(f.settled)];
  const net=centsOf(f.gross)-centsOf(f.returned)-centsOf(f.expense)-
    Object.values(f.settled).reduce((n,v)=>n+centsOf(v),0);
  const invalid=!c || !f.period || !centsOf(f.gross) || net<0 || !amounts.every(valid) ||
    (net>0 && f.mode==='movement' && f.movement_id && !/^[1-9]\d{0,9}$/.test(f.movement_id));
  const fund=registry.receipts.find(r=>r.carry && r.id===row?.id);
  const update=(k,v)=>{
    const reset=['account_id','mode','gross','returned','expense','settled'].includes(k);
    set({...f,[k]:v,...(reset ? {movement_id:''} : {})});
    setError('');
  };
  function number(k,title,disabled=false) {
    return <label>{label(title)} (€)<input inputMode="decimal" value={f[k]} placeholder="0,00" disabled={disabled}
      onChange={e=>update(k,e.target.value)}/></label>;
  }
  function changePeriod(period) {
    const entry=c.opening?.entries[period];
    set(fields({period,gross:entry?.cents,source:entry?.source,holder_id:registry.operator_id}));
    setError('');
  }
  async function submit(action) {
    if (pending.current) return;
    pending.current=true;
    setBusy(true);
    setError('');
    const payload={action,company_id:registry.company_id,contract_id:Number(id),id:row?.id,version:row?.version || 0};
    if (action==='draft') payload.details={...f,gross:centsOf(f.gross),expense:centsOf(f.expense),returned:centsOf(f.returned),
      counted:f.counted===''?null:centsOf(f.counted),holder_id:Number(f.holder_id)||null,account_id:Number(f.account_id)||null,
      movement_id:f.mode==='movement' && f.movement_id ? Number(f.movement_id) : null,
      settled:Object.fromEntries(Object.entries(f.settled).filter(([,v])=>v).map(([k,v])=>[k,centsOf(v)]))};
    if (action==='confirm') payload.details=row.details;
    if (action==='cancel') payload.reason=reason;
    const body=JSON.stringify(payload);
    if (attempt.current?.body!==body) attempt.current={body,key:requestKey()};
    try {
      saved(await api.saveRentalCarry({...payload,request_key:attempt.current.key}),action);
    } catch (e) {
      setError(e.code?.startsWith('RENTAL_')?e.code:'openingRetry');
    } finally { pending.current=false;setBusy(false); }
  }
  const editing=stage==='edit';
  return <Modal isOpen title={label('carryTitle')} className="rent-modal opening-sheet" onClose={close}
    dismissible={!busy} closeOnOverlay={false}>
    <h2><AppIcon name="stack" size={24} /> {label(row?'carryTitle':'carryNew')}</h2>
    {editing ? <fieldset className="opening-controls" disabled={busy}>
      <label>{label('carryContract')}
        <RentalUnitSelect kind={unit?.kind}>
          <select disabled={!!row} value={id} onChange={e=>{setId(Number(e.target.value));set(fields());setError('');}}>
            <option value="">—</option>
            {options.map(({contract,unit:u})=><option key={contract.id} value={contract.id}>
              {contract.tenant} · {u.name} · {u.external_id} · {monthLabel(contract.start_date)}</option>)}
          </select>
        </RentalUnitSelect>
      </label>
      {c && <>
        <label>{label('carryKind')}
          <select disabled={!!row} value={f.period} onChange={e=>changePeriod(e.target.value)}>
            <option value="">—</option>
            {Number(c.deposit)>0 && <option value="deposit" disabled={occupied('deposit')}>{label('security')} · {euro(Math.round(Number(c.deposit)*100))}</option>}
            {months.map(([k,m])=><option key={k} value={k} disabled={occupied(k)}>{monthLabel(k)} · {euro(m.cents)}</option>)}
          </select>
        </label>
        {!months.length && <small>{label('carryMonthsHint')}</small>}
      </>}
      {f.period && <>
        <div className="opening-tools">
          {number('gross','carryGross',!deposit)}
          {deposit ? number('returned','carryReturned') : number('expense','costs')}
        </div>
        {!deposit && <>
          {!!centsOf(f.expense) && <label>{label('carryCostNote')}<input value={f.expense_note} maxLength={300}
            onChange={e=>update('expense_note',e.target.value)}/></label>}
          {!owners.length && <p className="rent-warning">{label('RENTAL_CARRY_SHARES')}</p>}
          {owners.map(({party_id,share})=><label key={party_id}>{label('carryPaid')} · {ownerName(registry,party_id)} ({Number(share)}%) €
            <input inputMode="decimal" placeholder="0,00" value={f.settled[party_id] || ''}
              onChange={e=>update('settled',{...f.settled,[party_id]:e.target.value})}/></label>)}
        </>}
        <label>{label('carrySource')}<input maxLength={300} value={f.source} placeholder={label('openingSourceExample')}
          onChange={e=>update('source',e.target.value)}/></label>
        {net>0 && <>
          <div className="opening-tools">
            <label>{label('carryHolder')}<select value={f.holder_id} onChange={e=>update('holder_id',e.target.value)}>
              <option value="">—</option>
              {registry.operators.filter(o=>o.enabled).map(o=><option key={o.id} value={o.id}>{o.name} · #{o.id}</option>)}
            </select></label>
            <label>{label('account')}<select value={f.account_id} onChange={e=>update('account_id',e.target.value)}>
              <option value="">—</option>
              {registry.payment_accounts.map(a=><option key={a.id} value={a.id}>{a.name} · #{a.id}</option>)}
            </select></label>
          </div>
          <label>{label('carryLedger')}<select value={f.mode} onChange={e=>update('mode',e.target.value)}>
            <option value="none">{label('toCheck')}</option>
            <option value="movement">{label('carryLink')}</option>
            <option value="balance">{label('carryBalance')}</option>
          </select></label>
          {f.mode==='movement' && <MovementPicker key={[id,f.account_id,net].join('-')}
            company={registry.company_id} contract={id} account={f.account_id} net={net} label={label}
            value={f.movement_id} onChange={v=>update('movement_id',v)}/>}
        </>}
        <div className="opening-tools">
          {number('counted','carryCount')}
          <strong>{label('carryNet')} · {euro(net)}</strong>
        </div>
        {f.counted!=='' && valid(f.counted) && <p className={centsOf(f.counted)!==net?'rent-warning':'rent-note'}>
          {label('carryDiff')} · {euro(centsOf(f.counted)-net)}</p>}
        {(!amounts.every(valid) || net<0) && <p role="alert">{label('RENTAL_CARRY_AMOUNT')}</p>}
        <small>{label('carryHint')}</small>
      </>}
    </fieldset> : <>
      <Summary row={row} {...{registry,label}}/>
      {!!row.history?.length && <details className="opening-log">
        <summary>{label('carryChange')} ({row.history.length})</summary>
        {row.history.map(h=><p key={h.version}>{label(statusKey[h.status])} · {h.actor} · {dateTime(h.at)}
          {' · '}{euro(h.net)} · {h.reason || h.source}</p>)}
      </details>}
      {stage==='cancel' ? <label>{label('reason')}<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        : stage==='confirm' ? <p className="rent-warning">{label('carryWarning')}</p>
        : fund && <button className="ghost" onClick={()=>openReceipt(fund)}>{label('carryOpen')} · {euro(fund.balance_cents)}</button>}
    </>}
    {error && <p role="alert" className="rent-warning">{label(error)}</p>}
    <div className="modal-actions">
      <button className="ghost" disabled={busy} onClick={close}>{label('close')}</button>
      {editing ? <button className="rent-primary" disabled={busy || invalid} onClick={()=>submit('draft')}><AppIcon name="floppy-disk" size={18} /> {label('openingSave')}</button>
        : stage==='view' ? <>
          {manager && row.status!=='cancelled' && <button className="rent-text" onClick={()=>setStage('cancel')}>{label('carryCancel')}</button>}
          {row.status==='draft' && (manager || (canPost && registry.can_collect && registry.operator_id===row.actor_id)) &&
            <button className="ghost" onClick={()=>setStage('edit')}>{label('backPayment')}</button>}
          {manager && row.status==='draft' && <button className="rent-primary" disabled={!!row.snapshot.problems.length}
            onClick={()=>setStage('confirm')}>{label('openingReview')}</button>}
        </> : <button className="rent-primary" disabled={busy || (stage==='cancel' && !reason.trim())}
          onClick={()=>submit(stage)}>{label(stage==='cancel'?'carryCancelConfirm':'carryConfirm')}</button>}
    </div>
  </Modal>;
}

function Reconciliation({rows,registry,label}) {
  const confirmed=rows.filter(r=>r.status==='confirmed');
  const holders=new Map(),owners=new Map();
  for (const r of confirmed) {
    if (r.cents) {
      const key=r.operator_name+' #'+r.operator_id+' · '+r.snapshot.account+' #'+r.details.account_id;
      holders.set(key,(holders.get(key)||0)+r.cents);
    }
    for (const s of r.snapshot.distribution) owners.set(s.party_id,(owners.get(s.party_id)||0)+s.cents);
  }
  return <section className="carry-report">
    <h2>{label('carryReport')} · {registry.company_name}</h2>
    <p>{label('carryReportHint')}</p>
    <h3>{label('carryHolder')} · {euro(totalCents(confirmed))}</h3>
    {[...holders].map(([key,v])=><p key={key}>{key} · {euro(v)}</p>)}
    <h3>{label('toPay')} · {euro(totalCents(confirmed.filter(r=>r.period!=='deposit')))}</h3>
    {[...owners].map(([id,v])=><p key={id}>{ownerName(registry,id)} · #{id} · {euro(v)}</p>)}
    <h3>{label('heldDeposits')} · {euro(totalCents(confirmed.filter(r=>r.period==='deposit')))}</h3>
    <p>{label('openingDraft')} · {rows.filter(r=>r.status==='draft').length}</p>
    {rows.map(r=><Summary key={r.id} row={r} {...{registry,label}}/>)}
  </section>;
}

export default function RentalCarryovers({positions,registry,label,canPost,setRegistry,openReceipt,initial}) {
  const [dialog,setDialog]=useState(()=>{
    const row=registry.carryovers?.find(c=>c.id===initial);
    return row ? {row,key:row.id} : null;
  });
  const [status,setStatus]=useState('');
  const [search,setSearch]=useState('');
  const [report,setReport]=useState(false);
  const all=registry.carryovers || [];
  const visible=all.filter(r=>(!status || r.status===status) &&
    [r.snapshot.tenant,r.snapshot.unit,r.snapshot.location,r.operator_name,r.details.source,'SI-'+r.id]
      .join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  function saved(data,action) {
    setRegistry(data);
    setSearch('');
    setStatus('');
    setDialog({row:data.carryovers.find(r=>r.id===data.carry_id),key:action+data.carry_id});
  }
  return <div className="rent-panel carry-panel">
    <p className="rent-note">{label('carryHint')}</p>
    <div className="rent-tools">
      <input type="search" aria-label={label('search')} placeholder={label('carryFind')} value={search}
        onChange={e=>setSearch(e.target.value)}/>
      <select aria-label={label('filter')} value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">{label('carryAll')}</option>
        {Object.entries(statusKey).map(([v,key])=><option key={v} value={v}>{label(key)}</option>)}
      </select>
      {registry.can_adjust_month && <button className="ghost" onClick={()=>setReport(!report)}>
        {label(report?'close':'carryReport')}</button>}
      {canPost && (registry.can_collect || registry.can_adjust_month) &&
        <button className="rent-primary" onClick={()=>{setReport(false);setDialog({key:'new'});}}><AppIcon name="plus" size={18} /> {label('carryNew')}</button>}
    </div>
    {report && <>
      <button className="ghost" onClick={()=>window.print()}>{label('print')}</button>
      <Reconciliation rows={all} {...{registry,label}}/>
      {createPortal(<div className="rent-print-sheet studio-surface" aria-hidden="true"><Reconciliation rows={all} {...{registry,label}}/></div>,document.body)}
    </>}
    {!report && !visible.length && <p className="rent-empty">{label('carryEmpty')}</p>}
    {!report && visible.map(r=><button type="button" className="rent-row opening-row" key={r.id}
      onClick={()=>setDialog({row:r,key:String(r.id)})}>
      <span><strong>{r.snapshot.tenant}</strong><small><RentalUnit id={r.snapshot.property_id} size={16}>{r.snapshot.unit}</RentalUnit> · {periodName(r.period,label)}</small></span>
      <span>{r.operator_name || '—'}<small>SI-{r.id} · {r.details.source || '—'}</small></span>
      <span><strong>{euro(r.cents)}</strong><small>{label(statusKey[r.status])}
        {r.status==='draft' && !!r.snapshot.problems.length && ' · '+label('toCheck')}</small></span><AppIcon name="caret-right" size={17} />
    </button>)}
    {dialog && <Editor key={dialog.key+'-'+dialog.row?.version} row={dialog.row} {...{positions,registry,label,canPost,saved}}
      close={()=>setDialog(null)} openReceipt={r=>{setDialog(null);openReceipt(r);}}/>}
  </div>;
}
