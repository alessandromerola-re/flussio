import { Link } from 'react-router-dom';
import { useCompanyCapabilities } from '../modules/CompanyCapabilities.jsx';
import { rentalPaths } from '../utils/rentalPaths.js';
import { monthLabel } from '../utils/rentalReceipts.js';
import { partyName, unitLocation } from '../utils/directory.js';
import AppIcon from './AppIcon.jsx';
import RentalUnit from './RentalUnit.jsx';
import { LeaseStatus } from '../pages/RentalLeaseFigures.jsx';
import '../styles/rentals.css';
import '../styles/sharedDirectory.css';

export function DirectoryScope({ isUnits, rentals = false, label }) {
  const { access_scope } = useCompanyCapabilities();
  if (access_scope !== 'all') return null;
  const section = isUnits ? 'properties' : 'contacts';
  const unitOrParty = isUnits ? 'units' : 'parties';
  return <nav className="directory-scope" aria-label={label('directoryScope')}>
    <Link aria-current={!rentals ? 'page' : undefined} to={'/registry?tab=' + section}>{label('companyList')}</Link>
    <Link aria-current={rentals ? 'page' : undefined} to={rentalPaths[unitOrParty]}>{label('rentalsList')}</Link>
    <span>{label(isUnits ? 'unitsScopeHelp' : 'contactsScopeHelp')}</span>
  </nav>;
}

export function DirectoryHeader({ isUnits, label }) {
  return <div className="rent-row rent-columns" aria-hidden="true">
    <span>{label(isUnits ? 'unit' : 'identity')}</span>
    <span>{label(isUnits ? 'location' : 'contacts')}</span>
    <span>{label(isUnits ? 'owners' : 'role')}</span>
  </div>;
}

// The same identity, position and role columns in both modules. Finance-only
// commands live outside the row so its primary action always opens one sheet.
export function DirectoryRow({ isUnits, rentals = false, item, index, label, open, to, badge,
  pending = false, today, showStatus, alias, secondary, fallback }) {
  const owners = isUnits ? index.owners(item) : [];
  const name = isUnits || !item.kind ? item.name : partyName(item);
  const cells = <>
    <span><strong>{rentals && isUnits ? <RentalUnit kind={item.kind}>{name}</RentalUnit> : name}</strong>{badge}
      {alias && alias !== name && <small>{label('ledgerName')} · {alias}</small>}
      <small>{[isUnits && item.external_id, item.kind && label(item.kind),
        item.is_active === false && label('inactive')].filter(Boolean).join(' · ')}</small>
      {secondary}
    </span>
    {isUnits ? <>
      <span>{unitLocation(item) || (!item.address && '—')}<small>{item.address}</small>
        {index.leases(item).map(c => <small key={c.id}>
          {showStatus && <LeaseStatus contract={c} today={today} label={label}/>} {c.tenant} · {c.start_date && monthLabel(c.start_date)} – {c.end_date ? monthLabel(c.end_date) : label('openEnded')}
        </small>)}
      </span>
      <span>{owners.length ? owners.map(s =>
        <span key={s.party_id} className="rent-owner">{s.name} <b>{Number(s.share).toLocaleString('it-IT', { maximumFractionDigits: 4 })}%</b></span>
      ) : item.kind ? <span className="rent-badge">{label('toComplete')}</span> : fallback}</span>
    </> : <>
      <span>{item.phone || (!item.email && '—')}<small>{item.email}</small><small>{(item.kind ? index.plates(item) : []).join(', ')}</small></span>
      <span>{item.role ? label(item.role) : fallback}
        {pending && <small className="rent-badge">{label('pendingContact')}</small>}
      </span>
    </>}
    {(open || to) && <AppIcon name="chevron" size={17} />}
  </>;
  if (open) return <button type="button" className="rent-row" onClick={open}>{cells}</button>;
  if (to) return <Link className="rent-row" to={to}>{cells}</Link>;
  return <div className="rent-row">{cells}</div>;
}
