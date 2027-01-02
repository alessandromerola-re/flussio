import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { partyName, unitLocation } from './RentalForms.jsx';
import { LeaseStatus, MatchGroups } from './RentalSearch.jsx';
import { keyOf, uniqueNames } from '../utils/rentalLocations.js';
import { dayLabel, euro, monthLabel } from '../utils/rentalReceipts.js';
import { arrearsReport, periodicStatements } from '../utils/rentalReports.js';
import '../styles/rentalReports.css';

function ownerNames(registry) {
  return new Map(registry.parties.filter(p => p.role !== 'tenant')
    .map(p => [p.id, partyName(p)]).sort((a,b) => a[1].localeCompare(b[1], 'it')));
}

function OwnerFilter({names,owner,setOwner,label}) {
  return <select value={owner} aria-label={label('allOwners')} onChange={e=>setOwner(e.target.value)}>
    <option value="">{label('allOwners')}</option>
    {[...names].map(([id,name])=><option key={id} value={id}>{name} · #{id}</option>)}
  </select>;
}

function Metrics({values,label}) {
  return <dl className="rent-report-metrics">
    {Object.entries(values).map(([key,value])=><div key={key}>
      <dt>{label(key)}</dt><dd>{value}</dd>
    </div>)}
  </dl>;
}

export function ArrearsReport({registry,positions,label,owner,setOwner,openContract}) {
  const [search,setSearch] = useState('');
  const [other,setOther] = useState(false);
  const [park,setPark] = useState('');
  const [building,setBuilding] = useState('');
  const [status,setStatus] = useState('');
  const [order,setOrder] = useState('oldest');
  const parks = uniqueNames(registry.units.map(u=>u.complex));
  const buildings = uniqueNames(registry.units.filter(u=>!park || keyOf(u.complex)===park).map(u=>u.building));
  const result = arrearsReport(positions,registry.parties,{owner,search,park,building,status,order,other},partyName);
  return <section className="rent-panel rent-report" aria-label={label('arrearsReport')}>
    <div className="rent-tools">
      <input type="search" aria-label={label('searchRegister')} placeholder={label('searchRegister')}
        value={search} onChange={e=>{setSearch(e.target.value); setOther(false);}}/>
      <select aria-label={label('debtOrder')} value={order} onChange={e=>setOrder(e.target.value)}>
        <option value="oldest">{label('oldestDebt')}</option>
        <option value="amount">{label('largestDebt')}</option>
      </select>
      <OwnerFilter names={ownerNames(registry)} {...{owner,label}} setOwner={v=>{setOwner(v); setOther(false);}}/>
      <select aria-label={label('allParks')} value={park} onChange={e=>{setPark(e.target.value); setBuilding(''); setOther(false);}}>
        <option value="">{label('allParks')}</option>
        {parks.map(p=><option key={p} value={keyOf(p)}>{p}</option>)}
      </select>
      <select aria-label={label('allBuildings')} value={building} onChange={e=>{setBuilding(e.target.value); setOther(false);}}>
        <option value="">{label('allBuildings')}</option>
        {buildings.map(b=><option key={b} value={keyOf(b)}>{b}</option>)}
      </select>
      <select aria-label={label('allStates')} value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">{label('allStates')}</option>
        <option value="active">{label('activeLease')}</option>
        <option value="ended">{label('ended')}</option>
      </select>
      <button type="button" className="rent-text" onClick={()=>{
        setOwner(''); setStatus(''); setSearch(''); setOther(false); setBuilding(''); setPark(''); setOrder('oldest');
      }}>{label('clearFilters')}</button>
    </div>
    <MatchGroups groups={result.groups} label={label} onChange={setOther}/>
    <div aria-live="polite">
      <Metrics label={label} values={{allArrears:euro(result.cents), contracts:result.rows.length,
        periods:result.months, endedDue:euro(result.ended)}}/>
    </div>
    <p className="rent-note">{label('debtScope')} {owner && label('debtOwner')}</p>
    {!result.rows.length && <p className="rent-empty">{label('nothingDue')}</p>}
    {result.rows.map(({contract,unit,lines,cents})=><details key={contract.id}>
      <summary>
        <span><strong><RentalUnit kind={unit.kind}/>{contract.tenant} · {unit.name}</strong>
          <small>{unitLocation(unit) && unitLocation(unit)+' · '}<LeaseStatus contract={contract} today={registry.today} label={label}/></small>
        </span>
        <span>{label('sinceMonth')} {monthLabel(lines[0].month)}<small>{lines.length} {label('periods')}</small></span>
        <b>{euro(cents)}</b>
        <AppIcon name="chevron" size={18} />
      </summary>
      <div className="rent-instalments">{lines.map(line=><span key={line.month}>
        {monthLabel(line.month)} · {euro(line.cents)}
      </span>)}</div>
      <button type="button" className="rent-text" onClick={()=>openContract(contract)}>{label('openContract')}</button>
    </details>)}
  </section>;
}

function StatementLines({group,label,open,inspect}) {
  return <>
    <Metrics label={label} values={{collectedShare:euro(group.gross), costs:euro(group.expense),
      paidOut:euro(group.paid), toPay:euro(group.cents)}}/>
    {group.rows.map(({receipt:r,lines,payout})=>{
      const source = <RentalUnit receipt={r}>{[r.snapshot.unit,r.snapshot.tenant,r.code].join(' · ')}</RentalUnit>;
      const transfer = payout && [label('op_payout'),dayLabel(payout.issued_on),payout.code].join(' · ');
      return <section className="rent-report-source" key={r.id}>
        {open ? <button type="button" className="rent-text" onClick={()=>open(r)}>{source}</button> : <strong>{source}</strong>}
        <small>{label(r.carry?'carryConfirmedOn':'collectedOn')} {dayLabel(r.issued_on)}
          {' · '}{label('method_'+r.method)} · {r.snapshot.account}</small>
        <table>
          <thead><tr>{['monthShare','gross','costs','reportPaid','toPay'].map(key=><th key={key} scope="col">{label(key)}</th>)}</tr></thead>
          <tbody>{lines.map(line=><tr key={line.month}>
            <th scope="row">{monthLabel(line.month)} · {Number(line.share)}%</th>
            {[line.gross,line.expense,line.paid,line.cents].map((n,i)=><td key={i}>{euro(n)}</td>)}
          </tr>)}</tbody>
        </table>
        {lines.filter(l=>l.prior>0).map(l=><small key={l.month}>{label('reportPrior')} · {euro(l.prior)}</small>)}
        {payout && (inspect ? <button type="button" className="rent-text" onClick={()=>inspect(payout)}>{transfer}</button>
          : <small>{transfer}</small>)}
      </section>;
    })}
  </>;
}

function AccountTotals({group,label}) {
  return <small>{label('reportCash')} {euro(group.cash)} · {label('reportBank')} {euro(group.bank)}</small>;
}

export function PeriodicReports({registry,label,owner,setOwner,open,inspect}) {
  const [from,setFrom] = useState('');
  const [to,setTo] = useState('');
  const [printing,setPrinting] = useState(null);
  const names = ownerNames(registry);
  const groups = periodicStatements(registry,owner,from,to);
  const name = group => (names.get(group.id) || group.rows.find(r=>r.payout)?.payout.owner_name || label('owner'))+' · #'+group.id;
  const period = [from && label('monthFrom')+' '+monthLabel(from),to && label('monthTo')+' '+monthLabel(to)]
    .filter(Boolean).join(' · ') || label('allCompetences');
  const asOf = label('reportAsOf')+' '+dayLabel(registry.today);
  function print(group) {
    // Limit the print tree to one owner, even when viewing all owners.
    flushSync(()=>setPrinting(group));
    try { window.print(); } finally { setPrinting(null); }
  }
  return <section className="rent-panel rent-report" aria-label={label('periodicReport')}>
    <div className="rent-tools">
      <OwnerFilter {...{names,owner,setOwner,label}}/>
      <label>{label('monthFrom')}<input type="month" min="1900-01" max="9999-12" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>{label('monthTo')}<input type="month" min="1900-01" max="9999-12" value={to} onChange={e=>setTo(e.target.value)}/></label>
      <button type="button" className="rent-text" onClick={()=>{setOwner(''); setFrom(''); setTo('');}}>{label('clearFilters')}</button>
    </div>
    <p className="rent-note"><b>{asOf}</b> · {label('reportScope')}</p>
    {!groups ? <p className="rent-warning" role="alert">{label('periodError')}</p>
      : groups.length===0 ? <p className="rent-empty">{label('reportEmpty')}</p>
      : groups.map(group=><details key={group.id} open={Boolean(owner)}>
        <summary>
          <span><strong>{name(group)}</strong><AccountTotals {...{group,label}}/></span>
          <b>{label('toPay')} {euro(group.cents)}</b>
          <AppIcon name="chevron" size={18} />
        </summary>
        <button type="button" className="ghost" onClick={()=>print(group)}><AppIcon name="printer" size={18} /> {label('printStatement')}</button>
        <StatementLines {...{group,label,open,inspect}}/>
      </details>)}
    {printing && createPortal(<div className="rent-print-sheet studio-surface" aria-hidden="true">
      <article className="rent-report-paper">
        <small>{registry.company_name} · {asOf}</small>
        <h2>{label('periodicReport')} · {name(printing)}</h2>
        <p>{period}</p><p>{label('reportScope')}</p>
        <AccountTotals group={printing} label={label}/>
        <StatementLines group={printing} label={label}/>
      </article>
    </div>,document.body)}
  </section>;
}
