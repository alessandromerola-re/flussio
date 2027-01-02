import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import Modal from '../components/Modal.jsx';
import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { paymentRange } from '../utils/rentalReview.js';
import { registerMatches } from '../utils/rentalBalances.js';
import { partyName } from './RentalForms.jsx';
import { ContractMatches, LeaseStatus, MatchGroups } from './RentalSearch.jsx';
import { balance, centsOf, dayLabel, euro, monthLabel, oldestDue, periods, receiptIndex, requestKey, totalCents, yearOptions } from '../utils/rentalReceipts.js';

function AccountSummary({positions,contract,registry,index,open,arrears,label}) {
  const other=positions.filter(p=>p.contract.id!==contract.id && p.contract.tenant_id===contract.tenant_id)
    .flatMap(p=>p.lines.some(l=>!l.current) ? [{unit:p.unit,lines:p.lines.filter(l=>!l.current),id:p.contract.id}] : []);
  const last=registry.receipts.filter(r=>r.contract_id===contract.id && !r.reversed && !r.carry && r.kind!=='deposit')
    .reduce((latest,r)=>r.issued_on>latest ? r.issued_on : latest,'');
  const current=yearOptions(contract,Number(registry.today.slice(0,4)),index)[Number(registry.today.slice(5,7))-1];
  return <section className="rent-pay-summary" aria-label={label('contractSummary')}>
    <dl>
      <div className={arrears.length ? 'has-debt':''}><dt>{label('contractArrears')}</dt>
        <dd>{euro(totalCents(arrears))} · {arrears.length} {label('periods').toLowerCase()}</dd></div>
      <div><dt>{label('firstUnpaid')}</dt><dd>{open.length ? monthLabel(open[0].month) : '—'}</dd></div>
      <div><dt>{label('lastCollection')}</dt><dd>{last ? dayLabel(last) : '—'}</dd></div>
      <div><dt>{label('currentRent')}</dt><dd>{current.cents==null ? '—' : euro(current.cents)}</dd></div>
      <div><dt>{label('currentOpen')} · {monthLabel(current.month)}</dt>
        <dd>{current.mark ? label(current.mark) : current.paid ? label('paid') :
          current.cents==null ? '—' : euro(current.cents)}</dd></div>
      <div className="rent-open-total"><dt>{label('openThrough')} {dayLabel(registry.today)}</dt>
        <dd>{euro(totalCents(open))}</dd></div>
    </dl>
    {!!other.length && <details>
      <summary>{label('otherArrears')} · {euro(other.reduce((n,p)=>n+totalCents(p.lines),0))}</summary>
      {other.map(p=><p key={p.id}>
        <RentalUnit kind={p.unit.kind}>{p.unit.name} · {p.unit.external_id}</RentalUnit> · {periods(p.lines)} · {euro(totalCents(p.lines))}
      </p>)}
    </details>}
  </section>;
}

const maxMonths = 120;
const maxCents = 999999999999;

function QuickMonths({open,arrears,chosen,choose,manual,toggleManual,label}) {
  if (!open.length) return <p className="rent-note">{label('noneOpen')}</p>;
  // Avoid duplicating one, two or all months with the secondary arrears shortcut.
  const showArrears = arrears.length>2 && arrears.length<open.length;
  function shortcut(key,lines,secondary=false) {
    const sum=totalCents(lines);
    const active=!manual && lines.length===chosen.length && lines.every((l,i)=>l.month===chosen[i].month);
    return <button type="button" className={secondary ? 'rent-text' : undefined} aria-pressed={active}
      disabled={lines.length>maxMonths || sum>maxCents} onClick={()=>choose(lines)}>
      <span>{label(key)}</span>{' '}
      <strong>{active && <AppIcon name="check-circle" size={17} />}{euro(sum)}</strong>
    </button>;
  }
  const overLimit = open.length>maxMonths || totalCents(open)>maxCents;
  return <section className="rent-quick" aria-label={label('quickMonths')}>
    <div className="rent-line">
      <h3>{label('quickMonths')}</h3>
      {showArrears && shortcut('arrearsOnly',arrears,true)}
    </div>
    <div className="rent-quick-options">
      {shortcut('oldestOne',open.slice(0,1))}
      {open.length>=2 && shortcut('oldestTwo',open.slice(0,2))}
      <button type="button" className="rent-manual" aria-expanded={manual} onClick={toggleManual}>
        <AppIcon name="calendar" size={20}/><span>{label('manualMonths')}</span>
      </button>
      {open.length>2 && shortcut('allOpen',open)}
    </div>
    {overLimit && <p className="rent-note">{label(open.length>maxMonths ? 'tooManyMonths' : 'receiptLimit')}</p>}
  </section>;
}

