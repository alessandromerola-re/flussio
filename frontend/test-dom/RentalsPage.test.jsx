import React from 'react';
import { fireEvent, screen, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { render } from './helpers/moduleRender.jsx';
import { api } from '../src/services/api.js';
import RentalsPage from '../src/pages/RentalsPage.jsx';
import itLabels from '../src/i18n/it.json';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => itLabels[key] || key }) }));
vi.mock('../src/services/api.js', () => ({ api: {
  getRentals: vi.fn(), saveRentalParty: vi.fn(), saveRentalUnit: vi.fn(),
} }));
const parties = [
  { id: 1, kind: 'person', role: 'owner', first_name: 'Ada', last_name: 'Test' },
  { id: 2, kind: 'company', role: 'both', business_name: 'Prova SRL' },
];
const unit = { property_id: 8, name: 'Box 12', external_id: 'IMM-000008', kind: 'garage',
  complex: 'Parco Esempio', building: 'A/1', unit_number: '12', is_active: true,
  shares: [{ party_id: 1, share: '100.0000' }], revision: 1 };
const registry = { parties, units: [unit], available: [{ id: 9, name: 'Box 13', external_id: 'IMM-000009' }] };
const setup = (modules = {}) => render(<MemoryRouter><RentalsPage /></MemoryRouter>, { modules });
const fill = (control, value) => fireEvent.change(control, { target: { value } });
const button = name => screen.getByRole('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
  api.getRentals.mockResolvedValue(registry);
});

it('links an existing unit, adds a second owner and keeps decimal input', async () => {
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'Aggiungi immobile' }));
  fill(screen.getByRole('combobox', { name: 'Immobile' }), '9');
  fireEvent.click(button(/Scegli dall’elenco/));
  fill(screen.getByRole('combobox', { name: 'Proprietario' }), '1');
  fill(screen.getByLabelText('Quota (%)'), '62,5');
  fireEvent.click(button(/Scegli dall’elenco/));
  fill(screen.getAllByRole('combobox', { name: 'Proprietario' })[1], '2');
  fill(screen.getAllByLabelText('Quota (%)')[1], '37,5');
  expect(screen.getByText('Totale 100%')).toBeTruthy();
  api.saveRentalUnit.mockResolvedValue(registry);
  fireEvent.click(button('Salva'));
  await screen.findByText('Immobile salvato.');
  expect(api.saveRentalUnit).toHaveBeenCalledWith(undefined, expect.objectContaining({
    property_id: 9, shares: [{ party_id: 1, share: '62,5' }, { party_id: 2, share: '37,5' }],
  }));
});

it('creates an owner without losing the new unit draft and switches person/company fields', async () => {
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'Aggiungi immobile' }));
  fireEvent.click(button('Crea nuovo'));
  fill(screen.getByLabelText('Nome immobile'), 'Box 7');
  fireEvent.click(button(/Nuovo proprietario/));
  const dialog = within(screen.getByRole('dialog', { name: 'Nuovo proprietario' }));
  expect(dialog.getByLabelText('Nome')).toBeTruthy();
  expect(dialog.getByLabelText('Cognome')).toBeTruthy();
  fill(dialog.getByRole('combobox', { name: 'Soggetto' }), 'company');
  expect(dialog.queryByLabelText('Cognome')).toBeNull();
  fill(dialog.getByLabelText('Ragione sociale'), 'Nuova SRL');
  api.saveRentalParty.mockResolvedValue({ ...registry, saved_id: 3, parties: [...parties, {
    id: 3, kind: 'company', role: 'owner', business_name: 'Nuova SRL',
  }] });
  fireEvent.click(dialog.getByRole('button', { name: 'Salva' }));
  await waitFor(() => expect(screen.getByLabelText('Quota (%)').value).toBe('100'));
  expect(screen.getByLabelText('Nome immobile').value).toBe('Box 7');
  expect(screen.getByRole('combobox', { name: 'Proprietario' }).value).toBe('3');
  expect(api.saveRentalParty).toHaveBeenCalledWith(undefined, expect.objectContaining({ kind: 'company', business_name: 'Nuova SRL' }));
  expect(api.saveRentalUnit).not.toHaveBeenCalled();
});

it('shows a conflict without discarding changes', async () => {
  setup();
  fireEvent.click(await screen.findByText('Box 12'));
  fill(screen.getByLabelText('Numero o interno'), '13');
  api.saveRentalUnit.mockRejectedValueOnce({ code: 'RENTAL_STALE' });
  fireEvent.click(button('Salva'));
  expect((await screen.findByRole('alert')).textContent).toContain('Un altro operatore');
  expect(screen.getByLabelText('Numero o interno').value).toBe('13');
  expect(api.saveRentalUnit).toHaveBeenCalledWith(8, expect.objectContaining({ revision: 1 }));
});

it('searches by owner, filters tenants and respects read-only access', async () => {
  setup({ real_estate: 'read_only' });
  await screen.findByText('Box 12');
  expect(screen.queryByText('Aggiungi immobile')).toBeNull();
  fill(screen.getByRole('searchbox'), 'Ada parco');
  fireEvent.click(screen.getByText('Box 12'));
  expect(screen.getByLabelText('Numero o interno').matches(':disabled')).toBe(true);
  expect(screen.queryByText('Salva')).toBeNull();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button(/Anagrafiche/));
  fill(screen.getByLabelText('Filtra'), 'tenant');
  expect(screen.getByText('Prova SRL')).toBeTruthy();
  expect(screen.queryByText('Test Ada')).toBeNull();
});
