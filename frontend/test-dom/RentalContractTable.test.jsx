import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import RentalRegister from '../src/pages/RentalRegister.jsx';
import { balances } from '../src/utils/rentalBalances.js';
import itLabels from '../src/i18n/it.json';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'it' } }) }));
const label = key => itLabels['rentals.' + key];
const unit = { property_id: 8, name: 'Box 021', kind: 'garage',
  shares: [{ party_id: 1, share: 50 }, { party_id: 2, share: 50 }] };
const contract = { id: 21, property_id: 8, tenant_id: 3, tenant: 'Collaudo021 Inquilino Con Denominazione Molto Lunga',
  start_date: '2027-01-01', end_date: '2027-02-28', first_due: '2027-01', monthly_rent: '12345.60',
  prices: [{ kind: 'rate', month: '2027-02', amount: '12345.68' }] };
const registry = { today: '2027-01-02', units: [unit], contracts: [contract], receipts: [],
  parties: [{ id: 1, role: 'owner', last_name: 'Demo' }, { id: 2, role: 'owner', last_name: 'Test' }] };

function setup(tab, owner = '') {
  const props = { registry, positions: balances(registry), label, vacancy: { badge: () => null }, year: 2027,
    tab, owner, selectedRow: '8/21', setOther: vi.fn(), openContract: vi.fn(), profile: vi.fn() };
  render(<RentalRegister {...props} />);
  const region = screen.getByRole('region', { name: label(tab) });
  return { ...props, region, table: within(region).getByRole('table') };
}

// The first cell spans four columns in the totals and just one for each lease.
function checkLabels(table) {
  const headings = within(table).getAllByRole('columnheader').map(th => th.textContent.trim());
  for (const row of table.querySelectorAll('tbody tr, tfoot tr')) {
    const labels = within(row).getAllByRole('cell').map(cell => cell.dataset.label);
    expect(labels).toEqual(headings.slice(row.cells[0].colSpan));
  }
}

it.each(['contracts', 'statements'])('keeps the %s labels, amounts and keyboard actions on a single table', async tab => {
  const user = userEvent.setup();
  const { region, table, openContract, profile } = setup(tab);
  expect(region.classList.contains('rent-contracts')).toBe(true);
  const row = table.tBodies[0].rows[0];
  const lease = within(row).getByRole('button', { name: /Box 021/ });
  const tenant = within(row).getByRole('button', { name: contract.tenant });
  region.focus();
  await user.tab();
  expect(document.activeElement).toBe(lease);
  await user.keyboard('{Enter}');
  expect(openContract).toHaveBeenCalledWith(contract);
  await user.tab();
  expect(document.activeElement).toBe(tenant);
  await user.keyboard('{Enter}');
  expect(profile).toHaveBeenCalledWith(contract.tenant_id);
  checkLabels(table);
  expect(row.cells[3].dataset.label).toBe('Canone mensile 01/2027');
  expect(row.cells[3].textContent).toMatch(/^12\.345,60/);
  expect(row.cells[4].textContent).toMatch(/^24\.691,28/);
  fireEvent.change(screen.getByLabelText('Mese di riferimento'), { target: { value: '2' } });
  checkLabels(table);
  expect(row.cells[3].dataset.label).toBe('Canone mensile 02/2027');
  expect(row.cells[3].textContent).toMatch(/^12\.345,68/);
});

it('updates the contract labels for the cross-year view', () => {
  const { table } = setup('contracts');
  fireEvent.change(screen.getByLabelText(label('contractScope')), { target: { value: 'all' } });
  checkLabels(table);
  expect(table.tBodies[0].rows[0].cells[3].dataset.label).toBe(label('priceSchedule'));
  expect(table.tBodies[0].rows[0].cells[4].dataset.label).toBe(label('allArrears'));
});

it('labels both forecast totals when an owner is selected', () => {
  const { table } = setup('statements', '1');
  checkLabels(table);
  const totals = table.tFoot.rows[0].cells;
  expect(totals[1].dataset.label).toBe('Canone intero');
  expect(totals[1].textContent).toContain('24.691,28');
  expect(totals[2].dataset.label).toBe('Quota prevista');
  expect(totals[2].textContent).toContain('12.345,64');
});

it('leaves the twelve-month register outside the contract layout', () => {
  const { region, table } = setup('register');
  expect(region.classList.contains('rent-contracts')).toBe(false);
  expect(table.tBodies[0].rows[0].cells).toHaveLength(14);
});
