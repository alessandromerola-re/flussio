import AppIcon from '../components/AppIcon.jsx';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cashHistory, cashTotals, inWindow, issueWindow, latestReceipt, receiptTotals, searchReceipts } from '../utils/rentalReview.js';
import { createPortal } from 'react-dom';
import { api } from '../services/api.js';
import RentalHandovers from './RentalHandovers.jsx';
import RentalCashCount from './RentalCashCount.jsx';
import RentalTotals, { ReceiptAmount } from './RentalTotals.jsx';
import Modal from '../components/Modal.jsx';
import { Operations, ReceiptActions } from './RentalOutflows.jsx';
import { amountInWords, balance, cashCountLabel, eligibleCash, dayLabel, euro, monthLabel, periods, totalCents } from '../utils/rentalReceipts.js';

import { ReceiptMark, ReceiptReader, printedMonths } from './ReceiptCode.jsx';

function PrintedCopy({ receipt, archive, label, brandLogoUrl }) {
  const { snapshot:s, code, issued_on, cents, method, internal_number, operator_name } = receipt;
  return <section className="rent-copy">
    <header>
      <div><small>{label(archive?'officeCopy':'clientCopy')}</small><h2>{label('receipt')} · {code}</h2></div>
      <div><strong>{dayLabel(issued_on)}</strong><small>{s.company}</small></div>
    </header>
    <p>{label('receivedFrom')} <b>{s.tenant}</b></p>
    <p>{label(receipt.kind==='deposit'?'depositFor':'rentFor')} <b>{s.unit}</b> {s.location}</p>
    {s.owners && <p>{label('owners')} · {s.owners}</p>}
    {receipt.kind!=='deposit' && <p className="receipt-months">{label('periods')} · {printedMonths(s.lines)}</p>}
    <div className="copy-amount"><div><b>{label('method_'+method)}</b> · {amountInWords(cents)}</div>
      <strong>{euro(cents)}</strong></div>
    <footer><ReceiptMark code={code} logo={brandLogoUrl}/>
      {archive && <span>{label('internalNumber')} {internal_number} · {operator_name}</span>}
      <span>{label('signature')} __________________________</span></footer>
  </section>;
}

