import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { RentalUnitProvider } from '../src/components/RentalUnit.jsx';
import RentalPayment from '../src/pages/RentalPayment.jsx';
import RentalHandovers from '../src/pages/RentalHandovers.jsx';
import { OutflowForm, OperationDialog } from '../src/pages/RentalOutflows.jsx';
import { ReceiptAmount } from '../src/pages/RentalTotals.jsx';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));

const label = key => key;
const kinds = node => [...node.querySelectorAll('[data-unit-kind]')].map(icon => icon.dataset.unitKind);
const unit = { property_id: 8, name: 'Unit 8', kind: 'office' };
const lines = [{ month: '2027-01', cents: 8000 }];
const receipt = { id: 1, code: '2027-TEST-TEST', cents: 8000, method: 'cash', issued_on: '2027-01-02',
  snapshot: { unit: unit.name, unit_kind: 'shop', property_id: 8, tenant: 'Demo', lines } };

it('keeps the active unit through collection and review, with separate icons for other arrears', () => {
  const contract = { id: 1, property_id: 8, tenant_id: 1, tenant: 'Demo', first_due: '2027-01',
    start_date: '2027-01-01', monthly_rent: '80', deposit: '100' };
  const registry = { today: '2027-01-02', units: [unit], receipts: [], payment_accounts: [{ id: 1, type: 'cash' }] };
  const positions = [{ contract, unit, lines }, { contract: { id: 2, tenant_id: 1 }, lines,
    unit: { property_id: 9, name: 'Unit 9', kind: 'garage' } }];
  render(<RentalPayment {...{ registry, positions, label }} initial={{contract}} />);
  const dialog = screen.getByRole('dialog');
  expect(kinds(dialog)).toEqual(['office', 'garage']);
  fireEvent.click(screen.getByRole('button', { name: 'security' }));
  expect(kinds(dialog)).toEqual(['office']);
  fireEvent.click(screen.getByRole('button', { name: /continuePayment/ }));
  expect(screen.getByText('reviewPayment')).toBeTruthy();
  expect(kinds(dialog)).toEqual(['office']);
});

it('distinguishes issued, legacy and opening entries in a mixed handover without marking the total', () => {
  const previous = { ...receipt, id: 2, code: '2026-ABCD-EFGH', snapshot: { ...receipt.snapshot, unit_kind: undefined } };
  const carry = { ...previous, id: 3, carry: true, code: 'SI-3' };
  const registry = { receipts: [receipt, previous, carry], can_adjust_month: true, operator_id: 1,
    handovers: [{ id: 4, receipt_ids: [1,2,3], cents: 24000, status: 'pending', prepared_at: '2027-01-02T10:00:00Z' }] };
  const {container} = render(<RentalUnitProvider units={[unit]}>
    <RentalHandovers {...{ registry, label }} initial={4} />
  </RentalUnitProvider>);
  expect(kinds(container)).toEqual(['shop','other','office']);
  expect(kinds(screen.getByRole('dialog'))).toEqual(['shop','other','office']);
});

it.each(['expense','reverse','refund'])('shows the receipt type in %s review', kind => {
  const initial = { ...receipt, kind: kind==='refund' ? 'deposit' : 'rent' };
  render(<OutflowForm registry={{operator_id: 1}} {...{ kind, initial, label }} />);
  expect(kinds(screen.getByRole('dialog'))).toEqual(['shop']);
  if (kind==='expense') fireEvent.change(screen.getByLabelText('outAmount'), {target:{value:'10'}});
  if (kind!=='refund') fireEvent.change(screen.getByLabelText('operationReason'), {target:{value:'Demo'}});
  fireEvent.click(screen.getByRole('button', {name:/continuePayment/}));
  expect(screen.getByText('outReview')).toBeTruthy();
  expect(kinds(screen.getByRole('dialog'))).toEqual(['shop']);
});

it('uses the saved kind in cash details and in both the interactive and printed operation', () => {
  const open = vi.fn();
  const entry = { kind: 'expense', issued_on: receipt.issued_on, created_at: '2027-01-02T10:00:00Z',
    items: [{ receipt_id: 1, lines, cents: 1000 }], cents: 1000 };
  render(<RentalUnitProvider units={[unit]}>
    <ReceiptAmount {...{receipt, open, label}} cents={receipt.cents} />
    <OperationDialog {...{entry, open, label}} registry={{receipts:[receipt]}} />
  </RentalUnitProvider>);
  expect(kinds(document.querySelector('.rent-total-receipt'))).toEqual(['shop']);
  expect(kinds(document.querySelector('.rent-print-sheet'))).toEqual(['shop']);
  const row = screen.getByRole('button',{name:/Unit 8.*Demo/});
  expect(kinds(row)).toEqual(['shop']);
  fireEvent.click(row);
  expect(open).toHaveBeenCalledWith(receipt);
});
