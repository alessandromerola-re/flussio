import { ContractMatches, LeaseStatus, MatchGroups } from './RentalSearch.jsx';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import RentalLedger from './RentalLedger.jsx';
import { Arrears } from './RentalOverview.jsx';
import { filterPositions, forecastLines, registerMatches } from '../utils/rentalBalances.js';
import { MONTHS, monthKey, registerRows } from '../utils/rentalRegister.js';
import { totalCents } from '../utils/rentalReceipts.js';
import { keyOf, uniqueNames, unitGroups } from '../utils/rentalLocations.js';
import { partyName, unitLocation } from './RentalForms.jsx';

const yearNow = () => new Date().getFullYear();

function YearPicker({ year, update, label }) {
  return <div className="rent-year">
    <button className="ghost" type="button" disabled={year <= 1900} aria-label={label('prevYear')}
      onClick={() => update(year - 1)}><AppIcon name="arrow-left" size={18} /></button>
    <select aria-label={label('year')} value={year} onChange={e => update(Number(e.target.value))}>
      {Array.from({ length: Math.max(year + 2, yearNow() + 5) - 1899 }, (_, i) => 1900 + i)
        .map(y => <option key={y}>{y}</option>)}
    </select>
    <button className="ghost" type="button" disabled={year >= 9997} aria-label={label('nextYear')}
      onClick={() => update(year + 1)}><AppIcon name="arrow-right" size={18} /></button>
  </div>;
}

