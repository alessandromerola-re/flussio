import AppIcon from '../components/AppIcon.jsx';
import RentalUnit, { RentalUnitSelect } from '../components/RentalUnit.jsx';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import RentalLocationFields from './RentalLocationFields.jsx';
import { unitName } from '../utils/rentalLocations.js';
import Modal from '../components/Modal.jsx';

import { partyName, unitLocation } from '../utils/directory.js';
export { partyName, unitLocation };

export function useForm(initial, label) {
  const [values, setValues] = useState(initial);
  const change = (key, value) => setValues(old => ({ ...old, [key]: value }));
  function field(key, options = {}) {
    const { choices, wide, caption = key, ...props } = options;
    const input = {
      value: values[key] ?? '',
      onChange: e => change(key, e.target.value),
      ...props,
    };
    return <label key={key} className={wide ? 'rent-wide' : undefined}>
      {label(caption)}
      {choices ? <select {...input}>{choices.map(c => <option value={c} key={c}>{label(c)}</option>)}</select>
        : <input {...input} />}
    </label>;
  }
  return { values, change, field, patch: values => setValues(old => ({ ...old, ...values })) };
}

export function Editor({ title, titleIcon, writable, close, save, label, children, blocked = false, inspect = false, preview }) {
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    if (busy || blocked || inspect || !writable) return;
    if (preview && !checking) {
      setChecking(true);
      return;
    }
    if (checking && (event.type !== 'click' || event.detail > 1)) return;
    setBusy(true);
    setError('');
    try {
      await save();
    } catch (reason) {
      setError(reason.code?.startsWith('RENTAL_') ? reason.code : 'saveError');
      setBusy(false);
    }
  }
  return <Modal key={String(checking)} isOpen title={checking ? label('contractReview') : title} onClose={close} className="rent-modal" closeOnOverlay={false} dismissible={!busy}>
    <h2>{titleIcon || <AppIcon name={checking ? 'shield-check' : inspect || !writable ? 'eye' : 'pencil-simple'} size={23} />} {checking ? label('contractReview') : title}</h2>
    <form onSubmit={submit}>
      <fieldset disabled={busy || !writable} className="rent-fields">{checking ? preview : children}</fieldset>
      {error && <p className="rent-warning" role="alert">{label(error)}</p>}
      <div className="modal-actions">
        <button className="ghost" type="button" onClick={close} disabled={busy}>{label(writable && !inspect ? 'cancel' : 'close')}</button>
        {checking && <button type="button" className="ghost" disabled={busy}
          onClick={()=>{setChecking(false); setError('');}}>{label('backPayment')}</button>}
        {writable && !inspect && (checking ?
          <button type="button" className="rent-primary" onClick={submit} disabled={busy || blocked}>
            <AppIcon name="check-circle" size={18} /> {label(busy ? 'saving' : 'confirmLease')}
          </button> :
          <button className="rent-primary" type="submit" disabled={busy || blocked}>
            <AppIcon name={preview ? 'arrow-right' : 'floppy-disk'} size={18} /> {label(busy ? 'saving' : preview ? 'continuePayment' : 'save')}
          </button>)}
      </div>
    </form>
  </Modal>;
}

