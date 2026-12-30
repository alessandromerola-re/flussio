import { matches, matchesUnit, unitGroups } from '../utils/rentalLocations.js';
import { LeaseStatus, MatchGroups } from './RentalSearch.jsx';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import AppIcon from '../components/AppIcon.jsx';
import { PartyEditor, UnitEditor, partyName, unitLocation } from './RentalForms.jsx';
import { useLocation, useNavigate } from 'react-router-dom';
import { rentalPaths, rentalSection } from '../utils/rentalPaths.js';
import { balances } from '../utils/rentalBalances.js';
import { cashHistory } from '../utils/rentalReview.js';
import { monthLabel } from '../utils/rentalReceipts.js';
import { ManagerOverview, PartyProfile } from './RentalOverview.jsx';
import RentalDashboard from './RentalDashboard.jsx';
import RentalOpening, { OpeningSource } from './RentalOpening.jsx';
import { vacantUnits } from '../utils/rentalRegister.js';
import RentalRegister from './RentalRegister.jsx';
import RentalContractEditor from './RentalContractEditor.jsx';
import RentalPayment from './RentalPayment.jsx';
import RentalReceipts, { ReceiptDialog } from './RentalReceipts.jsx';
import '../styles/rentals.css';
import { ArrearsReport, PeriodicReports } from './RentalReports.jsx';
import RentalSettlements from './RentalSettlements.jsx';
import { OperationDialog, OutflowForm } from './RentalOutflows.jsx';
import '../styles/rentalReceipts.css';
import '../styles/rentalTill.css';
import '../styles/rentalSettlements.css';
import '../styles/rentalOverview.css';
import '../styles/rentalLedger.css';
import '../styles/rentalDashboard.css';

const sections = Object.keys(rentalPaths);

function RentalList({ registry, isUnits, search, filter, open, label, vacancy, other, setOther }) {
  const { parties, units } = registry;
  const byId = new Map(parties.map(p => [p.id, p]));
  const names = unit => unit.shares.map(s => partyName(byId.get(s.party_id)));
  const contracts = registry.contracts || [];
  const leases = item=>contracts.filter(c=>c.property_id===item.property_id);
  const plates = p=>contracts.filter(c=>c.tenant_id===p.id).flatMap(c=>c.plates||[]);
  const candidates = isUnits ? units.filter(u =>
    (!vacancy.active || vacancy.units.has(u.property_id)) && (!filter || !u.shares.length) && matchesUnit(search, u, [
      u.sheet, u.parcel, u.subunit, u.cadastral_code,
      u.category, label(u.kind), ...names(u), ...leases(u).flatMap(c=>[c.tenant,...(c.plates||[])])])) :
    parties.filter(p => (filter==='pending' ? !p.contact_id : !filter || p.role === filter || p.role === 'both') &&
      matches(search, [partyName(p), p.tax_id, p.vat_number, p.phone, p.email, p.delivery_address, ...plates(p)]))
      .sort((a, b) => partyName(a).localeCompare(partyName(b), 'it'));
  const groups = isUnits && search && unitGroups(candidates, search, other);
  const items = groups ? candidates.filter(groups.includes) : candidates;
  if (!items.length) {
    const empty = isUnits ? 'noUnits' : 'noParties';
    return <div className="rent-empty" role="status">
      <AppIcon name={isUnits ? 'rentals' : 'users'} size={32} />
      <strong>{label(search || filter || (isUnits && vacancy.active) ? 'noResults' : empty)}</strong>
    </div>;
  }
  return <div className="rent-list">
    <MatchGroups groups={groups} label={label} onChange={setOther}/>
    <div className="rent-row rent-columns" aria-hidden="true">
      <span>{label(isUnits ? 'unit' : 'identity')}</span>
      <span>{label(isUnits ? 'location' : 'contacts')}</span>
      <span>{label(isUnits ? 'owners' : 'role')}</span>
    </div>
    {items.map(item => <button type="button" className="rent-row" key={isUnits ? item.property_id : item.id}
      onClick={() => open(item)}>
      {isUnits ? <>
        <span><strong>{item.name}</strong>{vacancy.badge(item)}<small>{[item.external_id, label(item.kind), !item.is_active && label('inactive')].filter(Boolean).join(' · ')}</small></span>
        <span>{unitLocation(item) || '—'}<small>{item.address}</small>
          {leases(item).map(c=><small key={c.id}>
            {groups && <LeaseStatus contract={c} today={registry.today} label={label}/>} {c.tenant} · {c.start_date && monthLabel(c.start_date)} – {c.end_date ? monthLabel(c.end_date) : label('openEnded')}
          </small>)}</span>
        <span>{item.shares.length ? item.shares.map(s =>
          <span key={s.party_id} className="rent-owner">{partyName(byId.get(s.party_id))} <b>{Number(s.share).toLocaleString('it-IT', { maximumFractionDigits: 4 })}%</b></span>
        ) : <span className="rent-badge">{label('toComplete')}</span>}</span>
      </> : <>
        <span><strong>{partyName(item)}</strong><small>{label(item.kind)}</small></span>
        <span>{item.phone || '—'}<small>{item.email}</small><small>{plates(item).join(', ')}</small></span>
        <span>{label(item.role)}{registry.directory_admin && !item.contact_id && <small className="rent-badge">{label('pendingContact')}</small>}</span>
      </>}
      <AppIcon name="chevron" size={17} />
    </button>)}
  </div>;
}

