import AppIcon from '../components/AppIcon.jsx';
import RentalUnit, { RentalUnitSelect } from '../components/RentalUnit.jsx';
import { useEffect, useRef } from 'react';
import { MONTHS, monthKey } from '../utils/rentalRegister.js';
import { dayLabel, monthLabel, totalCents } from '../utils/rentalReceipts.js';
import { openingMark } from '../utils/rentalOpening.js';
import { groupBalances } from '../utils/rentalBalances.js';
import { unitLocation } from './RentalForms.jsx';
import { LeaseStatus } from './RentalSearch.jsx';

const rowId = row => row.unit.property_id + '/' + (row.contract?.id ?? 'vacant');
const linked = c => c?.tenant_id && c.first_due;
// Keep the P/A marks that correspond to the paper opening legend.
const symbols = {
  paid: <AppIcon name="check-circle" size={16} />, openingPaid: 'P', openingAdvance: 'A',
  openingDraft: '?', toCheck: '?', pastDue: <AppIcon name="warning" size={15} />,
  currentOpen: <AppIcon name="clock" size={15} />, scheduled: '○', outside: '—', zeroRent: '·',
};

// A year can contain multiple tenancies for one property. Attach an older debt
// only once in the grid, and keep its action bound to the original lease.
function endedDebts(rows, filtered, year) {
  const firstRow = new Map();
  const ownRow = new Map();
  for (const row of rows) {
    const id = row.unit.property_id;
    if (!firstRow.has(id)) firstRow.set(id,row);
    if (row.contract) ownRow.set(row.contract.id,row);
  }
  const notices = new Map();
  const ended = filtered.filter(p=>p.ended && p.contract.end_date.slice(0,4)<=String(year));
  for (const position of groupBalances(ended,l=>!l.current)) {
    const row = ownRow.get(position.contract.id) || firstRow.get(position.unit.property_id);
    if (!row) continue;
    if (!notices.has(row)) notices.set(row,[]);
    notices.get(row).push(position);
  }
  return notices;
}

function DebtButton({debt, ended, label, money, collect, openContract}) {
  const {contract, lines} = debt;
  const month = lines[0].month;
  const title = [label(ended?'endedArrears':'priorYears'),money(totalCents(lines)),
    ended && contract.tenant,ended && monthLabel(contract.end_date),
    lines.length+' '+label('periods').toLowerCase(),label('sinceMonth')+' '+monthLabel(month)].filter(Boolean).join(' · ');
  return <button type="button" className={'ledger-debt'+(ended?' ended':'')} aria-label={title} title={title}
    onClick={()=>collect ? collect({contract,month}) : openContract(contract,month)}>
    {ended ? label('ended')+' · '+contract.tenant : label('priorYears')} · {money(totalCents(lines))}
    <small>{label('sinceMonth')} {monthLabel(month)} <AppIcon name="caret-right" size={14} /></small>
  </button>;
}