export function PartyEditor({ registry, item, label, writable, close, saved, ownerOnly = false, tenantOnly = false }) {
  const admin = registry?.directory_admin === true;
  const limited = !admin && Boolean(item.id);
  const choices=registry?.directory_choices || [];
  const [selection,setSelection]=useState(item.choice_id ? String(item.choice_id) : '');
  const [confirmed,setConfirmed]=useState(false);
  const owners=tenantOnly ? (registry?.parties || []).filter(p=>p.role==='owner') : [];
  const existingOwner=owners.find(p=>selection==='owner-'+p.id);
  const selected=choices.find(c=>String(c.id)===selection);
  const {choice_id,...initial}=item;
  const { values, field, patch } = useForm({ kind:'person', role:admin ? 'owner' : 'tenant', ...initial,
    ...(selected ? {phone:selected.phone,email:selected.email} : {}) }, label);
  const pending=admin && item.id && !item.contact_id;
  const contracts=pending ? (registry.contracts || []).filter(c=>c.tenant_id===item.id) : [];
  const receipts=pending ? (registry.receipts || []).filter(r=>contracts.some(c=>c.id===r.contract_id)) : [];
  const review=Boolean(selected || selection==='detach' || (pending && selection==='create'));
  const name=values.kind==='company' ? values.business_name : [values.last_name,values.first_name].filter(Boolean).join(' ');
  const same=(a,b)=>a?.trim() && a.trim().toLowerCase()===b?.trim().toLowerCase();
  const possible=!item.id && !selected && [...choices,...(registry?.parties || [])].some(c=>
    same(name,c.name || partyName(c)) || (values.kind==='person' && same([values.first_name,values.last_name].join(' '),c.name)) || same(values.email,c.email) || same(values.phone,c.phone));
  const choose=e=>{
    const value=e.target.value;
    const c=choices.find(row=>String(row.id)===value);
    setSelection(value);
    setConfirmed(false);
    patch({phone:c?.phone || item.phone || '',email:c?.email || item.email || ''});
  };
  const submit = async () => {
    if (existingOwner) {
      saved(await api.saveRentalParty(existingOwner.id,{revision:existingOwner.revision,add_tenant:true}));
      return;
    }
    const {revision,phone,email,delivery_address}=values;
    const directory=selected ? {action:'link',id:selected.id,version:selected.version}
      : selection==='detach' ? {action:'detach',id:item.contact_id}
      : selection==='create' || possible && admin ? {action:'create'} : undefined;
    const payload=limited ? {revision,phone,email,delivery_address} : {...values,directory};
    const data = await api.saveRentalParty(item.id,payload);
    saved(data);
  };
  return <Editor {...{ writable, close, label }} title={label(item.id ? 'party' : ownerOnly ? 'newOwner' : tenantOnly ? 'newTenant' : 'newParty')} save={submit}
    blocked={existingOwner ? !confirmed : Boolean((review || possible) && !confirmed || possible && !admin || selection && !selected && !['create','detach'].includes(selection))}>
    {!limited && !item.contact_id && (choices.length>0 || pending || owners.length>0) && <div className="rent-wide directory-panel">
      <label>{label('contactSource')}
        <select value={selection} onChange={choose}>
          <option value="">{label(pending ? 'deferContact' : 'createContact')}</option>
          {pending && <option value="create">{label('createContact')}</option>}
          {owners.length>0 && <optgroup label={label('reuseOwner')}>
            {owners.map(p=><option key={p.id} value={'owner-'+p.id}>{partyName(p)} · #{p.id}</option>)}
          </optgroup>}
          {choices.map(c=><option key={c.id} value={c.id}>{c.name} · {c.phone || c.email || '#'+c.id}</option>)}
        </select>
      </label>
      {pending && <p>{label('contracts')} · {contracts.length} · {label('receipts')} · {receipts.length}</p>}
      {selected && <>
        <p>{label('currentContact')} · {[selected.name,selected.phone,selected.email].filter(Boolean).join(' · ')}</p>
        {item.id && <p>{label('rentalContact')} · {[partyName(item),item.phone,item.email].filter(Boolean).join(' · ')}</p>}
        <small>{label('directoryHint')}</small>
      </>}
    </div>}
    {existingOwner ? <label className="rent-wide directory-confirm">
      <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} />
      {label('reuseOwner')} · {partyName(existingOwner)}
    </label> : <>
    {admin && item.contact_id && <div className="rent-wide rent-linked">
      <span>{label('sharedContact')} · #{item.contact_id}</span>
      <button type="button" className="rent-text" onClick={()=>{setSelection(selection ? '' : 'detach');setConfirmed(false);}}>
        {label(selection ? 'cancel' : 'detachContact')}</button>
    </div>}
    {limited && <strong className="rent-wide">{partyName(item)}</strong>}
    {!limited && <>
    {field('kind', { caption: 'kindParty', choices: ['person', 'company'] })}
    {admin && field('role', { choices: ownerOnly ? ['owner', 'both'] : tenantOnly ? ['tenant','both'] : ['owner', 'tenant', 'both'] })}
    {values.kind === 'person' ? <>
      {field('first_name', { required: true, maxLength: 100 })}
      {field('last_name', { required: true, maxLength: 100 })}
    </> : field('business_name', { required: true, wide: true, maxLength: 200 })}
    </>}
    {admin && <>
    {field('tax_id', { maxLength: 16 })}
    {field('vat_number', { inputMode: 'numeric', maxLength: 11 })}
    {field('fiscal_address', { wide:true, maxLength:300 })}
    {item.address && <div className="rent-wide rent-note">{label('legacyAddress')} · {item.address}</div>}
    </>}
    {field('phone', { type: 'tel', maxLength: 40, readOnly:Boolean(selected && !admin) })}
    {field('email', { type: 'email', maxLength: 254, readOnly:Boolean(selected && !admin) })}
    {field('delivery_address', { wide: true, maxLength: 300 })}
    {possible && <p role="status" className="rent-wide rent-warning">{label('RENTAL_CONTACT_REVIEW')}</p>}
    {(review || possible && admin) && <label className="rent-wide directory-confirm">
      <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} />
      {label(selected ? 'confirmDirectory' : selection==='detach' ? 'confirmDetach' : 'confirmDistinct')}
    </label>}
    </>}
  </Editor>;
}