// A rejected payment can be reviewed afresh. An uncertain network result must
// instead retain the original request key and the existing verification flow.
const paymentConflicts = new Map([
  ['RENTAL_PRIOR_OPEN','paymentConflictPrior'],
  ['RENTAL_ALREADY_PAID','paymentConflictPaid'],
  ['RENTAL_STALE','paymentConflictChanged'],
  ['RENTAL_OPENING_BLOCKED','paymentConflictOpening'],
  ['RENTAL_DEPOSIT_LIMIT','paymentConflictDeposit'],
  ['RENTAL_ACCOUNT','paymentConflictAccount'],
]);

function GapAmounts({ lines, today, label }) {
  const month = today.slice(0,7);
  const groups = [
    ['gapArrears', lines.filter(l=>l.month<month)],
    ['currentOpen', lines.filter(l=>l.month===month)],
    ['gapFuture', lines.filter(l=>l.month>month)],
  ].filter(([,items])=>items.length);
  return <p className="rent-gap-amounts">
    {groups.map(([key,items])=>label(key)+' '+euro(totalCents(items))).join(' + ')}
    {groups.length>1 && <strong> = {euro(totalCents(lines))}</strong>}
  </p>;
}

function PaymentForm({ registry, positions, contract, month, unit, label, close, saved, chooseAgain, refreshConflict }) {
  const { today, payment_accounts:accounts } = registry;
  const index = receiptIndex(registry.receipts);
  // The unfiltered position covers this lease alone, in order, through the company month.
  const open = positions.find(p=>p.contract.id===contract.id)?.lines || [];
  const arrears = open.filter(l=>!l.current);
  const oldest = oldestDue(contract,today,index);
  const current = (month && yearOptions(contract,Number(month.slice(0,4)),index)
    .find(l=>l.month===month && l.available)) || oldest;
  const first = Number(contract.first_due.slice(0,4));
  const last = Number(contract.end_date?.slice(0,4)) || Math.min(9999,Math.max(first,Number(today.slice(0,4))+5,Number(month?.slice(0,4)||0)));
  const [year,setYear] = useState(Number(current?.month.slice(0,4) || Math.min(last,Math.max(first,Number(today.slice(0,4))))));
  const [chosen,setChosen] = useState(current ? [current] : []);
  const [manual,setManual] = useState(!!month || !open.length);
  const { range, gaps } = paymentRange(contract,index,oldest,chosen);
  const prior=gaps.filter(l=>l.month<=today.slice(0,7));
  const suggested=range.slice(0,chosen.length);
  const [account,setAccount] = useState(accounts.find(a=>a.type==='cash') || accounts[0]);
  const [confirm,setConfirm] = useState(false);
  const [keepGaps,setKeepGaps] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [key] = useState(requestKey);
  const sending = useRef(false);
  const [deposit,setDeposit] = useState(false);
  const held = (registry.receipts || []).filter(r=>r.contract_id===contract.id && r.kind==='deposit')
    .reduce((sum,r)=>sum+balance(r),0);
  const limit = Math.max(0, Math.round(Number(contract.deposit || 0)*100)-held);
  const [amount,setAmount] = useState((limit/100).toFixed(2).replace('.',','));
  const cents = deposit ? centsOf(amount) : totalCents(chosen);
  const invalid = cents>maxCents || (deposit ? !cents || cents>limit : !chosen.length || chosen.length>maxMonths);
  const { i18n } = useTranslation();
  const monthName = new Intl.DateTimeFormat(i18n?.language === 'en' ? 'en-GB' : 'it-IT', { month: 'short' });
  const fullName = new Intl.DateTimeFormat(i18n?.language === 'en' ? 'en-GB' : 'it-IT', {month:'long',year:'numeric'});
  const describe = line => fullName.format(new Date(Number(line.month.slice(0,4)),Number(line.month.slice(5))-1,1));
  const selected = line => chosen.some(l=>l.month===line.month);
  function toggle(line) {
    setChosen(list=>selected(line) ? list.filter(l=>l.month!==line.month) :
      [...list,line].sort((a,b)=>a.month.localeCompare(b.month)));
  }
  function chooseMonths(lines) {
    setChosen(lines);
    setYear(Number(lines[0].month.slice(0,4)));
    setKeepGaps(false);
  }
  const offer=prior.length>0 && chosen.length<=maxMonths && <button type="button" className="ghost rent-use-oldest"
    disabled={busy || !!error || totalCents(suggested)>maxCents} onClick={()=>chooseMonths(suggested)}>
    {label('useOldest')} {suggested.length===1 ? describe(suggested[0]) : periods(suggested)} · {euro(totalCents(suggested))}
  </button>;
  async function submit() {
    if (sending.current || !account || invalid) return;
    if (!confirm) { setKeepGaps(false); setConfirm(true); return; }
    if (!deposit && gaps.length && !keepGaps) return;
    sending.current=true;
    setBusy(true);
    setError('');
    try {
      const result = await api.collectRent({ contract_id:contract.id,revision:contract.revision,
        ...(!deposit && prior.length ? {prior_open:prior.map(l=>l.month)} : {}),
        ...(deposit ? {kind:'deposit',months:[]} : {months:chosen.map(l=>l.month)}),cents,method:account.type,account_id:account.id,request_key:key });
      saved(result);
    } catch (reason) {
      const conflict = paymentConflicts.get(reason.code);
      if (conflict) {
        refreshConflict(conflict);
        return;
      }
      sending.current=false;
      setError(reason.code?.startsWith('RENTAL_') ? reason.code : 'verifyReceipt');
      setBusy(false);
    }
  }

  return <Modal isOpen title={label('collect')} className="rent-modal rent-pay" onClose={close}
    dismissible={!busy} closeOnOverlay={false}>
    <h2><AppIcon name="hand-coins" size={24} /> {label(confirm ? 'reviewPayment' : 'collect')}</h2>
    <ol className="rent-pay-steps" aria-label={label('collect')}>
      <li aria-current={!confirm ? 'step' : undefined}>
        <span>{confirm ? <AppIcon name="check" size={16} /> : 1}</span> {label('paymentSelection')}
      </li>
      <li aria-current={confirm ? 'step' : undefined}>
        <span>2</span> {label('paymentReview')}
      </li>
    </ol>
    <div className="rent-pay-content" key={confirm ? 'review' : 'selection'}>
      <div className="lease-title rent-pay-identity">
        <LeaseStatus contract={contract} today={today} label={label}/>
        <strong>{contract.tenant}</strong>
        <RentalUnit kind={unit.kind}>{[unit.name,unit.complex,unit.building,unit.unit_number,unit.external_id].filter(Boolean).join(' · ')}</RentalUnit>
        {!!contract.plates?.length && <small>{label('plateShort')} · {contract.plates.join(', ')}</small>}
        {!confirm && chooseAgain && <button className="rent-text" onClick={chooseAgain}>{label('changeContract')}</button>}
      </div>
      {!confirm ? <>
        {Number(contract.deposit)>0 && <div className="rent-tabs rent-payment-kind">
          <button type="button" aria-pressed={!deposit} onClick={()=>setDeposit(false)}>{label('rentKind')}</button>
          <button type="button" aria-pressed={deposit} onClick={()=>setDeposit(true)}>{label('security')}</button>
        </div>}
        {deposit ? <div className="lease-title">
          <span>{label('held')} · {euro(held)} / {euro(held+limit)}</span>
          <label>{label('collectDeposit')}<input inputMode="decimal" value={amount} disabled={!limit}
            onChange={e=>setAmount(e.target.value)} /></label>
          <small>{label('depositLimit')} · {euro(limit)}</small>
          {invalid && <span role="alert">{label('RENTAL_DEPOSIT_LIMIT')}</span>}
        </div> : <>
          <AccountSummary {...{positions,contract,registry,index,open,arrears,label}} />
          <QuickMonths {...{open,arrears,chosen,manual,label}} toggleManual={()=>setManual(!manual)}
            choose={lines=>{ chooseMonths(lines); setManual(false); }} />
          {offer && <div role="status" className="rent-gap">
            <b>{label('olderWarning')}</b>
            <p>{periods(prior)}</p>
            <GapAmounts lines={prior} {...{today,label}} />
            {offer}
          </div>}
          {manual && <>
            <div className="rent-line payment-year">
              <select aria-label={label('year')} value={year} onChange={e=>setYear(Number(e.target.value))}>
                {Array.from({ length:last-first+1 },(_,i)=><option key={i}>{first+i}</option>)}
              </select>
              {oldest && !selected(oldest) && <button className="rent-text" onClick={()=>{
                setYear(Number(oldest.month.slice(0,4)));
                toggle(oldest);
              }}>{label('addMonth')} {describe(oldest)} · {euro(oldest.cents)}</button>}
              {gaps.length > 0 && range.length<=maxMonths && <button className="rent-text" onClick={()=>setChosen(range)}>
                {label('selectRange')} {monthLabel(range[0].month)} – {monthLabel(range.at(-1).month)} · {euro(totalCents(range))}
              </button>}
              <button className="rent-text" onClick={()=>setChosen([])}>{label('clearMonths')}</button>
            </div>
            <div className="payment-months">
              {yearOptions(contract,year,index).map((line,i)=><button type="button" key={line.month}
                aria-pressed={selected(line)} disabled={!line.available} onClick={()=>toggle(line)}
                aria-label={monthLabel(line.month)+' · '+(line.mark ? label(line.mark) : line.paid ? label('paid') : line.cents==null?'—':euro(line.cents))}>
                <span>{monthName.format(new Date(year,i,1))} {selected(line) && <AppIcon name="check-circle" size={16} />}</span>
                <strong>{line.mark ? label(line.mark) : line.paid ? label('paid') : line.cents==null ? '—' : euro(line.cents)}</strong>
              </button>)}
            </div>
          </>}
        </>}
        <div className="rent-fields payment-method">
          <label>{label('method')}<select value={account?.type || ''} onChange={e=>setAccount(accounts.find(a=>a.type===e.target.value))}>
            {['cash','bank'].filter(type=>accounts.some(a=>a.type===type)).map(type=>
              <option key={type} value={type}>{label('method_'+type)}</option>)}
          </select></label>
          <label>{label('account')}<select value={account?.id || ''} onChange={e=>setAccount(accounts.find(a=>a.id===Number(e.target.value)))}>
            {accounts.filter(a=>a.type===account?.type).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
        </div>
        {!account && <p role="alert">{label('RENTAL_ACCOUNT')}</p>}
      </> : <>
        <p>{label('collectedOn')} {dayLabel(today)} · {label('method_'+account.type)} · {account.name}</p>
        {deposit ? <p>{label('depositSeparate')}</p> : <div className="payment-lines">{chosen.map(l=><div key={l.month}><span>{monthLabel(l.month)}</span><b>{euro(l.cents)}</b></div>)}</div>}
        {!deposit && gaps.length>0 && <div role="alert" className="rent-gap">
          <AppIcon name="warning" size={20} />
          {prior.length>0 && <strong>{label('olderWarning')}</strong>}
          <p><b>{label('stillOpen')}</b></p>
          <p>{gaps.length===1 ? describe(gaps[0]) : periods(gaps)}</p>
          <GapAmounts lines={gaps} {...{today,label}} />
          <div className="rent-line">
            {offer}
            {range.length<=maxMonths && <button className="ghost" disabled={busy || !!error || totalCents(range)>maxCents} onClick={()=>{
              setChosen(range);
              setKeepGaps(false);
            }}>{gaps.length===1 ? label('addMonth')+' '+describe(gaps[0]) : label('fillGaps')}</button>}
            <button className="rent-text" aria-pressed={keepGaps} disabled={busy || !!error} onClick={()=>setKeepGaps(true)}>
              {keepGaps && <AppIcon name="check-circle" size={18} />} {label('keepSelection')}
            </button>
          </div>
        </div>}
        <p className="rent-note">{label('confirmHint')}</p>
      </>}
      <div className="payment-total" aria-live="polite">
        {deposit ? <span>{label('security')}</span> : <span>{label('selectedMonths')} · {chosen.length}<small>{periods(chosen)}</small></span>}<strong>{euro(cents)}</strong>
      </div>
      {!deposit && chosen.length>maxMonths && <p role="alert">{label('tooManyMonths')}</p>}
      {cents>maxCents && <p role="alert">{label('receiptLimit')}</p>}
      {error && <p role="alert" className="rent-warning">{label(error)}</p>}
    </div>
    <div className="modal-actions">
      <button type="button" className="ghost" disabled={busy} onClick={confirm && !error ? ()=>setConfirm(false) : close}>
        {label(confirm && !error ? 'backPayment' : 'cancel')}</button>
      <button key={String(confirm)} type="button" className="rent-primary" onClick={submit}
        disabled={busy || !account || invalid || (confirm && !deposit && gaps.length>0 && !keepGaps) || (!!error && error!=='verifyReceipt')}>
        <AppIcon name={confirm ? 'check-circle' : 'arrow-right'} size={19} />
        {label(confirm ? 'confirmPayment' : 'continuePayment')} · {euro(cents)}
      </button>
    </div>
  </Modal>;
}

export default function RentalPayment({ registry, positions, initial, label, close, saved, refreshConflict }) {
  const [contract,setContract] = useState(initial.contract);
  const [filters,setFilters] = useState(initial.filters || {});
  const unitFor = c=>registry.units.find(u=>u.property_id===c.property_id);
  if (contract) return <PaymentForm {...{ registry, positions, contract, label, close, saved, refreshConflict }}
    unit={unitFor(contract)} month={initial.month} chooseAgain={!initial.contract ? ()=>setContract(null) : null} />;
  const {search = '', park, building, owner, free, balanceFilter} = filters;
  const ownerMatch = owner && registry.parties.find(p=>p.id===Number(owner));
  const scope = [park, building, ownerMatch ? partyName(ownerMatch) : owner, free && label('onlyFree'),
    balanceFilter && label(balanceFilter)].filter(Boolean);
  const year = initial.year || Number(registry.today.slice(0,4));
  const {filtered, groups} = search || scope.length
    ? registerMatches(registry, positions, year, filters, partyName) : {filtered:positions};
  // Never fall back to a partial match if an exact unit has no eligible lease.
  const results = filtered.filter(p=>!p.review);
  return <Modal isOpen title={label('collect')} className="rent-modal" onClose={close}>
    <h2><AppIcon name="hand-coins" size={24} /> {label('collect')}</h2>
    {!!scope.length && <div className="rent-line">
      <span className="rent-note">{label('registerFilters')} · {scope.join(' · ')}</span>
      <button className="rent-text" type="button" onClick={()=>setFilters({search})}>{label('clearRegisterFilters')}</button>
    </div>}
    <input className="payment-search" type="search" aria-label={label('search')} placeholder={label('findContract')}
      value={search} onChange={e=>setFilters({...filters,search:e.target.value,other:false})} />
    <MatchGroups {...{groups,label}} onChange={other=>setFilters({...filters,other})}/>
    {!results.length && <p>{label('noEligibleLease')}</p>}
    <ContractMatches positions={results} today={registry.today} label={label} choose={setContract}/>
  </Modal>;
}
