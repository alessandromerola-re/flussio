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
  getRentals: vi.fn(), saveRentalContract: vi.fn(), saveRentalParty: vi.fn(), saveRentalUnit: vi.fn(),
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

it('starts on the annual register, keeps separate tenants and never presents plans as payments', async () => {
  const year = new Date().getFullYear();
  api.getRentals.mockResolvedValueOnce({ ...registry, company_name: 'Example A', contracts: [
    { id: 2, property_id: 8, tenant: 'First tenant', start_date: (year - 1) + '-04-01', end_date: year + '-03-31', monthly_rent: '60.00' },
    { id: 3, property_id: 8, tenant: 'Second tenant', start_date: year + '-04-01', end_date: null, monthly_rent: '80.00' },
  ] });
  setup();
  await screen.findByText('First tenant');
  expect(screen.getByText('Second tenant')).toBeTruthy();
  expect(screen.getByText(/Example A/)).toBeTruthy();
  expect(button('Registro').getAttribute('aria-pressed')).toBe('true');
  expect(screen.getAllByRole('columnheader')).toHaveLength(14);
  expect(screen.getAllByText('60')).toHaveLength(3);
  expect(screen.getAllByText('80')).toHaveLength(9);
  expect(button(/Cassa/).disabled).toBe(true);
  fireEvent.click(button('Anno precedente'));
  expect(screen.queryByText('Second tenant')).toBeNull();
  fireEvent.click(button('Anno successivo'));
  fill(screen.getByRole('searchbox'), 'Second tenant');
  expect(screen.queryByText('First tenant')).toBeNull();
  fireEvent.click(button('Rendiconti'));
  expect(screen.getByText(/900,00/)).toBeTruthy();
  fireEvent.click(button('Contratti'));
  expect(screen.getByText('04/' + year + ' – Senza scadenza')).toBeTruthy();
});

it('suggests a scoped address, updates name, keeps a custom name and restores the suggestion', async () => {
  api.getRentals.mockResolvedValueOnce({ ...registry, available: [], units: [
    { ...unit, address: 'Via Alfa', building: 'A/4' },
    { ...unit, property_id: 9, complex: 'Parco Altro', building: 'B/1', address: 'Via Beta' },
  ] });
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'Aggiungi immobile' }));
  const modal = within(screen.getByRole('dialog'));
  fill(modal.getByRole('combobox', { name: 'Parco o complesso' }), 'Parco Esempio');
  const building = modal.getByRole('combobox', { name: 'Palazzo o corsia' });
  expect(within(building).queryByText('B/1')).toBeNull();
  fill(building, 'A/4');
  fill(modal.getByLabelText('Numero o interno'), '11');
  expect(modal.getByLabelText('Nome immobile').value).toBe('Box A/4 n. 11');
  expect(modal.getByRole('combobox', { name: 'Indirizzo' }).value).toBe('Via Alfa');
  fill(modal.getByLabelText('Nome immobile'), 'Box grande');
  fill(modal.getByLabelText('Numero o interno'), '12');
  expect(modal.getByLabelText('Nome immobile').value).toBe('Box grande');
  fireEvent.click(button(/Usa nome automatico/));
  api.saveRentalUnit.mockResolvedValue(registry);
  fireEvent.click(button('Salva'));
  await screen.findByText('Immobile salvato.');
  expect(api.saveRentalUnit).toHaveBeenCalledWith(undefined, expect.objectContaining({
    complex: 'Parco Esempio', building: 'A/4', address: 'Via Alfa', name: 'Box A/4 n. 12',
  }));
});

it('supports a new park and building from the form and keeps an existing property unchanged by default', async () => {
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'Aggiungi immobile' }));
  fireEvent.click(button('Crea nuovo'));
  const modal = within(screen.getByRole('dialog'));
  fill(modal.getByRole('combobox', { name: 'Parco o complesso' }), '__new_option__');
  fill(modal.getByLabelText('Parco o complesso'), 'Nuovo parco');
  fill(modal.getByLabelText('Palazzo o corsia'), 'B3');
  fill(modal.getByLabelText('Numero o interno'), '7');
  expect(modal.getByLabelText('Nome immobile').value).toBe('Box B3 n. 7');
  fireEvent.click(button('Annulla'));
  fireEvent.click(screen.getByText('Box 12'));
  expect(screen.queryByLabelText('Nome immobile')).toBeNull();
  fireEvent.click(button('Modifica nome e indirizzo'));
  expect(screen.getByLabelText('Nome immobile').value).toBe('Box 12');
  fireEvent.click(button(/Usa nome automatico/));
  api.saveRentalUnit.mockResolvedValue(registry);
  fireEvent.click(button('Salva'));
  await screen.findByText('Immobile salvato.');
  expect(api.saveRentalUnit).toHaveBeenCalledWith(8, expect.objectContaining({
    property_edit: expect.objectContaining({ name: 'Box A/1 n. 12', previous: { name: 'Box 12', address: null } }),
  }));
});

