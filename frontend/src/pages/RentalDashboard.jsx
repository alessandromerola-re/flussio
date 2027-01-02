import { useMemo, useState } from 'react';
import AppIcon from '../components/AppIcon.jsx';
import RentalUnit from '../components/RentalUnit.jsx';
import { balance, dayLabel, euro, periods, totalCents } from '../utils/rentalReceipts.js';
import { managerTasks, reconcileRentals } from '../utils/rentalReconciliation.js';
import { unitLocation } from './RentalForms.jsx';

function ReviewGroup({ title, rows, amount, children }) {
  const [expanded,setExpanded]=useState(false);
  const caption=<><span>{title}</span>{amount!=null && <b>{euro(amount)}</b>}
    <span className="rd-count">{rows.length}</span></>;
  if (!rows.length) return <div className="rd-empty">{caption}</div>;
  return <details className="rd-group" onToggle={e=>setExpanded(e.currentTarget.open)}>
    <summary>{caption}<AppIcon name="chevron" size={16}/></summary>
    <div className="rd-list">{(expanded || rows.length<=25) && children}</div>
  </details>;
}

function Action({ title, hint, amount, onClick }) {
  const content=<><span><b>{title}</b>{hint && <small>{hint}</small>}</span>
    {amount!=null && <strong>{euro(amount)}</strong>}</>;
  return onClick ? <button type="button" className="rd-action" onClick={onClick}>{content}<AppIcon name="caret-right" size={17} /></button>
    : <div className="rd-action">{content}</div>;
}

function DocumentRow({ item, label, openReceipt, inspect }) {
  const {receipt:r, operation:op, posting, reason}=item;
  const doc=r || op;
  const ref=doc?.movement_id || posting?.id;
  const title=[doc?.code || posting?.code,r?.snapshot.unit,op?.owner_name].filter(Boolean).join(' · ');
  const hint=[reason && label(reason),doc && dayLabel(doc.issued_on),r?.snapshot.tenant,item.account?.name,
    r?.carry && r.snapshot.source, r?.reversed && label('reversed'),
    op && label('op_'+op.kind),ref && label('movement')+' #'+ref,
    posting && label('rdPosted')+' '+euro(posting.cents),
    posting?.entries.map(e=>'#'+e.account_id+' '+euro(e.direction==='in'?e.cents:-e.cents)).join(', '),
    posting && doc && posting.code!==doc.code && posting.code,
    reason==='checkLink' && !posting && label('rdMissingPosting')].filter(Boolean).join(' · ');
  return <Action title={r ? <RentalUnit receipt={r}>{title}</RentalUnit> : title} hint={hint} amount={item.cents ?? doc?.cents}
    onClick={r?()=>openReceipt(r):op?()=>inspect(op):null}/>;
}

