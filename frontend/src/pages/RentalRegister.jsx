import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MONTHS, monthKey, registerRows } from '../utils/rentalRegister.js';
import { receiptIndex } from '../utils/rentalReceipts.js';
import { keyOf, uniqueNames } from '../utils/rentalLocations.js';
import { partyName, unitLocation } from './RentalForms.jsx';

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

export default function RentalRegister({ registry, label, open, openContract, openReceipt, writable, tab, year, setYear, search, setSearch }) {
  const { i18n } = useTranslation();
  const locale = i18n?.language === 'en' ? 'en-GB' : 'it-IT';
  const euro = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const month = new Intl.DateTimeFormat(locale, { month: 'short' });
  const [park, setPark] = useState('');
  const [building, setBuilding] = useState('');
  const [owner, setOwner] = useState('');
  const parks = uniqueNames(registry.units.map(u => u.complex));
  const buildings = uniqueNames(registry.units.filter(u => !park || keyOf(u.complex) === park).map(u => u.building));
  const owners = registry.parties.filter(p => p.role !== 'tenant').sort((a,b) => partyName(a).localeCompare(partyName(b), locale));
  const register = tab === 'register';
  const report = tab === 'statements';
  const rows = registerRows(registry, year, { park, building, owner, search }, partyName)
    .filter(row => register || row.contract);
  const paid = receiptIndex(registry.receipts);
  const valid = rows.filter(r => r.total != null);
  const total = valid.reduce((sum, r) => sum + r.total, 0);
  const hasUnits = registry.units.some(u => u.is_active !== false);
  const period = date => date ? date.slice(5, 7) + '/' + date.slice(0, 4) : '—';
  function monthCell(contract, cents, index) {
    const key = monthKey(year, index+1);
    const receipt = paid.get(contract?.id+'/'+key);
    const special = contract?.prices?.find(p => p.month === key && p.kind === 'exception');
    const change = contract?.prices?.find(p => p.month === key && p.kind === 'rate');
    const title = receipt ? label('paid')+' · '+receipt.code : special ? label('action_exception') : change ? label('action_rate') : label('contract');
    const value = cents === undefined ? '—' : cents === null ? '?' : decimal.format(cents / 100);
    return <td key={key} className={cents == null ? '' : 'rent-planned'}>
      {contract?.tenant_id && cents != null ? <button type="button" className={'lease-month' +
        (receipt ? ' paid' : special ? ' special' : change ? ' increased' : '')}
        onClick={() => receipt ? openReceipt(receipt) : openContract(contract,key)}
        title={title} aria-label={[contract.tenant, period(key), euro.format(cents/100), title].join(' · ')}>
        {value}{receipt ? ' ✓' : special ? ' *' : change ? ' ↑' : ''}
      </button> : value}
    </td>;
  }
  return <div className="rent-panel rent-register">
    <div className="rent-tools">
      <YearPicker {...{ year, label }} update={setYear} />
      <input type="search" aria-label={label('search')} placeholder={label('searchRegister')} value={search}
        onChange={e => setSearch(e.target.value)} />
      <button className="ghost" type="button" onClick={() => window.print()}>{label('print')}</button>
    </div>
    <div className="rent-tools rent-filters">
      <select aria-label={label('allParks')} value={park} onChange={e => { setPark(e.target.value); setBuilding(''); }}>
        <option value="">{label('allParks')}</option>
        {parks.map(p => <option key={p} value={keyOf(p)}>{p}</option>)}
      </select>
      <select aria-label={label('allBuildings')} value={building} onChange={e => setBuilding(e.target.value)}>
        <option value="">{label('allBuildings')}</option>
        {buildings.map(b => <option key={b} value={keyOf(b)}>{b}</option>)}
      </select>
      <select aria-label={label('allOwners')} value={owner} onChange={e => setOwner(e.target.value)}>
        <option value="">{label('allOwners')}</option>
        {owners.map(p => <option key={p.id} value={p.id}>{partyName(p)}</option>)}
      </select>
      {(park || building || owner || search) && <button className="rent-text" type="button"
        onClick={() => { setPark(''); setBuilding(''); setOwner(''); setSearch(''); }}>{label('clearFilters')}</button>}
    </div>
    <div className="rent-register-note">
      <strong>{label(tab)} · {year}</strong>
      <span>{label(report ? 'forecastHint' : register ? 'registerHint' : 'contractsHint')}</span>
      {register && paid.size>0 && <span className="rent-ok">✓ {label('paidHint')}</span>}
      {register && rows.some(r => r.contract?.prices?.length) && <span>{label('symbols')}</span>}
      {owner && <span>{label('grossHint')}</span>}
      {rows.some(r => r.contract && r.total == null) && <span className="rent-check">{label('checkAmounts')}</span>}
    </div>
    {!rows.length ? <div className="rent-empty" role="status">{label(search || park || building || owner ? 'noResults' :
      register ? 'noUnits' : !report && !hasUnits ? 'addUnitFirst' : 'noContracts')}</div> : <div className="rent-sheet" tabIndex={0} role="region" aria-label={label(tab)}>
      <table className={register ? 'annual-rents' : undefined}>
        <thead><tr>
          <th scope="col">{label('unit')}</th>
          {register ? MONTHS.map(m => <th scope="col" key={m}>{month.format(new Date(year, m - 1, 1))}</th>) :
            <><th scope="col">{label('tenant')}</th><th scope="col">{label('period')}</th>
              <th scope="col">{label('monthlyRent')}</th></>}
          <th scope="col">{label('planned')}</th>
        </tr></thead>
        <tbody>
          {rows.map(({ unit, contract, months, total: amount, conflict }) => <tr key={unit.property_id + '-' + (contract?.id || 0)}>
            <th scope="row">
              <button type="button" onClick={() => contract?.tenant_id ? openContract(contract) : open(unit)}>
                <strong>{unit.name}</strong>
                <small>{unitLocation(unit) || unit.external_id}</small>
                {register && <span>{contract ? contract.tenant || label('unknownTenant') : label('notLinked')}</span>}
                {contract?.tenant_id && <small className="lease-link">{label('openContract')}</small>}
                {contract?.first_due && contract.first_due.slice(0,7) > contract.start_date.slice(0,7) &&
                  <small>{label('from_rate')} {period(contract.first_due)}</small>}
                {conflict && <small className="rent-check">{label('overlap')}</small>}
              </button>
              {register && writable && !contract && unit.is_active !== false && <button className="lease-add"
                type="button" onClick={() => openContract({ property_id:unit.property_id })}>＋ {label('newContract')}</button>}
            </th>
            {register ? months.map((v, i) => monthCell(contract,v,i)) : <>
              <td>{contract.tenant || label('unknownTenant')}</td>
              <td>{period(contract.start_date)} – {contract.end_date ? period(contract.end_date) : label('openEnded')}</td>
              <td>{Array.from(new Set(months.filter(v => v != null))).map(v => euro.format(v / 100)).join(' / ') || '—'}</td>
            </>}
            <td><strong>{amount == null ? '—' : euro.format(amount / 100)}</strong></td>
          </tr>)}
        </tbody>
        {report && valid.length > 0 && <tfoot><tr><th colSpan={4}>{label('totalForecast')}</th><td>{euro.format(total / 100)}</td></tr></tfoot>}
      </table>
    </div>}
  </div>;
}
