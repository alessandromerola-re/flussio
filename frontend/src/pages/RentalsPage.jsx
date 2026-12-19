import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import AppIcon from '../components/AppIcon.jsx';
import { PartyEditor, UnitEditor, partyName, unitLocation } from './RentalForms.jsx';
import '../styles/rentals.css';

const matches = (search, fields) => {
  const values = fields.filter(Boolean).join(' ').toLowerCase();
  return search.toLowerCase().trim().split(/\s+/).every(word => values.includes(word));
};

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
  const [tab, setTab] = useState('units');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [editor, setEditor] = useState(null);
  const [message, setMessage] = useState('');
  const isUnits = tab === 'units';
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
    switchTab(tab);
    setMessage(isUnits ? 'unitSaved' : 'partySaved');
  }
  const Editor = isUnits ? UnitEditor : PartyEditor;
  return <div className="rent-page">
    <header className="rent-head">
      <div>
        <div className="rent-eyebrow">{label('realEstate')}</div>
        <h1>{label('title')}</h1>
      </div>
      {registry && writable && <button className="rent-primary" type="button" onClick={() => show({})}>
        <span aria-hidden="true">＋</span> {label(isUnits ? 'newUnit' : 'newParty')}
      </button>}
    </header>
    {loadError ? <div role="alert">{label('loadError')} <button type="button" onClick={() => setAttempt(n => n + 1)}>{label('retry')}</button></div>
      : !registry ? <p role="status">{label('loading')}</p> : <>
        <div className="rent-tabs">
          {['units', 'parties'].map(key => <button key={key} type="button" aria-pressed={tab === key}
            onClick={() => switchTab(key)}>{label(key)} <span>{registry[key].length}</span></button>)}
        </div>
        {!writable && <p className="rent-note">{label('readOnly')}</p>}
        {message && <p role="status" className="rent-saved">{label(message)}</p>}
        <div className="rent-panel">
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
        </div>
        {editor && <Editor {...{ registry, writable, label, setRegistry }} item={editor} close={() => setEditor(null)} saved={saved} />}
      </>}
  </div>;
}
