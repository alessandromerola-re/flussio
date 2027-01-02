import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import RentalCarryovers from './RentalCarryovers.jsx';
import Modal from '../components/Modal.jsx';
import { api } from '../services/api.js';
import { dayLabel, euro, monthLabel, periods, receiptIndex, requestKey, totalCents } from '../utils/rentalReceipts.js';
import { openingChanges, openingPlan } from '../utils/rentalOpening.js';
import { monthKey, monthlyPlan, sharesAt } from '../utils/rentalRegister.js';
import { keyOf, matches, uniqueNames } from '../utils/rentalLocations.js';
import { unitLocation } from './RentalForms.jsx';
import '../styles/rentalOpening.css';

const stateLabels={paid:'openingPaid',due:'openingDue',review:'toCheck'};
const actions={draft:'openingSave',confirm:'openingConfirm',correct:'openingCorrect',cancel:'openingCancel'};
const sheetStatus = c => ({draft:'openingDraft',confirmed:'openingConfirmed'})[c.opening?.status] || 'openingNew';
const entryLabel = (label,entry)=>entry ? [label(stateLabels[entry.state]),euro(entry.cents),entry.source].join(' · ') : '—';

export function OpeningSource({source:{contract,month,mark,cents},label,close}) {
  const opening=contract.opening;
  const entry=opening.entries[month];
  return <Modal isOpen title={label(mark)} className="rent-modal" onClose={close}>
    <h2><AppIcon name="info" size={24} /> {label(mark)}</h2>
    <div className="lease-title">
      <strong>{contract.tenant} · {monthLabel(month)} · {euro(cents)}</strong>
      {mark==='openingDraft' && entry && <span>{label(stateLabels[entry.state])}</span>}
      <span>{entry?.source || label('openingBlank')}</span>
      <small>{label('openingNoPosting')}</small>
    </div>
    <div className="modal-actions"><button className="ghost" onClick={close}>{label('close')}</button></div>
  </Modal>;
}

function Changes({changes,label}) {
  return changes.map(({month,before,after})=><p key={month}>
    <b>{monthLabel(month)}</b> · {entryLabel(label,before)} → {entryLabel(label,after)}
  </p>);
}

function Summary({rows,label,unit}) {
  const missing=rows.filter(l=>sharesAt(unit,l.month).reduce((sum,s)=>sum+Math.round(Number(s.share)*10000),0)!==1000000);
  return <div className="opening-summary">
    {['openingPaid','openingDue','toCheck','openingBlank','openingReceipt','openingAdvance'].map(kind=>{
      const group=rows.filter(r=>r.kind===kind);
      if (!group.length) return null;
      return <details key={kind}>
        <summary>{label(kind)} · {group.length} · <strong>{euro(totalCents(group))}</strong></summary>
        {group.map(row=><p key={row.month}>{monthLabel(row.month)} · {euro(row.cents)} · {row.receipt?.code || row.entry?.source || '—'}</p>)}
      </details>;
    })}
    {!!missing.length && <small className="rent-check">{label('toComplete')} · {periods(missing)}</small>}
  </div>;
}

