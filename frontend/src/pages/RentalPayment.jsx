import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import Modal from '../components/Modal.jsx';
import { rentAt } from '../utils/rentalRegister.js';
import { balance, centsOf, dayLabel, euro, monthLabel, oldestDue, periods, receiptIndex, requestKey, totalCents, yearOptions } from '../utils/rentalReceipts.js';

function PaymentForm({ registry, contract, month, unit, label, close, saved, chooseAgain }) {
  const { today, payment_accounts:accounts } = registry;
  const index = receiptIndex(registry.receipts);
  const oldest = oldestDue(contract,today,index);
  const current = month && rentAt(contract,month)>0 && !index.has(contract.id+'/'+month)
    ? { month, cents:rentAt(contract,month) } : oldest;
  const first = Number(contract.first_due.slice(0,4));
  const last = Number(contract.end_date?.slice(0,4)) || Math.min(9999,Math.max(first,Number(today.slice(0,4))+5,Number(month?.slice(0,4)||0)));
  const [year,setYear] = useState(Number(current?.month.slice(0,4) || Math.min(last,Math.max(first,Number(today.slice(0,4))))));
  const [chosen,setChosen] = useState(current ? [current] : []);
  const [account,setAccount] = useState(accounts.find(a=>a.type==='cash') || accounts[0]);
  const [confirm,setConfirm] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [key] = useState(requestKey);
  const [deposit,setDeposit] = useState(false);
  const held = (registry.receipts || []).filter(r=>r.contract_id===contract.id && r.kind==='deposit')
    .reduce((sum,r)=>sum+balance(r),0);
  const limit = Math.max(0, Math.round(Number(contract.deposit || 0)*100)-held);
  const [amount,setAmount] = useState((limit/100).toFixed(2).replace('.',','));
  const cents = deposit ? centsOf(amount) : totalCents(chosen);
  const invalid = deposit ? !cents || cents>limit : !chosen.length || chosen.length>120;
  const { i18n } = useTranslation();
  const monthName = new Intl.DateTimeFormat(i18n?.language === 'en' ? 'en-GB' : 'it-IT', { month: 'short' });
  const selected = line => chosen.some(l=>l.month===line.month);
  function toggle(line) {
    setChosen(list=>selected(line) ? list.filter(l=>l.month!==line.month) :
      [...list,line].sort((a,b)=>a.month.localeCompare(b.month)));
  }
  async function submit() {
    if (busy || !account || invalid) return;
    if (!confirm) { setConfirm(true); return; }
    setBusy(true);
    setError('');
    try {
      const result = await api.collectRent({ contract_id:contract.id,revision:contract.revision,
        ...(deposit ? {kind:'deposit',months:[]} : {months:chosen.map(l=>l.month)}),cents,method:account.type,account_id:account.id,request_key:key });
      saved(result);
    } catch (reason) {
      setError(reason.code?.startsWith('RENTAL_') ? reason.code : 'verifyReceipt');
      setBusy(false);
    }
  }

  return <Modal isOpen title={label('collect')} className="rent-modal rent-pay" onClose={close}
    dismissible={!busy} closeOnOverlay={false}>
    <h2>{label(confirm ? 'reviewPayment' : 'collect')}</h2>
    <div className="lease-title">
      <strong>{contract.tenant}</strong>
      <span>{[unit.name,unit.complex,unit.building,unit.unit_number,unit.external_id].filter(Boolean).join(' · ')}</span>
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
      <div className="rent-line payment-year">
        <select aria-label={label('year')} value={year} onChange={e=>setYear(Number(e.target.value))}>
          {Array.from({ length:last-first+1 },(_,i)=><option key={i}>{first+i}</option>)}
        </select>
        {oldest && <button className="rent-text" onClick={()=>{
          setYear(Number(oldest.month.slice(0,4)));
          if (!selected(oldest)) toggle(oldest);
        }}>{label('oldest')} · {monthLabel(oldest.month)}</button>}
        <button className="rent-text" onClick={()=>setChosen([])}>{label('clearMonths')}</button>
      </div>
      <div className="payment-months">
        {yearOptions(contract,year,index).map((line,i)=><button type="button" key={line.month}
          aria-pressed={selected(line)} disabled={!line.available} onClick={()=>toggle(line)}
          aria-label={monthLabel(line.month)+' · '+(line.paid ? label('paid') : line.cents==null?'—':euro(line.cents))}>
          <span>{monthName.format(new Date(year,i,1))} {selected(line) && '✓'}</span>
          <strong>{line.paid ? label('paid') : line.cents==null ? '—' : euro(line.cents)}</strong>
        </button>)}
      </div>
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
      <p>{dayLabel(today)} · {label('method_'+account.type)} · {account.name}</p>
      {deposit ? <p>{label('depositSeparate')}</p> : <div className="payment-lines">{chosen.map(l=><div key={l.month}><span>{monthLabel(l.month)}</span><b>{euro(l.cents)}</b></div>)}</div>}
      <p className="rent-note">{label('confirmHint')}</p>
    </>}
    <div className="payment-total" aria-live="polite">
      {deposit ? <span>{label('security')}</span> : <span>{chosen.length} {label('periods')}<small>{periods(chosen)}</small></span>}<strong>{euro(cents)}</strong>
    </div>
    {!deposit && chosen.length>120 && <p role="alert">{label('tooManyMonths')}</p>}
    {error && <p role="alert" className="rent-warning">{label(error)}</p>}
    <div className="modal-actions">
      <button type="button" className="ghost" disabled={busy} onClick={confirm && !error ? ()=>setConfirm(false) : close}>
        {label(confirm && !error ? 'backPayment' : 'cancel')}</button>
      <button key={String(confirm)} type="button" className="rent-primary" onClick={submit}
        disabled={busy || !account || invalid || cents>999999999999 || (!!error && error!=='verifyReceipt')}>
        {label(confirm ? 'confirmPayment' : 'continuePayment')} · {euro(cents)}
      </button>
    </div>
  </Modal>;
}

export default function RentalPayment({ registry, initial, label, close, saved }) {
  const [contract,setContract] = useState(initial.contract);
  const [search,setSearch] = useState('');
  const unitFor = c=>registry.units.find(u=>u.property_id===c.property_id);
  if (contract) return <PaymentForm {...{ registry, contract, label, close, saved }}
    unit={unitFor(contract)} month={initial.month} chooseAgain={!initial.contract ? ()=>setContract(null) : null} />;
  const matches = (registry.contracts || []).filter(c=>c.tenant_id && c.first_due)
    .map(c=>({ c,unit:unitFor(c) })).filter(({c,unit})=>[c.tenant,unit.name,unit.complex,unit.external_id,...(c.plates||[])]
      .join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  return <Modal isOpen title={label('collect')} className="rent-modal" onClose={close}>
    <h2>{label('collect')}</h2>
    <input className="payment-search" type="search" aria-label={label('search')} placeholder={label('findContract')}
      value={search} onChange={e=>setSearch(e.target.value)} />
    {!matches.length && <p>{label('noResults')}</p>}
    {matches.map(({c,unit})=><button type="button" className="payment-option" key={c.id} onClick={()=>setContract(c)}>
      <strong>{c.tenant} · {unit.name}</strong>
      <small>{[unit.complex,unit.external_id,dayLabel(c.start_date)+' – '+(c.end_date?dayLabel(c.end_date):label('openEnded'))].filter(Boolean).join(' · ')}</small>
    </button>)}
  </Modal>;
}
