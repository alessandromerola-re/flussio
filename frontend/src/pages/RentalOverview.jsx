import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { Link } from 'react-router-dom';
import { useId, useState } from 'react';
import Modal from '../components/Modal.jsx';
import { groupBalances } from '../utils/rentalBalances.js';
import { receiptTotals } from '../utils/rentalReview.js';
import RentalLeaseFigures, { LeaseStatus } from './RentalLeaseFigures.jsx';
import { balance, dayLabel, euro, monthLabel, periods, totalCents } from '../utils/rentalReceipts.js';
import { partyName, unitLocation } from './RentalForms.jsx';

function Instalments({ lines, contract, collect, label }) {
  return <div className="rent-instalments">
    {lines.map(line => {
      const caption = monthLabel(line.month)+' · '+euro(line.cents);
      return collect ? <button className="ghost" key={line.month} type="button"
        aria-label={label('collect')+' · '+caption} onClick={()=>collect({contract, month:line.month})}>{caption}</button>
        : <span key={line.month}>{caption}</span>;
    })}
  </div>;
}

export function Arrears({ positions, year, today, collect, label, openContract, profile, compact }) {
  const metricsId = useId();
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState('');
  const current = today.slice(0,7);
  const review = positions.filter(p=>p.review);
  const groups = [
    ['previousYears', groupBalances(positions,l=>!l.current && Number(l.month.slice(0,4))<year)],
    ['yearOpen', groupBalances(positions,l=>!l.current && Number(l.month.slice(0,4))===year)],
    ['currentOpen', groupBalances(positions,l=>l.current)],
  ];
  const all = groupBalances(positions,l=>!l.current);
  const visible = detail==='allArrears' ? all : groups.find(([id])=>id===detail)?.[1];
  const title = id => label(id) + (id==='yearOpen' || id==='previousYears' ? ' '+year : id==='currentOpen' ? ' '+monthLabel(current) : '');
  const byYear = new Map();
  for (const {lines} of visible || []) for (const line of lines) {
    const y = line.month.slice(0,4);
    byYear.set(y,(byYear.get(y) || 0)+line.cents);
  }
  function toggle(key) { setDetail(prev=>prev===key ? '' : key); }
  // Keep amounts requiring review and any open drill-down visible on rotation.
  const collapsible = compact && !review.length && !detail;
  return <section className="rent-arrears">
    {collapsible && <button type="button" className="ghost rent-register-totals" aria-controls={metricsId}
      aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      <AppIcon name="reports" size={18} /> {label('registerTotals')}
      <AppIcon name={expanded ? 'caret-up' : 'caret-down'} size={18} />
    </button>}
    <div className="rent-metrics" id={metricsId}>
      {groups.map(([id,rows])=><button key={id} type="button" aria-expanded={detail===id} onClick={()=>toggle(id)}>
        <span>{title(id)}</span><strong>{euro(totalCents(rows.flatMap(r=>r.lines)))}</strong>
      </button>)}
      <button type="button" aria-expanded={detail==='allArrears'} onClick={()=>toggle('allArrears')}>
        <span>{label('allArrears')} · {all.reduce((n,r)=>n+r.lines.length,0)} {label('periods')}</span>
        <strong>{euro(totalCents(all.flatMap(r=>r.lines)))}</strong>
      </button>
      {review.length>0 && <button type="button" aria-expanded={detail==='review'} onClick={()=>toggle('review')}>
        <span>{label('toCheck')}</span><strong>{review.length}</strong></button>}
    </div>
    {visible && <div className="rent-open-list">
      <div className="rent-line"><strong>{title(detail)} · {euro(totalCents(visible.flatMap(r=>r.lines)))}</strong>
        <button className="rent-text" onClick={()=>toggle(detail)}>{label('close')}</button></div>
      <p className="rent-note">{label(detail==='currentOpen'?'currentHint':'arrearsHint')}</p>
      {byYear.size>1 && <div className="rent-instalments">{[...byYear].sort().map(([y,cents])=>
        <span key={y}>{y} · {euro(cents)}</span>)}</div>}
      {!visible.length && <p>{label('nothingDue')}</p>}
      {visible.map(({ contract:c, unit, lines, ended })=><details key={c.id}>
        <summary><RentalUnit kind={unit.kind}/> {c.tenant} · {unit.name} · {monthLabel(lines[0].month)} · {lines.length} {label('periods')} · <b>{euro(totalCents(lines))}</b></summary>
        <div className="rent-line">
          <span>{unitLocation(unit)} {ended && ' · '+label('ended')} · {(c.plates||[]).join(', ')}</span>
          <button className="rent-text" onClick={()=>profile(c.tenant_id)}>{label('party')}</button>
        </div>
        <Instalments {...{label,lines,collect}} contract={c}/>
      </details>)}
    </div>}
    {detail==='review' && review.length>0 && <div className="rent-open-list">
      <p>{label('reviewHint')}</p>
      {review.map(({contract:c,unit,reason})=><div key={c.id} className="rent-line">
        <span><RentalUnit kind={unit.kind}/> {unit.name} · {c.tenant || label('unknownTenant')} · {c.start_date && dayLabel(c.start_date)}
          <small>{label(reason)}</small></span>
        {c.tenant_id && c.first_due && <button className="rent-text" onClick={()=>openContract(c)}>{label('openContract')}</button>}
      </div>)}
    </div>}
  </section>;
}