function Summary({row, position, previous, year, today, label, money, collect, openContract, open, profile, writable, byUnit, owner}) {
  const {unit, contract, total} = row;
  const lines = position?.lines || [];
  const currentYear = today?.slice(0,4);
  const known = position && !position.review && today;
  const metrics = known && [
    [label('previousYears')+' '+currentYear, lines.filter(l=>l.month.slice(0,4)<currentYear)],
    [label('pastDue')+' · '+currentYear, lines.filter(l=>!l.current && l.month.startsWith(currentYear))],
    [label('currentOpen')+' · '+monthLabel(today), lines.filter(l=>l.current)],
    [label('openThrough')+' '+dayLabel(today), lines],
  ];
  return <section className="ledger-detail" aria-label={label('selectedUnit')}>
    <div className="rent-line">
      <div aria-live="polite">
        <h3><RentalUnit kind={unit.kind} size={20}>{unit.name} · {contract?.tenant || label(contract ? 'unknownTenant' : 'notLinked')}</RentalUnit></h3>
        <div className="ledger-caption">
          {[unitLocation(unit),unit.external_id].filter(Boolean).join(' · ')}
          {contract && today && <> · <LeaseStatus contract={contract} {...{today,label}}/></>}
          {contract && <> · {label('contract')} #{contract.id}</>}
          {total!=null && (today || byUnit) && <> · {label('planned')} {year} · {money(total)}</>}
        </div>
      </div>
      <div className="ledger-actions">
        {byUnit && contract?.tenant_id && <button type="button" className="rent-text" onClick={()=>profile(contract.tenant_id)}>{contract.tenant}</button>}
        {linked(contract) ? <button type="button" className="rent-text" onClick={()=>openContract(contract)}><AppIcon name="file-text" size={18} /> {label('openContract')}</button> :
          <button type="button" className="rent-text" onClick={()=>open(unit)}><RentalUnit kind={unit.kind} /> {label('openUnit')}</button>}
        {!contract && writable && unit.is_active!==false && <button type="button" className="rent-text"
          onClick={()=>openContract({property_id:unit.property_id})}><AppIcon name="plus" size={18} /> {label('newContract')}</button>}
        {collect && known && lines.length>0 && <button className="rent-primary" type="button"
          aria-label={label('collectFor')+' · '+unit.name+' · '+contract.tenant}
          onClick={()=>collect({contract})}><AppIcon name="hand-coins" size={18} /> {label('collectFor')}</button>}
      </div>
    </div>
    {position?.review && <p className="rent-check">{label(position.reason || 'toCheck')}</p>}
    {row.pendingOpening && <p className="rent-check">{label('pendingOpeningNotice')}</p>}
    {known && <>
      {owner && <small>{label('fullBalance')}</small>}
      <dl>{metrics.map(([name,items])=><div key={name}>
        <dt>{name}</dt><dd className={items.length ? 'has-amount' : ''}>{money(totalCents(items))}</dd>
      </div>)}</dl>
    </>}
    {previous.length>0 && <div className="ledger-previous">
      <strong>{label('separateBalances')}</strong>
      {previous.map(debt=>byUnit ?
        <DebtButton key={debt.contract.id} ended {...{debt,label,money,collect,openContract}}/> :
        <span key={debt.contract.id}>{debt.contract.tenant} · {money(totalCents(debt.lines))}</span>)}
    </div>}
  </section>;
}

export default function RentalLedger({rows, registry, positions, filtered, paid, year, semester, byUnit, selectedRow,
  setSelectedRow, label, locale, euro, search, groups, vacancy, owner, collect, open, openContract, openReceipt, openSource, profile, writable}) {
  const {today} = registry;
  const current = today?.slice(0,7);
  const money = cents=>euro.format(cents/100);
  const decimal = new Intl.NumberFormat(locale,{maximumFractionDigits:2});
  const short = new Intl.DateTimeFormat(locale,{month:'short'});
  const long = new Intl.DateTimeFormat(locale,{month:'long'});
  const positionsById = new Map(positions.map(p=>[p.contract.id,p]));
  const ended = endedDebts(rows,filtered,year);
  const visible = MONTHS.filter(m=>byUnit || !semester || (semester==='first' ? m<=6 : m>6));
  const months = visible.map(m=>({index:m-1, key:monthKey(year,m), date:new Date(year,m-1,1)}));
  const exactIndex = rows.findIndex(row=>rowId(row)===selectedRow);
  const selectedIndex = exactIndex>=0 ? exactIndex :
    Math.max(0,rows.findIndex(row=>selectedRow.startsWith(row.unit.property_id+'/')));
  const selected = rows[selectedIndex];
  const selection = rowId(selected);
  const position = positionsById.get(selected.contract?.id);
  const previous = [...ended.values()].flat().filter(p=>p.unit.property_id===selected.unit.property_id && p.contract.id!==selected.contract?.id);
  const sheet = useRef(null);
  // Preserve the actual visible lease when a filter narrows the list or a
  // conflict refreshes all the objects. Never hold a stale contract snapshot.
  useEffect(()=>{ if(selection!==selectedRow) setSelectedRow(selection); },[selection,selectedRow,setSelectedRow]);
  useEffect(()=>{
    const grid = sheet.current;
    const active = grid?.querySelector('tr.ledger-active');
    if (!active) return;
    const head = grid.querySelector('thead').offsetHeight;
    const top = active.getBoundingClientRect().top-grid.getBoundingClientRect().top;
    if (top<head || top+active.offsetHeight>grid.clientHeight) grid.scrollTop+=top-head;
  },[byUnit,selection,selectedIndex]);

  function renderMonth(row, {index,key,date}) {
    const {contract,months:plan} = row;
    const cents = plan[index];
    const outside = cents===undefined;
    const receipt = !outside && paid.get(contract?.id+'/'+key);
    const mark = !receipt && cents>0 && openingMark(contract,key);
    const review = positionsById.get(contract?.id)?.review;
    const kind = outside ? 'outside' : receipt ? 'paid' : mark ? mark :
      review || cents===null ? 'toCheck' : !cents ? 'zeroRent' :
      key===current ? 'currentOpen' : current && key<current ? 'pastDue' : 'scheduled';
    const direct = collect && cents>0 && linked(contract) && !review;
    const price = contract?.prices?.find(p=>p.month===key && p.kind==='exception') ||
      contract?.prices?.find(p=>p.month===key && p.kind==='rate');
    const suffix = !outside && price ? price.kind==='exception' ? ' *' : ' ↑' : '';
    const action = receipt ? receipt.code : mark || outside || !linked(contract) || cents==null ? '' :
      direct ? label('collect') : label('contract');
    const info = [contract?.tenant || row.unit.name, monthLabel(key), cents!=null && money(cents),label(kind),
      suffix && label('action_'+price.kind),action].filter(Boolean).join(' · ');
    const content = <>
      {byUnit && <span className="ledger-name">{long.format(date)}</span>}
      <span className="ledger-figure">
        {!byUnit && cents!=null && <span className="ledger-mark" aria-hidden="true">{symbols[kind]}</span>}
        <span>{cents==null ? outside ? '—' : '?' : (byUnit ? money(cents) : decimal.format(cents/100))+suffix}</span>
      </span>
      {byUnit && <span className="ledger-state"><span aria-hidden="true">{symbols[kind]}</span> {label(outside?'inactiveMonth':kind)}</span>}
    </>;
    const props = {className:'ledger-month '+kind+(key===current?' is-current':''),title:info,'aria-label':info};
    function activate() {
      setSelectedRow(rowId(row));
      if (receipt) openReceipt(receipt);
      else if (mark) openSource({contract,month:key,mark,cents});
      else if (direct) collect({contract,month:key});
      else openContract(contract,key);
    }
    const cell = receipt || mark || (linked(contract) && cents!=null) ?
      <button key={key} type="button" {...props} onClick={activate}>{content}</button> :
      <div key={key} {...props}>{content}</div>;
    return byUnit ? cell : <td key={key} className={key===current?'ledger-current':''}>{cell}</td>;
  }

  const debts = row => {
    const p = positionsById.get(row.contract?.id);
    const lines = p && (!p.ended || p.contract.end_date.slice(0,4)>String(year)) &&
      p.lines.filter(l=>!l.current && l.month.slice(0,4)<String(year));
    const actions = {label,money,collect,openContract};
    return <>
      {!!lines?.length && <DebtButton debt={{contract:p.contract,lines}} {...actions}/>}
      {ended.get(row)?.map(debt=><DebtButton key={debt.contract.id} ended debt={debt} {...actions}/>)}
    </>;
  };
  const legend = ['paid','pastDue','currentOpen','scheduled','toCheck','outside'];
  const displayed = byUnit ? [selected] : rows;
  const hasOpening = displayed.some(r=>r.contract?.opening && r.contract.opening.status!=='cancelled');
  const hasPrices = displayed.some(r=>r.contract?.prices?.some(p=>months.some(m=>m.key===p.month)));
  const summary = <Summary row={selected} {...{position,previous,year,today,label,money,collect,openContract,open,profile,writable,byUnit,owner}}/>;
  return <>
    {byUnit ? <div className="ledger-card">
      <div className="ledger-picker">
        <button type="button" className="ghost" aria-label={label('previousRow')} disabled={!selectedIndex}
          onClick={()=>setSelectedRow(rowId(rows[selectedIndex-1]))}><AppIcon name="arrow-left" size={18} /></button>
        <RentalUnitSelect kind={selected.unit.kind}>
          <select aria-label={label('chooseRow')} value={selection} onChange={e=>setSelectedRow(e.target.value)}>
            {rows.map(row=>{
              const {unit,contract} = row;
              return <option key={rowId(row)} value={rowId(row)}>
                {[unit.name,contract?.tenant || label(contract?'unknownTenant':'notLinked'),unitLocation(unit),
                  unit.external_id,contract?.start_date && dayLabel(contract.start_date),contract && '#'+contract.id].filter(Boolean).join(' · ')}
              </option>;
            })}
          </select>
        </RentalUnitSelect>
        <button type="button" className="ghost" aria-label={label('nextRow')} disabled={selectedIndex===rows.length-1}
          onClick={()=>setSelectedRow(rowId(rows[selectedIndex+1]))}><AppIcon name="arrow-right" size={18} /></button>
      </div>
      <div className="ledger-context">{vacancy.badge(selected.unit)}
        {selected.contract?.plates?.length>0 && <span>{selected.contract.plates.join(' · ')}</span>}
        {selected.conflict && <span className="rent-check">{label('overlap')}</span>}
      </div>
      {summary}
      <div className="ledger-tiles">{months.map(m=>renderMonth(selected,m))}</div>
    </div> : <div className="rent-sheet ledger-sheet" ref={sheet} tabIndex={0} role="region" aria-label={label('register')}>
      <table className={'annual-rents'+(semester?' ledger-half':'')}>
        <thead><tr>
          <th scope="col">{label('unit')} · {label('tenant')}</th>
          {months.map(({key,date})=><th key={key} scope="col" aria-current={key===current?'date':undefined}>
            {short.format(date)}
          </th>)}
          <th scope="col">{today ? label('balanceToday') : label('planned')}</th>
        </tr></thead>
        <tbody>
          {rows.map(row=>{
            const {contract,unit,total,conflict} = row;
            const p = positionsById.get(contract?.id);
            const balance = !today ? total : !p || p.review ? null : totalCents(p.lines);
            const dueClass = today && balance>0 ? (p.lines.some(l=>!l.current) ? ' pastDue' : ' currentOpen') : '';
            const select = ()=>setSelectedRow(rowId(row));
            return <tr key={rowId(row)} className={row===selected?'ledger-active':''}>
              <th scope="row">
                <div className="ledger-identity">
                  <button type="button" className="ledger-unit" aria-pressed={row===selected}
                    onClick={()=>{ select(); if(!linked(contract)) open(unit); }}>
                    <strong><RentalUnit kind={unit.kind} size={16}>{unit.name}</RentalUnit></strong>
                    {groups && contract && <LeaseStatus contract={contract} {...{today,label}}/>}
                    {vacancy.badge(unit)}
                    <small>{unitLocation(unit) || unit.external_id}</small>
                    {!contract?.tenant_id && <span>{contract ? contract.tenant || label('unknownTenant') : label('notLinked')}</span>}
                    {search && !!contract?.plates?.length && <small>{contract.plates.join(', ')}</small>}
                    {linked(contract) && contract.start_date && contract.first_due.slice(0,7)>contract.start_date.slice(0,7) &&
                      <small>{label('from_rate')} {monthLabel(contract.first_due)}</small>}
                    {conflict && <small className="rent-check">{label('overlap')}</small>}
                  </button>
                  {contract?.tenant_id && <button type="button" className="lease-person"
                    onClick={()=>{select(); profile(contract.tenant_id);}}>{contract.tenant}</button>}
                </div>
                {debts(row)}
              </th>
              {months.map(m=>renderMonth(row,m))}
              <td>{balance==null ? (contract ? <span className="rent-check">{label('toCheck')}</span> : '—') :
                <button type="button" className={'ledger-residual'+dueClass} onClick={select} aria-pressed={row===selected}>
                  {money(balance)}
                  {today && total!=null && <small>{label('scheduled')} · {money(total)}</small>}
                </button>}
              </td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>}
    <div className="ledger-legend">
      {!byUnit && legend.map(kind=><span className={kind} key={kind}>
        <b aria-hidden="true">{symbols[kind]}</b> {label(kind==='outside'?'inactiveMonth':kind)}
      </span>)}
      {hasOpening && <span>{label('openingLegend')}</span>}
      {hasPrices && <span>{label('symbols')}</span>}
    </div>
    {!byUnit && summary}
  </>;
}
