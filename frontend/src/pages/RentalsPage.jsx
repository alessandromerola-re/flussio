import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import AppIcon from '../components/AppIcon.jsx';
import { PartyEditor, UnitEditor, partyName, unitLocation } from './RentalForms.jsx';
import { matches } from '../utils/rentalLocations.js';
import RentalRegister from './RentalRegister.jsx';
import RentalContractEditor from './RentalContractEditor.jsx';
import '../styles/rentals.css';

const sections = ['register', 'units', 'parties', 'contracts', 'receipts', 'cash', 'statements'];
const futureSections = new Set(['receipts', 'cash']);

function RentalList({ registry, isUnits, search, filter, open, label }) {
  const { parties, units } = registry;
  const byId = new Map(parties.map(p => [p.id, p]));
  const names = unit => unit.shares.map(s => partyName(byId.get(s.party_id)));
  const items = isUnits ? units.filter(u =>
    (!filter || !u.shares.length) && matches(search, [u.name, u.address, u.external_id, u.complex,
      u.building, u.unit_number, u.municipality, u.sheet, u.parcel, u.subunit, u.cadastral_code,
      u.category, label(u.kind), ...names(u)])) :
    parties.filter(p => (!filter || p.role === filter || p.role === 'both') &&
      matches(search, [partyName(p), p.tax_id, p.vat_number, p.phone, p.email, p.address]))
      .sort((a, b) => partyName(a).localeCompare(partyName(b), 'it'));
  if (!items.length) {
    const empty = isUnits ? 'noUnits' : 'noParties';
    return <div className="rent-empty" role="status">
      <AppIcon name={isUnits ? 'rentals' : 'users'} size={32} />
      <strong>{label(search || filter ? 'noResults' : empty)}</strong>
    </div>;
  }
  return <div className="rent-list">
    <div className="rent-row rent-columns" aria-hidden="true">
      <span>{label(isUnits ? 'unit' : 'identity')}</span>
      <span>{label(isUnits ? 'location' : 'contacts')}</span>
      <span>{label(isUnits ? 'owners' : 'role')}</span>
    </div>
    {items.map(item => <button type="button" className="rent-row" key={isUnits ? item.property_id : item.id}
      onClick={() => open(item)}>
      {isUnits ? <>
        <span><strong>{item.name}</strong><small>{[item.external_id, label(item.kind), !item.is_active && label('inactive')].filter(Boolean).join(' · ')}</small></span>
        <span>{unitLocation(item) || '—'}<small>{item.address}</small></span>
        <span>{item.shares.length ? item.shares.map(s =>
          <span key={s.party_id} className="rent-owner">{partyName(byId.get(s.party_id))} <b>{Number(s.share).toLocaleString('it-IT', { maximumFractionDigits: 4 })}%</b></span>
        ) : <span className="rent-badge">{label('toComplete')}</span>}</span>
      </> : <>
        <span><strong>{partyName(item)}</strong><small>{label(item.kind)}</small></span>
        <span>{item.phone || '—'}<small>{item.email}</small></span>
        <span>{label(item.role)}</span>
      </>}
      <AppIcon name="chevron" size={17} />
    </button>)}
  </div>;
}

export default function RentalsPage() {
  const { t } = useTranslation();
  const label = key => t('rentals.' + key);
  const writable = useCompanyCapabilities().can('properties', 'write');
  const [registry, setRegistry] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState('register');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [editor, setEditor] = useState(null);
  const [contractEditor, setContractEditor] = useState(null);
  const [message, setMessage] = useState('');
  const isUnits = tab !== 'parties';
  const showList = tab === 'parties' || tab === 'units';
  useEffect(() => {
    let current = true;
    setLoadError(false);
    api.getRentals().then(data => { if (current) setRegistry(data); })
      .catch(() => { if (current) setLoadError(true); });
    return () => { current = false; };
  }, [attempt]);

  function switchTab(next) {
    setTab(next);
    setFilter('');
    setSearch('');
    setMessage('');
  }
  function show(item) {
    setMessage('');
    setEditor(item);
  }
  function saved(data) {
    setRegistry(data);
    setEditor(null);
    if (showList) switchTab(tab);
    setMessage(isUnits ? 'unitSaved' : 'partySaved');
  }
  function openContract(item, month) {
    setMessage('');
    setContractEditor({ item, month });
  }
  function contractSaved(data, month) {
    setRegistry(data);
    setContractEditor(null);
    if (month) setYear(Number(month.slice(0,4)));
    switchTab('register');
    setMessage('contractSaved');
  }
  const Editor = isUnits ? UnitEditor : PartyEditor;
  return <div className="rent-page">
    <header className="rent-head">
      <div>
        <div className="rent-eyebrow">{label('realEstate')}
          {registry?.company_name && <span className="rent-company"> · {registry.company_name}</span>}
        </div>
        <h1>{label('title')}</h1>
      </div>
      {registry && writable && tab === 'contracts' && (registry.units.some(u => u.is_active !== false) ?
        <button className="rent-primary" type="button" onClick={() => openContract({})}>
          <span aria-hidden="true">＋</span> {label('newContract')}
        </button> :
        <button className="rent-primary" type="button" onClick={() => show({})}>{label('newUnit')}</button>)}
      {registry && writable && (showList || tab === 'register') && <button className="rent-primary" type="button" onClick={() => show({})}>
        <span aria-hidden="true">＋</span> {label(isUnits ? 'newUnit' : 'newParty')}
      </button>}
    </header>
    {loadError ? <div role="alert">{label('loadError')} <button type="button" onClick={() => setAttempt(n => n + 1)}>{label('retry')}</button></div>
      : !registry ? <p role="status">{label('loading')}</p> : <>
        <div className="rent-tabs rent-sections" role="group" aria-label={label('title')}>
          {sections.map(key => <button key={key} type="button" aria-pressed={tab === key}
            disabled={futureSections.has(key)} onClick={() => switchTab(key)}>
            {label(key)}
            {['units','parties'].includes(key) && <span>{registry[key].length}</span>}
            {futureSections.has(key) && <small>{label('coming')}</small>}
          </button>)}
        </div>
        {!writable && <p className="rent-note">{label('readOnly')}</p>}
        {message && <p role="status" className="rent-saved">{label(message)}</p>}
        {showList ? <div className="rent-panel">
          <div className="rent-tools">
            <input type="search" value={search} aria-label={label('search')} placeholder={label(isUnits ? 'searchUnits' : 'searchParties')}
              onChange={event => setSearch(event.target.value)} />
            <select aria-label={label('filter')} value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">{label(isUnits ? 'allUnits' : 'allParties')}</option>
              {isUnits ? <option value="incomplete">{label('toComplete')}</option> :
                <><option value="owner">{label('owners')}</option><option value="tenant">{label('tenants')}</option></>}
            </select>
          </div>
          <RentalList {...{ registry, isUnits, search, filter, label }} open={show} />
        </div> : <RentalRegister {...{ registry, label, tab, year, setYear, search, setSearch, openContract, writable }} open={show} />}
        {contractEditor && <RentalContractEditor item={contractEditor.item} selectedMonth={contractEditor.month}
          {...{ registry, writable, label, setRegistry }} close={() => setContractEditor(null)} saved={contractSaved} />}
        {editor && <Editor {...{ registry, writable, label, setRegistry }} item={editor} close={() => setEditor(null)} saved={saved} />}
      </>}
  </div>;
}