function Priorities({ registry, tasks, report, label, openUnit, openContract, navigate, openReceipt, inspect }) {
  const {pending,incomplete,expiring,history,ended,anomalies}=tasks;
  const {issues}=report;
  const heading=p=><RentalUnit kind={p.unit.kind}>{p.unit.name} · {p.contract.tenant || label('unknownTenant')}</RentalUnit>;
  const contractLink=p=>p.contract.first_due && p.contract.tenant_id
    ? ()=>openContract(p.contract) : ()=>openUnit(p.unit);
  const names=new Map((registry.operators || []).map(o=>[o.id,o.name]));
  const senders=new Map(registry.receipts.map(r=>[r.operator_id,r.operator_name]));
  return <section className="rent-panel rd-priorities" aria-label={label('rdPriorities')}>
    <h3><AppIcon name="clock" size={20} /> {label('rdPriorities')}</h3>
    <ReviewGroup title={label('pendingCash')} rows={pending} amount={totalCents(pending)}>
      {pending.map(h=><Action key={h.id} title={label('handover')+' #'+h.id} amount={h.cents}
        hint={names.get(h.sender_id) || senders.get(h.sender_id) || '#'+h.sender_id}
        onClick={()=>navigate('cash',{batchId:h.id})}/>)}
    </ReviewGroup>
    <ReviewGroup title={label('rdExceptions')} rows={[...issues,...anomalies]}>
      {issues.map((item,i)=>item.handover
        ? <Action key={i} title={label(item.reason)+' · #'+item.handover.id} onClick={()=>navigate('cash','pendingCash')}/>
        : <DocumentRow key={i} {...{item,label,inspect,openReceipt}}/>)}
      {anomalies.map(p=><Action key={'c'+p.contract.id} title={heading(p)}
        hint={label(p.reason)} onClick={contractLink(p)}/>)}
    </ReviewGroup>
    <ReviewGroup title={label('toComplete')} rows={incomplete}>
      {incomplete.map(u=><Action key={u.property_id} title={<RentalUnit kind={u.kind}>{u.name}</RentalUnit>} hint={unitLocation(u)}
        onClick={()=>openUnit(u)}/>)}
    </ReviewGroup>
    <ReviewGroup title={label('rdExpiring')} rows={expiring}>
      {expiring.map(p=><Action key={p.contract.id} title={heading(p)}
        hint={dayLabel(p.contract.end_date)} onClick={contractLink(p)}/>)}
    </ReviewGroup>
    <ReviewGroup title={label('rdHistory')} rows={history}>
      {history.map(p=>p.carry
        ? <Action key={'si'+p.carry.id} title={<RentalUnit id={p.carry.snapshot.property_id}>SI-{p.carry.id} · {p.carry.snapshot.unit}</RentalUnit>}
          hint={label('carryTitle')+' · '+label('openingDraft')} amount={p.carry.cents}
          onClick={()=>navigate('opening',{carryId:p.carry.id})}/>
        : <Action key={p.contract.id} title={heading(p)}
          hint={label(p.contract.opening.status==='draft'?'openingDraft':'toCheck')+' · '+periods(p.lines)}
          onClick={()=>navigate('opening',p.contract.id)}/>)}
    </ReviewGroup>
    <ReviewGroup title={label('endedDue')} rows={ended} amount={totalCents(ended)}>
      {ended.map(p=><Action key={p.contract.id} title={heading(p)} hint={periods(p.lines)}
        amount={p.cents} onClick={contractLink(p)}/>)}
    </ReviewGroup>
  </section>;
}

const groups=['rents','deposits','linked','included','reverse','refund','expense','payout'];
function Value({ title, cents, warn }) {
  return <div className={'rd-value'+(warn?' rd-warn':'')}>
    <span>{title}</span><b>{cents==null?'—':euro(cents)}</b>
  </div>;
}