export function ReceiptDialog({ brandLogoUrl, receipt, label, close, registry, writable, choose, inspect }) {
  const linked = (registry?.outflows || []).filter(f=>(registry.can_adjust_month || f.actor_id===registry.operator_id)
    && f.items.some(i=>i.receipt_id===receipt.id));
  const { snapshot:s } = receipt;
  return <>
    <Modal isOpen title={label(receipt.carry?'carryTitle':'receipt')} className="rent-modal" onClose={close}>
      <h2><AppIcon name={receipt.carry ? 'clock-counter-clockwise' : 'receipt'} size={24} /> {label(receipt.carry?'carryTitle':'receipt')} · {receipt.code}</h2>
      <div className="lease-title">
        <strong>{s.tenant} · {s.unit}</strong>
        <span>{s.location}</span>
        <span>{label(receipt.carry?'carryConfirmedOn':'collectedOn')} {dayLabel(receipt.issued_on)} · {label('method_'+receipt.method)} · {s.account}</span>
      </div>
      {receipt.reversed && <p className="rent-warning">{label('reversed')}</p>}
      {receipt.kind==='deposit' && <p>{label('held')} · {euro(balance(receipt))}</p>}
      {s.lines.length>0 && <div className="payment-lines"><b>{label('competence')}</b>
        {s.lines.map(l=><div key={l.month}><span>{monthLabel(l.month)}</span><b>{euro(l.cents)}</b></div>)}</div>}
      <div className="payment-total">{label('total')} <strong>{euro(receipt.cents)}</strong></div>
      <p className="rent-note">{receipt.operator_name} · {receipt.carry ? s.source : label('internalNumber')+' '+receipt.internal_number}
        {receipt.movement_id!==undefined && <> · {receipt.movement_id ? label('movement')+' #'+receipt.movement_id : label('carryBalance')}</>}</p>
      {!!s.skipped?.length && <div className="rent-gap">
        <b>{label('keptPrior')} · {euro(totalCents(s.skipped))}</b>
        <p>{periods(s.skipped)}</p>
        <small>{receipt.operator_name} · {new Date(s.acknowledged_at).toLocaleString('it-IT',{timeZone:'Europe/Rome'})}</small>
      </div>}
      {linked.map(f=><button type="button" className="payment-option" key={f.id} onClick={()=>inspect(f)}>
        <strong>{label('op_'+f.kind)} · {euro(f.items.find(i=>i.receipt_id===receipt.id).cents)}</strong>
        <small>{dayLabel(f.issued_on)} · {f.owner_name || f.reason}{f.movement_id && <> · {label('movement')} #{f.movement_id}</>}</small>
      </button>)}
      <ReceiptActions {...{receipt,registry,label,writable,choose}}/>
      <div className="modal-actions">
        <button type="button" className="ghost" onClick={close}>{label('close')}</button>
        {!receipt.carry && !receipt.reversed && <button type="button" className="rent-primary" onClick={()=>window.print()}><AppIcon name="printer" size={18} /> {label('printCopies')}</button>}
      </div>
    </Modal>
    {!receipt.carry && !receipt.reversed && createPortal(<div className="rent-print-sheet studio-surface" aria-hidden="true">
      <PrintedCopy {...{receipt,label,brandLogoUrl}} /><PrintedCopy {...{receipt,label,brandLogoUrl}} archive />
    </div>,document.body)}
  </>;
}

function Operator({ operator, label, saved }) {
  // Follow external changes to untouched fields without replacing local edits.
  const [changes,setChanges] = useState({});
  const {name,enabled,edit_contacts,manage_contracts,view_statements} = {...operator,...changes};
  const contacts = Boolean(edit_contacts);
  const contracts = Boolean(manage_contracts);
  const statements = Boolean(view_statements);
  function edit(field,value) {
    setChanges(previous=>{
      const next = {...previous,[field]:value};
      if (value===operator[field]) delete next[field];
      return next;
    });
  }
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      saved(await api.saveRentalOperator(operator.id,{name,enabled,manage_contracts:contracts,edit_contacts:contacts,
        ...(operator.rentals_only ? {view_statements:statements} : {})}));
      setChanges({});
    }
    catch { setError(label('saveError')); }
    finally { setBusy(false); }
  }
  return <form className="cash-operator" onSubmit={save}>
    <label>{label('operatorName')} #{operator.id}
      <input value={name} onChange={e=>edit('name',e.target.value)} disabled={busy} required maxLength={100} /></label>
    <label><input type="checkbox" checked={enabled} disabled={busy || operator.manager}
      onChange={e=>edit('enabled',e.target.checked)} /> {label('canCollect')}</label>
    <label><input type="checkbox" checked={contacts} disabled={busy || operator.manager}
      onChange={e=>edit('edit_contacts',e.target.checked)} /> {label('editContacts')}</label>
    <label><input type="checkbox" checked={contracts} disabled={busy || operator.manager}
      onChange={e=>edit('manage_contracts',e.target.checked)} /> {label('canManageContracts')}</label>
    {operator.rentals_only && <label><input type="checkbox" checked={statements} disabled={busy || operator.manager}
      onChange={e=>edit('view_statements',e.target.checked)} /> {label('canViewStatements')}</label>}
    <button className="ghost" disabled={busy || !name.trim() || (operator.name===name &&
      statements===Boolean(operator.view_statements) &&
      enabled===operator.enabled && contacts===Boolean(operator.edit_contacts) && contracts===Boolean(operator.manage_contracts))}>{label('save')}</button>
    {error && <span role="alert">{error}</span>}
  </form>;
}

