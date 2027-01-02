import AppIcon from '../components/AppIcon.jsx';
import RentalUnit, { RentalUnitSelect } from '../components/RentalUnit.jsx';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api.js';
import { Editor, PartyEditor, partyName, unitLocation, useForm } from './RentalForms.jsx';
import { requestKey } from '../utils/rentalReceipts.js';
import RentalLeaseFigures, { LeaseStatus } from './RentalLeaseFigures.jsx';
import { rentAt } from '../utils/rentalRegister.js';
import { overlappingLeases } from '../utils/rentalContractSummary.js';

const decimal = n => String(n ?? '').replace('.', ',');
const monthLabel = m => m ? m.slice(5, 7) + '/' + m.slice(0, 4) : '—';
const dateLabel = d => d ? d.split('-').reverse().join('/') : '—';
const toPlates = s => (s || '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean);
const unitTitle = u => [u.name, unitLocation(u), u.external_id].filter(Boolean).join(' · ');
const amountField = { inputMode: 'decimal', pattern: '[0-9]{1,10}([.,][0-9]{1,2})?', maxLength: 13 };

function Equipment({ field, label }) {
  const count = { type: 'number', min: 0, max: 999, step: 1 };
  return <>
    {field('deposit', { ...amountField, placeholder: '0,00' })}
    {field('plateList', { placeholder: 'AA123BB, CD456EF', maxLength: 660 })}
    {field('keys_given', count)}
    {field('remotes_given', count)}
    <p className="rent-wide rent-note">{label('depositHint')}</p>
  </>;
}

function Summary({ item, label, euro }) {
  return <dl className="rent-wide lease-summary">
    <div><dt>{label('leaseStart')}</dt><dd>{dateLabel(item.start_date)}</dd></div>
    <div><dt>{label('leaseEnd')}</dt><dd>{item.end_date ? dateLabel(item.end_date) : label('openEnded')}</dd></div>
    <div><dt>{label('first_due')}</dt><dd>{monthLabel(item.first_due)}</dd></div>
    <div><dt>{label('initialRent')}</dt><dd>{euro(item.monthly_rent)}</dd></div>
    <div><dt>{label('depositShort')}</dt><dd>{euro(item.deposit)}</dd></div>
    <div><dt>{label('plateShort')}</dt><dd>{item.plates?.join(', ') || '—'}</dd></div>
    <div><dt>{label('equipment')}</dt><dd>{item.keys_given} · {item.remotes_given}</dd></div>
  </dl>;
}

function ContractReview({ action, values, item, registry, label, euro, fromBook, cutoff, removing }) {
  const creating=action==='create';
  const unit=registry.units.find(u=>u.property_id===Number(values.property_id));
  const tenant=registry.parties.find(p=>p.id===Number(values.tenant_id));
  const proposed = creating ? {...values, first_due:values.first_due || values.start_date.slice(0,7)} : {...item};
  if (creating || action==='details') Object.assign(proposed,{
    plates:toPlates(values.plateList), deposit:values.deposit || 0,
    keys_given:values.keys_given || 0, remotes_given:values.remotes_given || 0,
  });
  if (action==='term') proposed.end_date=values.end_date;
  const price = action==='rate' || action==='exception';
  let previous, next;
  if (price) {
    const prices=item.prices.filter(p=>p.kind!==action || p.month!==values.month);
    if (!removing) prices.push({month:values.month,kind:action,amount:values.amount.replace(',','.')});
    previous=rentAt(item,values.month,action==='exception');
    next=rentAt({...item,prices},values.month,action==='exception');
  }
  return <>
    <div className="rent-wide lease-title">
      <strong>{tenant ? partyName(tenant)+' · #'+tenant.id : item.tenant}</strong>
      {unit && <RentalUnit kind={unit.kind}>{unitTitle(unit)}</RentalUnit>}
      <b>{label(creating ? 'newContract' : 'action_'+action)}</b>
    </div>
    <Summary item={proposed} {...{label,euro}}/>
    {creating && proposed.first_due>values.start_date.slice(0,7) &&
      <p className="rent-wide rent-warning">{label('excludedMonths')}</p>}
    {creating && fromBook && <p className="rent-wide rent-note">
      <b>{label('openingCutoff')} · {monthLabel(cutoff)}</b> · {label('openingDraftHint')}
    </p>}
    {action==='term' && <p className="rent-wide rent-note">
      {label('leaseEnd')} · {item.end_date ? dateLabel(item.end_date) : label('openEnded')} → {values.end_date ? dateLabel(values.end_date) : label('openEnded')}
    </p>}
    {price && <div className="rent-wide lease-title">
      <b>{label('from_'+action)} {monthLabel(values.month)}</b>
      <span>{label('priorAmount')} · {euro(previous/100)}</span>
      <strong>{label('leaseUpdatedRent')} · {euro(next/100)}</strong>
      {removing && <span>{label('undo_'+action)}</span>}
      <small>{label(action+'Hint')}</small>
    </div>}
    {!creating && <div className="rent-wide lease-title">{label('reason')} · {values.reason}</div>}
    <p className="rent-wide rent-note">{label('leaseReviewNote')}</p>
  </>;
}

function History({ item, label, euro, locale }) {
  function describe(action, value) {
    if (action === 'term') return value ? dateLabel(value) : label('openEnded');
    if (action === 'details') return [euro(value.deposit), value.plates.join(', ') || '—',
      label('keys_given') + ' ' + value.keys_given, label('remotes_given') + ' ' + value.remotes_given].join(' · ');
    return value == null ? label('restored') : euro(value);
  }
  return <details className="rent-wide rent-cadastre">
    <summary>{label('history')} ({item.history.length})</summary>
    <ol className="lease-history">
      {item.history.map(({ action, user_id, operator_name, at, meta }) => {
        const type = action.split('.')[1];
        return <li key={meta.revision}>
          <strong>{label('action_' + type)} {meta.month && monthLabel(meta.month)}</strong>
          <small>{new Date(at).toLocaleString(locale,{timeZone:'Europe/Rome'})} · {operator_name || label('operator')} #{user_id ?? '—'}</small>
          {type === 'create' ? <>
            <span>{dateLabel(meta.start_date)} – {meta.end_date ? dateLabel(meta.end_date) : label('openEnded')} · {euro(meta.monthly_rent)}</span>
            <span>{describe('details', meta)}</span>
          </> : <span>{describe(type, meta.before)} → {describe(type, meta.after)}</span>}
          {meta.reason && <span>{meta.reason}</span>}
        </li>;
      })}
    </ol>
  </details>;
}

export default function RentalContractEditor({ registry, setRegistry, label, item, position, close, saved, writable, selectedMonth, collect }) {
  const { i18n } = useTranslation();
  const locale = i18n?.language === 'en' ? 'en-GB' : 'it-IT';
  const euro = value => new Intl.NumberFormat(locale, { style:'currency', currency:'EUR' }).format(Number(String(value ?? 0).replace(',','.')));
  const editing = Boolean(item.id);
  const [fromBook,setFromBook]=useState(false);
  const [cutoff,setCutoff]=useState('2027-01');
  const [adding, setAdding] = useState(false);
  const [action, setAction] = useState(editing ? '' : 'create');
  const [remove, setRemove] = useState(false);
  const units = registry.units.filter(u => u.is_active !== false);
  const tenants = registry.parties.filter(p => p.role !== 'owner')
    .sort((a,b) => partyName(a).localeCompare(partyName(b),locale));
  const { values, field, change, patch } = useForm({
    property_id: item.property_id || (units.length === 1 ? units[0].property_id : ''),
    tenant_id: item.tenant_id || '', start_date: '', first_due: '', end_date: item.end_date || '',
    monthly_rent: '', deposit: decimal(item.deposit), plateList: (item.plates || []).join(', '),
    keys_given: item.keys_given ?? 0, remotes_given: item.remotes_given ?? 0,
    month: selectedMonth || '', amount: '', reason: '',
  }, label);
  const manager = registry.can_adjust_month === true;
  const first = item.first_due?.slice(0,7);
  const last = item.end_date?.slice(0,7);
  const price = action === 'rate' || action === 'exception';
  const current = price && values.month && values.month >= first && (!last || values.month <= last);
  const scheduled = current && item.prices.find(p => p.month === values.month && p.kind === action);
  const canRemove = scheduled && manager;
  function choose(next, month = selectedMonth || '') {
    setRemove(false);
    setAction(next);
    patch({ month, amount: '', reason: '' });
  }
  const submit = async () => {
    const { property_id, tenant_id, start_date, end_date, monthly_rent, first_due, deposit,
      keys_given, remotes_given, plateList, month, amount, reason } = values;
    const items = { deposit, keys_given, remotes_given, plates: toPlates(plateList) };
    const changes = action === 'term' ? { end_date: end_date || null } :
      action === 'details' ? items : { month, amount, remove: Boolean(canRemove && remove) };
    const payload = editing ? { action, revision: item.revision, reason, ...changes } :
      { property_id, tenant_id, start_date, end_date: end_date || null, first_due: first_due || start_date.slice(0,7),
        monthly_rent, ...items };
    if (!editing && fromBook) payload.opening={company_id:registry.company_id,cutoff,request_key:requestKey()};
    const result = await api.saveRentalContract(item.id, payload);
    saved(result, editing ? (price ? month : null) : payload.first_due);
  };
  const warningId = useId();
  const overlaps = action === 'create' || action === 'term'
    ? overlappingLeases(registry.contracts, {
        id: item.id, property_id: values.property_id,
        start_date: editing ? item.start_date : values.start_date, end_date: values.end_date,
      })
    : [];
  const conflict = overlaps.length > 0;
  const dateProps = { type:'date', max:'9999-12-31', 'aria-describedby': conflict ? warningId : undefined };
  const endField = <>
    {field('end_date', { ...dateProps, min: [item.start_date || values.start_date || '1900-01-01', item.first_due || ''].sort().at(-1) })}
    {conflict && <div id={warningId} className="rent-wide lease-conflict" role="alert">
      <strong>{label('leaseOverlap')}</strong>
      <ul>{overlaps.map(c => <li key={c.id}>
        {c.start_date ? dateLabel(c.start_date) : label('leaseUnknownStart')} – {c.end_date ? dateLabel(c.end_date) : label('openEnded')}
      </li>)}</ul>
      {label('leaseOverlapHint')}
    </div>}
  </>;
  return <>
    <Editor key={action} writable={writable || (!action && !!collect)} {...{ close, label }} title={label(editing ? 'contract' : 'newContract')}
      preview={action && <ContractReview {...{action,values,item,registry,label,euro,fromBook,cutoff}} removing={Boolean(canRemove && remove)}/>}
      save={submit} inspect={!action} blocked={conflict || (!editing && (!units.length || !tenants.length))}>
      {!editing ? <>
        <label className="rent-wide">{label('unit')}
          <RentalUnitSelect id={values.property_id}>
            <select required value={values.property_id} onChange={e => change('property_id',e.target.value)}>
              <option value="">{label('select')}</option>
              {units.map(u => <option key={u.property_id} value={u.property_id}>{unitTitle(u)}</option>)}
            </select>
          </RentalUnitSelect>
        </label>
        <div className="rent-wide lease-tenant">
          <label>{label('tenant')}
            <select required value={values.tenant_id} onChange={e => change('tenant_id',e.target.value)}>
              <option value="">{label('select')}</option>
              {tenants.map(p => <option key={p.id} value={p.id}>{partyName(p)} · {p.tax_id || p.vat_number || '#' + p.id}</option>)}
            </select>
          </label>
          <button type="button" className="rent-text" onClick={() => setAdding(true)}><AppIcon name="plus" size={18} /> {label('newTenant')}</button>
        </div>
        {field('start_date', { ...dateProps, required:true, min:'1900-01-01' })}
        {endField}
        {field('monthly_rent', { ...amountField, required:true, caption:'rentEuro', placeholder:'60,00' })}
        {field('first_due', { type:'month', min:values.start_date.slice(0,7) || '1900-01', max:values.end_date.slice(0,7) || '9999-12' })}
        <p className="rent-wide rent-note">{label('openingHint')}</p>
        <label className="rent-wide opening-from-book">
          <input type="checkbox" checked={fromBook} onChange={event=>setFromBook(event.target.checked)}/>
          {label('openingFromBook')}
        </label>
        {fromBook && <>
          <label>{label('openingCutoff')}<input required type="month" min="1900-01" max="9999-12"
            value={cutoff} onChange={event=>setCutoff(event.target.value)}/></label>
          <p className="rent-note">{label('openingDraftHint')}</p>
        </>}
        <details className="rent-wide rent-cadastre">
          <summary>{label('leaseExtras')}</summary>
          <div className="rent-fields"><Equipment {...{ field,label }} /></div>
        </details>
      </> : <>
        <div className="rent-wide lease-title">
          <strong>{item.tenant}</strong>
          <div><LeaseStatus contract={item} today={registry.today} label={label}/></div>
          <RentalUnit id={item.property_id}>{unitTitle(registry.units.find(u => u.property_id === item.property_id))}</RentalUnit>
          {selectedMonth && <b>{monthLabel(selectedMonth)} · {euro(rentAt(item,selectedMonth)/100)}</b>}
        </div>
        {!action && <>
          {collect && <button className="rent-wide rent-primary" type="button" onClick={collect}>{label('collect')}</button>}
          <RentalLeaseFigures {...{registry,label,position}}/>
          <Summary {...{ item,label,euro }} />
          {writable && <div className="rent-wide lease-actions">
            {['rate', ...(manager ? ['exception'] : []), 'term', 'details'].map(key =>
              <button type="button" key={key} className={key === 'rate' && !collect ? 'rent-primary' : 'ghost'}
                onClick={() => choose(key)}>{label('action_' + key)}</button>)}
          </div>}
          {item.prices?.length > 0 && <div className="rent-wide lease-prices">
            <h3>{label('priceSchedule')}</h3>
            {item.prices.map(p => <div key={p.kind+p.month}>
              <span>{label('from_' + p.kind)} {monthLabel(p.month)}</span>
              <strong>{euro(p.amount)}</strong>
              {writable && manager && <button className="rent-text" type="button" onClick={() => choose(p.kind,p.month)}>{label('editPrice')}</button>}
            </div>)}
          </div>}
          {item.history && <History {...{ item,label,euro,locale }} />}
        </>}
        {action && <>
          <div className="rent-wide rent-line">
            <h3>{label('action_' + action)}</h3>
            <button type="button" className="rent-text" onClick={() => choose('')}>{label('backContract')}</button>
          </div>
          {price && <>
            {field('month',{ type:'month', caption:'from_' + action, min:first, max:last || '9999-12', required:true,
              onChange:e => { setRemove(false); change('month',e.target.value); } })}
            {field('amount',{ ...amountField, caption:'newAmount', required:!remove, disabled:remove })}
            <p className="rent-wide rent-note" aria-live="polite">
              {current && <strong>{label('priorAmount')} {euro(rentAt(item,values.month,action === 'exception')/100)}. </strong>}
              {label(action + 'Hint')}
            </p>
            {canRemove && <label className="rent-wide lease-remove">
              <input type="checkbox" checked={remove} onChange={e => setRemove(e.target.checked)} />
              {label('undo_' + action)}
            </label>}
          </>}
          {action === 'term' && <>
            <p className="rent-note">{label('start_date')} {dateLabel(item.start_date)}<br/>{label('wholeMonths')}</p>
            {endField}
          </>}
          {action === 'details' && <Equipment {...{ field,label }} />}
          {field('reason',{ required:true, maxLength:300, wide:true })}
        </>}
      </>}
    </Editor>
    {adding && <PartyEditor registry={registry} item={{role:'tenant'}} tenantOnly {...{ label,writable }} close={() => setAdding(false)}
      saved={result => { setRegistry(result); change('tenant_id',result.saved_id); setAdding(false); }} />}
  </>;
}