function Ownership({ shares, owners, change, addParty, label, writable }) {
  const patch = (index, key, value) => change('shares', shares.map((s, i) => i === index ? { ...s, [key]: value } : s));
  const add = () => change('shares', [...shares, { party_id: '', share: shares.length ? '' : '100' }]);
  const total = shares.reduce((sum, s) => sum + Math.round((Number(String(s.share).replace(',', '.')) || 0) * 10000), 0);
  return <div className="rent-wide rent-ownership">
    <div className="rent-line"><h3>{label('owners')}</h3>
      {shares.length > 0 && <strong className={total === 1000000 ? 'rent-ok' : 'rent-check'} aria-live="polite">
        {label('total')} {(total / 10000).toLocaleString('it-IT', { maximumFractionDigits: 4 })}%
      </strong>}
    </div>
    {!shares.length && <p className="rent-note">{label('ownerPending')}</p>}
    {shares.map((s, i) => <div key={i} className="rent-share">
      <label>{label('owner')}
        <select required value={s.party_id} onChange={event => patch(i, 'party_id', Number(event.target.value) || '')}>
          <option value="">{label('select')}</option>
          {owners.map(p => <option key={p.id} value={p.id} disabled={shares.some((other, j) => i !== j && other.party_id === p.id)}>
            {partyName(p)}{p.tax_id || p.vat_number ? ' · ' + (p.tax_id || p.vat_number) : ''}
          </option>)}
        </select>
      </label>
      <label>{label('share')}
        <input required inputMode="decimal" maxLength={8} value={s.share}
          onChange={event => patch(i, 'share', event.target.value)} />
      </label>
      {writable && <button type="button" className="ghost" aria-label={label('remove') + ' ' + (i + 1)}
        onClick={() => change('shares', shares.filter((_, j) => i !== j))}><AppIcon name="close" size={18} /></button>}
    </div>)}
    {writable && <div className="rent-line rent-add">
      {owners.length > shares.length && <button type="button" className="ghost" onClick={add}><AppIcon name="plus" size={18} /> {label('addOwner')}</button>}
      <button type="button" className="rent-text" onClick={addParty}><AppIcon name="plus" size={18} /> {label('newOwner')}</button>
    </div>}
  </div>;
}