function ReceiptList({ rows,label,open,cash=false,search,setSearch,archive,children,rentalsOnly }) {
  const { i18n } = useTranslation();
  const locale = i18n?.language === 'en' ? 'en-GB' : 'it-IT';
  const {filter='',setFilter}=archive || {};
  const scoped=archive ? rows.filter(r=>archive.include(r.issued_on,r.operator_id)) : rows;
  const visible = scoped.filter(r=>{
    if (!filter) return true;
    if (filter==='reversed') return r.reversed;
    if (r.reversed) return false;
    if (filter==='held') return r.kind==='deposit' && balance(r)>0;
    return filter==='valid' || (r.kind || 'rent')===filter;
  });
  const { filtered, competence } = searchReceipts(visible,search,locale);
  const totals = receiptTotals(filtered);
  const last = !cash && latestReceipt(filtered);
  return <div className="rent-panel">
    {children}
    <div className="rent-tools receipt-search">
      <input type="search" aria-label={label('search')} placeholder={label(rentalsOnly?'searchRentalReceipts':'searchReceipts')}
        value={search} onChange={e=>setSearch(e.target.value)} />
      {!cash && <ReceiptReader {...{rows,open,label}}/>}
      {!cash && <select aria-label={label('filter')} value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="">{label('allDocuments')}</option>
        <option value="valid">{label('validDocs')}</option>
        <option value="rent">{label('rentKind')}</option>
        <option value="deposit">{label('security')}</option>
        <option value="held">{label('heldDeposits')}</option>
        <option value="reversed">{label('reversed')}</option>
      </select>}
      {!cash && (search || filter || archive.active) && <button className="rent-text" type="button"
        onClick={()=>{setFilter('');setSearch('');archive.clear();}}>{label('clearFilters')}</button>}
      {cash && <strong>{filtered.length} · {euro(filtered.reduce((sum,r)=>sum+balance(r),0))}</strong>}
    </div>
    {!cash && !archive.invalid && <div className="rent-register-note receipt-summary">
      <div>
        <strong>{label('validDocs')} · {totals.count} · {euro(totals.valid)}</strong>
        {filtered.length>totals.count && <span className="receipt-void">{label('voidDocs')} · {filtered.length-totals.count} · {euro(totals.voided)}</span>}
        {filtered.some(r=>r.kind==='deposit') && <span>{label('heldDeposits')} · {euro(totals.held)}</span>}
        {competence!=null && <strong>{label('competence')} · {search} · {euro(competence)}</strong>}
      </div>
      {last && <button className="receipt-latest" type="button" onClick={()=>open(last)}>
        <AppIcon name="printer" size={18} /> {label('reprintLatest')}<small>{dayLabel(last.issued_on)} · {last.snapshot.unit} · {euro(last.cents)}</small>
      </button>}
    </div>}
    {!filtered.length && !archive?.invalid && <div className="rent-empty">{label('noReceipts')}</div>}
    {filtered.map(r=><button className={'receipt-row'+(r.reversed?' receipt-reversed':'')} type="button" key={r.id} onClick={()=>open(r)}>
      <span><b>{r.code}</b><small>{label(r.carry?'carryTitle':'collectedOn')} {dayLabel(r.issued_on)} · {label('method_'+r.method)}</small></span>
      <span><b>{r.snapshot.tenant}</b><small>{r.snapshot.unit} · {r.kind==='deposit'?label('security'):label('competence')+' '+periods(r.snapshot.lines)}</small></span>
      <span>{r.operator_name}{r.movement_id!==undefined && <small>{r.movement_id ? label('movement')+' #'+r.movement_id : label('carryBalance')}</small>}</span>
      <strong>{r.reversed ? label('reversed') : euro(cash?balance(r):r.cents)} <AppIcon name="caret-right" size={16} />
        {r.reversed && <small>{label('gross')} {euro(r.cents)}</small>}
        {cash && r.pending && <small>{label('reserved')}</small>}
        {cash && !!r.expenses && <small>{label('costs')} {euro(r.expenses)}</small>}
        {cash && r.cents!==balance(r) && <small>{label('gross')} {euro(r.cents)}</small>}
        {!cash && r.kind==='deposit' && !r.reversed && <small>{label('held')} {euro(balance(r))}</small>}</strong>
    </button>)}
  </div>;
}

