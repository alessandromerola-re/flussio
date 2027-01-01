import AppIcon from '../components/AppIcon.jsx';
import { balance, euro } from '../utils/rentalReceipts.js';
import { cashTotals } from '../utils/rentalReview.js';
import { notes, coins, countCash } from '../utils/rentalCashCount.js';

export function Denominations({label,expected,quantities,change,disabled=false}) {
  const {invalid,total}=countCash(quantities);
  const difference=total===null || expected===null ? null : total-expected;
  const kind=difference===null ? '' : difference===0 ? 'balanced' : difference<0 ? 'shortage' : 'surplus';
  return <div className="rent-denominations">
    {[[notes,'banknotes'],[coins,'coins']].map(([values,name])=>
      <fieldset key={name} disabled={disabled}>
        <legend>{label(name)}</legend>
        <div>{values.map(cents=>{
          const value=quantities[cents] ?? '';
          const entry=countCash({[cents]:value});
          return <label key={cents}>
            <span>{euro(cents)}</span>
            <input type="text" inputMode="numeric" autoComplete="off" placeholder="0"
              aria-label={label('pieces')+' · '+euro(cents)} value={value}
              aria-invalid={entry.invalid} onChange={e=>change({...quantities,[cents]:e.target.value})}/>
            <small>{entry.total===null ? '—' : euro(entry.total)}</small>
          </label>;
        })}</div>
      </fieldset>)}
    {invalid && <p className="rent-warning" role="alert">{label('invalidPieces')}</p>}
    <div className="rent-count-result" aria-live="polite" aria-atomic="true">
      <span>{label('countTotal')} <b>{total===null?'—':euro(total)}</b></span>
      <span className={kind}>{label('countDelta')} <b>{difference===null ? '—' :
        (difference>0?'+':'')+euro(difference)+' · '+label(kind)}</b></span>
      <button type="button" className="rent-text" disabled={disabled} onClick={()=>change({})}>{label('resetCount')}</button>
    </div>
  </div>;
}

export default function RentalCashCount({label,name,entries,compact=false,draft,setDraft}) {
  // A reservation does not move cash. Keep the physical count, but never
  // certify it against different contents of the till without a fresh count.
  const contents=entries.map(r=>r.id+':'+balance(r)).sort().join('/');
  const changed=draft && draft.contents!==contents;
  const quantities=draft?.quantities || {};
  function change(values) {
    setDraft(Object.values(values).some(value=>value!=='')
      ? {contents:draft?.contents ?? contents, quantities:values} : null);
  }
  const {total,reserved,available}=cashTotals(entries);
  const deposits=entries.filter(r=>!r.pending && r.kind==='deposit').reduce((n,r)=>n+balance(r),0);
  return <section className={compact?'rent-till rent-till-compact':'rent-panel rent-till'} aria-label={label('tillCheck')+' · '+name}>
    <div className="rent-line">
      {!compact && <h3><AppIcon name="cash-register" size={20} /> {label('tillCheck')} · {name}</h3>}
      {deposits>0 && <small>{label('protectedDeposits')} · {euro(deposits)}</small>}
    </div>
    {!compact && <dl>
      <div><dt>{label('expectedCash')}</dt><dd>{euro(total)}</dd></div>
      <div><dt>{label('tillReserved')}</dt><dd>{euro(reserved)}</dd></div>
      <div><dt>{label('tillFree')}</dt><dd>{euro(available)}</dd></div>
    </dl>}
    <details>
      <summary>{label('countByValue')}</summary>
      <p className="rent-note">{compact && <b>{label('expectedCash')} · {euro(total)}. </b>}{label('countHint')}</p>
      {changed && <p className="rent-warning" role="status">{label('cashCountChanged')}</p>}
      <Denominations {...{label,quantities,change}} expected={changed ? null : total}/>
    </details>
  </section>;
}
