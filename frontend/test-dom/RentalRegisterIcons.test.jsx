import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { RentalUnitProvider } from '../src/components/RentalUnit.jsx';
import RentalDashboard from '../src/pages/RentalDashboard.jsx';
import RentalLedger from '../src/pages/RentalLedger.jsx';
import RentalOpening from '../src/pages/RentalOpening.jsx';
import { ContractMatches } from '../src/pages/RentalSearch.jsx';
import { registerRows } from '../src/utils/rentalRegister.js';

const label = key => key;
const kinds = node => [...node.querySelectorAll('[data-unit-kind]')].map(icon => icon.dataset.unitKind);
const today = '2027-01-02';
const units = [
  { property_id: 8, name: 'Box 12', kind: 'office' },
  { property_id: 9, name: 'Box 12', kind: 'land' },
];
const contracts = units.map(({ property_id }, i) => ({
  property_id, id: i+1, tenant_id: 12, tenant: 'Demo', start_date: '2027-01-01',
  first_due: '2027-01', monthly_rent: '50',
}));
const registry = { today, units, contracts, parties: [], owner_due: [], receipts: [] };
const positions = units.map((unit, i) => ({ unit, contract: contracts[i], lines: [] }));

it('preserves all monthly cells and follows the selected unit even with duplicate names', () => {
  const rows = registerRows(registry, 2027, {}, label);
  const props = { registry, rows, label, positions, filtered: positions, paid: new Map(), year: 2027,
    locale: 'it-IT', euro: new Intl.NumberFormat('it-IT'), vacancy: { badge: () => null }, setSelectedRow: vi.fn() };
  const {container, rerender} = render(<RentalLedger {...props} selectedRow="8/1" />);
  expect(kinds(container.querySelector('tbody'))).toEqual(['office','land']);
  for (const row of container.querySelectorAll('tbody tr')) expect(row.cells).toHaveLength(14);
  rerender(<RentalLedger {...props} semester="second" selectedRow="9/2" />);
  expect(container.querySelector('tbody tr').cells).toHaveLength(8);
  expect(kinds(container.querySelector('.ledger-detail'))).toEqual(['land']);
  rerender(<RentalLedger {...props} byUnit selectedRow="9/2" />);
  expect(kinds(container.querySelector('.ledger-picker'))).toEqual(['land']);
  expect(container.querySelectorAll('.ledger-month')).toHaveLength(12);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '8/1' } });
  expect(props.setSelectedRow).toHaveBeenCalledWith('8/1');
});

it('keeps the correct contract target on search and unit type in opening balances and their print portal', () => {
  const choose = vi.fn();
  const {container, rerender} = render(<ContractMatches {...{positions, today, label, choose}} />);
  expect(kinds(container)).toEqual(['office','land']);
  fireEvent.click(screen.getAllByRole('button')[1]);
  expect(choose).toHaveBeenCalledWith(contracts[1]);
  const carry = { id: 3, status: 'confirmed', period: 'deposit', cents: 100, updated_at: today,
    details: { gross: 100, returned: 0 }, snapshot: { unit: 'Box 12', property_id: 9, distribution: [] } };
  rerender(<RentalUnitProvider units={units}>
    <RentalOpening registry={{...registry, can_adjust_month: true, carryovers: [carry]}}
      positions={positions} label={label} search="" />
  </RentalUnitProvider>);
  expect(kinds(container)).toEqual(['office','land']);
  fireEvent.click(screen.getByRole('button',{name:'carryTitle'}));
  expect(kinds(container)).toEqual(['land']);
  fireEvent.click(screen.getByRole('button',{name:'carryReport'}));
  expect(kinds(document.querySelector('.rent-print-sheet'))).toEqual(['land']);
});

it('keeps dashboard totals neutral and distinguishes active units from receipt snapshots', () => {
  const receipt = { id: 1, code: '2027-TEST-TEST', issued_on: today, method: 'cash', account_id: 5, movement_id: 42, cents: 100,
    snapshot: { unit: 'Box 12', property_id: 8, unit_kind: 'garage', lines: [] } };
  const {container} = render(<RentalUnitProvider units={units}>
    <RentalDashboard registry={{...registry, receipts: [receipt]}} positions={positions} label={label} />
  </RentalUnitProvider>);
  expect(kinds(container.querySelector('.rd-summary'))).toEqual([]);
  expect(kinds(container.querySelector('.rd-priorities'))).toEqual(['office','land']);
  expect(kinds(container.querySelector('.rd-breakdown'))).toEqual(['garage']);
  expect(kinds(container.querySelector('.rd-results'))).toEqual(['garage']);
});