function ReceiptArchive({registry,history,label,open,inspect,heldOnly,search,setSearch,movement}) {
  const {today,receipts=[],operators=[]}=registry;
  const rows=receipts.filter(r=>!r.carry);
  const [period,setPeriod]=useState('allDates');
  const [from,setFrom]=useState(today || '');
  const [to,setTo]=useState(today || '');
  const [issuer,setIssuer]=useState('');
  const [filter,setFilter]=useState(heldOnly?'held':'');
  const dates=issueWindow(today,{period,from,to});
  const active=period!=='allDates' || !!issuer;
  const include=(date,id)=>inWindow(date,dates) && (!issuer || String(id)===issuer);
  const clear=()=>{setPeriod('allDates');setFrom(today || '');setTo(today || '');setIssuer('');};
  // Keep historical operators selectable even after a rename or deactivation.
  const names=new Map();
  for (const r of rows) if (!names.has(r.operator_id)) names.set(r.operator_id,r.operator_name);
  for (const f of history) if (!names.has(f.actor_id)) names.set(f.actor_id,f.actor_name);
  for (const o of operators) if (names.has(o.id)) names.set(o.id,o.name);
  const carry=receipts.filter(r=>r.carry && r.kind==='deposit' && balance(r)>0);
  return <>
    <ReceiptList rentalsOnly={registry.rentals_only} archive={{active,include,clear,filter,setFilter,invalid:dates.invalid}} {...{rows,label,open,search,setSearch}}>
      <div className="receipt-scope">
        <div className="receipt-period" role="group" aria-label={label('issueDate')}>
          {['allDates','today','yesterday','period'].map(key=>
            <button type="button" key={key} aria-pressed={period===key} disabled={!today && (key==='today'||key==='yesterday')}
              onClick={()=>setPeriod(key)}>{label(key)}</button>)}
        </div>
        <select aria-label={label('receiptOperator')} value={issuer} onChange={e=>setIssuer(e.target.value)}>
          <option value="">{label('allOperators')}</option>
          {[...names].map(([id,name])=><option key={id} value={id}>{name} · #{id}</option>)}
        </select>
        {period==='period' && <div className="receipt-range">
          <label>{label('issueFrom')}<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label>
          <label>{label('issueTo')}<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label>
        </div>}
        {dates.invalid ? <p className="rent-warning" role="alert">{label('invalidRange')}</p> :
          dates.start && <small>{label('issueDate')} · {dayLabel(dates.start)}{dates.end!==dates.start && ' – '+dayLabel(dates.end)}</small>}
      </div>
    </ReceiptList>
    {!active && !search && ['','held','deposit'].includes(filter) && carry.length>0 && <details className="rent-panel carry-held" open={heldOnly}>
      <summary>{label('carryTitle')} · {label('heldDeposits')} · {euro(carry.reduce((n,r)=>n+balance(r),0))}</summary>
      {carry.map(r=><ReceiptAmount key={r.id} receipt={r} cents={balance(r)} open={open} label={label}/>)}
    </details>}
    <Operations rows={history.filter(f=>include(f.issued_on,f.actor_id) && (!movement || String(f.movement_id)===movement[1]))}
      expanded={!!movement} {...{label,inspect}}/>
  </>;
}

export default function RentalReceipts({ registry, label, tab, open, writable, saved, spend, inspect, heldOnly, shortcut, collect, cashSync }) {
  const { operators=[],operator_id,receipts=[],manage_cash } = registry;
  const [preferred,setSelected] = useState(operator_id);
  const [countDraft,setCountDraft] = useState(null);
  const [search,setSearch] = useState('');
  const movement = /^#?(\d+)$/.exec(search.trim());
  const history=(registry.outflows || []).filter(f=>registry.can_adjust_month || f.actor_id===operator_id);
  const matching = entries => movement ? entries.filter(f=>String(f.movement_id)===movement[1]) : entries;
  if (tab==='receipts') return <ReceiptArchive {...{registry,history,label,open,inspect,heldOnly,search,setSearch,movement}}/>;
  const cashLog = cashHistory(history, receipts, operators);
  const handed = new Map((registry.handovers || []).filter(h=>h.status==='received').map(h=>[h.id,h.resolved_by]));
  const holder = r=>r.holder_id ?? handed.get(r.handover_id) ?? r.operator_id;
  const cash = receipts.filter(r=>r.method==='cash' && !r.reversed && balance(r)>0 && (manage_cash || holder(r)===operator_id));
  const totals = cashTotals(cash);
  const names = new Map(operators.filter(o=>o.enabled || o.id===operator_id).map(o=>[o.id,o.name]));
  for (const r of cash) if (!names.has(r.operator_id)) names.set(r.operator_id,r.operator_name);
  for (const r of cash) if (!names.has(holder(r))) names.set(holder(r),label('operator')+' #'+holder(r));
  for (const f of cashLog) if (!names.has(f.till)) names.set(f.till, f.tillName);
  const owners = manage_cash ? [...names] : [...names].filter(([id])=>id===operator_id);
  const selected = owners.some(([id])=>id===preferred) ? preferred : operator_id;
  const multiple = owners.length>1;
  const filtered = cash.filter(r=>holder(r)===selected);
  const personal = selected===operator_id;
  const canSpend = writable && personal && registry.can_collect && filtered.some(r=>r.kind!=='deposit' && eligibleCash(r,registry));
  const count = names.has(selected) && <RentalCashCount key={selected}
    draft={countDraft?.holder===selected ? countDraft : null}
    setDraft={draft=>setCountDraft(draft && {...draft,holder:selected})}
    name={names.get(selected)} entries={filtered} label={label} compact={!multiple}/>;
  return <>
    <div className="rent-panel rent-cash-totals">
      <div className="rent-till-title">
        <span><AppIcon name="cash-register" size={20} /> {label(manage_cash?'allTills':'myCash')}
          {!manage_cash && names.has(operator_id) && ' · '+names.get(operator_id)}</span>
        <button type="button" className="rent-text" onClick={cashSync.refresh} disabled={cashSync.loading}>
          <AppIcon name="recurring" size={16}/> {label('rdRefresh')}
        </button>
      </div>
      {cashSync.failed && <p className="rent-warning" role="status">{label('cashRefreshFailed')}</p>}
      <RentalTotals label={label} initial={shortcut==='pendingCash' ? 'reserved' : shortcut==='cashInCare' ? shortcut : null}
        amounts={{cashInCare:totals.total, reserved:totals.reserved, remaining:totals.available}}>
        {key=>cash.filter(r=>key==='cashInCare' || Boolean(r.pending)===(key==='reserved')).map(r=>
          <ReceiptAmount key={r.id} receipt={r} cents={balance(r)} open={open} label={label}
            caption={names.get(holder(r))+' · '+label(r.pending?'reserved':'remaining')}/>)}
      </RentalTotals>
      {!multiple && count}
    </div>
    <RentalHandovers {...{registry,label,writable,open}} initial={shortcut?.batchId} refresh={cashSync.refresh} saved={data=>saved(data,'batchSaved')}
      collect={personal && collect} spend={canSpend && spend}/>
    {multiple && <div className="cash-cards">
      {owners.map(([id,name])=>{
        const entries=cash.filter(r=>holder(r)===id);
        const {total}=cashTotals(entries);
        return <button type="button" key={id} onClick={()=>{if (id!==selected) setCountDraft(null);setSelected(id);setSearch('');}} aria-pressed={id===selected}>
          <span>{id===operator_id ? label('myCash')+' · ' : ''}{name}</span>
          <strong>{euro(total)}</strong>
          <small>{label(cashCountLabel(entries.length,entries.some(r=>r.carry)))} · {entries.length}</small>
          {entries.some(r=>r.kind==='deposit') && <small>{label('ofDeposits')} · {euro(entries.filter(r=>r.kind==='deposit').reduce((s,r)=>s+balance(r),0))}</small>}
        </button>;
      })}
    </div>}
    {multiple && count}
    {names.has(selected) && <>
      <p className="rent-note">{label('cashHint')}</p>
      <ReceiptList cash rentalsOnly={registry.rentals_only} key={selected} rows={filtered} {...{label,open,search,setSearch}}/>
    </>}
    <Operations rows={matching(cashLog.filter(f=>f.till===selected))} expanded={!!movement} {...{label,inspect}}/>
    {manage_cash && writable && <details className="rent-panel cash-settings">
      <summary>{label('manageOperators')}</summary>
      {operators.map(o=><Operator key={o.id} operator={o} {...{label,saved}} />)}
    </details>}
  </>;
}
