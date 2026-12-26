import { ContractMatches, LeaseStatus, MatchGroups } from './RentalSearch.jsx';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { openingMark } from '../utils/rentalOpening.js';
import { Arrears } from './RentalOverview.jsx';
import { filterPositions, forecastLines, groupBalances, registerMatches } from '../utils/rentalBalances.js';
import { MONTHS, monthKey, registerRows } from '../utils/rentalRegister.js';
import { receiptIndex, totalCents } from '../utils/rentalReceipts.js';
import { keyOf, uniqueNames, unitGroups } from '../utils/rentalLocations.js';
import { partyName, unitLocation } from './RentalForms.jsx';

function ArrearsButton({lines,contract,collect,label,period,euro,openContract,ended}) {
  const oldest=lines[0].month;
  return <button type="button" className={'rent-prior-years'+(ended?' rent-ended-debt':'')}
    onClick={()=>collect ? collect({contract,month:oldest}) : openContract(contract,oldest)}>
    <strong>{label(ended?'endedArrears':'priorYears')} · {euro.format(totalCents(lines)/100)}</strong>
    {ended && <span>{contract.tenant} · {label('endedIn')} {period(contract.end_date)}</span>}
    <span>{lines.length} {label('periods').toLowerCase()} · {label('sinceMonth')} {period(oldest)} ›</span>
  </button>;
}

// Keep each former tenant's debt on its own contract. When that contract
// has no row this year, attach the notice once to the first visible unit row.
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

const yearNow = () => new Date().getFullYear();

function YearPicker({ year, update, label }) {
  return <div className="rent-year">
    <button className="ghost" type="button" disabled={year <= 1900} aria-label={label('prevYear')}
      onClick={() => update(year - 1)}>‹</button>
    <select aria-label={label('year')} value={year} onChange={e => update(Number(e.target.value))}>
      {Array.from({ length: Math.max(year + 2, yearNow() + 5) - 1899 }, (_, i) => 1900 + i)
        .map(y => <option key={y}>{y}</option>)}
    </select>
    <button className="ghost" type="button" disabled={year >= 9997} aria-label={label('nextYear')}
      onClick={() => update(year + 1)}>›</button>
  </div>;
}