export default function RentalsPage({brandLogoUrl}) {
  const { t } = useTranslation();
  const label = key => t('rentals.' + key);
  const { can } = useCompanyCapabilities();
  const writable = can('properties', 'write');
  const canPost = writable && can('finance','write') && can('property_links','write');
  const [raw, setRegistry] = useState(null);
  // Cash, transfers and settlements share a single source picker. Paper months
  // and numbered receipts always exclude carry-overs.
  const registry = useMemo(()=>raw?.opening_funds?.length
    ? {...raw,receipts:[...raw.receipts,...raw.opening_funds]} : raw,[raw]);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  const {pathname,search:queryString} = useLocation();
  const manager = registry?.can_adjust_month && registry.manage_cash && Array.isArray(registry.owner_due);
  const section = rentalSection(pathname) || 'register';
  const tab = section==='home' || section==='overview' ? (manager?'overview':'register') : section;
  const [year, setYear] = useState(null);
  const [park,setPark] = useState('');
  const [building,setBuilding] = useState('');
  const [semester,setSemester] = useState('');
  const [byUnit,setByUnit] = useState(false);
  const [selectedRow,setSelectedRow] = useState('');
  const [balanceFilter,setBalanceFilter] = useState('');
  const [search, setQuery] = useState('');
  const [other, setOther] = useState(false);
  function setSearch(value) {
    setQuery(value);
    setOther(false);
  }
  const [onlyFree, setOnlyFree] = useState(false);
  const [filter, setFilter] = useState('');
  const [editor, setEditor] = useState(null);
  const [contractEditor, setContractEditor] = useState(null);
  const [message, setMessage] = useState('');
  const [payment,setPayment] = useState(null);
  const [source,setSource] = useState(null);
  const [receipt,setReceipt] = useState(null);
  const [outflow,setOutflow] = useState(null);
  const [operation,setOperation] = useState(null);
  const [report,setReport] = useState('forecast');
  const [owner,setOwner] = useState('');
  const [shortcut,setShortcut] = useState('');
  const [personId,setPersonId] = useState(null);
  const [wide,setWide] = useState(()=>window.matchMedia?.('(min-width: 961px) and (max-width: 1250px)').matches ?? false);
  const positions = useMemo(()=>registry ? balances(registry) : [],[registry]);
  const person = registry?.parties.find(p=>p.id===personId);
  function refreshConflict(code) {
    // Drop the stale dialog and totals together. Only re-read, never replay a POST.
    setPayment(null);
    setPersonId(null);
    setOutflow(null);
    setOperation(null);
    setReceipt(null);
    setRegistry(null);
    setMessage(code);
    setAttempt(n=>n+1);
  }
  function recorded(data) {
    setRegistry(data);
    setOutflow(null);
    setReceipt(null);
    setMessage('outSaved');
    inspect(data.outflows.find(f=>f.id===data.outflow_id),data);
  }
  function inspect(entry, state=registry) {
    setReceipt(null);
    setOperation(cashHistory([entry],state===registry ? state.receipts : [...state.receipts,...(state.opening_funds || [])],state.operators)[0] || entry);
  }
  const financial = tab === 'receipts' || tab === 'cash';
  const showSettlements = tab==='statements' && registry?.can_adjust_month && registry?.owner_due;
  const collectible = positions.filter(p=>!p.review).map(p=>p.contract);
  const directoryAdmin = writable && registry?.directory_admin;
  const editContacts = writable && (directoryAdmin || registry?.can_edit_contacts);
  const manageContracts = writable && registry?.can_manage_contracts === true;
  const canCollect = canPost && registry?.can_collect && collectible.length>0;
  const isUnits = tab !== 'parties';
  const free = useMemo(() => registry ? vacantUnits(registry) : new Map(), [registry]);
  const vacancy = {
    units: free,
    active: onlyFree && (tab === 'register' || tab === 'units'),
    reset: () => setOnlyFree(false),
    toggle: registry?.today && <button type="button" className="rent-vacancy" aria-pressed={onlyFree}
      onClick={()=>{setOther(false); setOnlyFree(value=>!value);}}>{label('onlyFree')} ({monthLabel(registry.today)})</button>,
    badge: unit => onlyFree && free.has(unit.property_id) && <small className="rent-free">
      {label('freeMonth')} {monthLabel(registry.today)}
      {free.get(unit.property_id) && ' / '+label('leasedFrom')+' '+monthLabel(free.get(unit.property_id))}
    </small>,
  };
  const showList = tab === 'parties' || tab === 'units';
  const pendingCount=registry?.parties.filter(p=>!p.contact_id).length || 0;
  useEffect(()=>{
    if (!raw || !queryString) return;
    const params=new URLSearchParams(queryString);
    const id=Number(params.get('directory'));
    if (!Number.isSafeInteger(id) || id<1) return;
    if (tab==='parties') {
      const match=raw.parties.find(p=>p.contact_id===id);
      if (match) setPersonId(match.id);
      else if ((directoryAdmin || manageContracts) && raw.directory_choices?.some(c=>c.id===id))
        setEditor({choice_id:id,role:'tenant'});
      else setMessage('RENTAL_RESTRICTED');
    } else if (tab==='units') {
      const match=raw.units.find(u=>u.property_id===id);
      if (match) setEditor(match);
      else if (directoryAdmin && raw.available.some(u=>u.id===id)) setEditor({property_id:null,choice_id:id});
      else setMessage('RENTAL_RESTRICTED');
    }
    navigate(pathname,{replace:true});
  },[raw,queryString,pathname,tab,directoryAdmin,manageContracts,navigate]);
  useEffect(() => {
    let current = true;
    setLoadError(false);
    api.getRentals().then(data => {
      if (!current) return;
      setYear(previous=>previous ?? (data.today ? Number(data.today.slice(0,4)) : new Date().getFullYear()));
      setRegistry(data);
    })
      .catch(() => { if (current) setLoadError(true); });
    return () => { current = false; };
  }, [attempt]);

  useEffect(()=>{
    if (!raw || raw.manage_cash || !raw.operator_id) return;
    let stopped=false, checking=false;
    async function check() {
      if (checking || document.hidden) return;
      checking=true;
      try {
        const next=await api.rentalPermissions();
        if (stopped || (next.can_collect===raw.can_collect &&
            next.can_manage_contracts===raw.can_manage_contracts &&
            next.can_edit_contacts===raw.can_edit_contacts && next.directory_admin===raw.directory_admin)) return;
        setPayment(null);
        setEditor(null);
        setPersonId(null);
        setContractEditor(null);
        setOutflow(null);
        setRegistry(current=>current && {...current,can_collect:next.can_collect,
          can_manage_contracts:next.can_manage_contracts,can_edit_contacts:next.can_edit_contacts,directory_admin:next.directory_admin});
        setMessage('permissionsChanged');
      } catch { /* Server checks each write independently. Retry on next focus or tick. */ }
      finally { checking=false; }
    }
    const timer=setInterval(check,15000);
    window.addEventListener('focus',check);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      stopped=true;
      clearInterval(timer);
      window.removeEventListener('focus',check);
      document.removeEventListener('visibilitychange',check);
    };
  },[raw]);

  function switchTab(next, target='') {
    setShortcut(target);
    if (tab!==next) {
      setPark('');
      setBuilding('');
      setSemester('');
      setBalanceFilter('');
    }
    setOwner('');
    if (tab!==next) navigate(rentalPaths[next]);
    setReport(next==='statements' && target ? 'ownerPayouts' : 'forecast');
    setOnlyFree(false);
    setFilter('');
    setSearch('');
    setMessage('');
  }
  function show(item) {
    setMessage('');
    setEditor(item);
  }
  function saved(data) {
    if (filter==='pending' && data.parties.every(p=>p.contact_id)) setFilter('');
    setRegistry(data);
    setEditor(null);
    setMessage(isUnits && !person ? 'unitSaved' : 'partySaved');
  }
  function openContract(item, month) {
    setMessage('');
    setContractEditor({ item, month });
  }
  function contractSaved(data, month) {
    setRegistry(data);
    setContractEditor(null);
    if (!person && month) setYear(Number(month.slice(0,4)));
    if (!contractEditor.item.id && data.contracts?.some(c=>c.id===data.saved_id && c.opening?.status==='draft')) {
      switchTab('opening',data.saved_id);
      setMessage('openingSaved');
      return;
    }
    if (!contractEditor.item.id) switchTab('register');
    setMessage('contractSaved');
  }
  function collected(data) {
    setRegistry(data);
    setPayment(null);
    setReceipt(data.receipts.find(r=>r.id===data.receipt_id));
    setMessage('collected');
  }
  const Editor = isUnits && !person ? UnitEditor : PartyEditor;
  const collect = canCollect ? setPayment : null;
  return <div className={'rent-page'+(wide?' rent-wide-register':'')}>
    <header className="rent-head">
      <div>
        <div className="rent-eyebrow">{label('realEstate')}
          {registry?.company_name && <span className="rent-company"> · {registry.company_name}</span>}
        </div>
        <div className="rent-line">
          <h1>{label('title')}</h1>
          <button type="button" className="ghost rent-menu-toggle" aria-expanded={!wide} onClick={()=>setWide(!wide)}>
            {label(wide?'showMenu':'hideMenu')}
          </button>
        </div>
      </div>
      {registry && manageContracts && tab === 'contracts' && (registry.units.some(u => u.is_active !== false) ?
        <button className="rent-primary" type="button" onClick={() => openContract({})}>
          <span aria-hidden="true">＋</span> {label('newContract')}
        </button> :
        directoryAdmin && <button className="rent-primary" type="button" onClick={() => show({})}>{label('newUnit')}</button>)}
      {canCollect && (tab==='register' || tab==='receipts') &&
        <button type="button" className="rent-primary" onClick={()=>setPayment(tab==='register'
          ? {year, filters:{search,park,building,owner,other,balanceFilter,free:onlyFree ? free : null}} : {})}>{label('collect')}</button>}
      {registry && (directoryAdmin || (tab==='parties' && manageContracts)) && (showList || (tab === 'register' && !canCollect)) && <button className="rent-primary" type="button" onClick={() => show({})}>
        <span aria-hidden="true">＋</span> {label(isUnits ? 'newUnit' : 'newParty')}
      </button>}
    </header>
    {loadError ? <div role="alert">{label('loadError')} <button type="button" onClick={() => setAttempt(n => n + 1)}>{label('retry')}</button></div>
      : !registry ? <p role="status">{label('loading')}</p> : <>
        <div className="rent-tabs rent-sections" role="group" aria-label={label('title')}>
          {sections.filter(key=>key!=='overview' || manager).map(key => <button key={key} type="button" aria-pressed={tab === key}
            onClick={() => switchTab(key)}>
            {label(key)}
            {['units','parties'].includes(key) && <span>{registry[key].length}</span>}
          </button>)}
        </div>
        {!writable && <p className="rent-note">{label('readOnly')}</p>}
        {message && (message.startsWith('paymentConflict')
          ? <p role="alert" className="rent-warning">{label(message)} {label('paymentRefreshed')}</p>
          : message.startsWith('RENTAL_')
          ? <p role="alert" className="rent-warning">{label(message)} {label('outRefreshed')}</p>
          : <p role="status" className="rent-saved">{label(message)}</p>)}
        {tab==='register' && manager &&
          <ManagerOverview {...{registry,label}} navigate={switchTab}/>}
        {showSettlements && <div className="rent-tabs rent-payment-kind">
          {['forecast','ownerPayouts','arrearsReport','periodicReport'].map(key =>
            <button type="button" key={key} aria-pressed={report===key} onClick={()=>setReport(key)}>{label(key)}</button>)}
        </div>}
        {tab==='overview' && manager ? <RentalDashboard {...{registry,positions,label,openContract,inspect}}
          navigate={switchTab} openUnit={show} openReceipt={setReceipt}
          refresh={()=>{setRegistry(null);setMessage('');setAttempt(n=>n+1);}} /> :
        tab==='opening' ? <RentalOpening canPost={canPost} initial={shortcut} {...{registry,label,writable,positions,search,setSearch,setRegistry}} openReceipt={setReceipt} /> :
        showSettlements && report==='arrearsReport' ? <ArrearsReport {...{registry,label,positions,owner,setOwner,openContract}}/> :
        showSettlements && report==='periodicReport' ? <PeriodicReports {...{registry,label,owner,setOwner,inspect}} open={setReceipt}/> :
        showSettlements && report==='ownerPayouts' ? <RentalSettlements {...{registry,label,inspect,owner,setOwner,refreshConflict}} writable={canPost} editUnit={show}
          shortcut={shortcut} open={setReceipt} saved={recorded}/> :
        financial ? <RentalReceipts key={tab+shortcut} heldOnly={shortcut==='heldDeposits'} {...{ registry,label,tab,inspect,shortcut,collect }} writable={canPost} open={setReceipt}
          spend={()=>setOutflow({kind:'expense'})}
          saved={(data,msg='operatorSaved')=>{setRegistry(data);setMessage(msg);}} /> : showList ? <div className="rent-panel">
          <div className="rent-tools">
            <input type="search" value={search} aria-label={label('search')} placeholder={label(isUnits ? 'searchUnits' : 'searchParties')}
              onChange={event => setSearch(event.target.value)} />
            {isUnits && vacancy.toggle}
            <select aria-label={label('filter')} value={filter} onChange={event => { setOther(false); setFilter(event.target.value); }}>
              <option value="">{label(isUnits ? 'allUnits' : 'allParties')}</option>
              {isUnits ? <option value="incomplete">{label('toComplete')}</option> :
                <>{directoryAdmin && pendingCount>0 && <option value="pending">{label('pendingContact')} ({pendingCount})</option>}<option value="owner">{label('owners')}</option><option value="tenant">{label('tenants')}</option></>}
            </select>
          </div>
          {!isUnits && directoryAdmin && pendingCount>0 && <div className="rent-linked directory-panel">
            <span>{label('pendingContact')} · {pendingCount}</span>
            <button type="button" className="rent-text" onClick={()=>{setSearch('');setFilter(filter==='pending' ? '' : 'pending');}}>
              {label(filter==='pending' ? 'allParties' : 'reviewContacts')}</button>
          </div>}
          <RentalList {...{ registry, isUnits, search, filter, label, vacancy, other, setOther }} open={isUnits ? show : p=>setPersonId(p.id)} />
        </div> : <RentalRegister {...{ vacancy, registry, label, tab, year, setYear, search, setSearch, openContract, writable:manageContracts,
          park, setPark, building, setBuilding, semester, setSemester, other, setOther,
          byUnit, setByUnit, selectedRow, setSelectedRow, balanceFilter, setBalanceFilter,
          positions, collect, owner, setOwner }} profile={setPersonId} openReceipt={setReceipt} openSource={setSource} open={show} />}
        {source && <OpeningSource {...{source,label}} close={()=>setSource(null)}/>}
        {person && <PartyProfile {...{person,registry,positions,label,openContract,collect}}
          close={()=>setPersonId(null)} edit={editContacts ? ()=>show(person) : null} openReceipt={setReceipt}/>}
        {payment && canCollect && <RentalPayment initial={payment} {...{ registry,label,positions,refreshConflict }} close={()=>setPayment(null)} saved={collected} />}
        {operation && !receipt && <OperationDialog entry={operation} {...{registry,label}} close={()=>setOperation(null)} open={setReceipt}/>}
        {receipt && <ReceiptDialog brandLogoUrl={brandLogoUrl} {...{receipt,label,registry,inspect}} writable={canPost && !operation && tab!=='statements' && tab!=='overview'}
          choose={kind=>{setOutflow({kind,initial:receipt});setReceipt(null);}} close={()=>setReceipt(null)} />}
        {outflow && canPost && <OutflowForm {...outflow} {...{registry,label,refreshConflict}} close={()=>setOutflow(null)} saved={recorded} />}
        {contractEditor && <RentalContractEditor collect={canCollect && collectible.some(c=>c.id===contractEditor.item.id) ? ()=>{
          setPayment({ contract:contractEditor.item,month:contractEditor.month });
          setContractEditor(null);
        } : null} item={contractEditor.item} selectedMonth={contractEditor.month}
          position={positions.find(p=>p.contract.id===contractEditor.item.id)}
          {...{ registry, label, setRegistry }} writable={manageContracts} close={() => setContractEditor(null)} saved={contractSaved} />}
        {editor && <Editor {...{ registry, label, setRegistry }} writable={Editor===UnitEditor ? directoryAdmin : editor.id ? editContacts : directoryAdmin || manageContracts} item={editor} close={() => setEditor(null)} saved={saved} />}
      </>}
  </div>;
}
