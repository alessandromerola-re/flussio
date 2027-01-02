import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { RentalUnitProvider } from '../src/components/RentalUnit.jsx';
import { DirectoryRow } from '../src/components/SharedDirectory.jsx';
import RentalContractEditor from '../src/pages/RentalContractEditor.jsx';
import { UnitEditor } from '../src/pages/RentalForms.jsx';
import { PartyProfile } from '../src/pages/RentalOverview.jsx';
import { directoryIndex } from '../src/utils/directory.js';
import labels from '../src/i18n/it.json';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => labels[key] || key }) }));

const label = key => labels['rentals.' + key];
const person = { id: 8, role: 'both', kind: 'company', business_name: 'Inquilino' };
const home = { property_id: 1, kind: 'apartment', name: 'Unità 1', shares: [{ party_id: 8, share: 100 }] };
const box = { property_id: 2, kind: 'garage', name: 'Unità 2', shares: [], parent_property_id: 1 };
const office = { property_id: 3, kind: 'office', name: 'Unità 3', shares: [] };
const registry = { today: '2027-01-02', parties: [person], units: [home, box, office], available: [] };
const props = { registry, label, close: vi.fn() };
const renderInRentals = node => render(<MemoryRouter>
  <RentalUnitProvider units={registry.units}>{node}</RentalUnitProvider>
</MemoryRouter>);
const kind = element => element.querySelector('[data-unit-kind]')?.dataset.unitKind;
const change = (input, value) => fireEvent.change(input, { target: { value } });

it('decorates the shared directory only for rental units, never for finance rows or people', () => {
  const index = directoryIndex(registry);
  const row = { item: home, label, index, isUnits: true };
  const view = render(<DirectoryRow {...row}/>);
  expect(kind(view.container)).toBeUndefined();
  view.rerender(<DirectoryRow {...row} rentals/>);
  expect(kind(view.container)).toBe('apartment');
  view.rerender(<DirectoryRow index={index} label={label} item={person} rentals/>);
  expect(kind(view.container)).toBeUndefined();
});

it('keeps the secondary unit distinct when its parent is changed or cleared', () => {
  renderInRentals(<UnitEditor {...props} item={box} writable/>);
  const parent = screen.getByRole('combobox', { name: label('parentUnit') });
  expect(kind(parent.parentElement)).toBe('apartment');
  change(parent, '3');
  expect(kind(parent.parentElement)).toBe('office');
  expect(kind(parent)).toBeUndefined();
  change(parent, '');
  expect(kind(parent.parentElement)).toBeUndefined();
  expect(kind(screen.getByRole('heading', { name: box.name }))).toBe('garage');
});

it('shows each dependent unit with its own icon on the parent record', () => {
  renderInRentals(<UnitEditor {...props} item={home}/>);
  expect(kind(screen.getByRole('heading', { name: home.name }))).toBe('apartment');
  expect(kind(screen.getByText(/Unità 2 ·/, { selector: 'p span' }).closest('p'))).toBe('garage');
});

it('tracks the selected property in both the native contract picker and the review', () => {
  renderInRentals(<RentalContractEditor {...props} item={{}} writable/>);
  const unit = screen.getByRole('combobox', { name: label('unit') });
  expect(kind(unit.parentElement)).toBeUndefined();
  change(unit, '2');
  expect(kind(unit.parentElement)).toBe('garage');
  change(unit, '3');
  expect(kind(unit.parentElement)).toBe('office');
  expect(kind(unit)).toBeUndefined();
  change(screen.getByLabelText(label('tenant')), '8');
  change(screen.getByLabelText(label('start_date')), '2027-02-01');
  change(screen.getByLabelText(label('rentEuro')), '70');
  fireEvent.click(screen.getByRole('button', { name: label('continuePayment') }));
  expect(kind(screen.getByRole('dialog', { name: label('contractReview') }))).toBe('office');
});

it('distinguishes properties owned and rented by the same contact', () => {
  const contract = { id: 9, tenant_id: 8, property_id: 3, start_date: '2026-01-01' };
  renderInRentals(<PartyProfile {...props} person={person} positions={[{ contract, unit: office, lines: [] }]}/>);
  expect(kind(screen.getByText(home.name).closest('p'))).toBe('apartment');
  expect(kind(screen.getByText(/Unità 3 ·/).closest('section'))).toBe('office');
});
