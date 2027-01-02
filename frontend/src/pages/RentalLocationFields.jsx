import { useState } from 'react';
import { unitKinds } from '../icons/studio/UnitKindIcon.jsx';
import { RentalUnitSelect } from '../components/RentalUnit.jsx';
import { keyOf, locationOptions, unitName } from '../utils/rentalLocations.js';

function Choice({ field, value, options, onChange, label, maxLength }) {
  const [typing, setTyping] = useState(false);
  const selected = options.find(option => keyOf(option) === keyOf(value));
  const manual = typing || !options.length || (value && !selected);
  return <div className="rent-choice">
    <label>{label(field==='building' ? 'buildingName' : field)}
      {manual ? <input value={value || ''} maxLength={maxLength} onChange={e => onChange(e.target.value)} />
        : <select value={selected || ''} onChange={e => {
          if (e.target.selectedOptions[0].dataset.create) {
            setTyping(true);
            onChange('');
          } else onChange(e.target.value);
        }}>
          <option value="">{label('select')}</option>
          {options.map(option => <option key={option} value={option}>{option}</option>)}
          <option data-create="true" value="__new_option__">＋ {label('add_' + field)}</option>
        </select>}
    </label>
    {manual && options.length > 0 && <button type="button" className="rent-text" onClick={() => {
      setTyping(false);
      if (!selected) onChange('');
    }}>{label('backToList')}</button>}
  </div>;
}

export default function RentalLocationFields({ item, units, values, field, patch, label, writable,
  link, manualName, setManualName, editShared, setEditShared }) {
  const editing = Boolean(item.property_id);
  const showShared = !link && (!editing || editShared);
  const [autoAddress, setAutoAddress] = useState(!editing || !item.address);
  const options = locationOptions(units, values);
  const suggested = unitName(values, label);
  const manualAddress = address => { setAutoAddress(!address); patch({ address }); };
  function choose(field, value) {
    const next = { ...values, [field]: value };
    if (field === 'complex' && keyOf(values.complex) !== keyOf(value)) next.building = '';
    if (showShared && autoAddress) {
      const addresses = locationOptions(units, next).address;
      next.address = addresses.length === 1 ? addresses[0] : '';
    }
    patch(next);
  }
  const locationKey = keyOf(values.complex);
  return <>
    <label>{label('kind')}
      <RentalUnitSelect kind={values.kind}>
        <select value={values.kind} onChange={event => patch({ kind: event.target.value })}>
          {unitKinds.map(kind => <option key={kind} value={kind}>{label(kind)}</option>)}
        </select>
      </RentalUnitSelect>
    </label>
    <Choice field="complex" value={values.complex} options={options.complex}
      onChange={v => choose('complex', v)} label={label} maxLength={160} />
    <Choice key={'building-' + locationKey} field="building" value={values.building} options={options.building}
      onChange={v => choose('building', v)} label={label} maxLength={80} />
    {field('lane', { maxLength: 80 })}
    {editing && item.building && !item.lane && <small className="rent-wide rent-note">{label('checkLane')}</small>}
    {field('unit_number', { maxLength: 40 })}
    {editing && writable && !editShared && <div className="rent-wide rent-shared">
      {suggested && suggested !== item.name && <span>{label('suggestion')} <b>{suggested}</b></span>}
      <button type="button" className="rent-text" onClick={() => setEditShared(true)}>{label('editShared')}</button>
    </div>}
    {showShared && <>
      {editing && <p className="rent-wide rent-note">{label('sharedHint')}</p>}
      <div className="rent-choice">
        <label>{label('name')}
          <input required maxLength={200} placeholder={label('unitExample')}
            value={manualName ? values.name ?? '' : suggested}
            onChange={e => { setManualName(true); patch({ name: e.target.value }); }} />
        </label>
        {manualName ? <button type="button" className="rent-text" disabled={!suggested}
          onClick={() => setManualName(false)}>{label('useSuggestion')}{suggested && ' · ' + suggested}</button> :
          <small>{label('autoHint')}</small>}
      </div>
      <Choice key={'address-' + locationKey + '-' + keyOf(values.building)} field="address" value={values.address}
        options={options.address} onChange={manualAddress} label={label} maxLength={300} />
      {editing && <button className="rent-text rent-wide" type="button" onClick={() => {
        patch({ name: item.name, address: item.address });
        setManualName(true);
        setEditShared(false);
        setAutoAddress(!item.address);
      }}>{label('keepShared')}</button>}
    </>}
  </>;
}