const lease = { id: 21, revision: 1, property_id: 8, tenant_id: 2, tenant: 'Prova SRL',
  start_date: '2022-05-10', first_due: '2024-06-01', end_date: null, monthly_rent:'60.00',
  deposit:'120.00', plates:['AA123BB'], keys_given:2, remotes_given:1, prices:[], history:[] };

it('opens a new agreement with a historical start and separates the deposit from the plan', async () => {
  setup();
  fireEvent.click(await screen.findByRole('button', { name:'Contratti' }));
  fireEvent.click(button('Nuovo contratto'));
  const modal = within(screen.getByRole('dialog'));
  const input = k => modal.getByLabelText(itLabels['rentals.'+k]);
  fill(input('tenant'),'2');
  fill(input('start_date'),'2022-05-10');
  fill(input('first_due'),'2024-06');
  fill(input('rentEuro'),'60');
  fireEvent.click(modal.getByText(itLabels['rentals.leaseExtras']));
  fill(input('deposit'),'120');
  fill(input('plateList'),'AA123BB');
  fill(input('keys_given'),'2');
  fill(input('remotes_given'),'1');
  api.saveRentalContract.mockResolvedValueOnce({ ...registry,contracts:[lease],saved_id:21 });
  fireEvent.click(modal.getByRole('button',{name:'Salva'}));
  await screen.findByText('Contratto salvato. Registro aggiornato.');
  expect(api.saveRentalContract).toHaveBeenCalledWith(undefined,expect.objectContaining({
    property_id:8,tenant_id:'2',start_date:'2022-05-10',end_date:null,first_due:'2024-06',monthly_rent:'60',
    deposit:'120',plates:['AA123BB'],keys_given:'2',remotes_given:'1',
  }));
  expect(screen.getAllByText('60')).toHaveLength(7);
  expect(screen.getByText(/420,00/)).toBeTruthy();
});

it('opens a cell on its month, exposes the manager option and sends a revision with reason', async () => {
  const year = new Date().getFullYear();
  api.getRentals.mockResolvedValueOnce({ ...registry,contracts:[lease],can_adjust_month:true });
  setup();
  const cell = await screen.findByRole('button',{name:new RegExp('Prova SRL · 06/'+year)});
  fireEvent.click(cell);
  fireEvent.click(button('Modifica un solo mese'));
  const modal = within(screen.getByRole('dialog'));
  expect(modal.getByLabelText('Solo per il mese di').value).toBe(year+'-06');
  fill(modal.getByLabelText('Nuovo importo (€)'),'30');
  fill(modal.getByLabelText('Motivo della modifica'),'Accordo');
  api.saveRentalContract.mockResolvedValueOnce({ ...registry,contracts:[{ ...lease,revision:2,
    prices:[{month:year+'-06',amount:'30.00',kind:'exception'}] }] });
  fireEvent.click(modal.getByRole('button',{name:'Salva'}));
  await screen.findByText('30 *');
  expect(api.saveRentalContract).toHaveBeenCalledWith(21,expect.objectContaining({
    revision:1,action:'exception',amount:'30',month:year+'-06',reason:'Accordo',
  }));
  expect(screen.getAllByText('60')).toHaveLength(11);
});

it('allows an ordinary writer to schedule a rate but hides single month adjustments',async () => {
  api.getRentals.mockResolvedValueOnce({ ...registry, contracts:[lease],can_adjust_month:false });
  setup();
  fireEvent.click(await screen.findByText('Apri contratto'));
  expect(screen.queryByText('Modifica un solo mese')).toBeNull();
  fireEvent.click(button('Varia canone'));
  expect(screen.getByLabelText('Dal mese di')).toBeTruthy();
  fireEvent.click(button('Annulla'));
  expect(api.saveRentalContract).not.toHaveBeenCalled();
});