export function PartyProfile({ person, registry, positions, close, edit, openContract, collect, openReceipt, label }) {
  const rows = positions.filter(p=>p.contract.tenant_id===person.id);
  const receipts = registry.receipts || [];
  const owned = registry.units.filter(u=>u.shares.some(s=>s.party_id===person.id));
  const contact = [person.tax_id,person.vat_number,person.delivery_address,person.phone,person.email].filter(Boolean);
  return <Modal isOpen title={label('party')} className="rent-modal" onClose={close}>
    <h2><AppIcon name="user-circle" size={24} /> {partyName(person)}</h2>
    <div className="lease-title">
      <b>{label(person.role)} · {label(person.kind)}</b>
      {contact.map((v,i)=><span key={i}>{v}</span>)}
      {registry.directory_admin && person.contact_id && <Link className="rent-text" to={'/movements?contact_id='+person.contact_id}>{label('contactMovements')} <AppIcon name="arrow-right" size={18} /></Link>}
      {edit && <button className="rent-text" onClick={edit}>{label(registry.directory_admin ? 'editPerson' : 'editContacts')}</button>}
    </div>
    {owned.length>0 && <p>{label('units')} · {owned.map((u,i)=>
      <span key={u.property_id}>{i>0 && ', '}<RentalUnit kind={u.kind}>{u.name}</RentalUnit></span>
    )}</p>}
    {rows.length>0 && <div className="payment-total">{label('allArrears')}
      <strong>{euro(totalCents(rows.flatMap(p=>p.lines.filter(l=>!l.current))))}</strong></div>}
    {rows.map(position=>{
      const {unit,contract:c,lines,review}=position;
      const documents = receipts.filter(r=>r.contract_id===c.id && !r.carry);
      const totals = receiptTotals(documents);
      const overdue = lines.filter(l=>!l.current);
      return <section className="rent-profile" key={c.id}>
        <div className="rent-line"><strong><RentalUnit kind={unit.kind}>{unit.name} · {unitLocation(unit)}</RentalUnit></strong>
          {c.first_due && <button className="rent-text" onClick={()=>openContract(c)}>{label('openContract')}</button>}
        </div>
        <p><LeaseStatus contract={c} today={registry.today} label={label}/> {c.start_date && dayLabel(c.start_date)} – {c.end_date ? dayLabel(c.end_date) : label('openEnded')}</p>
        <p>{label('first_due')} · {c.first_due ? monthLabel(c.first_due) : '—'} · {label('initialRent')} · {c.monthly_rent==null ? '—' : euro(Math.round(Number(c.monthly_rent)*100))}</p>
        <p>{label('plateShort')} · {c.plates?.join(', ') || '—'}</p>
        <p>{label('keys_given')} · {c.keys_given ?? '—'} · {label('remotes_given')} · {c.remotes_given ?? '—'}</p>
        <p>{label('depositShort')} · {euro(Math.round(Number(c.deposit || 0)*100))}</p>
        <RentalLeaseFigures {...{registry,label,position}}/>
        {review ? <p className="rent-warning">{label('toCheck')}</p> : <>
          {overdue.length>0 && <details>
            <summary>{label('allArrears')} · {overdue.length} {label('periods')} · {euro(totalCents(overdue))}</summary>
            <Instalments {...{collect,label}} lines={overdue} contract={c}/>
          </details>}
          {lines.some(l=>l.current) && <div>{label('currentOpen')}
            <Instalments {...{collect,label}} lines={lines.filter(l=>l.current)} contract={c}/></div>}
        </>}
        {documents.length>0 && <details>
          <summary>{label('receipts')} · {documents.length}</summary>
          <p>{label('validDocs')} · {totals.count} · {euro(totals.valid)}</p>
          {documents.length>totals.count && <p>{label('voidDocs')} · {documents.length-totals.count} · {euro(totals.voided)}</p>}
          {documents.map(r=><button key={r.id} className="payment-option" onClick={()=>openReceipt(r)}>
            <b>{dayLabel(r.issued_on)} · {r.code} · {euro(r.cents)}</b>
            <small>{r.kind==='deposit'?label('security'):periods(r.snapshot.lines)} {r.reversed && ' · '+label('reversed')}</small>
          </button>)}
        </details>}
      </section>;
    })}
    <div className="modal-actions"><button className="ghost" onClick={close}>{label('close')}</button></div>
  </Modal>;
}

export function ManagerOverview({ registry, label, navigate }) {
  const receipts = registry.receipts || [];
  const pending = (registry.handovers || []).filter(h=>h.status==='pending');
  const sums = [
    ['pendingCash',totalCents(pending),'cash'],
    ['cashInCare',receipts.filter(r=>r.method==='cash' && !r.reversed).reduce((s,r)=>s+balance(r),0),'cash'],
    ['heldDeposits',receipts.filter(r=>r.kind==='deposit' && !r.reversed).reduce((s,r)=>s+balance(r),0),'receipts'],
    ['toPay',totalCents(registry.owner_due),'statements'],
    ['missingShares',receipts.filter(r=>r.missing_shares).reduce((s,r)=>s+balance(r),0),'statements'],
  ];
  return <details className="rent-panel rent-overview">
    <summary>{label('dailyReview')} {pending.length>0 && <b> · {label('pendingCash')} {pending.length}</b>}</summary>
    <div className="rent-metrics">
      {sums.map(([key,cents,target])=><button key={key} type="button" onClick={()=>navigate(target,key)}>
        <span>{label(key)}</span><strong>{euro(cents)}</strong></button>)}
    </div>
    <p className="rent-note">{label('distinctAmounts')}</p>
  </details>;
}
