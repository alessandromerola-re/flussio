import { createContext, useContext, useMemo } from 'react';
import UnitKindIcon from '../icons/studio/UnitKindIcon.jsx';
import '../styles/rentalUnit.css';

const UnitKinds = createContext(null);

// The register already respects company membership and operator permissions.
// Keep its index local to this instance of the rental module, including portals.
export function RentalUnitProvider({ units, children }) {
  const kinds = useMemo(() => new Map(units
    .filter(unit => unit.property_id != null)
    .map(unit => [String(unit.property_id), unit.kind])), [units]);
  return <UnitKinds.Provider value={kinds}>{children}</UnitKinds.Provider>;
}

export default function RentalUnit({ id, kind, receipt, size = 18, children }) {
  const kinds = useContext(UnitKinds);
  // A receipt describes the unit at issue time. Only opening balances
  // (which are not receipts) may resolve a live unit via their property id.
  const currentId = receipt?.carry ? receipt.snapshot?.property_id : id;
  const type = receipt && !receipt.carry ? receipt.snapshot?.unit_kind : kind ?? kinds?.get(String(currentId));
  const icon = <UnitKindIcon kind={type} size={size}/>;
  if (children == null) return icon;
  return <span className="rental-unit-label">{icon}<span>{children}</span></span>;
}

// Native select/options keep the OS picker, keyboard and screen-reader labels.
// An empty choice is a prompt, not an unknown unit.
export function RentalUnitSelect({ id, kind, size = 24, children }) {
  const selected = Boolean(kind || id);
  return <span className="rent-kind-select">
    {selected && <RentalUnit {...{ id, kind, size }}/>}
    {children}
  </span>;
}
