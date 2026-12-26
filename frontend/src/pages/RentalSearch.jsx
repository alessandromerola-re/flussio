import { useState } from 'react';
import { dayLabel, euro, totalCents } from '../utils/rentalReceipts.js';
import { unitLocation } from './RentalForms.jsx';
import { Arrears } from './RentalOverview.jsx';

export function MatchGroups({ groups, label, onChange }) {
  if (!groups?.exact) return null;
  return <div className="rent-tabs rent-match-groups" role="group" aria-label={label('units')}>
    {groups.other ? <>
      <button type="button" aria-pressed={!groups.secondary} onClick={()=>onChange(false)}>
        {label('exactUnits')} <span>{groups.exact}</span>
      </button>
      <button type="button" aria-pressed={groups.secondary} onClick={()=>onChange(true)}>
        {label('otherUnits')} <span>{groups.other}</span>
      </button>
    </> : <strong>{label('exactUnits')} · {groups.exact}</strong>}
  </div>;
}

function status(contract, today) {
  if (!contract.start_date || !today || (contract.end_date && contract.end_date < contract.start_date)) return 'toCheck';
  if (contract.end_date && contract.end_date < today) return 'ended';
  return contract.start_date > today ? 'futureLease' : 'activeLease';
}

export function LeaseStatus({ contract, today, label }) {
  const state = status(contract, today);
  return <b className={'rent-lease-status '+state}>{label(state)}</b>;
}

// Use the company date, not the year being browsed or the device clock.
export function ContractMatches({ positions, today, label, choose, ...detail }) {
  const [expanded, setExpanded] = useState(null);
  const priority = {activeLease:0, futureLease:1, ended:2, toCheck:3};
  const rank = p => p.review ? priority.toCheck : priority[status(p.contract, today)];
  const ordered = [...positions].sort((a,b)=>rank(a)-rank(b) ||
    (b.contract.start_date || '').localeCompare(a.contract.start_date || ''));
  if (!ordered.length) return null;
  return <section className="rent-matches" aria-label={label('matchingContracts')}>
    {ordered.map(position=>{
      const { unit, contract:c, lines, review } = position;
      const open = expanded === c.id;
      const current = lines.find(line=>line.current);
      const range = [c.start_date && dayLabel(c.start_date), c.end_date ? dayLabel(c.end_date) : label('openEnded')];
      return <div key={c.id}>
        <button type="button" className="rent-match" aria-expanded={choose ? undefined : open}
          onClick={()=>choose ? choose(c) : setExpanded(open ? null : c.id)}>
          <span className="rent-match-person">
            <span><LeaseStatus contract={c} {...{today,label}}/> <strong>{c.tenant || label('unknownTenant')} · {unit.name}</strong></span>
            <small>{[unitLocation(unit), unit.external_id, ...(c.plates || []), range.filter(Boolean).join(' – ')].filter(Boolean).join(' · ')}</small>
          </span>
          {review ? <strong className="rent-check">{label('toCheck')}</strong> : <span className="rent-match-amount">
            <span>{label('contractArrears')} <strong>{euro(totalCents(lines.filter(l=>!l.current)))}</strong></span>
            {current && <span>{label('currentOpen')} <strong>{euro(current.cents)}</strong></span>}
          </span>}
          <span aria-hidden="true">{choose ? '›' : open ? '−' : '+'}</span>
        </button>
        {!choose && open && <Arrears positions={[position]} today={today} label={label} {...detail}/>}
      </div>;
    })}
  </section>;
}