export default function RentalRegister({ vacancy, registry, label, open, openContract, openReceipt, openSource, writable, tab, year, setYear, search,
  park, setPark, building, setBuilding, semester, setSemester,
  setSearch, positions, collect, profile, owner, setOwner, other, setOther }) {
  const { i18n } = useTranslation();
  const locale = i18n?.language === 'en' ? 'en-GB' : 'it-IT';
  const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const month = new Intl.DateTimeFormat(locale, { month: 'short' });
  const [scope,setScope] = useState('year');
  const [reference,setReference] = useState(Number(registry.today?.slice(5,7) || 1));
  const parks = uniqueNames(registry.units.map(u => u.complex));
  const buildings = uniqueNames(registry.units.filter(u => !park || keyOf(u.complex) === park).map(u => u.building));
  const owners = registry.parties.filter(p => p.role !== 'tenant').sort((a,b) => partyName(a).localeCompare(partyName(b), locale));
  const register = tab === 'register';
  const report = tab === 'statements';
  const filters = { park, building, owner, search, other, free:vacancy.active ? vacancy.units : null };
  const results = register && registerMatches(registry, positions, year, filters, partyName);
  const filtered = register ? results.filtered : filterPositions(positions,registry.parties,filters,partyName);
  // Use the entire contract even when the visible grid is filtered by year or owner.
  const priorByContract = new Map(positions.filter(p=>!p.ended || p.contract.end_date.slice(0,4)>String(year)).map(p=>[p.contract.id,
    p.lines.filter(l=>!l.current && l.month.slice(0,4)<String(year))]));
  const review = new Set(positions.filter(p=>p.review).map(p=>p.contract.id));
  const crossYear = tab==='contracts' && scope!=='year';
  const candidates = register ? results.rows : crossYear ? filtered.filter(p=>scope==='all' || (p.ended && p.lines.some(l=>!l.current)))
    : registerRows(registry, year, filters, partyName).filter(row => row.contract);
  const groups = register ? results.groups : keyOf(search) && unitGroups(candidates.map(r=>r.unit), search, other);
  const rows = !register && groups ? candidates.filter(r=>groups.includes(r.unit)) : candidates;
  const outsideYear = register && !rows.length && filtered.length>0;
  const endedByRow = register && endedDebts(rows,filtered,year);
  const arrears = outsideYear ? filtered.flatMap(p=>p.lines.filter(l=>!l.current)) : [];
  const oldest = arrears.reduce((first,l)=>!first || l.month<first ? l.month : first, '');
  const shares = report && owner ? rows.map(row=>forecastLines(row,year,owner)) : [];
  const visibleMonth = m=>!semester || (semester==='first' ? m<=6 : m>6);
  const selectedMonth = monthKey(year,reference);
  const paid = receiptIndex(registry.receipts);
  const valid = rows.filter(r => r.total != null);
  const total = valid.reduce((sum, r) => sum + r.total, 0);
  const hasUnits = registry.units.some(u => u.is_active !== false);
  const period = date => date ? date.slice(5, 7) + '/' + date.slice(0, 4) : '—';
  function monthCell(contract, cents, index) {
    const key = monthKey(year, index+1);
    const receipt = paid.get(contract?.id+'/'+key);
    const mark = !receipt && cents>0 && openingMark(contract,key);
    if (mark) {
      const covered = mark==='openingPaid' || mark==='openingAdvance';
      return <td key={key} className="rent-planned">
        <button type="button" className={'lease-month '+(covered?'paid':'opening-check')}
          title={label(mark)} aria-label={[contract.tenant,period(key),euro.format(cents/100),label(mark)].join(' · ')}
          onClick={()=>openSource({contract,month:key,mark,cents})}>
          {decimal.format(cents/100)} {covered ? mark==='openingPaid'?'P':'A' : '?'}
        </button>
      </td>;
    }
    const special = contract?.prices?.find(p => p.month === key && p.kind === 'exception');
    const change = contract?.prices?.find(p => p.month === key && p.kind === 'rate');
    const direct = collect && cents>0 && contract?.first_due && !review.has(contract.id);
    const title = receipt ? label('paid')+' · '+receipt.code : direct ? label('collect') : special ? label('action_exception') : change ? label('action_rate') : label('contract');
    const value = cents === undefined ? '—' : cents === null ? '?' : decimal.format(cents / 100);
    return <td key={key} title={cents===undefined ? label(contract ? 'outside' : 'notLinked') : undefined} className={cents == null ? '' : 'rent-planned'}>
      {contract?.tenant_id && contract.first_due && cents != null ? <button type="button" className={'lease-month' +
        (receipt ? ' paid' : special ? ' special' : change ? ' increased' : '')}
        onClick={() => receipt ? openReceipt(receipt) : direct ? collect({contract, month:key}) : openContract(contract,key)}
        title={title} aria-label={[contract.tenant, period(key), euro.format(cents/100), title].join(' · ')}>
        {value}{receipt ? ' ✓' : special ? ' *' : change ? ' ↑' : ''}
      </button> : value}
    </td>;
  }
  return <div className="rent-panel rent-register">
    <div className="rent-tools">
      {tab==='contracts' && <select aria-label={label('contractScope')} value={scope} onChange={e=>{setOther(false); setScope(e.target.value);}}>
        <option value="year">{label('selectedYear')}</option>
        <option value="all">{label('allYears')}</option>
        <option value="ended">{label('endedDue')}</option>
      </select>}
      {!crossYear && <YearPicker {...{ year, label }} update={setYear} />}
      {register && <select aria-label={label('gridView')} value={semester} onChange={e=>setSemester(e.target.value)}>
        <option value="">{label('annual')}</option>
        <option value="first">{label('firstHalf')}</option>
        <option value="second">{label('secondHalf')}</option>
      </select>}
      {!register && !crossYear && <select aria-label={label('referenceMonth')} value={reference} onChange={e=>setReference(Number(e.target.value))}>
        {MONTHS.map(m=><option key={m} value={m}>{month.format(new Date(year,m-1,1))}</option>)}
      </select>}
      <input type="search" aria-label={label('search')} placeholder={label('searchRegister')} value={search}
        onChange={e => setSearch(e.target.value)} />
      <button className="ghost" type="button" onClick={() => window.print()}>{label('print')}</button>
    </div>
    <div className="rent-tools rent-filters">
      <select aria-label={label('allParks')} value={park} onChange={e => { setOther(false); setPark(e.target.value); setBuilding(''); }}>
        <option value="">{label('allParks')}</option>
        {parks.map(p => <option key={p} value={keyOf(p)}>{p}</option>)}
      </select>
      <select aria-label={label('allBuildings')} value={building} onChange={e => { setOther(false); setBuilding(e.target.value); }}>
        <option value="">{label('allBuildings')}</option>
        {buildings.map(b => <option key={b} value={keyOf(b)}>{b}</option>)}
      </select>
      <select aria-label={label('allOwners')} value={owner} onChange={e => { setOther(false); setOwner(e.target.value); }}>
        <option value="">{label('allOwners')}</option>
        {owners.map(p => <option key={p.id} value={p.id}>{partyName(p)} · #{p.id}</option>)}
      </select>
      {register && vacancy.toggle}
      {(park || building || owner || search || vacancy.active) && <button className="rent-text" type="button"
        onClick={() => { setPark(''); setBuilding(''); setOwner(''); setSearch(''); vacancy.reset(); }}>{label('clearFilters')}</button>}
    </div>
    <MatchGroups groups={groups} label={label} onChange={setOther}/>
    {register && registry.today && positions.length>0 && (groups
      ? <ContractMatches key={search} positions={filtered} today={registry.today} {...{year,collect,profile,label,openContract}}/>
      : <Arrears positions={filtered} today={registry.today} {...{year,collect,profile,label,openContract}}/>)}
    <div className="rent-register-note">
      <strong>{label(tab)} · {crossYear ? label(scope==='all'?'allYears':'endedDue') : year}
        {register && semester && ' · '+label(semester==='first'?'firstHalf':'secondHalf')}</strong>
      <span>{label(report ? 'forecastHint' : register ? collect ? 'registerHint' : 'registerReadHint' : 'contractsHint')}</span>
      {register && paid.size>0 && <span className="rent-ok">✓ {label('paidHint')}</span>}
      {register && rows.some(r=>r.contract?.opening && r.contract.opening.status!=='cancelled') &&
        <span>{label('openingLegend')}</span>}
      {register && rows.some(r => r.contract?.prices?.length) && <span>{label('symbols')}</span>}
      {owner && <span className="rent-owner-filter">{owners.filter(p=>p.id===Number(owner)).map(partyName)} · {label('grossHint')}</span>}
      {crossYear && registry.today && <span>{label('arrearsHint')} · {period(registry.today)}</span>}
      {!crossYear && rows.some(r => r.contract && r.total == null) && <span className="rent-check">{label('checkAmounts')}</span>}
    </div>
    {outsideYear ? <div className="rent-empty" role="status">
      {label('noYearMatches')} {year}.
      {oldest && <div>
        {label('overdueMonths')} · {arrears.length}{' '}
        <button type="button" className="rent-text" onClick={()=>setYear(Number(oldest.slice(0,4)))}>
          {label('goToYear')} {oldest.slice(0,4)} ›
        </button>
      </div>}
    </div> : !rows.length ? <div className="rent-empty" role="status">{label(vacancy.active || search || park || building || owner || crossYear ? 'noResults' :
      register ? 'noUnits' : !report && !hasUnits ? 'addUnitFirst' : 'noContracts')}</div> : <div className="rent-sheet" tabIndex={0} role="region" aria-label={label(tab)}>
      <table className={register ? 'annual-rents' : undefined}>
        <thead><tr>
          <th scope="col">{label('unit')}</th>
          {register ? MONTHS.filter(visibleMonth).map(m => <th scope="col" key={m}>{month.format(new Date(year, m - 1, 1))}</th>) :
            <><th scope="col">{label('tenant')}</th><th scope="col">{label('period')}</th>
              <th scope="col">{label(crossYear?'priceSchedule':'monthlyRent')} {!crossYear && period(selectedMonth)}</th></>}
          <th scope="col">{label(crossYear?'allArrears':report?'fullRent':'planned')}</th>
          {report && owner && <th scope="col">{label('forecastShare')}</th>}
        </tr></thead>
        <tbody>
          {rows.map(({ unit, contract, months, total: amount, conflict, lines },index) => <tr key={unit.property_id + '-' + (contract?.id || 0)}>
            <th scope="row">
              <button type="button" onClick={() => contract?.tenant_id && contract.first_due ? openContract(contract) : open(unit)}>
                <strong>{unit.name}</strong>
                {groups && contract && <LeaseStatus contract={contract} today={registry.today} label={label}/>}
                {register && vacancy.badge(unit)}
                <small>{unitLocation(unit) || unit.external_id}</small>
                {register && !contract?.tenant_id && <span>{contract ? contract.tenant || label('unknownTenant') : label('notLinked')}</span>}
                {search && !!contract?.plates?.length && <small>{contract.plates.join(', ')}</small>}
                {contract?.tenant_id && contract.first_due && <small className="lease-link">{label('openContract')}</small>}
                {contract?.first_due && contract.start_date && contract.first_due.slice(0,7) > contract.start_date.slice(0,7) &&
                  <small>{label('from_rate')} {period(contract.first_due)}</small>}
                {conflict && <small className="rent-check">{label('overlap')}</small>}
              </button>
              {register && contract?.tenant_id && <button className="lease-person" onClick={()=>profile(contract.tenant_id)}>{contract.tenant}</button>}
              {register && !!priorByContract.get(contract?.id)?.length &&
                <ArrearsButton lines={priorByContract.get(contract.id)} {...{contract,collect,label,period,euro,openContract}} />}
              {register && endedByRow.get(rows[index])?.map(debt=>
                <ArrearsButton key={debt.contract.id} ended contract={debt.contract} lines={debt.lines}
                  {...{collect,label,period,euro,openContract}} />)}
              {register && writable && !contract && unit.is_active !== false && <button className="lease-add"
                type="button" onClick={() => openContract({ property_id:unit.property_id })}>＋ {label('newContract')}</button>}
            </th>
            {register ? months.map((v, i) => visibleMonth(i+1) && monthCell(contract,v,i)) : <>
              <td>{contract.tenant_id ? <button className="lease-person" onClick={()=>profile(contract.tenant_id)}>{contract.tenant}</button> :
                contract.tenant || label('unknownTenant')}</td>
              <td>{period(contract.start_date)} – {contract.end_date ? period(contract.end_date) : label('openEnded')}</td>
              <td className="rent-timeline">
                {!crossYear && <b>{months[reference-1]==null ? '—' : euro.format(months[reference-1]/100)}</b>}
                {crossYear && <small>{period(contract.first_due || contract.start_date)} · {contract.monthly_rent==null ? '—' : euro.format(Number(contract.monthly_rent))}</small>}
                {contract.prices?.map(p=><small key={p.kind+p.month}>
                  {label('from_'+p.kind)} {period(p.month)} · {euro.format(Number(p.amount))}
                </small>)}
              </td>
            </>}
            <td><strong>{crossYear ? review.has(contract.id) ? label('toCheck') :
              euro.format(lines.reduce((sum,l)=>sum+(l.current ? 0 : l.cents),0)/100) : amount == null ? '—' : euro.format(amount / 100)}</strong></td>
            {report && owner && <td>{shares[index]==null ? label('toCheck') :
              <details className="rent-forecast-lines">
                <summary><strong>{euro.format(totalCents(shares[index])/100)}</strong></summary>
                {shares[index].map(l=><small key={l.month}>
                  {period(l.month)} · {euro.format(l.gross/100)} × {Number(l.share)}% · <b>{euro.format(l.cents/100)}</b>
                </small>)}
              </details>}</td>}
          </tr>)}
        </tbody>
        {report && valid.length > 0 && <tfoot><tr><th colSpan={4}>{label('totalForecast')} · {year}</th><td>{euro.format(total / 100)}</td>
          {owner && <td>{shares.some((v,i)=>v==null && rows[i].total!=null) ? label('toCheck') :
            euro.format(shares.reduce((s,lines)=>s+totalCents(lines || []),0)/100)}</td>}</tr></tfoot>}
      </table>
    </div>}
  </div>;
}