function Sheet({position:{contract:c,unit,review},registry,label,writable,close,saved,openReceipt}) {
  const sheet=c.opening;
  const active=sheet && sheet.status!=='cancelled';
  const confirmed=sheet?.status==='confirmed';
  const manager=!!(writable && registry.can_adjust_month);
  const editable=!review && writable && (!confirmed || manager);
  const first=c.first_due.slice(0,7);
  const last=c.end_date?.slice(0,7);
  const previous=active ? sheet.entries : {};
  const [cutoff,setCutoff]=useState(active ? sheet.cutoff : '2027-01');
  const [year,setYear]=useState(Number(first.slice(0,4)));
  const [semester,setSemester]=useState('');
  const [entries,setEntries]=useState(previous);
  const [selected,setSelected]=useState([]);
  const [through,setThrough]=useState(()=>{
    if (last && last<cutoff) return last;
    const date=new Date(cutoff+'-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth()-1);
    return date.toISOString().slice(0,7);
  });
  const [source,setSource]=useState('');
  const [reason,setReason]=useState('');
  const [preview,setPreview]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const sending=useRef(false);
  const request=useRef();
  const receipts=receiptIndex(registry.receipts);
  const receiptFor=m=>receipts.get(c.id+'/'+m);
  const rows=openingPlan(c,cutoff,receipts,entries);
  const changes=openingChanges(previous,entries);
  const dirty=changes.length>0 || cutoff!==sheet?.cutoff;
  const stale=sheet?.contract_revision!==c.revision;
  const invalid=Object.keys(entries).filter(m=>m<first || (last && m>last) ||
    entries[m].cents!==monthlyPlan(c,Number(m.slice(0,4)))[Number(m.slice(5))-1] ||
    (m>=cutoff && entries[m].state!=='paid') || (receiptFor(m) && entries[m].state!=='due'));
  const ready=(confirmed || !!rows.length) && !invalid.length && !rows.some(l=>l.kind==='openingBlank');
  const historical=rows.filter(l=>l.month<cutoff);
  const {i18n}=useTranslation();
  const monthName=new Intl.DateTimeFormat(i18n?.language==='en'?'en-GB':'it-IT',{month:'short'});
  const selectedRows=selected.map(month=>({month,cents:monthlyPlan(c,Number(month.slice(0,4)))[Number(month.slice(5))-1]}));
  const advance=selected.some(month=>month>=cutoff);
  const yearStart=Number(first.slice(0,4));
  const yearEnd=last ? Number(last.slice(0,4)) : Math.min(9999,Math.max(yearStart,Number(cutoff.slice(0,4)),Number(registry.today.slice(0,4)),...Object.keys(entries).map(m=>Number(m.slice(0,4))))+5);
  function toggle(month) {
    if (selected.length===1 && selected[0]===month) setSource('');
    setSelected(current=>current.includes(month) ? current.filter(m=>m!==month) : [...current,month].sort());
  }
  function apply(state) {
    const next={...entries};
    for (const {month,cents} of selectedRows) {
      if (state) next[month]={state,cents,source:source.trim()};
      else delete next[month];
    }
    setEntries(next);
    setSource('');
    setSelected([]);
    setError('');
  }
  function reviewAction(action) {
    setError('');
    const next={company_id:registry.company_id,revision:c.revision,version:sheet?.version || 0,
      cutoff:action==='cancel'?sheet.cutoff:cutoff,action,entries:action==='cancel'?{}:entries,
      receipts:Object.fromEntries(rows.filter(r=>r.receipt).map(r=>[r.month,r.receipt.id])),
      request_key:requestKey()};
    const previousRequest=request.current;
    if (error==='openingRetry' && previousRequest?.action===action &&
        previousRequest.cutoff===next.cutoff && previousRequest.entries===next.entries)
      next.request_key=previousRequest.request_key;
    request.current=next;
    if (action!=='draft') setPreview(action);
  }
  async function submit(action) {
    if (sending.current) return;
    sending.current=true;
    setBusy(true);
    setError('');
    try {
      const result=await api.saveRentalOpening(c.id,{...request.current,reason:reason.trim()});
      saved(result,action);
    } catch (e) {
      setError(e.code?.startsWith('RENTAL_') ? e.code : 'openingRetry');
      sending.current=false;
      setBusy(false);
    }
  }
  const needsReason=['correct','cancel'].includes(preview);
  return <Modal isOpen title={label('opening')} className="rent-modal opening-sheet" onClose={close}
    dismissible={!busy} closeOnOverlay={false}>
    <h2><AppIcon name="clock-counter-clockwise" size={24} /> {label(preview ? 'continuePayment' : 'opening')} · {label(sheetStatus(c))}</h2>
    <div className="lease-title">
      <strong>{c.tenant} · <RentalUnit kind={unit.kind}>{unit.name}</RentalUnit></strong>
      <span>{[unitLocation(unit),unit.external_id,dayLabel(c.start_date)+' – '+(c.end_date ? dayLabel(c.end_date) : label('openEnded'))].filter(Boolean).join(' · ')}</span>
      <small>{label('first_due')} · {monthLabel(first)} · {label('depositShort')} · {euro(Math.round(Number(c.deposit || 0)*100))}</small>
    </div>
    <p className="rent-note">{label('openingNoPosting')}</p>
    {preview==='cancel' ? <p className="rent-warning">{label('openingCancelHint')}</p> : <>
      {!preview ? <fieldset className="opening-controls" disabled={busy}>
        <div className="opening-tools">
          <label>{label('openingCutoff')}
            <input type="month" min="1900-01" max="9999-12" value={cutoff} disabled={!!active || !editable}
              onChange={e=>{if(e.target.validity.valid && e.target.value) setCutoff(e.target.value);}}/>
          </label>
          <label>{label('year')}
            <select value={year} onChange={e=>setYear(Number(e.target.value))}>
              {Array.from({length:yearEnd-yearStart+1},(_,i)=><option key={i}>{yearStart+i}</option>)}
            </select>
          </label>
          <label>{label('period')}
            <select value={semester} onChange={e=>setSemester(e.target.value)}>
              {['annual','firstHalf','secondHalf'].map((k,i)=><option key={k} value={i?k:''}>{label(k)}</option>)}
            </select>
          </label>
        </div>
        {editable && <div className="opening-tools">
          <label>{label('openingThrough')}<input type="month" min={first} max={last && last<cutoff?last:cutoff}
            value={through} onChange={e=>setThrough(e.target.value)}/></label>
          <button type="button" className="ghost" disabled={!through || through<first || through>=cutoff || (last && through>last)}
            onClick={()=>setSelected(historical.filter(r=>r.month<=through && !r.receipt && !r.entry).map(r=>r.month))}>
            {label('openingSelect')}</button>
        </div>}
        <div className="opening-grid">
          {monthlyPlan(c,year).map((cents,i)=>{
            if (semester && (semester==='firstHalf')!==(i<6)) return null;
            const month=monthKey(year,i+1);
            const receipt=receiptFor(month);
            const entry=entries[month];
            const kind=cents==null?'outside':!cents?'openingFree':receipt?'openingReceipt':
              entry ? (month>=cutoff && entry.state==='paid'?'openingAdvance':stateLabels[entry.state])
                : month<cutoff?'openingBlank':'openingRegular';
            return <button type="button" key={month} className={'opening-cell '+kind}
              disabled={!receipt && (!editable || !cents)} aria-pressed={selected.includes(month)}
              onClick={()=>receipt?openReceipt(receipt):toggle(month)} title={receipt?.code || entry?.source || label(kind)}>
              <b>{monthName.format(new Date(year,i,1))} {cents!=null && euro(cents)}</b>
              <span>{cents==null?'—':label(kind)}</span>
            </button>;
          })}
        </div>
        {editable && <div className="opening-edit">
          {!!selected.length && <div className="rent-line"><b>{selected.length} · {euro(totalCents(selectedRows))}</b>
            <span>{periods(selectedRows)}</span><button className="rent-text" onClick={()=>{setSelected([]);setSource('');}}>{label('clearMonths')}</button></div>}
          <label>{label('openingSource')}<input value={source} maxLength={240} placeholder={label('openingSourceExample')}
            onChange={e=>setSource(e.target.value)}/></label>
          <div className="opening-tools">
            {Object.keys(stateLabels).map(key=><button type="button" key={key} className={key==='paid'?'rent-primary':'ghost'}
              disabled={!selected.length || !source.trim() || (advance && key!=='paid')} onClick={()=>apply(key)}>
              {label(key==='paid' && advance ? 'openingAdvance' : stateLabels[key])}</button>)}
            {selected.some(m=>entries[m]) && <button className="rent-text" onClick={()=>apply(null)}>{label('openingClear')}</button>}
          </div>
          <small>{label(selected.length?'openingApplyHint':'openingSelectionHint')}</small>
        </div>}
        {!!invalid.length && <div role="alert">{label('openingConflict')} · {invalid.map(monthLabel).join(', ')}
          {editable && <button type="button" className="rent-text" onClick={()=>setEntries(Object.fromEntries(Object.entries(entries).filter(([m])=>!invalid.includes(m))))}>{label('openingClear')}</button>}
        </div>}
      </fieldset> : <p>{label('openingCutoff')} · {monthLabel(cutoff)} · {label(actions[preview])}</p>}
      <div className="payment-total">{label('openingPrevious')} · {historical.length}<strong>{euro(totalCents(historical))}</strong></div>
      <Summary {...{rows,label,unit}}/>
      {!preview && active && !confirmed && stale && <p className="rent-warning">{label('openingRefresh')}</p>}
      {preview && <p className="rent-note">{label('openingReviewHint')}</p>}
      {preview==='correct' && <Changes {...{changes,label}}/>}
    </>}
    {needsReason && <label>{label('reason')}<input maxLength={300} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
    {!preview && !!sheet?.history?.length && <details className="opening-log">
      <summary>{label('history')} ({sheet.history.length})</summary>
      {sheet.history.map(h=><details key={h.meta.version}>
        <summary>{label(actions[h.action.split('.').at(-1)])} · {h.operator_name} · {new Date(h.at).toLocaleString('it-IT',{timeZone:'Europe/Rome'})}</summary>
        {h.meta.reason && <p>{h.meta.reason}</p>}
        <Changes changes={h.meta.changes} label={label}/>
      </details>)}
    </details>}
    {error && <p role="alert" className="rent-warning">{label(error)}</p>}
    <div className="modal-actions">
      <button type="button" className="ghost" disabled={busy} onClick={preview ? ()=>{setPreview('');setError('');} : close}>
        {label(preview?'backPayment':'close')}</button>
      {preview ? <button className="rent-primary" disabled={busy || (needsReason && !reason.trim())}
        onClick={()=>submit(preview)}>{label(actions[preview])}</button> : <>
        {manager && sheet?.status==='draft' && <button disabled={busy} className="rent-text" onClick={()=>reviewAction('cancel')}>{label('openingCancel')}</button>}
        {editable && !confirmed && <button className="rent-primary" disabled={busy || !!selected.length || !!invalid.length || (!dirty && !stale)}
          onClick={()=>{reviewAction('draft');submit('draft');}}><AppIcon name="floppy-disk" size={18} /> {label('openingSave')}</button>}
        {manager && !review && active && <button className="rent-primary" disabled={busy || !ready || !!selected.length || (confirmed ? !dirty : dirty || stale)}
          onClick={()=>reviewAction(confirmed?'correct':'confirm')}>{label('openingReview')}</button>}
      </>}
    </div>
  </Modal>;
}

export default function RentalOpening({canPost,initial,registry,positions,writable,label,search,setSearch,setRegistry,openReceipt}) {
  const [carry,setCarry]=useState(!!initial?.carryId);
  const [park,setPark]=useState('');
  const [status,setStatus]=useState('');
  const [selected,setSelected]=useState(()=>positions.find(p=>p.contract.id===initial) || null);
  const [message,setMessage]=useState('');
  const parks=uniqueNames(registry.units.map(u=>u.complex));
  const rows=positions.filter(({contract:c,unit:u})=>c.first_due && c.tenant_id &&
    (!park || keyOf(u.complex)===park) && (!status || sheetStatus(c)===status) &&
    matches(search,[c.tenant,u.name,u.complex,u.external_id,u.building,u.unit_number,...(c.plates||[])]));
  function saved(data,action) {
    setRegistry(data);
    setSelected(null);
    setMessage(action==='cancel'?'openingCancelled':action==='draft'?'openingSaved':'openingDone');
  }
  const choices=!registry.rentals_only && <div className="rent-tabs carry-switch">
    <button aria-pressed={!carry} onClick={()=>setCarry(false)}><AppIcon name="notebook" size={18} /> {label('carryBook')}</button>
    <button aria-pressed={carry} onClick={()=>setCarry(true)}><AppIcon name="stack" size={18} /> {label('carryTitle')}</button>
  </div>;
  if (carry && !registry.rentals_only) return <>{choices}<RentalCarryovers key={registry.company_id} initial={initial?.carryId} {...{registry,label,positions,setRegistry,openReceipt,canPost}}/></>;
  return <>{choices}<div className="rent-panel">
    <div className="rent-tools">
      <input type="search" aria-label={label('search')} placeholder={label('findContract')} value={search} onChange={e=>setSearch(e.target.value)}/>
      <select aria-label={label('allParks')} value={park} onChange={e=>setPark(e.target.value)}>
        <option value="">{label('allParks')}</option>
        {parks.map(p=><option key={p} value={keyOf(p)}>{p}</option>)}
      </select>
      <select aria-label={label('filter')} value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">{label('allYears')}</option>
        {['openingNew','openingDraft','openingConfirmed'].map(s=><option key={s} value={s}>{label(s)}</option>)}
      </select>
    </div>
    <p className="rent-note">{label('openingListHint')}</p>
    {message && <p role="status" className="rent-saved">{label(message)}</p>}
    {!rows.length && <p role="status">{label('noResults')}</p>}
    {rows.map(p=>{
      const {contract:c,unit:u}=p;
      return <button key={c.id} type="button" className="rent-row opening-row" onClick={()=>{setMessage('');setSelected(p);}}>
        <span><strong>{c.tenant}</strong><small>{dayLabel(c.start_date)} – {c.end_date ? dayLabel(c.end_date) : label('openEnded')}</small></span>
        <span><RentalUnit kind={u.kind}>{u.name}</RentalUnit><small>{[unitLocation(u),u.external_id,...(c.plates||[])].filter(Boolean).join(' · ')}</small></span>
        <span>{label(p.review?'toCheck':sheetStatus(c))}</span><AppIcon name="caret-right" size={17} />
      </button>;
    })}
    {selected && <Sheet position={selected} {...{registry,label,writable,saved,openReceipt}} close={()=>setSelected(null)}/>}
  </div></>;
}