function Reconciliation({ report, registry, scope, label, openReceipt, inspect }) {
  const [selected,setSelected]=useState('');
  const accounts=report.accounts.filter(a=>!scope || a.method===scope);
  const account=accounts.find(a=>String(a.id)===selected);
  const totals=account || (scope?report[scope]:report.totals);
  const rows=report.rows.filter(row=>account ? row.account.id===account.id : !scope || row.account.method===scope);
  const gap=totals.gap || totals.custodyGap;
  const residuals=rows.filter(({receipt:r})=>r && !r.reversed && balance(r)>0);
  const holders=new Map((registry.operators || []).map(o=>[o.id,o.name]));
  for (const h of registry.handovers || []) {
    if (h.status==='received' && h.resolved_name && !holders.has(h.resolved_by)) holders.set(h.resolved_by,h.resolved_name);
  }
  return <section className="rent-panel rd-journal" aria-label={label('rdReconcile')}>
    <div className="rd-heading"><h3><AppIcon name="arrows-left-right" size={20} /> {label('rdReconcile')}</h3>
      <select aria-label={label('account')} value={selected} onChange={e=>setSelected(e.target.value)}>
        <option value="">{label(scope==='bank'?'rdBank':scope==='cash'?'cash':'rdAllAccounts')}</option>
        {accounts.map(a=><option key={a.id} value={a.id}>{a.name} · #{a.id}</option>)}
      </select>
    </div>
    <div key={selected} className="rd-breakdown">
      {groups.map(key=>{
        const lines=rows.filter(row=>row.kind===key);
        if (!lines.length) return null;
        return <ReviewGroup key={key} title={label('rd_'+key)} rows={lines} amount={totalCents(lines)}>
          {lines.map(item=><DocumentRow key={(item.receipt || item.operation).id}
            {...{item,label,inspect,openReceipt}}/>)}
        </ReviewGroup>;
      })}
      {!rows.length && <p className="rd-help">{label('rdEmpty')}</p>}
    </div>
    <div className="rd-results">
      <Value title={label('rdExpected')} cents={totals.expected}/>
      <ReviewGroup title={label('rdCustody')} rows={residuals} amount={totals.custody}>
        {residuals.map(({receipt:r,account:a})=>{
          const holder=r.holder_id ?? r.operator_id;
          const name=holders.get(holder) || (holder===r.operator_id?r.operator_name:'#'+holder);
          const hint=[a.name,r.method==='cash' && name,r.pending && label('reserved'),
            r.kind==='deposit' && label('security')].filter(Boolean).join(' · ');
          return <Action key={r.id} title={<RentalUnit receipt={r}>{r.code} · {r.snapshot.unit}</RentalUnit>} hint={hint} amount={balance(r)}
            onClick={()=>openReceipt(r)}/>;
        })}
      </ReviewGroup>
      <Value title={label('rdJournal')} cents={totals.journal}/>
      {!!totals.custodyGap && <Value title={label('rdCustodyGap')} cents={totals.custodyGap} warn/>}
      <Value title={label('rdGap')} cents={totals.gap} warn={gap || !report.known}/>
    </div>
    <p className="rd-help">{label(report.known?'rdScope':'rdUnavailable')}</p>
  </section>;
}

export default function RentalDashboard(props) {
  const {registry,positions,label,navigate,refresh}=props;
  const tasks=useMemo(()=>managerTasks(registry,positions),[registry,positions]);
  const report=useMemo(()=>reconcileRentals(registry),[registry]);
  const [scope,setScope]=useState('');
  const funds=(registry.receipts || []).filter(r=>!r.reversed);
  const remaining=predicate=>funds.filter(predicate).reduce((s,r)=>s+balance(r),0);
  const links=[
    ['cashInCare',report.cash.custody,'cash'],
    ['heldDeposits',remaining(r=>r.kind==='deposit'),'receipts'],
    ['toPay',totalCents(registry.owner_due),'statements'],
    ['missingShares',remaining(r=>r.missing_shares),'statements'],
  ];
  return <div className="rd-board">
    <div className="rd-heading">
      <h2>{label('dailyReview')} <small>{dayLabel(registry.today)}</small></h2>
      <button type="button" className="rent-text" onClick={refresh}>
        <AppIcon name="recurring" size={16}/>{label('rdRefresh')}
      </button>
    </div>
    <section className="rd-summary" aria-label={label('rdFunds')}>
      {['','cash','bank'].map(key=>{
        const bucket=key?report[key]:report.totals;
        return <button key={key} type="button" aria-pressed={scope===key} onClick={()=>setScope(key)}>
          <span><AppIcon name={key === 'cash' ? 'cash-register' : key === 'bank' ? 'bank' : 'wallet'} /> {label(key==='cash'?'cash':key==='bank'?'rdBank':'rdFunds')}</span>
          <strong>{euro(bucket.custody)}</strong>
        </button>;
      })}
      <div className={report.ok?'rd-good':'rd-attention'} role="status">
        <span><AppIcon name={report.ok ? 'check-circle' : 'warning'} /> {label('rdReconcile')}</span>
        <strong>{label(report.ok?'rdMatched':report.known?'toCheck':'rdNoData')}</strong>
      </div>
    </section>
    <div className="rd-columns">
      <div>
        <Priorities {...props} {...{tasks,report}}/>
        <section className="rent-panel rd-links" aria-label={label('rdShortcuts')}>
          <h3><AppIcon name="arrow-square-out" size={20} /> {label('rdShortcuts')}</h3>
          {links.map(([key,amount,target])=><Action key={key} title={label(key)} amount={amount}
            onClick={()=>navigate(target,key)}/>)}
          <p className="rd-help">{label('distinctAmounts')}</p>
        </section>
      </div>
      <Reconciliation key={scope} {...props} {...{report,scope}}/>
    </div>
  </div>;
}