export function UnitEditor({ item, registry, setRegistry, label, writable, saved, close }) {
  const [creating, setCreating] = useState(false);
  const editing = Boolean(item.property_id);
  const [manualName, setManualName] = useState(editing);
  const [editShared, setEditShared] = useState(false);
  const { values, change, field, patch } = useForm({ kind: 'garage', ...item,
    ...(item.choice_id ? {property_id:item.choice_id} : {}),
    shares: (item.shares || []).map(s => ({ ...s, share: String(Number(s.share)).replace('.', ',') })),
    cadastral_income: String(item.cadastral_income ?? '').replace('.', ','),
  }, label);
  const available = registry.available;
  const [link, setLink] = useState(!editing && available.length > 0);
  const owners = registry.parties.filter(p => p.role !== 'tenant').sort((a, b) => partyName(a).localeCompare(partyName(b), 'it'));
  function added(data) {
    setRegistry(data);
    const next = { party_id: data.saved_id, share: values.shares.length ? '' : '100' };
    change('shares', [...values.shares, next]);
    setCreating(false);
  }
  const submit = async () => {
    const payload = { ...values, property_id: link ? values.property_id : undefined };
    const name = manualName ? values.name : unitName(values, label);
    if (!editing && !link) payload.name = name;
    if (editing && editShared) {
      payload.property_edit = { name, address: values.address,
        previous: { name: item.name, address: item.address ?? null } };
    }
    const data = await api.saveRentalUnit(item.property_id, payload);
    saved(data);
  };
  return <>
    <Editor {...{ writable, close, label }} title={editing ? item.name : label('newUnit')} save={submit}
      titleIcon={editing && <RentalUnit kind={values.kind} size={23}/>}>
      {editing ? <div className="rent-wide rent-linked">
        <span>{[item.external_id, item.address].filter(Boolean).join(' · ')}</span>
        {!registry.rentals_only && <Link to={'/registry/properties/' + item.property_id}>{label('openProperty')} <AppIcon name="arrow-right" size={18} /></Link>}
      </div> : <>
        {available.length > 0 && <div className="rent-tabs rent-wide">
          <button type="button" aria-pressed={link} onClick={() => setLink(true)}>{label('existing')}</button>
          <button type="button" aria-pressed={!link} onClick={() => setLink(false)}>{label('create')}</button>
        </div>}
        {link ? <label className="rent-wide">{label('unit')}
          <RentalUnitSelect kind={values.property_id ? values.kind : undefined}>
            <select required value={values.property_id ?? ''} onChange={e => change('property_id', Number(e.target.value) || '')}>
              <option value="">{label('select')}</option>
              {available.map(p => <option value={p.id} key={p.id}>{[p.name, p.external_id, p.address].filter(Boolean).join(' · ')}</option>)}
            </select>
          </RentalUnitSelect>
        </label> : null}
      </>}
      <RentalLocationFields units={registry.units}
        {...{ item, values, field, patch, label, writable, link, manualName, setManualName, editShared, setEditShared }} />
      <details className="rent-wide rent-cadastre" open={Boolean(values.parent_property_id)}>
        <summary>{label('dependencies')}</summary>
        <div className="rent-fields">
          <label>{label('parentUnit')}
            <RentalUnitSelect id={values.parent_property_id}>
              <select value={values.parent_property_id || ''} onChange={e=>patch({
                parent_property_id:Number(e.target.value)||null, linked_from:e.target.value ? registry.today : null
              })}>
                <option value="">{label('standalone')}</option>
                {registry.units.filter(u=>u.property_id!==item.property_id).map(u=>
                  <option key={u.property_id} value={u.property_id}>{u.name} · {u.external_id}</option>)}
              </select>
            </RentalUnitSelect>
          </label>
          {values.parent_property_id && field('linked_from',{type:'date',required:true})}
          <small className="rent-wide rent-note">{label('parentHint')}</small>
          {editing && registry.units.filter(u=>u.parent_property_id===item.property_id).map(u=>
            <p className="rent-wide" key={u.property_id}>
              <RentalUnit kind={u.kind}>{u.name} · {u.external_id} · {u.linked_from}</RentalUnit>
            </p>)}
        </div>
      </details>
      <Ownership {...{ label, owners, change, writable }} shares={values.shares} addParty={() => setCreating(true)} />
      {(editing || values.shares.length>0) && <div className="rent-wide">
        {field('shares_from',{type:'month',min:'1900-01'})}
        <small className="rent-note">{label('ownershipHelp')}</small>
        {!!item.ownership?.length && <details className="rent-cadastre"><summary>{label('shareHistory')}</summary>
          {item.ownership.map(p=><p key={p.month}>
            <b>{p.month==='1900-01' ? label('openingShares') : p.month.slice(5)+'/'+p.month.slice(0,4)}</b> ·{' '}
            {p.shares.map(s=>{const party=registry.parties.find(a=>a.id===s.party_id);
              return (party ? partyName(party) : '#'+s.party_id)+' '+Number(s.share)+'%';
            }).join(', ') || label('ownerPending')}
          </p>)}
        </details>}
      </div>}
      <details className="rent-wide rent-cadastre" open={Boolean(item.cadastral_code || item.sheet)}>
        <summary>{label('cadastre')}</summary>
        <div className="rent-fields">
          {field('municipality', { maxLength: 160 })}
          {field('cadastral_code', { maxLength: 4, placeholder: 'A001' })}
          {['section', 'sheet', 'parcel', 'subunit', 'category'].map(k => field(k, { maxLength: 24 }))}
          {field('cadastral_income', { inputMode: 'decimal', placeholder: '0,00' })}
        </div>
      </details>
    </Editor>
    {creating && <PartyEditor registry={registry} item={{}} ownerOnly {...{ label, writable }} saved={added} close={() => setCreating(false)} />}
  </>;
}
