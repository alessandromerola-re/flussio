import { useId, useLayoutEffect, useRef, useState } from 'react';
import AppIcon from '../components/AppIcon.jsx';
import { rentalPaths } from '../utils/rentalPaths.js';

const icons = {
  overview: 'dashboard', register: 'notebook', units: 'buildings', parties: 'address-book',
  contracts: 'file-text', receipts: 'receipt', cash: 'cash-register', statements: 'reports',
  opening: 'clock-counter-clockwise',
};

// Keep the active destination visible on deep links, browser Back and rotation.
// Only scroll the rail, never the document or a dialog opened from this page.
export default function RentalSections({ tab, manager, registry, label, switchTab }) {
  const id = useId();
  const rail = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const list = rail.current;
    function align() {
      if (expanded) return;
      const active = list.querySelector('[aria-pressed="true"]');
      const available = list.clientWidth;
      setOverflow(list.scrollWidth > available + 1);
      if (!active || !available) return;
      const left = active.offsetLeft - list.scrollLeft;
      if (left < 0 || left + active.offsetWidth > available) {
        list.scrollLeft = active.offsetLeft - (available - active.offsetWidth) / 2;
      }
    }
    align();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(align);
    observer.observe(list);
    for (const item of list.children) observer.observe(item);
    return () => observer.disconnect();
  }, [tab, expanded, manager, registry.units.length, registry.parties.length,
    registry.rentals_only, registry.can_view_statements, registry.can_manage_contracts]);

  function visible(key) {
    if (key==='overview') return manager;
    if (registry.rentals_only && key==='statements') return registry.can_view_statements;
    if (registry.rentals_only && key==='opening') return registry.can_manage_contracts;
    return true;
  }

  return <div className={'rent-navigation' + (expanded ? ' is-expanded' : '')}>
    <div className="rent-sections" id={id} role="group" aria-label={label('title')} ref={rail}>
      {Object.keys(rentalPaths).filter(visible).map(key =>
        <button key={key} type="button" aria-pressed={tab === key}
          onClick={() => { setExpanded(false); switchTab(key); }}>
          <AppIcon name={icons[key]} size={20} />
          {label(key)}
          {['units','parties'].includes(key) && <span>{registry[key].length}</span>}
        </button>)}
    </div>
    {(overflow || expanded) && <button className="rent-all-sections" type="button"
      title={label('allSections')} aria-label={label('allSections')} aria-expanded={expanded}
      aria-controls={id} onClick={() => setExpanded(value => !value)}>
      <AppIcon name={expanded ? 'caret-up' : 'squares-four'} />
    </button>}
  </div>;
}