export default function RentalRegister({ vacancy, registry, label, open, openContract, openReceipt, openSource, writable, tab, year, setYear, search,
  park, setPark, building, setBuilding, semester, setSemester,
  byUnit, setByUnit, selectedRow, setSelectedRow, balanceFilter, setBalanceFilter,
  setSearch, positions, collect, profile, owner, setOwner, other, setOther }) {
  const { i18n } = useTranslation();
  const locale = i18n?.language === 'en' ? 'en-GB' : 'it-IT';
  const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
  const month = new Intl.DateTimeFormat(locale, { month: 'short' });
  const [scope,setScope] = useState('year');
  const [filtersOpen,setFiltersOpen] = useState(false);
  const filtersId = useId();
  const [reference,setReference] = useState(Number(registry.today?.slice(5,7) || 1));
  const parks = uniqueNames(registry.units.map(u => u.complex));
  const buildings = uniqueNames(registry.units.filter(u => !park || keyOf(u.complex) === park).map(u => u.building));
  const owners = registry.parties.filter(p => p.role !== 'tenant').sort((a,b) => partyName(a).localeCompare(partyName(b), locale));
  const register = tab === 'register';
  const report = tab === 'statements';
  const filters = { park, building, owner, search, other, balanceFilter, free:vacancy.active ? vacancy.units : null };
  const results = register && registerMatches(registry, positions, year, filters, partyName);
  const filtered = register ? results.filtered : filterPositions(positions,registry.parties,filters,partyName);
  const review = new Set(positions.filter(p=>p.review).map(p=>p.contract.id));
  const crossYear = tab==='contracts' && scope!=='year';
  const candidates = register ? results.rows : crossYear ? filtered.filter(p=>scope==='all' || (p.ended && p.lines.some(l=>!l.current)))
    : registerRows(registry, year, filters, partyName).filter(row => row.contract);
  const groups = register ? results.groups : keyOf(search) && unitGroups(candidates.map(r=>r.unit), search, other);
  const rows = !register && groups ? candidates.filter(r=>groups.includes(r.unit)) : candidates;
  const outsideYear = register && !rows.length && filtered.length>0;
  const arrears = outsideYear ? filtered.flatMap(p=>p.lines.filter(l=>!l.current)) : [];
  const oldest = arrears.reduce((first,l)=>!first || l.month<first ? l.month : first, '');
  const shares = report && owner ? rows.map(row=>forecastLines(row,year,owner)) : [];
  const selectedMonth = monthKey(year,reference);
  const valid = rows.filter(r => r.total != null);
  const total = valid.reduce((sum, r) => sum + r.total, 0);
  const hasUnits = registry.units.some(u => u.is_active !== false);
  const period = date => date ? date.slice(5, 7) + '/' + date.slice(0, 4) : '—';
  const rentHeading = crossYear ? label('priceSchedule') : label('monthlyRent') + ' ' + period(selectedMonth);
  const totalHeading = label(crossYear ? 'allArrears' : report ? 'fullRent' : 'planned');
  const card = registry.units.every(u=>u.kind==='garage') ? 'boxCard' : 'unitCard';
  const criteria = [
    {key:'complex', all:'allParks', value:park, update:setPark, options:parks.map(p=>[keyOf(p),p])},
    {key:'building', all:'allBuildings', value:building, update:setBuilding, options:buildings.map(b=>[keyOf(b),b])},
    {key:'owner', all:'allOwners', value:owner, update:setOwner, options:owners.map(p=>[String(p.id),partyName(p)+' · #'+p.id])},
  ];
  if (register) criteria.push({key:'balanceFilter', all:'allStates', value:balanceFilter, update:setBalanceFilter,
    options:['unitsArrears','unitsCurrent','unitsReview'].map(k=>[k,label(k)])});
  const active = criteria.filter(c=>c.value);
  const expanded = !register || filtersOpen;
  const searchBox = <div className="rent-search-box">
    <AppIcon name="magnifying-glass" size={20} />
    <input type="search" aria-label={label('search')} title={label('searchRegister')}
    placeholder={label(register ? 'searchRegisterShort' : 'searchRegister')} value={search} onChange={e=>setSearch(e.target.value)} />
  </div>;
  const print = <button className="ghost rent-print" type="button" aria-label={label('print')} title={label('print')}
    onClick={() => window.print()}><AppIcon name="printer" size={18} /> <span>{label('print')}</span></button>;
  return <div className="rent-panel rent-register">
    <div className="rent-tools">
      {tab==='contracts' && <select aria-label={label('contractScope')} value={scope} onChange={e=>{setOther(false); setScope(e.target.value);}}>
        <option value="year">{label('selectedYear')}</option>
        <option value="all">{label('allYears')}</option>
        <option value="ended">{label('endedDue')}</option>
      </select>}
      {!crossYear && <YearPicker {...{ year, label }} update={setYear} />}
      {register && <div className="rent-mode" role="group" aria-label={label('registerMode')}>
        <button type="button" aria-pressed={!byUnit} onClick={()=>setByUnit(false)}><AppIcon name="calendar" size={18} /> {label('annualGrid')}</button>
        <button type="button" aria-pressed={byUnit} onClick={()=>setByUnit(true)}><AppIcon name="stack" size={18} /> {label(card)}</button>
      </div>}
      {register && !byUnit && <select aria-label={label('gridView')} value={semester} onChange={e=>setSemester(e.target.value)}>
        <option value="">{label('annual')}</option>
        <option value="first">{label('firstHalf')}</option>
        <option value="second">{label('secondHalf')}</option>
      </select>}
      {!register && !crossYear && <select aria-label={label('referenceMonth')} value={reference} onChange={e=>setReference(Number(e.target.value))}>
        {MONTHS.map(m=><option key={m} value={m}>{month.format(new Date(year,m-1,1))}</option>)}
      </select>}
      {register ? <div className="rent-register-search">
        {searchBox}
        {vacancy.toggle}
        <button type="button" className="ghost rent-filter-toggle" aria-expanded={filtersOpen}
          aria-controls={filtersId} onClick={()=>setFiltersOpen(value=>!value)}>
          <AppIcon name="funnel" size={18} /> {label('filters')}{active.length ? ' ('+active.length+')' : ''}<AppIcon name="chevron" size={18}/>
        </button>
        {print}
      </div> : <>{searchBox}{print}</>}
    </div>
    <div className="rent-tools rent-filters" id={filtersId} hidden={!expanded && !active.length && !search && !vacancy.active}>
      {expanded ? criteria.map(({key,all,value,update,options})=>
        <select key={key} aria-label={label(key==='balanceFilter' ? key : all)} value={value}
          onChange={e=>{setOther(false); update(e.target.value); if (key==='complex') setBuilding('');}}>
          <option value="">{label(all)}</option>
          {options.map(([id,text])=><option key={id} value={id}>{text}</option>)}
        </select>
      ) : active.map(({key,value,options,update})=>{
        const text = options.find(([id])=>id===String(value))?.[1] ?? value;
        return <button type="button" key={key} className="rent-filter-chip"
          aria-label={label('removeFilter')+' · '+label(key)+' · '+text}
          onClick={()=>{setOther(false); update('');}}>
          {text}<AppIcon name="close" size={16}/>
        </button>;
      })}
      {(active.length>0 || search || vacancy.active) && <button className="rent-text" type="button"
        onClick={() => { setPark(''); setBuilding(''); setOwner(''); setSearch(''); setBalanceFilter(''); vacancy.reset(); }}>{label('clearFilters')}</button>}
    </div>
    <MatchGroups groups={groups} label={label} onChange={setOther}/>
    {register && registry.today && positions.length>0 && (groups
      ? <ContractMatches key={search} positions={filtered} today={registry.today} {...{year,collect,profile,label,openContract}}/>
      : <Arrears compact={byUnit} positions={filtered} today={registry.today} {...{year,collect,profile,label,openContract}}/>)}
    <div className="rent-register-note">
      <strong>{label(tab)} · {crossYear ? label(scope==='all'?'allYears':'endedDue') : year}
        {register && !byUnit && semester && ' · '+label(semester==='first'?'firstHalf':'secondHalf')}</strong>
      <span>{label(report ? 'forecastHint' : register ? collect ? 'registerHint' : 'registerReadHint' : 'contractsHint')}</span>
      {owner && <span className="rent-owner-filter">{owners.filter(p=>p.id===Number(owner)).map(partyName)} · {label('grossHint')}</span>}
      {crossYear && registry.today && <span>{label('arrearsHint')} · {period(registry.today)}</span>}
      {!crossYear && rows.some(r => r.contract && r.total == null) && <span className="rent-check">{label('checkAmounts')}</span>}
    </div>
    {outsideYear ? <div className="rent-empty" role="status">
      {label('noYearMatches')} {year}.
      {oldest && <div>
        {label('overdueMonths')} · {arrears.length}{' '}
        <button type="button" className="rent-text" onClick={()=>setYear(Number(oldest.slice(0,4)))}>
          {label('goToYear')} {oldest.slice(0,4)} <AppIcon name="caret-right" size={18} />
        </button>
      </div>}
    </div> : !rows.length ? <div className="rent-empty" role="status">{label(vacancy.active || search || park || building || owner || balanceFilter || crossYear ? 'noResults' :
      register ? 'noUnits' : !report && !hasUnits ? 'addUnitFirst' : 'noContracts')}</div> : register ?
      <RentalLedger paid={results.paid} {...{rows,registry,positions,filtered,year,semester,byUnit,selectedRow,setSelectedRow,
        label,locale,euro,search,groups,vacancy,owner,collect,open,openReceipt,openSource,openContract,profile,writable}}/> :
      <div className="rent-sheet rent-contracts" tabIndex={0} role="region" aria-label={label(tab)}>
      {/* Keep the table semantics when narrow screens display each row as a card. */}
      <table role="table">
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">{label('unit')}</th>
          <th scope="col" role="columnheader">{label('tenant')}</th><th scope="col" role="columnheader">{label('period')}</th>
          <th scope="col" role="columnheader">{rentHeading}</th>
          <th scope="col" role="columnheader">{totalHeading}</th>
          {report && owner && <th scope="col" role="columnheader">{label('forecastShare')}</th>}
        </tr></thead>
        <tbody role="rowgroup">
          {rows.map(({ unit, contract, months, total: amount, conflict, lines },index) => <tr role="row" key={unit.property_id + '-' + (contract?.id || 0)}>
            <th scope="row" role="rowheader">
              <button type="button" onClick={() => contract?.tenant_id && contract.first_due ? openContract(contract) : open(unit)}>
                <strong><RentalUnit kind={unit.kind} size={16}>{unit.name}</RentalUnit></strong>
                {(groups || tab==='contracts') && contract && <LeaseStatus contract={contract} today={registry.today} label={label}/>}
                <small>{unitLocation(unit) || unit.external_id}</small>
                {search && !!contract?.plates?.length && <small>{contract.plates.join(', ')}</small>}
                {contract?.tenant_id && contract.first_due && <small className="lease-link">{label('openContract')}</small>}
                {contract?.first_due && contract.start_date && contract.first_due.slice(0,7) > contract.start_date.slice(0,7) &&
                  <small>{label('from_rate')} {period(contract.first_due)}</small>}
                {conflict && <small className="rent-check">{label('overlap')}</small>}
              </button>
            </th>
            <td role="cell" data-label={label('tenant')}>{contract.tenant_id ? <button className="lease-person" onClick={()=>profile(contract.tenant_id)}>{contract.tenant}</button> :
              contract.tenant || label('unknownTenant')}</td>
            <td role="cell" data-label={label('period')}>{period(contract.start_date)} – {contract.end_date ? period(contract.end_date) : label('openEnded')}</td>
            <td role="cell" data-label={rentHeading} className="rent-timeline">
              {!crossYear && <b>{months[reference-1]==null ? '—' : euro.format(months[reference-1]/100)}</b>}
              {crossYear && <small>{period(contract.first_due || contract.start_date)} · {contract.monthly_rent==null ? '—' : euro.format(Number(contract.monthly_rent))}</small>}
              {contract.prices?.map(p=><small key={p.kind+p.month}>
                {label('from_'+p.kind)} {period(p.month)} · {euro.format(Number(p.amount))}
              </small>)}
            </td>
            <td role="cell" data-label={totalHeading}><strong>{crossYear ? review.has(contract.id) ? label('toCheck') :
              euro.format(lines.reduce((sum,l)=>sum+(l.current ? 0 : l.cents),0)/100) : amount == null ? '—' : euro.format(amount / 100)}</strong></td>
            {report && owner && <td role="cell" data-label={label('forecastShare')}>{shares[index]==null ? label('toCheck') :
              <details className="rent-forecast-lines">
                <summary><strong>{euro.format(totalCents(shares[index])/100)}</strong></summary>
                {shares[index].map(l=><small key={l.month}>
                  {period(l.month)} · {euro.format(l.gross/100)} × {Number(l.share)}% · <b>{euro.format(l.cents/100)}</b>
                </small>)}
              </details>}</td>}
          </tr>)}
        </tbody>
        {report && valid.length > 0 && <tfoot role="rowgroup"><tr role="row">
          <th scope="row" role="rowheader" colSpan={4}>{label('totalForecast')} · {year}</th>
          <td role="cell" data-label={totalHeading}>{euro.format(total / 100)}</td>
          {owner && <td role="cell" data-label={label('forecastShare')}>{shares.some((v,i)=>v==null && rows[i].total!=null) ? label('toCheck') :
            euro.format(shares.reduce((s,lines)=>s+totalCents(lines || []),0)/100)}</td>}</tr></tfoot>}
      </table>
    </div>}
  </div>;
}
