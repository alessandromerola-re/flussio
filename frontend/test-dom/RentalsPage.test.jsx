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
  getRentals: vi.fn(), rentalPermissions: vi.fn(), rentalCarryMovements: vi.fn(), saveRentalCarry:vi.fn(), saveRentalOpening:vi.fn(), rentalOutflow:vi.fn(), collectRent: vi.fn(), saveHandover: vi.fn(), saveRentalOperator: vi.fn(), saveRentalContract: vi.fn(), saveRentalParty: vi.fn(), saveRentalUnit: vi.fn(),
} }));
const parties = [
  { id: 1, kind: 'person', role: 'owner', first_name: 'Ada', last_name: 'Test' },
  { id: 2, kind: 'company', role: 'both', business_name: 'Prova SRL' },
];
const unit = { property_id: 8, name: 'Box 12', external_id: 'IMM-000008', kind: 'garage',
  complex: 'Parco Esempio', building: 'A/1', unit_number: '12', is_active: true,
  shares: [{ party_id: 1, share: '100.0000' }], revision: 1 };
const registry = { directory_admin:true, can_manage_contracts:true, parties, units: [unit], available: [{ id: 9, name: 'Box 13', external_id: 'IMM-000009' }] };
const setup = (modules = {}) => render(<MemoryRouter><RentalsPage /></MemoryRouter>, { modules });
const fill = (control, value) => fireEvent.change(control, { target: { value } });
const button = name => screen.getByRole('button', { name });
const receiptCopies = () => document.querySelectorAll('.rent-print-sheet .rent-copy');

function expectNoReceiptPrint() {
  expect(screen.queryByRole('button', { name: 'Anteprima e PDF' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Stampa A4' })).toBeNull();
  expect(receiptCopies()).toHaveLength(0);
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getRentals.mockResolvedValue(registry);
});

it('renders opening history times in Rome even when the device uses UTC',async()=>{
  const state=openingState('confirmed',{'2026-12':paper});
  state.contracts[0].opening.history=[{action:'rental.opening.confirm',operator_name:'Ada Leone',
    at:'2026-12-21T17:03:02Z',meta:{version:1,changes:[]}}];
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  const dialog=await openInitial();
  expect(dialog.getByText(/Ada Leone.*18:03:02/)).toBeTruthy();
});

it('prints opening balances once and leaves unmatched drafts out of the totals', async()=>{
  const draft={...carryDraft,id:35,details:{...carryDraft.details,counted:9000}};
  const confirmed={...carryDraft,status:'confirmed'};
  await openCarry(openingState(null,{},{carryovers:[confirmed,draft],company_name:'Prova'}));
  fireEvent.click(button('Verbale di quadratura'));
  const report=within(document.querySelector('.rent-print-sheet'));
  expect(report.getByText(/Custode · 100,00/)).toBeTruthy();
  expect(report.getByText(/Cauzioni in custodia · 100,00/)).toBeTruthy();
  expect(report.getByText(/Differenza.*-10,00/)).toBeTruthy();
  expect(report.getByText(/Bozza · 1/)).toBeTruthy();
});

const carryDraft = {id:34,contract_id:21,period:'deposit',status:'draft',actor_id:5,version:1,
  actor_name:'Ada Leone',operator_name:'Ada Leone',updated_at:'2026-07-14T20:08:03Z',cents:10000,
  details:{period:'deposit',gross:12000,returned:2000,expense:0,source:'Blocco 12',counted:10000,
    holder_id:5,account_id:1,mode:'balance',settled:{}},
  snapshot:{unit:'Box 12',tenant:'Prova SRL',account:'Cassa principale',problems:[],distribution:[]}};
async function openCarry(state) {
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Situazione iniziale'}));
  fireEvent.click(button('Saldi iniziali'));
}

it('keeps an existing deposit separate, saves counted cents and asks the manager to confirm', async()=>{
  const state=openingState(null,{},{carryovers:[]});
  api.saveRentalCarry.mockResolvedValueOnce({...state,carryovers:[carryDraft],carry_id:34});
  await openCarry(state);
  fireEvent.click(button(/Nuovo saldo/));
  const editor=within(screen.getByRole('dialog'));
  fill(editor.getByLabelText('Contratto'),'21');
  fill(editor.getByLabelText('Cauzione o mese già pagato'),'deposit');
  fill(editor.getByLabelText(/Ricevuto prima/),'120');
  fill(editor.getByLabelText(/Già restituito/),'20');
  fill(editor.getByLabelText('Riferimento cartaceo'),'Blocco 12');
  fill(editor.getByLabelText('Conto di prima nota'),'1');
  fill(editor.getByLabelText('Riscontro in prima nota'),'balance');
  fill(editor.getByLabelText(/Importo verificato/),'90');
  expect(editor.getByText(/Differenza.*-10,00/)).toBeTruthy();
  fill(editor.getByLabelText(/Importo verificato/),'100');
  fireEvent.click(button('Salva bozza'));
  await screen.findByRole('button',{name:'Verifica e conferma'});
  expect(api.saveRentalCarry).toHaveBeenCalledWith(expect.objectContaining({company_id:7,action:'draft',
    details:expect.objectContaining({gross:12000,returned:2000,counted:10000,mode:'balance',account_id:1})}));
  expect(within(screen.getByRole('dialog')).getByText(/22:08:03/)).toBeTruthy();
  fireEvent.click(button('Verifica e conferma'));
  expect(api.saveRentalCarry).toHaveBeenCalledTimes(1);
  api.saveRentalCarry.mockResolvedValueOnce({...state,carryovers:[{...carryDraft,status:'confirmed',version:2}],carry_id:34});
  fireEvent.click(button('Conferma saldo'));
  await waitFor(()=>expect(api.saveRentalCarry).toHaveBeenCalledWith(expect.objectContaining({action:'confirm',version:1,id:34})));
});

it('displays the source but no confirmation or print controls for a collector',async()=>{
  await openCarry(openingState(null,{},{can_adjust_month:false,carryovers:[carryDraft]}));
  fireEvent.click(button(/SI-34/));
  expect(within(screen.getByRole('dialog')).getByText(/Riferimento cartaceo.*Blocco 12/)).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Verifica e conferma'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Verbale di quadratura'})).toBeNull();
});

it('keeps opening funds out of numbered receipts while allowing manager refunds',async()=>{
  const fund={...slip,id:34,code:'SI-34',carry:true,kind:'deposit',cents:10000,balance_cents:10000,
    holder_id:5,movement_id:null,snapshot:{...slip.snapshot,source:'Blocco 12',lines:[]}};
  const r=openingState(null,{},{opening_funds:[fund],receipts:[],outflows:[],carryovers:[]});
  api.getRentals.mockResolvedValueOnce(r);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Ricevute'}));
  expect(screen.getByText(/Ricevute valide · 0/)).toBeTruthy();
  fireEvent.click(button('Cassa'));
  fireEvent.click(button(/SI-34/));
  expect(screen.queryByRole('button',{name:'Storna ricevuta'})).toBeNull();
  expectNoReceiptPrint();
  expect(button(/Restituisci cauzione/)).toBeTruthy();
});

it('previews all nine unit kinds, follows suggestions and respects a manual name', async () => {
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'Aggiungi immobile' }));
  fireEvent.click(button('Crea nuovo'));
  const choice = screen.getByRole('combobox', { name: 'Tipologia' });
  const name = screen.getByLabelText('Nome immobile');
  fill(screen.getByLabelText('Numero o interno'), '021');
  expect(choice.value).toBe('garage');
  expect(choice.options).toHaveLength(9);
  const kinds = { garage:'Box', parking:'Posto auto', apartment:'Appartamento', shop:'Locale commerciale',
    storage:'Deposito', other:'Altro', villa:'Villa', office:'Ufficio', land:'Terreno' };
  for (const [kind, text] of Object.entries(kinds)) {
    fill(choice, kind);
    expect(choice.selectedOptions[0].textContent).toBe(text);
    expect(choice.parentElement.querySelector('svg').dataset.unitKind).toBe(kind);
    expect(name.value).toBe(text + ' n. 021');
  }
  fill(name, 'Parco Nord');
  fill(choice, 'office');
  expect(name.value).toBe('Parco Nord');
  api.saveRentalUnit.mockResolvedValueOnce(registry);
  fireEvent.click(button('Salva'));
  await screen.findByText('Immobile salvato.');
  expect(api.saveRentalUnit).toHaveBeenCalledWith(undefined, expect.objectContaining({
    kind: 'office', name: 'Parco Nord',
  }));
});

it('keeps the existing shared name and the assigned kind regardless of the name', async () => {
  api.getRentals.mockResolvedValueOnce({ ...registry, units: [{ ...unit, kind: 'other' }] });
  setup();
  fireEvent.click(await screen.findByText('Box 12'));
  const choice = screen.getByRole('combobox', { name: 'Tipologia' });
  expect(choice.value).toBe('other');
  expect(choice.parentElement.querySelector('svg').dataset.unitKind).toBe('other');
  fill(choice, 'villa');
  api.saveRentalUnit.mockResolvedValueOnce(registry);
  fireEvent.click(button('Salva'));
  await screen.findByText('Immobile salvato.');
  expect(api.saveRentalUnit).toHaveBeenCalledWith(8, expect.objectContaining({kind:'villa', name:'Box 12'}));
  expect(api.saveRentalUnit.mock.calls[0][1]).not.toHaveProperty('property_edit');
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
  fireEvent.click(button(/Contatti/));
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
  expect(button(/Cassa/).disabled).toBe(false);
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
  const building = modal.getByRole('combobox', { name: 'Fabbricato' });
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
  fill(modal.getByLabelText('Fabbricato'), 'B3');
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

it('blocks overlapping months while typing, rechecks another unit and preserves the form', async()=>{
  api.getRentals.mockResolvedValueOnce({...registry, contracts:[lease],
    units:[unit,{...unit,property_id:9,name:'Box 13'}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Contratti'}));
  fireEvent.click(button('Nuovo contratto'));
  const dialog=within(screen.getByRole('dialog'));
  const input=k=>dialog.getByLabelText(itLabels['rentals.'+k]);
  fill(input('unit'),'8');
  fill(input('tenant'),'2');
  fill(input('rentEuro'),'75,50');
  expect(dialog.queryByRole('alert')).toBeNull();
  fill(input('start_date'),'2026-02-01');
  expect(dialog.getByRole('alert').textContent).toMatch(/già locato.*10\/05\/2022.*Senza scadenza/);
  expect(input('start_date').getAttribute('aria-describedby')).toBe(dialog.getByRole('alert').id);
  fill(input('first_due'),'2026-03');
  expect(button('Riepilogo').disabled).toBe(true);
  fireEvent.submit(input('start_date').form);
  expect(screen.queryByText('Conferma e salva')).toBeNull();
  fill(input('unit'),'9');
  expect(dialog.queryByRole('alert')).toBeNull();
  expect(button('Riepilogo').disabled).toBe(false);
  fill(input('unit'),'8');
  fill(input('first_due'),'');
  fill(input('start_date'),'2022-02-01');
  fill(input('end_date'),'2022-05-01');
  expect(button('Riepilogo').disabled).toBe(true);
  fill(input('end_date'),'2022-04-30');
  expect(dialog.queryByRole('alert')).toBeNull();
  fireEvent.click(button('Riepilogo'));
  expect(screen.getByText('30/04/2022')).toBeTruthy();
  expect(screen.getByText(/75,50/)).toBeTruthy();
  fireEvent.click(button('Annulla'));
  expect(api.saveRentalContract).not.toHaveBeenCalled();
});

it('includes a future lease outside the current year when extending or reopening a lease',async()=>{
  const current={...lease,end_date:'2026-12-15'};
  const next={...lease,id:22,start_date:'2027-03-19',first_due:'2027-03-01'};
  api.getRentals.mockResolvedValueOnce({...registry,today:'2026-12-01',contracts:[current,next]});
  setup();
  fireEvent.click(await screen.findByText('Apri contratto'));
  fireEvent.click(button('Scadenza e proroga'));
  const dialog=within(screen.getByRole('dialog'));
  const end=dialog.getByLabelText(itLabels['rentals.end_date']);
  expect(dialog.queryByRole('alert')).toBeNull();
  fill(end,'');
  expect(dialog.getByRole('alert').textContent).toContain('19/03/2027');
  fill(end,'2027-03-01');
  expect(button('Riepilogo').disabled).toBe(true);
  fill(end,'2027-02-28');
  expect(dialog.queryByRole('alert')).toBeNull();
  fill(dialog.getByLabelText('Motivo della modifica'),'Proroga di prova');
  fireEvent.click(button('Riepilogo'));
  expect(screen.getByRole('dialog',{name:'Riepilogo contratto'}).textContent).toContain('28/02/2027');
  fireEvent.click(button('Annulla'));
  expect(api.saveRentalContract).not.toHaveBeenCalled();
});

it('previews the default first month and keeps a corrected comma amount when returning to the form',async()=>{
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Contratti'}));
  fireEvent.click(button('Nuovo contratto'));
  const dialog=()=>within(screen.getByRole('dialog'));
  fill(dialog().getByLabelText(itLabels['rentals.tenant']),'2');
  fill(dialog().getByLabelText(itLabels['rentals.start_date']),'2026-03-19');
  fill(dialog().getByLabelText(itLabels['rentals.rentEuro']),'85,50');
  fireEvent.click(button('Riepilogo'));
  expect(dialog().getByText('03/2026')).toBeTruthy();
  expect(dialog().getByText(/85,50/)).toBeTruthy();
  fireEvent.click(button('Modifica'));
  expect(dialog().getByLabelText(itLabels['rentals.rentEuro']).value).toBe('85,50');
  fill(dialog().getByLabelText(itLabels['rentals.rentEuro']),'90,50');
  fireEvent.click(button('Riepilogo'));
  expect(dialog().getByText(/90,50/)).toBeTruthy();
  fireEvent.click(button('Annulla'));
  expect(api.saveRentalContract).not.toHaveBeenCalled();
});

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
  fireEvent.click(modal.getByRole('button',{name:'Riepilogo'}));
  expect(api.saveRentalContract).not.toHaveBeenCalled();
  const review=within(screen.getByRole('dialog',{name:'Riepilogo contratto'}));
  expect(review.getByText('10/05/2022')).toBeTruthy();
  expect(review.getByText('06/2024')).toBeTruthy();
  expect(review.getByText(/restano fuori dal registro/)).toBeTruthy();
  expect(review.getByText('AA123BB')).toBeTruthy();
  fireEvent.click(review.getByRole('button',{name:'Conferma e salva'}));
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
  fireEvent.click(modal.getByRole('button',{name:'Riepilogo'}));
  expect(api.saveRentalContract).not.toHaveBeenCalled();
  const review=within(screen.getByRole('dialog',{name:'Riepilogo contratto'}));
  expect(review.getByText(/Canone dopo la modifica · 30,00/)).toBeTruthy();
  expect(review.getByText(/Motivo della modifica · Accordo/)).toBeTruthy();
  fireEvent.click(review.getByRole('button',{name:'Conferma e salva'}));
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

const finance = { ...registry,contracts:[lease],operator_id:5,manage_cash:true,can_collect:true,today:'2026-12-19',
  operators:[{id:5,name:'Ada Leone',enabled:true,manager:true},{id:6,name:'Leo Test',enabled:true}],
  payment_accounts:[{id:1,type:'cash',name:'Cassa principale'},{id:2,type:'bank',name:'Banca'}],
  receipts:[] };
const slip = {id:9,code:'2026-ABCD23FGH7',issued_on:'2026-12-19',internal_number:42,contract_id:21,
  operator_id:5,operator_name:'Ada Leone',method:'cash',movement_id:23,cents:12000,
  snapshot:{company:'Locazioni test',unit:'Box 12',tenant:'Prova SRL',account:'Cassa principale',
    lines:[{month:'2024-06',cents:6000},{month:'2024-07',cents:6000}]}};

it('opens a twelve-month card on phones and keeps the selected view when the viewport changes', async () => {
  vi.stubGlobal('matchMedia', query => ({ matches: query === '(max-width: 700px)' }));
  try {
    api.getRentals.mockResolvedValueOnce(finance);
    setup();
    const card = await screen.findByRole('button', { name: 'Scheda box' });
    expect(card.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelectorAll('.ledger-tiles .ledger-month')).toHaveLength(12);
    const totals = button('Totali del registro');
    expect(totals.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(totals);
    expect(totals.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(totals.getAttribute('aria-controls')).querySelectorAll('button')).toHaveLength(4);
    expect(button('Registra incasso').querySelector('[data-icon="hand-coins"]')).toBeTruthy();
    fireEvent.click(button('Griglia annuale'));
    fireEvent(window, new Event('resize'));
    expect(card.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelectorAll('.annual-rents thead th')).toHaveLength(14);
    fireEvent.click(card);
    expect(document.querySelectorAll('.ledger-tiles .ledger-month')).toHaveLength(12);
    expect(api.collectRent).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('keeps section labels accessible and hides manager and collection actions in the read-only register', async () => {
  api.getRentals.mockResolvedValueOnce(finance);
  setup({ role: 'viewer' });
  const sections = within(await screen.findByRole('group', { name: 'Locazioni' }));
  const items = sections.getAllByRole('button');
  expect(items).toHaveLength(8);
  expect(items.every(item => item.querySelector('svg[aria-hidden="true"]'))).toBe(true);
  expect(sections.queryByRole('button', { name: 'Cruscotto' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Registra incasso' })).toBeNull();
  expect(button('Griglia annuale').getAttribute('aria-pressed')).toBe('true');
});

it('collects older months once after review and hides the private counter on the client copy',async()=>{
  api.getRentals.mockResolvedValueOnce(finance);
  api.collectRent.mockResolvedValueOnce({...finance,receipt_id:9,receipts:[slip]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Registra incasso'}));
  const select = within(screen.getByRole('dialog'));
  fireEvent.click(select.getByRole('button',{name:/Prova SRL/}));
  const modal = within(screen.getByRole('dialog'));
  fireEvent.click(modal.getByRole('button',{name:'Selezione manuale'}));
  expect(modal.getByRole('button',{name:/^06\/2024/}).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(modal.getByRole('button',{name:/^07\/2024/}));
  const steps = document.querySelectorAll('.rent-pay-steps li');
  expect(steps[0].getAttribute('aria-current')).toBe('step');
  fireEvent.click(button(/Riepilogo · 120/));
  expect(steps[1].getAttribute('aria-current')).toBe('step');
  expect(api.collectRent).not.toHaveBeenCalled();
  fireEvent.click(button(/Conferma incasso · 120/));
  await screen.findByText(/Ricevuta · 2026-ABCD/, { selector:'.rent-modal h2' });
  expect(api.collectRent).toHaveBeenCalledWith({contract_id:21,revision:1,months:['2024-06','2024-07'],
    cents:12000,method:'cash',account_id:1,request_key:expect.stringMatching(/^[a-f0-9]{32}$/)});
  fireEvent.click(button('Stampa A4'));
  const copies = receiptCopies();
  expect(copies).toHaveLength(2);
  expect(copies[0].textContent).not.toContain('Progressivo interno');
  expect(copies[0].textContent).not.toContain('Ada Leone');
  expect(copies[1].textContent).toMatch(/Progressivo interno\s*42/);
  expect(copies[1].textContent).toContain('Ada Leone');
  expect(copies[0].textContent).toContain('centoventi/00');
  fireEvent.click(button('Indietro'));
  fireEvent.click(button('Chiudi'));
  fill(screen.getByRole('combobox',{name:'Anno'}),'2024');
  fireEvent.click(button(/06\/2024.*Pagato/));
  expect(screen.getByText(/Movimento #23/)).toBeTruthy();
  expect(api.collectRent).toHaveBeenCalledTimes(1);
});

it('combines issue date, original operator and competence and reopens only the latest valid match',async()=>{
  const bank={...slip,id:15,method:'bank',operator_id:6,operator_name:'Nome storico',code:'BANK-15'};
  const old={...bank,id:16,issued_on:'2026-12-18',code:'OLD-16'};
  const reversed={...bank,id:17,code:'VOID-17',reversed:true,balance_cents:0};
  api.getRentals.mockResolvedValueOnce({...finance,receipts:[old,reversed,bank,slip]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Ricevute'}));
  fireEvent.click(button('Oggi'));
  expect(screen.queryByText(old.code)).toBeNull();
  expect(screen.getByText(/Ricevute valide · 2 · 240,00/)).toBeTruthy();
  expect(screen.getByText(/Stornate · importo originario · 1 · 120,00/)).toBeTruthy();
  fill(screen.getByLabelText('Operatore'),'6');
  fill(screen.getByRole('searchbox'),'06/2024');
  expect(screen.queryByText(slip.code)).toBeNull();
  expect(screen.getByText(/06\/2024 · 60,00/)).toBeTruthy();
  fireEvent.click(button(/Ristampa ultima valida/));
  expect(screen.getByRole('dialog').textContent).toContain(bank.code);
  expect(button('Stampa A4')).toBeTruthy();
  expect(button('Anteprima e PDF')).toBeTruthy();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Ieri'));
  expect(screen.getByText(old.code)).toBeTruthy();
  expect(screen.queryByText(bank.code)).toBeNull();
  fireEvent.click(button('Periodo'));
  fill(screen.getByLabelText('Dal'),'2026-12-20');
  expect(screen.getByRole('alert').textContent).toMatch(/ordine cronologico/);
  expect(screen.queryByText(/Ristampa ultima valida/)).toBeNull();
  fill(screen.getByLabelText('Dal'),'2026-12-18');
  expect(screen.getByText(/Ricevute valide · 2 · 240,00/)).toBeTruthy();
  fill(screen.getByLabelText('Filtra'),'reversed');
  expect(screen.queryByText(/Ristampa ultima valida/)).toBeNull();
  fireEvent.click(button(/VOID-17/));
  expectNoReceiptPrint();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Azzera filtri'));
  expect(screen.getByText(/Ricevute valide · 3 · 360,00/)).toBeTruthy();
  expect(screen.getByRole('searchbox').value).toBe('');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('counts the selected physical till including reserved cash and excluding other holders and transfers',async()=>{
  const held={...slip,id:10,code:'PENDING',pending:true,balance_cents:11500,expenses:500};
  const other={...slip,id:11,code:'OTHER',holder_id:6};
  const bank={...slip,id:12,code:'BANK',method:'bank'};
  const deposit={...slip,id:13,code:'DEPOSIT',kind:'deposit',cents:2000,snapshot:{...slip.snapshot,lines:[]}};
  api.getRentals.mockResolvedValueOnce({...adminFinance,receipts:[slip,held,other,bank,deposit]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  const till=screen.getByRole('region',{name:'Verifica cassa · Ada Leone'});
  expect(till.textContent).toMatch(/Contante fisico atteso255,00.*In consegna115,00.*Non riservato140,00/);
  expect(till.textContent).toMatch(/Cauzioni non riservate.*20,00/);
  fireEvent.click(screen.getByText('Conta per taglio'));
  const qty=eur=>screen.getByLabelText(new RegExp('^Pezzi · '+eur+',00'));
  fill(qty(50),'5');
  expect(till.textContent).toMatch(/-5,00.*Ammanco/);
  fill(qty(5),'1');
  expect(till.textContent).toContain('Cassa in pari');
  fill(screen.getByLabelText(/^Pezzi · 0,01/),'1');
  expect(till.textContent).toMatch(/\+0,01.*Eccedenza/);
  fill(qty(5),'-1');
  expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.click(button('Azzera conteggio'));
  expect(qty(50).value).toBe('');
  fill(qty(50),'2');
  fireEvent.click(button(/^Leo Test.*120,00/));
  expect(screen.queryByText('Registra spesa')).toBeNull();
  expect(screen.queryByText('Registra incasso')).toBeNull();
  fireEvent.click(screen.getByText('Conta per taglio'));
  expect(qty(50).value).toBe('');
  expect(api.rentalOutflow).not.toHaveBeenCalled();
  expect(api.saveHandover).not.toHaveBeenCalled();
});

it('keeps expense, handover and collection shortcuts within the operator permissions',async()=>{
  api.getRentals.mockResolvedValueOnce({...finance,manage_cash:false,can_adjust_month:false,receipts:[slip]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  expect(screen.queryByRole('button',{name:/^La mia cassa/})).toBeNull();
  fireEvent.click(screen.getByText('Conta per taglio'));
  fill(screen.getByLabelText(/^Pezzi · 20,00/),'6');
  expect(screen.getByText(/Cassa in pari/)).toBeTruthy();
  const actions=within(screen.getByRole('group',{name:'Operazioni di cassa'}));
  for (const name of ['Registra incasso','Registra spesa','Prepara consegna']) {
    expect(actions.getByRole('button',{name})).toBeTruthy();
  }
  fireEvent.click(actions.getByRole('button',{name:'Registra incasso'}));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('preserves the selected issuer for movement searches and filters outflows by their own date and actor',async()=>{
  const other={...op,id:2,movement_id:45,issued_on:'2026-12-19',actor_id:6,actor_name:'Leo Test',kind:'reverse',reason:'Doppio'};
  const state={...adminFinance,outflows:[{...op,kind:'expense'},other]};
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Ricevute'}));
  fireEvent.click(button('Oggi'));
  fill(screen.getByLabelText('Operatore'),'6');
  fill(screen.getByRole('searchbox'),'#44');
  expect(screen.getByLabelText('Operatore').value).toBe('6');
  expect(screen.queryByText(/Storico uscite/)).toBeNull();
  fill(screen.getByRole('searchbox'),'#45');
  expect(button(/Doppio/)).toBeTruthy();
  expect(screen.queryByText(/Ristampa ultima valida/)).toBeNull();
  fireEvent.click(button('Ieri'));
  expect(screen.queryByText(/Storico uscite/)).toBeNull();
});

it('distinguishes an opening balance from a numbered receipt in the handover history and detail',async()=>{
  const fund={...slip,id:34,carry:true,code:'SI-34',handover_id:6,kind:'deposit',operator_id:6,holder_id:5};
  const batch={id:6,sender_id:6,receipt_ids:[34],status:'received',prepared_at:'2026-12-19T13:00:00Z',cents:fund.cents};
  api.getRentals.mockResolvedValueOnce({...adminFinance,opening_funds:[fund],receipts:[],handovers:[batch]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(screen.getByText('Storico consegne'));
  fireEvent.click(button(/Consegna #6.*1 voce/));
  expect(within(screen.getByRole('dialog')).getByText('1 voce')).toBeTruthy();
});

it('requires a separate exact denomination count for a handover and clears it on a mode change',async()=>{
  const pending={id:3,sender_id:6,receipt_ids:[9],status:'pending',prepared_at:'2026-12-19T13:00:00Z',cents:12000};
  const state={...adminFinance,receipts:[{...slip,operator_id:6,operator_name:'Leo Test',handover_id:3,pending:true}],
    handovers:[pending]};
  api.getRentals.mockResolvedValueOnce(state);
  api.saveHandover.mockResolvedValueOnce({...state,handovers:[{...pending,status:'received',resolved_by:5}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(button(/Da confermare/));
  const box=within(screen.getByRole('dialog'));
  const confirm=()=>box.getByRole('button',{name:/Confermo di aver/});
  const manual=()=>box.getByLabelText('Contanti effettivamente ricevuti (€)');
  fill(manual(),'120');
  fireEvent.click(box.getByRole('button',{name:'Conta per taglio'}));
  expect(confirm().disabled).toBe(true);
  fill(box.getByLabelText(/^Pezzi · 20,00/),'5');
  expect(confirm().disabled).toBe(true);
  expect(box.getByText(/Ammanco/)).toBeTruthy();
  fireEvent.click(box.getByRole('button',{name:'Inserisci il totale a mano'}));
  expect(manual().value).toBe('');
  fireEvent.click(box.getByRole('button',{name:'Conta per taglio'}));
  fill(box.getByLabelText(/^Pezzi · 20,00/),'6');
  expect(confirm().disabled).toBe(false);
  expect(api.saveHandover).not.toHaveBeenCalled();
  fireEvent.click(confirm());
  await screen.findByText('Consegna aggiornata.');
  expect(api.saveHandover).toHaveBeenCalledWith(3,{action:'received',cents:12000});
});

it('limits the cash drill-down to the selected operator and excludes bank transfers',async()=>{
  const bank = {...slip,id:10,method:'bank',code:'2026-BANK'};
  const other = {...slip,id:11,operator_id:6,operator_name:'Leo Test',code:'2026-OTHER'};
  api.getRentals.mockResolvedValueOnce({...finance,receipts:[slip,bank,other]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  expect(button(/La mia cassa · Ada Leone.*120/)).toBeTruthy();
  expect(screen.queryByText(bank.code)).toBeNull();
  fireEvent.click(button(/Leo Test.*120/));
  expect(screen.queryByText(slip.code)).toBeNull();
  fireEvent.click(button(/2026-OTHER/));
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Ricevute'));
  expect(screen.getByText(bank.code)).toBeTruthy();
});

it('shows a real operator label and hides collection from a read-only user',async()=>{
  const history=[{action:'rental.create',user_id:5,operator_name:'Ada Leone',at:'2026-12-19T10:00:00Z',
    meta:{revision:1,start_date:'2024-06-01',monthly_rent:'60',deposit:'0',plates:[],keys_given:0,remotes_given:0}}];
  api.getRentals.mockResolvedValueOnce({...finance,contracts:[{...lease,history}]});
  setup({real_estate:'read_only'});
  fireEvent.click(await screen.findByText('Apri contratto'));
  expect(screen.getByText(/Ada Leone #5/)).toBeTruthy();
  expect(screen.queryByText('Registra incasso')).toBeNull();
});

it('prepares only selected receipts and keeps the remaining cash available',async()=>{
  const another = {...slip,id:15,code:'2026-OTHER'};
  const r={...finance,manage_cash:false,can_adjust_month:false,receipts:[slip,another]};
  api.getRentals.mockResolvedValueOnce(r);
  api.saveHandover.mockResolvedValueOnce({...r,receipts:[{...slip,handover_id:3},another],
    handovers:[{id:3,sender_id:5,receipt_ids:[9],status:'pending',prepared_at:'2026-12-19T13:00:00Z',cents:12000}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(button('Prepara consegna'));
  const box=within(screen.getByRole('dialog'));
  fireEvent.click(box.getByRole('checkbox',{name:slip.code}));
  fireEvent.click(box.getByRole('button',{name:'Prepara consegna'}));
  await screen.findByText(/Da confermare/);
  expect(api.saveHandover).toHaveBeenCalledWith(undefined,{receipt_ids:[9],cents:12000});
  expect(screen.getByText('La mia cassa · Ada Leone')).toBeTruthy();
  expect(button(/Contanti in custodia.*240/)).toBeTruthy();
  fireEvent.click(button('Prepara consegna'));
  expect(screen.queryByRole('checkbox',{name:slip.code})).toBeNull();
  expect(screen.getByRole('checkbox',{name:another.code})).toBeTruthy();
});

it('requires an independent count before moving custody to the recipient',async()=>{
  const pending={id:3,sender_id:6,receipt_ids:[9],status:'pending',prepared_at:'2026-12-19T13:00:00Z',cents:12000};
  const r={...finance,can_adjust_month:true,receipts:[{...slip,operator_id:6,operator_name:'Leo Test',handover_id:3}],
    handovers:[pending]};
  api.getRentals.mockResolvedValueOnce(r);
  api.saveHandover.mockResolvedValueOnce({...r,handovers:[{...pending,status:'received',resolved_by:5}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(button(/Da confermare/));
  const count=screen.getByLabelText('Contanti effettivamente ricevuti (€)');
  fill(count,'110');
  expect(button(/Confermo di aver/).disabled).toBe(true);
  fill(count,'120,00');
  fireEvent.click(button(/Confermo di aver/));
  await screen.findByText('Consegna aggiornata.');
  expect(api.saveHandover).toHaveBeenCalledWith(3,{action:'received',cents:12000});
  expect(button(/La mia cassa.*120/)).toBeTruthy();
  expect(screen.getByRole('button',{name:/^Leo Test 0,00.*Ricevute · 0$/,pressed:false})).toBeTruthy();
});

const adminFinance={...finance,can_adjust_month:true,owner_due:[],outflows:[],receipts:[slip]};
const op={id:1,code:'U-2026-PROVA',actor_id:5,actor_name:'Ada Leone',reason:'Nota',created_at:'2026-12-20T08:12:34Z',
  issued_on:'2026-12-20',movement_id:44,account_id:1,cents:12000,items:[{receipt_id:9,cents:12000,lines:slip.snapshot.lines}]};

const homeState=()=>({...adminFinance,company_id:7,
  contracts:[{...lease,end_date:'2027-01-15'}],
  receipts:[{...slip,account_id:1,kind:'rent',balance_cents:12000}],
  rental_postings:[{id:23,code:slip.code,cents:12000,type:'income',entries:[
    {account_id:1,method:'cash',direction:'in',cents:12000}]}],
});
async function openHome(state,path='/real-estate/rentals') {
  api.getRentals.mockResolvedValueOnce(state);
  render(<MemoryRouter initialEntries={[path]}><RentalsPage /></MemoryRouter>);
  await screen.findByRole('button',{name:'Registro'});
}

it('filters arrears by status and building and returns from the right lease without losing the selection',async()=>{
  await openHome({...homeState(),contracts:[{...lease,end_date:'2024-08-31'}]});
  fireEvent.click(button('Rendiconti'));
  fireEvent.click(button('Morosità'));
  const panel=within(screen.getByRole('region',{name:'Morosità'}));
  expect(panel.getByText('Prova SRL · Box 12').querySelector('[data-unit-kind="garage"]')).toBeTruthy();
  fill(panel.getByLabelText('Tutti gli stati'),'active');
  expect(panel.queryByText('Prova SRL · Box 12')).toBeNull();
  fill(panel.getByLabelText('Tutti gli stati'),'ended');
  fill(panel.getByLabelText(itLabels['rentals.allBuildings']),'a/1');
  fireEvent.click(panel.getByText('Prova SRL · Box 12'));
  expect(panel.getByText(/08\/2024 · 60,00/)).toBeTruthy();
  fireEvent.click(button('Apri contratto'));
  expect(within(screen.getByRole('dialog')).getByText('Prova SRL')).toBeTruthy();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Chiudi'}));
  expect(panel.getByLabelText('Tutti gli stati').value).toBe('ended');
});

it('prints only one owner and selected months, combines accounts and opens receipts in read-only mode',async()=>{
  const bank={...slip,id:15,code:'BANK-15',account_id:2,method:'bank',snapshot:{...slip.snapshot,account:'Banca',unit_kind:'office'}};
  const line=month=>({month,share:'50',gross:3000,expense:0,cents:3000});
  const due={owner_id:1,receipt_id:9,account_id:1,cents:6000,lines:[line('2024-06'),line('2024-07')]};
  await openHome({...homeState(),receipts:[{...slip,account_id:1},bank],owner_due:[due,{...due,receipt_id:15,account_id:2},{...due,owner_id:2}]});
  fireEvent.click(button('Rendiconti'));
  fireEvent.click(button('Rendiconto periodico'));
  fill(screen.getByLabelText('Competenza dal mese'),'2024-07');
  fill(screen.getByLabelText('Al mese'),'2024-06');
  expect(screen.getByRole('alert').textContent).toContain('mese finale');
  fill(screen.getByLabelText('Al mese'),'2024-07');
  const heading=screen.getByText('Test Ada · #1',{selector:'strong'});
  fireEvent.click(heading);
  const group=within(heading.closest('details'));
  expect(group.getByText(/Residuo cassa 30,00.*Residuo banca 30,00/)).toBeTruthy();
  fireEvent.click(group.getByRole('button',{name:/BANK-15/}));
  const dialog=within(screen.getByRole('dialog'));
  expect(dialog.queryByRole('button',{name:'Storna ricevuta'})).toBeNull();
  fireEvent.click(dialog.getByRole('button',{name:'Chiudi'}));
  let sheet;
  const print=vi.spyOn(window,'print').mockImplementation(()=>{sheet=document.querySelector('.rent-print-sheet');});
  try { fireEvent.click(group.getByRole('button',{name:'Stampa rendiconto'})); }
  finally { print.mockRestore(); }
  for(const text of ['Test Ada','60,00','BANK-15','07/2024','50%']) expect(sheet.textContent).toContain(text);
  expect(sheet.textContent).not.toContain('06/2024');
  expect(sheet.textContent).not.toContain('Prova SRL · #2');
  expect(sheet.querySelector('[data-unit-kind="office"]')).toBeTruthy();
  expect(sheet.querySelector('[data-unit-kind="other"]')).toBeTruthy();
  expect(document.querySelector('.rent-print-sheet')).toBeNull();
  expect(api.rentalOutflow).not.toHaveBeenCalled();
});

it('keeps owner reports out of the operator view',async()=>{
  await openHome({...homeState(),manage_cash:false,can_adjust_month:false});
  fireEvent.click(button('Rendiconti'));
  for(const name of ['Morosità','Rendiconto periodico','Versamenti ai proprietari']) {
    expect(screen.queryByRole('button',{name})).toBeNull();
  }
});

it('shows actual rent, outstanding months and held deposit in both the lease and the tenant profile',async()=>{
  const contract={...lease,first_due:'2026-10-01',prices:[{kind:'rate',month:'2026-11',amount:'80'}]};
  const receipts=[
    {...slip,cents:6000,snapshot:{...slip.snapshot,lines:[{month:'2026-10',cents:6000}]}},
    {...slip,id:15,cents:10000,kind:'deposit',balance_cents:9000},
    {...slip,id:16,reversed:true},
  ];
  api.getRentals.mockResolvedValueOnce({...finance,contracts:[contract],receipts});
  setup({role:'viewer'});
  fireEvent.click(await screen.findByRole('button',{name:'Contatti 2'}));
  fireEvent.click(screen.getByText('Prova SRL'));
  const check=()=>{
    const facts=within(screen.getByRole('dialog')).getByText('Canoni incassati in Flussio').closest('section');
    expect(facts.textContent).toMatch(/Canone corrente 12\/2026.*80,00/);
    expect(facts.textContent).toMatch(/Cauzione in custodia90,00/);
    expect(facts.textContent).toMatch(/Flussio60,00/);
    expect(facts.textContent).toMatch(/Residuo a oggi 19\/12\/2026160,00/);
  };
  check();
  fireEvent.click(button('Apri contratto'));
  check();
  expect(within(screen.getByRole('dialog')).queryByText('Varia canone')).toBeNull();
});

it('opens the manager dashboard and drills down to a read-only receipt, the account and the register',async()=>{
  await openHome(homeState());
  expect(button('Cruscotto').getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('In pari')).toBeTruthy();
  fireEvent.click(screen.getByText('Canoni incassati lordi'));
  fireEvent.click(button(/2026-ABCD23FGH7.*Movimento #23/));
  const dialog=within(screen.getByRole('dialog'));
  expect(dialog.queryByRole('button',{name:'Storna ricevuta'})).toBeNull();
  expect(dialog.getByText(/Ricevuta · 2026-ABCD/)).toBeTruthy();
  fireEvent.click(dialog.getByRole('button',{name:'Chiudi'}));
  fireEvent.click(button(/^Banca 0,00/));
  expect(screen.queryByText('Canoni incassati lordi')).toBeNull();
  fireEvent.click(button(/^Cassa 120,00/));
  fill(screen.getByLabelText('Conto di prima nota'),'1');
  expect(screen.getByText('Canoni incassati lordi')).toBeTruthy();
  fireEvent.click(button('Registro'));
  expect(button('Registro').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(button('Cruscotto'));
  expect(screen.getByText('In pari')).toBeTruthy();
  expect(api.getRentals).toHaveBeenCalledTimes(1);
});

it.each(['/real-estate/rentals','/real-estate/rentals/overview'])('keeps the secretary on the register at %s',async path=>{
  await openHome({...homeState(),can_adjust_month:false,manage_cash:false},path);
  expect(button('Registro').getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByText('Cruscotto')).toBeNull();
  expect(screen.queryByText('Controlli del responsabile')).toBeNull();
  expect(screen.queryByText('Quadratura')).toBeNull();
});

it('opens only the requested pending handover with a fresh count and preserves the confirmation guard',async()=>{
  const state=homeState();
  state.receipts[0]={...state.receipts[0],operator_id:6,holder_id:6,pending:true,handover_id:3};
  state.handovers=[{id:3,sender_id:6,receipt_ids:[9],status:'pending',prepared_at:'2026-12-19T13:00:00Z',cents:12000}];
  await openHome(state);
  fireEvent.click(screen.getByText('Residuo in cassa e banca'));
  expect(button(/2026-ABCD.*Leo Test.*Riservato per consegne/)).toBeTruthy();
  fireEvent.click(screen.getByText('Consegne in attesa'));
  fireEvent.click(button(/Consegna #3.*Leo Test/));
  const dialog=within(screen.getByRole('dialog',{name:'Consegna #3'}));
  expect(dialog.getByRole('button',{name:/Confermo di aver/}).disabled).toBe(true);
  expect(api.saveHandover).not.toHaveBeenCalled();
});

it('flags an unmatched movement and refreshes the whole dashboard without posting',async()=>{
  const state=homeState();
  state.rental_postings[0].entries[0].cents--;
  await openHome(state);
  expect(screen.getByRole('status').textContent).toContain('Da verificare');
  expect(screen.getByText('Scostamento da prima nota').parentElement.textContent).toContain('0,01');
  fireEvent.click(screen.getByText('Anomalie'));
  expect(screen.getByText(/Verifica movimento e conto/)).toBeTruthy();
  expect(screen.getByText(/#1 119,99/)).toBeTruthy();
  api.getRentals.mockResolvedValueOnce(homeState());
  fireEvent.click(button('Aggiorna'));
  await screen.findByText('In pari');
  expect(api.getRentals).toHaveBeenCalledTimes(2);
  expect(api.rentalOutflow).not.toHaveBeenCalled();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('links a contract expiry and a suspended opening directly to the correct records',async()=>{
  const state=homeState();
  state.contracts[0].opening={status:'draft',cutoff:'2025-01',entries:{},version:1,contract_revision:1};
  await openHome(state);
  fireEvent.click(screen.getByText('Scadenze nei prossimi 30 giorni'));
  fireEvent.click(button(/Box 12.*15\/01\/2027/));
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Chiudi finestra'}));
  fireEvent.click(screen.getByText('Storico da verificare'));
  fireEvent.click(button(/Box 12.*Bozza/));
  expect(screen.getByRole('dialog',{name:'Situazione iniziale'})).toBeTruthy();
  expect(api.saveRentalOpening).not.toHaveBeenCalled();
});

it('opens the selected draft balance without counting it as a new receipt',async()=>{
  await openHome({...homeState(),carryovers:[carryDraft]});
  expect(button(/^Residuo locazioni 120,00/)).toBeTruthy();
  fireEvent.click(screen.getByText('Storico da verificare'));
  fireEvent.click(button(/SI-34.*Box 12/));
  expect(screen.getByRole('dialog',{name:'Saldi iniziali'})).toBeTruthy();
  expect(api.saveRentalCarry).not.toHaveBeenCalled();
});

it('uses Italian month labels and collects a deposit separately with two print copies',async()=>{
  api.getRentals.mockResolvedValueOnce({...adminFinance,receipts:[]});
  const deposit={...slip,kind:'deposit',snapshot:{...slip.snapshot,lines:[]}};
  api.collectRent.mockResolvedValueOnce({...adminFinance,receipt_id:9,receipts:[deposit]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Registra incasso'}));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/Prova SRL/}));
  fireEvent.click(button('Selezione manuale'));
  expect(button(/^06\/2024/).textContent).toMatch(/giu/i);
  fireEvent.click(button('Cauzione'));
  fill(screen.getByLabelText('Cauzione da incassare (€)'),'121');
  expect(button(/Riepilogo · 121/).disabled).toBe(true);
  fill(screen.getByLabelText('Cauzione da incassare (€)'),'120,00');
  fireEvent.click(button(/Riepilogo · 120/));
  fireEvent.click(button(/Conferma incasso · 120/));
  await screen.findByText(/Ricevuta · 2026-ABCD/,{selector:'.rent-modal h2'});
  expect(api.collectRent).toHaveBeenCalledWith(expect.objectContaining({kind:'deposit',months:[],cents:12000}));
  fireEvent.click(button('Stampa A4'));
  const copies=receiptCopies();
  expect(copies).toHaveLength(2);
  expect(copies[0].textContent).toContain('Deposito cauzionale');
  expect(copies[0].textContent).not.toContain('Canone di locazione');
  fireEvent.click(button('Indietro'));
  fireEvent.click(button('Restituisci cauzione'));
  fill(screen.getByLabelText('Importo (€)'),'40,50');
  fireEvent.click(button(/Riepilogo · 40,50/));
  expect(button(/Conferma restituzione/)).toBeTruthy();
});

it('requires a reason to reverse a whole receipt and reopens its months without reprinting it',async()=>{
  api.getRentals.mockResolvedValueOnce(adminFinance);
  api.rentalOutflow.mockResolvedValueOnce({...adminFinance,outflows:[{...op,kind:'reverse'}],outflow_id:1,
    receipts:[{...slip,reversed:true,balance_cents:0}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Ricevute'}));
  fireEvent.click(button(/2026-ABCD/));
  fireEvent.click(button('Storna ricevuta'));
  expect(button(/Riepilogo · 120/).disabled).toBe(true);
  fill(screen.getByLabelText('Causale obbligatoria'),'Mese errato');
  fireEvent.click(button(/Riepilogo · 120/));
  expect(api.rentalOutflow).not.toHaveBeenCalled();
  fireEvent.click(button(/Conferma storno/));
  await screen.findByText('Uscita registrata in prima nota.');
  expect(api.rentalOutflow).toHaveBeenCalledWith(expect.objectContaining({receipt_id:9,kind:'reverse',reason:'Mese errato',cents:12000}));
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button(/2026-ABCD/));
  expectNoReceiptPrint();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Registro'));
  fill(screen.getByRole('combobox',{name:'Anno'}),'2024');
  expect(button(/^Prova SRL · 06\/2024/).getAttribute('aria-label')).not.toContain('Pagato');
});

it('shows net cash for the operator and sends a net handover without owner controls',async()=>{
  const cost={...op,kind:'expense',cents:500,items:[{...op.items[0],cents:500}]};
  const r={...finance,manage_cash:false,can_adjust_month:false,receipts:[slip]};
  api.getRentals.mockResolvedValueOnce(r);
  api.rentalOutflow.mockResolvedValueOnce({...r,outflow_id:1,outflows:[cost],receipts:[{...slip,balance_cents:11500,expenses:500}]});
  api.saveHandover.mockResolvedValueOnce({...r,receipts:[{...slip,handover_id:7,balance_cents:11500}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(button('Registra spesa'));
  fill(screen.getByRole('combobox',{name:/Incasso di riferimento/}),'9');
  fill(screen.getByLabelText('Importo (€)'),'5,00');
  fill(screen.getByLabelText('Causale obbligatoria'),'Duplicato chiave');
  fireEvent.click(button(/Riepilogo · 5,00/));
  fireEvent.click(button(/Conferma spesa/));
  await screen.findByText('Uscita registrata in prima nota.');
  fireEvent.click(button('Chiudi'));
  expect(screen.getByText('La mia cassa · Ada Leone')).toBeTruthy();
  expect(button(/Contanti in custodia.*115/)).toBeTruthy();
  fireEvent.click(button('Prepara consegna'));
  const box=within(screen.getByRole('dialog'));
  fireEvent.click(box.getByRole('checkbox',{name:slip.code}));
  expect(box.getByText('1 Ricevuta')).toBeTruthy();
  fireEvent.click(box.getByRole('button',{name:'Prepara consegna'}));
  await screen.findByText('Consegna aggiornata.');
  expect(api.saveHandover).toHaveBeenCalledWith(undefined,{receipt_ids:[9],cents:11500});
  fireEvent.click(button('Rendiconti'));
  expect(screen.queryByText('Versamenti ai proprietari')).toBeNull();
});

it('selects one owner share and produces a reprintable statement with no other owner details',async()=>{
  const lines=[{month:'2024-06',share:'50.0000',gross:3000,expense:200,cents:2800}];
  const due={owner_id:1,receipt_id:9,account_id:1,cents:2800,lines};
  const payout={...op,kind:'payout',owner_id:1,owner_name:'Test Ada',cents:2800,items:[due]};
  api.getRentals.mockResolvedValueOnce({...adminFinance,owner_due:[due]});
  api.rentalOutflow.mockResolvedValueOnce({...adminFinance,outflow_id:1,outflows:[payout],receipts:[{...slip,balance_cents:2800}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Rendiconti'}));
  fireEvent.click(button('Versamenti ai proprietari'));
  fireEvent.click(button(/Test Ada · 28/));
  fireEvent.click(screen.getByRole('checkbox',{name:slip.code}));
  fireEvent.click(button(/Riepilogo · 28/));
  fireEvent.click(button(/Confermo il versamento/));
  await screen.findByText('Uscita registrata in prima nota.');
  expect(api.rentalOutflow).toHaveBeenCalledWith(expect.objectContaining({kind:'payout',owner_id:1,cents:2800,selections:[{receipt_id:9,lines}]}));
  expect(button('Stampa rendiconto')).toBeTruthy();
  const sheet=document.querySelector('.rent-print-sheet');
  for(const text of ['Test Ada','30,00','2,00','28,00','06/2024','2026-ABCD'])expect(sheet.textContent).toContain(text);
});

function newYearState() {
  const entries={};
  for(let i=0;i<24;i++) {
    const month=new Date(Date.UTC(2025,i,1)).toISOString().slice(0,7);
    entries[month]={state:'paid',source:'Quaderno',cents:6000};
  }
  entries['2025-02'].state='due';
  entries['2026-10']={state:'due',source:'Registro',cents:7000};
  entries['2026-11'].state='review';
  const c={...lease,first_due:'2025-01-01',opening:{status:'confirmed',cutoff:'2027-01',entries},
    prices:[{kind:'rate',month:'2026-10',amount:'70'},{kind:'rate',month:'2027-01',amount:'80'}]};
  const other={...lease,id:22,property_id:9,first_due:'2026-12-01'};
  return {...finance,today:'2027-01-04',contracts:[c,other],units:[unit,{...unit,property_id:9,name:'Box 13'}],
    receipts:[{...slip,issued_on:'2026-12-30',kind:'deposit'},{...slip,id:15,reversed:true},
      {...slip,id:16,issued_on:'2026-09-10',snapshot:{...slip.snapshot,lines:[{month:'2026-09',cents:6000}]}}]};
}

const decemberState={...finance,today:'2026-12-23',contracts:[
  {...lease,first_due:'2025-12-01',monthly_rent:'70.00'}
]};

async function openQuick(state, tenant=/Prova SRL.*Box 12/) {
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Registra incasso'}));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:tenant}));
  return within(screen.getByRole('dialog'));
}

it('offers manual selection as the third main choice and keeps arrears as a secondary shortcut',async()=>{
  const pay=await openQuick(searchFixture(),/In corso.*Rossi Ada/);
  const manual=pay.getByRole('button',{name:'Selezione manuale',expanded:false});
  const two=pay.getByRole('button',{name:/^2 mesi/});
  const arrears=pay.getByRole('button',{name:/^Solo arretrati.*840,00/});
  expect(within(manual.parentElement).getAllByRole('button')).toEqual([
    pay.getByRole('button',{name:/^1 mese/}),two,manual,pay.getByRole('button',{name:/^Tutto a oggi/})
  ]);
  fireEvent.click(two);
  fireEvent.click(manual);
  expect(manual.getAttribute('aria-expanded')).toBe('true');
  expect(two.getAttribute('aria-pressed')).toBe('false');
  expect(pay.getByText('12/2025, 01/2026')).toBeTruthy();
  expect(pay.getByLabelText('Anno').value).toBe('2025');
  fireEvent.click(arrears);
  expect(manual.getAttribute('aria-expanded')).toBe('false');
  expect(arrears.getAttribute('aria-pressed')).toBe('true');
  expect(pay.queryByLabelText('Anno')).toBeNull();
  expect(pay.getByText('12/2025, 01–11/2026')).toBeTruthy();
  expect(pay.getByRole('button',{name:/Riepilogo · 840/})).toBeTruthy();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('keeps manual selection available when there is just one open month',async()=>{
  const pay=await openQuick({...finance,contracts:[{...lease,first_due:'2026-12-01'}]});
  expect(pay.queryByRole('button',{name:/^Solo arretrati|^Tutto a oggi|^2 mesi/})).toBeNull();
  fireEvent.click(pay.getByRole('button',{name:'Selezione manuale'}));
  expect(pay.getByRole('button',{name:/^12\/2026/,pressed:true})).toBeTruthy();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('keeps quick choices on box 021 separate from the former lease and posts only after review',async()=>{
  const state=searchFixture();
  const pay=await openQuick(state,/In corso.*Rossi Ada/);
  const summary=pay.getByRole('region',{name:'Situazione del contratto'});
  expect(summary.textContent).toMatch(/840,00.*12 mensilità.*12\/2025.*Canone corrente70,00.*Mese corrente.*12\/2026.*70,00.*Totale aperto.*910,00/);
  expect(pay.getByRole('button',{name:/^1 mese.*70,00/,pressed:true})).toBeTruthy();
  expect(pay.queryByLabelText('Anno')).toBeNull();
  fireEvent.click(button(/^2 mesi.*140,00/));
  expect(pay.getByText('12/2025, 01/2026')).toBeTruthy();
  fireEvent.click(button(/^Solo arretrati.*840,00/));
  expect(pay.getByText('12/2025, 01–11/2026')).toBeTruthy();
  fireEvent.click(button(/^Tutto a oggi.*910,00/));
  expect(pay.getByText('12/2025, 01–12/2026')).toBeTruthy();
  expect(pay.queryByRole('status')).toBeNull();
  fireEvent.click(button(/Riepilogo · 910/));
  expect(pay.getByText('12/2025')).toBeTruthy();
  expect(pay.getByText('12/2026')).toBeTruthy();
  expect(pay.queryByText('01/2027')).toBeNull();
  expect(api.collectRent).not.toHaveBeenCalled();
  fireEvent.click(button('Modifica'));
  fireEvent.click(button(/^2 mesi/));
  fill(pay.getByLabelText('Modalità di pagamento'),'bank');
  fireEvent.click(button(/Riepilogo · 140/));
  expect(api.collectRent).not.toHaveBeenCalled();
  api.collectRent.mockRejectedValueOnce({code:'RENTAL_ALREADY_PAID'});
  fireEvent.click(button(/Conferma incasso · 140/));
  expect(api.collectRent).toHaveBeenCalledTimes(1);
  expect(api.collectRent).toHaveBeenCalledWith(expect.objectContaining({
    contract_id:41,months:['2025-12','2026-01'],cents:14000,method:'bank',account_id:2
  }));
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.collectRent).toHaveBeenCalledTimes(1);
});

it('reviews the whole open balance at historical rates before posting a single receipt',async()=>{
  const state=newYearState();
  const lines=[{month:'2025-02',cents:6000},{month:'2026-10',cents:7000},{month:'2027-01',cents:8000}];
  const receipt={...slip,id:31,issued_on:state.today,cents:21000,snapshot:{...slip.snapshot,lines}};
  const pay=await openQuick(state);
  api.collectRent.mockResolvedValueOnce({...state,receipt_id:31,receipts:[...state.receipts,receipt]});
  fireEvent.click(button(/^Tutto a oggi.*210,00/));
  fireEvent.click(button(/Riepilogo · 210/));
  expect(pay.queryByRole('alert')).toBeNull();
  expect(api.collectRent).not.toHaveBeenCalled();
  const submit=button(/Conferma incasso · 210/);
  fireEvent.click(submit);
  fireEvent.click(submit);
  await screen.findByRole('dialog',{name:'Ricevuta'});
  expect(api.collectRent).toHaveBeenCalledTimes(1);
  expect(api.collectRent).toHaveBeenCalledWith({
    contract_id:21,revision:1,months:['2025-02','2026-10','2027-01'],cents:21000,
    method:'cash',account_id:1,request_key:expect.any(String)
  });
});

it('blocks quick totals above the receipt limit without truncating the selection',async()=>{
  const pay=await openQuick({...finance,contracts:[{...lease,first_due:'2026-11-01',monthly_rent:'5000000000'}]});
  expect(pay.getByRole('button',{name:/^2 mesi/}).disabled).toBe(true);
  expect(pay.getByText(/supera il limite per ricevuta/)).toBeTruthy();
  expect(pay.getByRole('button',{name:/^1 mese/,pressed:true}).disabled).toBe(false);
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('uses historical rates, skips paper and review months and keeps advances manual',async()=>{
  const pay=await openQuick(newYearState());
  fireEvent.click(button(/^2 mesi.*130,00/));
  expect(pay.getByText('02/2025, 10/2026')).toBeTruthy();
  fireEvent.click(button(/^Tutto a oggi.*210,00/));
  expect(pay.getByText('02/2025, 10/2026, 01/2027')).toBeTruthy();
  fireEvent.click(button('Cauzione'));
  expect(pay.queryByRole('region',{name:'Dai mesi più vecchi'})).toBeNull();
  fireEvent.click(button('Canoni'));
  fireEvent.click(button('Selezione manuale'));
  fill(pay.getByLabelText('Anno'),'2027');
  fireEvent.click(pay.getByRole('button',{name:/^02\/2027/}));
  expect(button(/Riepilogo · 290/)).toBeTruthy();
  fireEvent.click(button(/^1 mese.*60,00/));
  expect(pay.getByText('02/2025',{selector:'small'})).toBeTruthy();
  expect(button(/Riepilogo · 60/)).toBeTruthy();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('skips paid and zero months and retains an exception in a quick two-month receipt',async()=>{
  const c={...lease,first_due:'2026-09-01',prices:[
    {kind:'exception',month:'2026-09',amount:'45.25'},
    {kind:'exception',month:'2026-10',amount:'0'}
  ]};
  const paid={...slip,snapshot:{...slip.snapshot,lines:[{month:'2026-11',cents:6000}]}};
  const pay=await openQuick({...finance,contracts:[c],receipts:[paid]});
  fireEvent.click(button(/^2 mesi.*105,25/));
  expect(pay.getByText('09/2026, 12/2026')).toBeTruthy();
  fireEvent.click(button(/Riepilogo · 105,25/));
  expect(pay.queryByRole('alert')).toBeNull();
  expect(pay.getByText('09/2026').parentNode.textContent).toContain('45,25');
  expect(pay.getByText('12/2026').parentNode.textContent).toContain('60,00');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('does not propose a future payment when the current month is the only one due',async()=>{
  const pay=await openQuick({...finance,contracts:[{...lease,first_due:'2026-12-01'}]});
  expect(pay.getByRole('region',{name:'Situazione del contratto'}).textContent)
    .toMatch(/0,00.*Primo mese aperto12\/2026.*Totale aperto.*60,00/);
  expect(pay.queryByRole('button',{name:/^2 mesi/})).toBeNull();
  expect(pay.getByRole('button',{name:/^1 mese.*60,00/,pressed:true})).toBeTruthy();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('leaves a fully settled lease unselected and still allows a manual advance',async()=>{
  const current={...slip,snapshot:{...slip.snapshot,lines:[{month:'2026-12',cents:6000}]}};
  const pay=await openQuick({...finance,contracts:[{...lease,first_due:'2026-12-01'}],receipts:[current]});
  expect(pay.getByRole('region',{name:'Situazione del contratto'}).textContent).toMatch(/Pagato.*Totale aperto.*0,00/);
  expect(pay.queryByRole('region',{name:'Dai mesi più vecchi'})).toBeNull();
  expect(button(/Riepilogo · 0,00/).disabled).toBe(true);
  expect(pay.getByRole('button',{name:/^12\/2026/}).disabled).toBe(true);
  fill(pay.getByLabelText('Anno'),'2027');
  fireEvent.click(pay.getByRole('button',{name:/^01\/2027/}));
  expect(button(/Riepilogo · 60/).disabled).toBe(false);
  expect(api.collectRent).not.toHaveBeenCalled();
});

async function openJanuary() {
  setup();
  fill(await screen.findByRole('combobox',{name:'Anno'}),'2027');
  fill(screen.getByLabelText('Vista del registro'),'first');
  fill(screen.getByRole('searchbox'),'Box 12');
  fireEvent.click(button(/^Prova SRL · 01\/2027/));
  return within(screen.getByRole('dialog'));
}

it('splits completed, current and future gaps, excluding selected months and deposits',async()=>{
  api.getRentals.mockResolvedValueOnce(decemberState);
  const pay=await openJanuary();
  const split=/Arretrati 840,00\s*€ \+ Mese corrente 70,00\s*€ = 910,00/;
  expect(pay.getByRole('status').textContent).toMatch(split);
  fireEvent.click(button(/Riepilogo · 70/));
  expect(pay.getByRole('alert').textContent).toMatch(split);
  fireEvent.click(button('Modifica'));
  fireEvent.click(pay.getByRole('button',{name:/^03\/2027/}));
  fireEvent.click(button(/Riepilogo · 140/));
  expect(pay.getByRole('alert').textContent).toMatch(/Arretrati 840,00.*Mese corrente 70,00.*Mesi futuri 70,00.*= 980,00/);
  fireEvent.click(button('Modifica'));
  fill(pay.getByLabelText('Anno'),'2026');
  fireEvent.click(pay.getByRole('button',{name:/^12\/2026/}));
  expect(pay.getByRole('status').textContent).not.toContain('Mese corrente');
  fireEvent.click(button('Cauzione'));
  expect(pay.queryByRole('status')).toBeNull();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('refreshes the January grid after a concurrent payment without replaying the POST',async()=>{
  const paid={...slip,cents:7000,snapshot:{...slip.snapshot,lines:[{month:'2025-12',cents:7000}]}};
  api.getRentals.mockResolvedValueOnce(decemberState).mockResolvedValueOnce({...decemberState,receipts:[paid]});
  api.collectRent.mockRejectedValueOnce({code:'RENTAL_PRIOR_OPEN'});
  await openJanuary();
  fireEvent.click(button(/Riepilogo · 70/));
  fireEvent.click(button('Mantieni selezione'));
  fireEvent.click(button(/Conferma incasso/));
  await screen.findByText(/precedenti.*Registro aggiornato/);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByLabelText('Anno').value).toBe('2027');
  expect(screen.getByLabelText('Vista del registro').value).toBe('first');
  expect(screen.getByRole('searchbox').value).toBe('Box 12');
  expect(button(/Anni precedenti.*770,00.*01\/2026/)).toBeTruthy();
  fireEvent.click(button(/^Prova SRL · 01\/2027/));
  expect(within(screen.getByRole('dialog')).getByRole('status').textContent).toMatch(/770,00.*70,00.*= 840,00/);
  fireEvent.click(button(/Riepilogo · 70/));
  expect(button(/Conferma incasso/).disabled).toBe(true);
  expect(api.getRentals).toHaveBeenCalledTimes(2);
  expect(api.collectRent).toHaveBeenCalledTimes(1);
});

it('retries only the read when a paid month conflict is followed by a failed refresh',async()=>{
  api.getRentals.mockResolvedValueOnce(finance).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({...finance,receipts:[slip]});
  api.collectRent.mockRejectedValueOnce({code:'RENTAL_ALREADY_PAID'});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:/Anni precedenti.*06\/2024/}));
  fireEvent.click(button(/Riepilogo · 60/));
  fireEvent.click(button(/Conferma incasso/));
  fireEvent.click(await screen.findByRole('button',{name:'Riprova'}));
  await screen.findByText(/già incassata.*Registro aggiornato/);
  expect(button(/Anni precedenti.*08\/2024/)).toBeTruthy();
  expect(api.getRentals).toHaveBeenCalledTimes(3);
  expect(api.collectRent).toHaveBeenCalledTimes(1);
});

it('keeps the original request key after an uncertain network result',async()=>{
  api.getRentals.mockResolvedValueOnce(finance);
  api.collectRent.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
  setup();
  fireEvent.click(await screen.findByRole('button',{name:/Anni precedenti.*06\/2024/}));
  fireEvent.click(button(/Riepilogo · 60/));
  fireEvent.click(button(/Conferma incasso/));
  await screen.findByText(/Esito incerto/);
  expect(api.collectRent).toHaveBeenCalledTimes(1);
  fireEvent.click(button(/Conferma incasso/));
  await screen.findByText(/Esito incerto/);
  expect(api.collectRent.mock.calls[1]).toEqual(api.collectRent.mock.calls[0]);
  expect(api.getRentals).toHaveBeenCalledTimes(1);
});

it('flags previous years on the January row and replaces two months at their historical rates',async()=>{
  api.getRentals.mockResolvedValueOnce(newYearState());
  setup();
  const badge=await screen.findByRole('button',{name:/Anni precedenti.*130,00.*02\/2025/});
  const row=within(badge.closest('tr'));
  fireEvent.click(row.getByRole('button',{name:/^Prova SRL · 01\/2027/}));
  const pay=within(screen.getByRole('dialog'));
  expect(pay.getByRole('status').textContent).toMatch(/02\/2025, 10\/2026.*130,00/);
  const summary=pay.getByRole('region',{name:'Situazione del contratto'});
  expect(summary.textContent).toMatch(/130,00.*2 mensilità.*02\/2025.*10\/09\/2026.*80,00/);
  expect(summary.textContent).toMatch(/altri contratti.*60,00.*Box 13/);
  fireEvent.click(pay.getByRole('button',{name:/^02\/2027/}));
  fireEvent.click(pay.getByRole('button',{name:/Sostituisci con 02\/2025, 10\/2026.*130,00/}));
  expect(pay.getByRole('combobox',{name:'Anno'}).value).toBe('2025');
  expect(pay.queryByRole('status')).toBeNull();
  fireEvent.click(pay.getByRole('button',{name:/Riepilogo · 130/}));
  expect(pay.getByRole('button',{name:/Conferma incasso · 130/}).disabled).toBe(false);
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('opens the earliest outstanding month directly and keeps deposits separate',async()=>{
  api.getRentals.mockResolvedValueOnce(newYearState());
  setup();
  fireEvent.click(await screen.findByRole('button',{name:/Anni precedenti.*130,00/}));
  const pay=within(screen.getByRole('dialog'));
  expect(pay.getByRole('button',{name:/^02\/2025/,pressed:true})).toBeTruthy();
  expect(pay.queryByRole('status')).toBeNull();
  fireEvent.click(pay.getByRole('button',{name:'Cauzione'}));
  expect(pay.queryByText('Primo mese aperto')).toBeNull();
});

it('requires an explicit override in January and keeps it off both printed copies',async()=>{
  const state=newYearState();
  const receipt={...slip,id:30,issued_on:'2027-01-04',cents:8000,snapshot:{...slip.snapshot,
    lines:[{month:'2027-01',cents:8000}],skipped:[{month:'2025-02',cents:6000},{month:'2026-10',cents:7000}],
    acknowledged_at:'2027-01-04T08:43:00Z'}};
  api.getRentals.mockResolvedValueOnce(state);
  api.collectRent.mockResolvedValueOnce({...state,receipt_id:30,receipts:[receipt]});
  setup();
  const row=(await screen.findByRole('button',{name:/Anni precedenti.*130,00/})).closest('tr');
  fireEvent.click(within(row).getByRole('button',{name:/^Prova SRL · 01\/2027/}));
  fireEvent.click(button(/Riepilogo · 80/));
  expect(button(/Conferma incasso/).disabled).toBe(true);
  expect(button(/Sostituisci con febbraio 2025.*60,00/)).toBeTruthy();
  fireEvent.click(button('Mantieni selezione'));
  fireEvent.click(button(/Conferma incasso · 80/));
  const dialog=await screen.findByRole('dialog',{name:'Ricevuta'});
  expect(dialog.textContent).toMatch(/lasciate aperte.*02\/2025, 10\/2026.*Ada Leone.*09:43/);
  expect(api.collectRent).toHaveBeenCalledWith(expect.objectContaining({contract_id:21,
    months:['2027-01'],prior_open:['2025-02','2026-10'],cents:8000}));
  fireEvent.click(button('Stampa A4'));
  expect(receiptCopies()).toHaveLength(2);
  for(const copy of receiptCopies()) expect(copy.textContent).not.toContain('02/2025');
});

it('opens December from the plate, requires a gap decision, and posts only the chosen months once',async()=>{
  const contract={...lease,first_due:'2024-10-01'};
  const state={...finance,today:'2024-12-19',contracts:[contract]};
  api.getRentals.mockResolvedValueOnce(state);
  api.collectRent.mockResolvedValueOnce({...state,receipt_id:slip.id,receipts:[slip]});
  setup();
  fill(await screen.findByRole('searchbox'),'aa123bb');
  fireEvent.click(button(/^Prova SRL · 12\/2024/));
  const pay=within(screen.getByRole('dialog'));
  expect(pay.getByRole('button',{name:/^12\/2024/,pressed:true})).toBeTruthy();
  fireEvent.click(pay.getByRole('button',{name:/^10\/2024/}));
  fireEvent.click(button(/Riepilogo · 120/));
  expect(screen.getByRole('alert').textContent).toContain('novembre 2024');
  expect(button(/Conferma incasso/).disabled).toBe(true);
  fireEvent.click(button('Aggiungi novembre 2024'));
  expect(button(/Conferma incasso · 180/).disabled).toBe(false);
  fireEvent.click(pay.getByRole('button',{name:'Modifica'}));
  fill(pay.getByRole('combobox',{name:'Anno'}),'2025');
  fireEvent.click(pay.getByRole('button',{name:/^01\/2025/}));
  expect(button(/Riepilogo · 240/)).toBeTruthy();
  fireEvent.click(pay.getByRole('button',{name:/^01\/2025/}));
  fill(pay.getByRole('combobox',{name:'Anno'}),'2024');
  fireEvent.click(pay.getByRole('button',{name:/^11\/2024/}));
  fireEvent.click(button(/Riepilogo · 120/));
  fireEvent.click(button('Mantieni selezione'));
  const submit=button(/Conferma incasso · 120/);
  fireEvent.click(submit);
  fireEvent.click(submit);
  await screen.findByRole('dialog',{name:'Ricevuta'});
  expect(api.collectRent).toHaveBeenCalledTimes(1);
  expect(api.collectRent).toHaveBeenCalledWith(expect.objectContaining({months:['2024-10','2024-12'],cents:12000}));
});

it('keeps the tenant, contracts and plate search in context when inspecting, editing and closing nested dialogs',async()=>{
  const next={...lease,id:22,property_id:9,plates:['BB543CC'],keys_given:4,remotes_given:3};
  const state={...adminFinance,units:[unit,{...unit,property_id:9,name:'Box 13'}],contracts:[lease,next],
    receipts:[slip,{...slip,id:15,reversed:true,code:'VOID'}]};
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fill(await screen.findByRole('searchbox'),'aa123');
  fireEvent.click(button('Prova SRL'));
  const profile=screen.getByRole('dialog',{name:'Scheda anagrafica'});
  const sections=profile.querySelectorAll('.rent-profile');
  expect(sections).toHaveLength(2);
  expect(sections[0].textContent).toContain('AA123BB');
  expect(sections[0].textContent).not.toContain('BB543CC');
  expect(sections[1].textContent).toMatch(/BB543CC.*Chiavi consegnate · 4.*Telecomandi consegnati · 3/);
  fireEvent.click(within(profile).getByText(/Ricevute · 2/));
  fireEvent.click(within(profile).getByRole('button',{name:/VOID/}));
  expectNoReceiptPrint();
  fireEvent.keyDown(document,{key:'Escape'});
  expect(screen.getByRole('dialog')).toBe(profile);
  fireEvent.click(within(profile).getAllByRole('button',{name:'Apri contratto'})[0]);
  fireEvent.keyDown(document,{key:'Escape'});
  expect(screen.getByRole('dialog')).toBe(profile);
  fireEvent.click(button('Modifica anagrafica'));
  const editor=within(screen.getByRole('dialog'));
  fill(editor.getByLabelText('Telefono'),'123456');
  api.saveRentalParty.mockResolvedValueOnce({...state,parties:[parties[0],{...parties[1],phone:'123456'}]});
  fireEvent.click(editor.getByRole('button',{name:'Salva'}));
  await within(profile).findByText('123456');
  fireEvent.click(button('Chiudi'));
  expect(screen.getByRole('searchbox').value).toBe('aa123');
  fireEvent.click(button(/Contatti/));
  fill(screen.getByRole('searchbox'),'bb543cc');
  fireEvent.click(button(/Prova SRL/));
  expect(screen.getByRole('dialog').textContent).toContain('123456');
});

function searchFixture() {
  const garage = {...unit, name:'Box Nord n. 021', unit_number:'021', building:'Nord'};
  const current = {...lease, id:41, tenant:'Rossi Ada', start_date:'2025-12-01',
    first_due:'2025-12-01',monthly_rent:'70.00'};
  const former = {...lease, id:42, tenant:'Ex conduttore', tenant_id:3, first_due:'2024-08-01',
    end_date:'2024-08-31',plates:['EX123ZZ']};
  const partial = {...lease, id:43, tenant:'Test021 SRL', tenant_id:4, property_id:9, plates:[]};
  return {...finance, can_manage_contracts:false, manage_cash:false,
    units:[garage,{...unit, property_id:9,external_id:'IMM-000009'}], contracts:[partial,former,current]};
}

it('keeps the filtered lease, annual forecast and live balance when switching layouts and semesters',async()=>{
  api.getRentals.mockResolvedValueOnce(searchFixture());
  setup();
  const search=await screen.findByRole('searchbox');
  fill(search,'021');
  const detail=()=>screen.getByRole('region',{name:'Dettaglio della selezione'});
  const figures=()=>Array.from(detail().querySelectorAll('dd'),n=>n.textContent.split(/\s/)[0]);
  expect(figures()).toEqual(['70,00','770,00','70,00','910,00']);
  expect(detail().textContent).toMatch(/Rossi Ada.*Previsto nell’anno 2026 · 840,00.*Ex conduttore · 60,00/);
  expect(screen.getByRole('columnheader',{name:/dic/i}).getAttribute('aria-current')).toBe('date');
  fill(screen.getByLabelText('Vista del registro'),'first');
  expect(screen.getAllByRole('columnheader')).toHaveLength(8);
  fireEvent.click(button('Scheda box'));
  expect(document.querySelectorAll('.ledger-tiles .ledger-month')).toHaveLength(12);
  expect(button(/^Rossi Ada · 12\/2026/).textContent).toMatch(/dicembre.*70,00.*Mese corrente/i);
  const overdue = button(/^Rossi Ada · 11\/2026.*Scaduto/);
  expect(overdue.querySelector('.ledger-state').textContent.trim()).toBe('Scaduto');
  expect(overdue.querySelector('.ledger-state svg[data-icon="warning"][aria-hidden="true"]')).toBeTruthy();
  expect(figures()).toEqual(['70,00','770,00','70,00','910,00']);
  fireEvent.click(button(/Incassa sul contratto.*Rossi Ada/));
  const payment=within(screen.getByRole('dialog'));
  expect(payment.getByRole('button',{name:/^2 mesi.*140,00/})).toBeTruthy();
  expect(payment.getByRole('region',{name:'Situazione del contratto'}).textContent).toContain('12/2025');
  fireEvent.click(button('Annulla'));
  fireEvent.click(button(/Arretrati contratto cessato.*Ex conduttore/));
  expect(within(screen.getByRole('dialog')).getByText('Ex conduttore')).toBeTruthy();
  fireEvent.click(button('Annulla'));
  fireEvent.click(button('Griglia annuale'));
  expect(screen.getByLabelText('Vista del registro').value).toBe('first');
  expect(search.value).toBe('021');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('selects by property and lease ID across tenant changes, including in read-only mode',async()=>{
  const first={...lease,end_date:'2026-03-31'};
  const next={...lease,id:32,tenant:'Altra persona',tenant_id:3,start_date:'2026-04-01',first_due:'2026-04-01'};
  api.getRentals.mockResolvedValueOnce({...finance,contracts:[first,next]});
  setup({role:'viewer'});
  fireEvent.click(await screen.findByRole('button',{name:'Scheda box'}));
  const picker=screen.getByLabelText('Immobile e contratto');
  expect(picker.value).toBe('8/21');
  expect(button('Riga precedente').disabled).toBe(true);
  fireEvent.click(button('Riga successiva'));
  expect(picker.value).toBe('8/32');
  expect(button('Riga successiva').disabled).toBe(true);
  expect(document.querySelectorAll('.ledger-tiles .outside')).toHaveLength(3);
  expect(screen.queryByRole('button',{name:/Incassa sul contratto|Registra incasso/})).toBeNull();
  fireEvent.click(button(/^Altra persona · 04\/2026/));
  expect(screen.getByRole('dialog').textContent).toContain('Altra persona');
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Griglia annuale'));
  expect(document.querySelector('.ledger-active').textContent).toContain('Altra persona');
  fireEvent.click(button('Scheda box'));
  fireEvent.click(button('Anno precedente'));
  expect(screen.getByLabelText('Immobile e contratto').value).toBe('8/21');
  expect(document.querySelector('.ledger-tiles .is-current')).toBeNull();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('keeps the same property across years even if the contract ends and the first visible unit is different',async()=>{
  const second={...lease,id:32,property_id:9,start_date:'2026-03-01',first_due:'2026-03-01',end_date:'2026-09-30'};
  const later={...unit,property_id:9,name:'Box 13',unit_number:'13',external_id:'IMM-000009'};
  api.getRentals.mockResolvedValueOnce({...finance,units:[unit,later],contracts:[lease,second]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:/^Box 13/}));
  fireEvent.click(button('Scheda box'));
  fireEvent.click(button('Anno successivo'));
  expect(screen.getByLabelText('Immobile e contratto').value).toBe('9/vacant');
  expect(document.querySelectorAll('.ledger-tiles .outside')).toHaveLength(12);
  expect(screen.queryByRole('button',{name:/Incassa sul contratto/})).toBeNull();
  expect(button(/Arretrati contratto cessato.*420,00/)).toBeTruthy();
  fireEvent.click(button('Anno precedente'));
  expect(screen.getByLabelText('Immobile e contratto').value).toBe('9/32');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('keeps register filters folded, counts only advanced choices and clears one or all across views',async()=>{
  api.getRentals.mockResolvedValueOnce(searchFixture());
  setup();
  const search=await screen.findByRole('searchbox');
  const toggle=button('Filtri');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByLabelText('Tutti i parchi')).toBeNull();
  fireEvent.click(button(/Solo liberi/));
  fill(search,'021');
  expect(button('Filtri')).toBe(toggle);
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fill(screen.getByLabelText('Tutti i parchi'),'parco esempio');
  fill(screen.getByLabelText(itLabels['rentals.allBuildings']),'nord');
  fill(screen.getByLabelText('Tutti i proprietari'),'1');
  fill(screen.getByLabelText('Situazione immobili'),'unitsArrears');
  fireEvent.click(button('Filtri (4)'));
  expect(screen.queryByLabelText('Situazione immobili')).toBeNull();
  fireEvent.click(button('Scheda box'));
  fireEvent.click(button(/Rimuovi filtro.*Nord/));
  expect(button('Filtri (3)')).toBe(toggle);
  expect(button(/Solo liberi/).getAttribute('aria-pressed')).toBe('true');
  expect(search.value).toBe('021');
  fireEvent.click(toggle);
  expect(screen.getByLabelText('Tutti i parchi').value).toBe('parco esempio');
  expect(screen.getByLabelText(itLabels['rentals.allBuildings']).value).toBe('');
  expect(screen.getByLabelText('Tutti i proprietari').value).toBe('1');
  expect(screen.getByLabelText('Situazione immobili').value).toBe('unitsArrears');
  fireEvent.click(toggle);
  fireEvent.click(button('Azzera filtri'));
  expect(button('Filtri').getAttribute('aria-expanded')).toBe('false');
  expect(button(/Solo liberi/).getAttribute('aria-pressed')).toBe('false');
  expect(search.value).toBe('');
  expect(button('Scheda box').getAttribute('aria-pressed')).toBe('true');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('finds unresolved opening months without charging them or blocking other rent',async()=>{
  const state=openingState('confirmed',{'2026-10':paper,'2026-11':{state:'due',cents:6000}});
  state.contracts[0].first_due='2026-09-01';
  state.contracts[0].opening.cutoff='2026-12';
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Filtri'}));
  fill(screen.getByLabelText('Situazione immobili'),'unitsReview');
  expect(button(/^Prova SRL · 09\/2026/).textContent).toContain('?');
  fireEvent.click(button('Scheda box'));
  expect(button(/^Prova SRL · 09\/2026/).textContent).toContain('Da verificare');
  const detail=screen.getByRole('region',{name:'Dettaglio della selezione'});
  expect(detail.textContent).toContain(itLabels['rentals.pendingOpeningNotice']);
  expect(Array.from(detail.querySelectorAll('dd'),n=>n.textContent.split(/\s/)[0])).toEqual(['0,00','60,00','60,00','120,00']);
  fireEvent.click(button(/Incassa sul contratto/));
  const payment=within(screen.getByRole('dialog'));
  expect(payment.getByRole('region',{name:'Situazione del contratto'}).textContent).toContain('11/2026');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('keeps receipt, paper, advance, suspended and future states separate in the card',async()=>{
  const state=openingState('confirmed',{'2026-11':paper,'2027-01':paper});
  state.receipts=[{...slip,snapshot:{...slip.snapshot,lines:[{month:'2026-10',cents:6000}]}}];
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Scheda box'}));
  expect(button(/^Prova SRL · 12\/2026/).textContent).toContain('Da verificare');
  fireEvent.click(button(/^Prova SRL · 10\/2026.*Pagato/));
  expect(screen.getByRole('dialog',{name:'Ricevuta'}).textContent).toContain(slip.code);
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button(/^Prova SRL · 11\/2026.*Pagato su carta/));
  expect(within(screen.getByRole('dialog')).getByText(paper.source)).toBeTruthy();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Anno successivo'));
  expect(button(/^Prova SRL · 01\/2027/).textContent).toContain('Pagato in anticipo');
  expect(button(/^Prova SRL · 02\/2027/).textContent).toContain('Previsto');
  fireEvent.click(button(/^Prova SRL · 02\/2027/));
  expect(within(screen.getByRole('dialog')).getByRole('button',{name:/^02\/2027/,pressed:true})).toBeTruthy();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('applies the property status filter to both views and to collection without falling back to partial hits',async()=>{
  const state=searchFixture();
  state.contracts[2]={...state.contracts[2],first_due:'2027-01-01'};
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  const search=await screen.findByRole('searchbox');
  fill(search,'021');
  fireEvent.click(button('Filtri'));
  fill(screen.getByLabelText('Situazione immobili'),'unitsCurrent');
  expect(screen.queryByRole('table')).toBeNull();
  fireEvent.click(button('Scheda box'));
  expect(screen.queryByText(/Test021 SRL/)).toBeNull();
  fireEvent.click(button('Registra incasso'));
  const picker=within(screen.getByRole('dialog'));
  expect(picker.getByText(itLabels['rentals.noEligibleLease'])).toBeTruthy();
  expect(picker.queryByText(/Test021 SRL/)).toBeNull();
  fireEvent.click(picker.getByRole('button',{name:'Chiudi finestra'}));
  fireEvent.click(button('Azzera filtri'));
  expect(screen.getByLabelText('Situazione immobili').value).toBe('');
  expect(screen.getByLabelText('Immobile e contratto')).toBeTruthy();
});

it('keeps exact units and individual balances separate in the register and the collection picker',async()=>{
  api.getRentals.mockResolvedValueOnce(searchFixture());
  setup();
  const search = await screen.findByRole('searchbox');
  const matches = () => within(screen.getByRole('region',{name:'Contratti trovati'}));
  for (const q of ['21','021','Box 021']) {
    fill(search,q);
    const [active, ended] = matches().getAllByRole('button');
    expect(active.textContent).toMatch(/In corso.*Rossi Ada.*840,00.*Mese corrente.*70,00/);
    expect(ended.textContent).toMatch(/Cessato.*Ex conduttore.*60,00/);
    expect(screen.queryByText('Box 12')).toBeNull();
    expect(screen.queryByRole('button',{name:/Arretrati complessivi/})).toBeNull();
    expect(button(/Corrispondenze esatte 1/).getAttribute('aria-pressed')).toBe('true');
  }
  fireEvent.click(matches().getByRole('button',{name:/In corso/}));
  expect(button(/Arretrati complessivi.*12 Mensilità.*840,00/)).toBeTruthy();
  fireEvent.click(button('Registra incasso'));
  const picker = within(screen.getByRole('dialog'));
  expect(picker.getByRole('searchbox').value).toBe('Box 021');
  expect(picker.queryByText(/Test021 SRL/)).toBeNull();
  fireEvent.click(picker.getByRole('button',{name:/Cessato.*Ex conduttore/}));
  fireEvent.click(button('Selezione manuale'));
  expect(screen.getByRole('button',{name:/^08\/2024/,pressed:true})).toBeTruthy();
  fireEvent.click(button('Cambia contratto'));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/In corso.*Rossi Ada/}));
  fireEvent.click(button('Selezione manuale'));
  expect(screen.getByRole('button',{name:/^12\/2025/,pressed:true})).toBeTruthy();
  fireEvent.click(button('Annulla'));
  expect(search.value).toBe('Box 021');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('switches to partial results explicitly, resets on new input and still finds plates and inverted names',async()=>{
  api.getRentals.mockResolvedValueOnce(searchFixture());
  setup();
  const search = await screen.findByRole('searchbox');
  fill(search,'021');
  fireEvent.click(button('Altri risultati 1'));
  expect(screen.getByRole('table').textContent).toContain('Test021 SRL');
  expect(screen.queryByText('Box Nord n. 021')).toBeNull();
  fireEvent.click(button('Registra incasso'));
  const picker = within(screen.getByRole('dialog'));
  expect(picker.getByRole('button',{name:/Test021 SRL/})).toBeTruthy();
  expect(picker.queryByRole('button',{name:/Rossi Ada/})).toBeNull();
  fill(picker.getByRole('searchbox'),'21');
  expect(picker.getByRole('button',{name:/Rossi Ada/})).toBeTruthy();
  fireEvent.click(picker.getByRole('button',{name:'Chiudi finestra'}));
  fill(search,'ada rossi');
  expect(screen.getByRole('table').textContent).toContain('Rossi Ada');
  fill(search,'ex123zz');
  expect(button(/Cessato.*Ex conduttore.*60,00/)).toBeTruthy();
  expect(screen.queryByText('Rossi Ada')).toBeNull();
  fill(search,'21');
  expect(button('Corrispondenze esatte 1').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(button('Azzera filtri'));
  expect(screen.getByRole('table').textContent).toContain('Test021 SRL');
  expect(screen.getByRole('table').textContent).toContain('Rossi Ada');
});

it('requires a choice for identical box numbers and carries the building filter into collection',async()=>{
  const state = searchFixture();
  state.units.push({...state.units[0],property_id:10,unit_number:'21',building:'Sud',external_id:'IMM-000010'});
  state.contracts.push({...state.contracts[2],property_id:10,id:51,tenant:'Rossi Ada'});
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fill(await screen.findByRole('searchbox'),'Box 021');
  expect(button('Corrispondenze esatte 2')).toBeTruthy();
  expect(button(/In corso.*Rossi Ada.*Sud.*IMM-000010/)).toBeTruthy();
  expect(button(/In corso.*Rossi Ada.*Nord.*IMM-000008/)).toBeTruthy();
  fireEvent.click(button('Filtri'));
  fill(screen.getByLabelText(itLabels['rentals.allBuildings']),'sud');
  fireEvent.click(button('Filtri (1)'));
  fireEvent.click(button('Registra incasso'));
  const picker=within(screen.getByRole('dialog'));
  expect(picker.getByRole('button',{name:/Rossi Ada.*Sud/})).toBeTruthy();
  expect(picker.queryByRole('button',{name:/Rossi Ada.*IMM-000008/})).toBeNull();
  fireEvent.click(picker.getByRole('button',{name:'Rimuovi filtri qui'}));
  expect(picker.getAllByRole('button',{name:/In corso.*Rossi Ada/})).toHaveLength(2);
  fireEvent.click(picker.getByRole('button',{name:'Chiudi finestra'}));
  fireEvent.click(button('Filtri (1)'));
  expect(screen.getByLabelText(itLabels['rentals.allBuildings']).value).toBe('sud');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('keeps the active, former and upcoming tenant identifiable when changing year and searching as a viewer',async()=>{
  const state = searchFixture();
  state.contracts[2].end_date='2026-12-31';
  state.contracts.push({...state.contracts[2],id:99,tenant:'Nuovo',tenant_id:6,start_date:'2027-01-01',first_due:'2027-01-01',end_date:null});
  api.getRentals.mockResolvedValueOnce(state);
  setup({role:'viewer'});
  fill(await screen.findByRole('searchbox'),'21');
  fireEvent.click(button('Anno successivo'));
  expect(button(/In corso.*Rossi Ada.*840,00/)).toBeTruthy();
  expect(button(/Futuro.*Nuovo.*0,00/)).toBeTruthy();
  fireEvent.click(button(/Cessato.*Ex conduttore.*60,00/));
  expect(screen.queryByRole('button',{name:/Registra incasso/})).toBeNull();
  fireEvent.click(button('Immobili 2'));
  fill(screen.getByRole('searchbox'),'Box 21');
  expect(button(/Box Nord.*Cessato.*Ex conduttore.*In corso.*Rossi Ada/)).toBeTruthy();
  expect(screen.queryByText('Box 12')).toBeNull();
  fireEvent.click(button('Contratti'));
  fill(screen.getByRole('searchbox'),'021');
  expect(screen.getByRole('table').textContent).toContain('Nuovo');
  expect(screen.getByRole('table').textContent).not.toContain('Test021 SRL');
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('never substitutes an unrelated tenant when the exact box is vacant or under review', async()=>{
  const state = searchFixture();
  state.contracts = [state.contracts[0],{...state.contracts[2],first_due:null}];
  state.units.push({...unit, property_id:10, unit_number:'22', name:'Box 22',external_id:'IMM-000010'});
  state.contracts[0].tenant='Test021 022';
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Registra incasso'}));
  const picker=within(screen.getByRole('dialog'));
  for (const q of ['021','022']) {
    fill(picker.getByRole('searchbox'),q);
    expect(picker.getByText(itLabels['rentals.noEligibleLease'])).toBeTruthy();
    expect(picker.queryByRole('button',{name:/Test021/})).toBeNull();
    fireEvent.click(picker.getByRole('button',{name:/Altri risultati/}));
    expect(picker.getByRole('button',{name:/Test021/})).toBeTruthy();
  }
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('keeps an ended debt separate from both later tenants and collects only the old contract',async()=>{
  const former={...lease,tenant:'Ex inquilino',tenant_id:3,end_date:'2024-08-31'};
  const next={...lease,id:22,start_date:'2026-01-01',first_due:'2026-01-01',end_date:'2026-05-31'};
  const latest={...lease,id:23,start_date:'2026-06-01',first_due:'2026-06-01',tenant:' Nuovo inquilino'};
  api.getRentals.mockResolvedValueOnce({...finance,contracts:[former,next,latest],receipts:[slip]});
  setup();
  const badge=await screen.findByRole('button',{name:/Arretrati contratto cessato.*60,00.*Ex inquilino.*08\/2024/});
  expect(button(/Arretrati contratto cessato.*300,00.*Prova SRL/)).toBeTruthy();
  expect(screen.getAllByRole('button',{name:/Arretrati contratto cessato/})).toHaveLength(2);
  expect(button(/Arretrati complessivi.*12 Mensilità.*720,00/)).toBeTruthy();
  fireEvent.click(badge);
  const pay=within(screen.getByRole('dialog'));
  expect(pay.getByText('Ex inquilino')).toBeTruthy();
  expect(pay.getByRole('button',{name:/^08\/2024/,pressed:true})).toBeTruthy();
  fireEvent.click(button('Annulla'));
  fireEvent.click(button(/^Nuovo inquilino · 06\/2026/));
  expect(within(screen.getByRole('dialog')).queryByRole('status')).toBeNull();
  fireEvent.click(button('Annulla'));
  fill(screen.getByRole('searchbox'),'Nuovo inquilino');
  expect(screen.queryByRole('button',{name:/Arretrati contratto cessato/})).toBeNull();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('opens an unoccupied unit’s former contract in read-only mode and filters debt by historical owner',async()=>{
  const ended={...lease,end_date:'2024-08-31'};
  const ownership=[{month:'2024-01',shares:unit.shares},{month:'2024-08',shares:[{party_id:2,share:'100'}]}];
  api.getRentals.mockResolvedValueOnce({...finance,units:[{...unit,ownership}],contracts:[ended],can_collect:false});
  setup();
  const badge=await screen.findByRole('button',{name:/Arretrati contratto cessato.*180,00.*06\/2024/});
  expect(within(badge.closest('tr')).getByText('Nessun contratto nell’anno')).toBeTruthy();
  fireEvent.click(button('Filtri'));
  fill(screen.getByLabelText(itLabels['rentals.allOwners']),'2');
  fireEvent.click(button(/Arretrati contratto cessato.*60,00.*08\/2024/));
  expect(screen.getByRole('dialog').textContent).toContain('Prova SRL');
  expect(screen.queryByRole('button',{name:'Registra incasso'})).toBeNull();
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('excludes anomalies, current and future months and lists ended balances outside the selected year',async()=>{
  const ended={...lease,first_due:'2024-10-01',end_date:'2024-12-31'};
  const legacy={...lease,id:23,property_id:9,tenant_id:null,first_due:null};
  api.getRentals.mockResolvedValueOnce({...finance,today:'2025-01-15',contracts:[ended,legacy],
    units:[unit,{...unit,property_id:9,name:'Storico'}]});
  setup();
  fill(await screen.findByRole('combobox',{name:'Anno'}),'2027');
  fireEvent.click(button(/Prima del 2027.*180/));
  expect(screen.getByText(/Prova SRL · Box 12 · 10\/2024 · 3 Mensilità/)).toBeTruthy();
  fireEvent.click(button(/Da verificare/));
  expect(screen.getByText(/Contratto storico senza/)).toBeTruthy();
  fireEvent.click(button('Contratti'));
  fill(screen.getByLabelText('Contratti da mostrare'),'all');
  expect(screen.getAllByRole('row')).toHaveLength(3);
  fill(screen.getByLabelText('Contratti da mostrare'),'ended');
  expect(screen.getAllByRole('row')).toHaveLength(2);
  expect(screen.getByText(/180,00/)).toBeTruthy();
});

it('keeps the owner ID between forecasts and payments, and opens the suspended property by snapshot ID',async()=>{
  const shares=[{party_id:1,share:40},{party_id:2,share:60}];
  const pending={...slip,missing_shares:true,balance_cents:12000,snapshot:{...slip.snapshot,property_id:9}};
  const state={...adminFinance,contracts:[{...lease,first_due:'2024-07-01',end_date:'2024-08-31'}],
    units:[{...unit,shares},{...unit,property_id:9,name:'Box rinominato',shares:[]}],receipts:[pending]};
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Rendiconti'}));
  fill(screen.getByLabelText('Anno'),'2024');
  fill(screen.getByLabelText('Tutti i proprietari'),'2');
  expect(screen.getByRole('table').textContent).toMatch(/120,00.*72,00/);
  const forecast=screen.getByRole('table').querySelector('.rent-forecast-lines');
  fireEvent.click(forecast.querySelector('summary'));
  expect(forecast.textContent).toMatch(/07\/2024.*60%.*36,00.*08\/2024.*60%.*36,00/);
  fireEvent.click(button('Versamenti ai proprietari'));
  expect(screen.getByLabelText('Tutti i proprietari').value).toBe('2');
  fireEvent.click(screen.getByText(/Sospesi senza attribuzione/));
  fireEvent.click(button(/2026-ABCD/));
  expect(screen.queryByText('Storna ricevuta')).toBeNull();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Modifica quote'));
  expect(screen.getByRole('dialog',{name:'Box rinominato'})).toBeTruthy();
  fireEvent.click(button('Annulla'));
  expect(screen.getByText(/Sospesi senza attribuzione/).parentElement.open).toBe(true);
  fill(screen.getByLabelText('Tutti i proprietari'),'1');
  fireEvent.click(button('Canoni previsti'));
  expect(screen.getByLabelText('Tutti i proprietari').value).toBe('1');
  expect(screen.getByRole('table').textContent).toMatch(/120,00.*48,00/);
  expect(api.rentalOutflow).not.toHaveBeenCalled();
  expect(api.saveRentalUnit).not.toHaveBeenCalled();
});

it('shows only cash reversals on the affected till and keeps bank history searchable by movement',async()=>{
  const reversed={...slip,operator_id:6,operator_name:'Leo Test',holder_id:6,reversed:true,balance_cents:0};
  const bank={...reversed,id:11,method:'bank',code:'BANK'};
  const cashOut={...op,kind:'reverse',reason:'Contanti errati'};
  const bankOut={...cashOut,id:2,movement_id:45,reason:'Bonifico errato',items:[{...op.items[0],receipt_id:11}]};
  api.getRentals.mockResolvedValueOnce({...adminFinance,receipts:[reversed,bank],outflows:[cashOut,bankOut]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  expect(screen.queryByText(/Storico uscite/)).toBeNull();
  fireEvent.click(button(/Leo Test/));
  fireEvent.click(screen.getByText(/Storico uscite · 1/));
  expect(button(/Contanti errati.*Cassa interessata Leo Test.*Utente Ada Leone/)).toBeTruthy();
  expect(screen.queryByText(/Bonifico errato/)).toBeNull();
  fireEvent.click(button('Ricevute'));
  fill(screen.getByRole('searchbox'),'#45');
  expect(button(/Bonifico errato/)).toBeTruthy();
  expect(screen.queryByText(/Contanti errati/)).toBeNull();
});

it('a viewer can follow receipts and contacts but has no write commands even for a manager snapshot',async()=>{
  api.getRentals.mockResolvedValueOnce(adminFinance);
  setup({role:'viewer'});
  fireEvent.click(await screen.findByRole('button',{name:'Prova SRL'}));
  expect(screen.queryByText('Modifica anagrafica')).toBeNull();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Ricevute'));
  fireEvent.click(button(/2026-ABCD/));
  expect(screen.queryByText(/Storna ricevuta|Registra spesa|Registra incasso/)).toBeNull();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Cassa'));
  expect(screen.queryByText(/Operatori e abilitazioni|Prepara consegna/)).toBeNull();
});

it('allows exactly 120 selected instalments and blocks a 121st before review',async()=>{
  const state={...finance,today:'2034-01-19',contracts:[{...lease,first_due:'2024-01-01'}]};
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Registra incasso'}));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/Prova SRL/}));
  const payment=within(screen.getByRole('dialog'));
  expect(payment.getByRole('button',{name:/Tutto a oggi/}).disabled).toBe(true);
  expect(payment.getByRole('button',{name:/Solo arretrati/}).disabled).toBe(false);
  fireEvent.click(payment.getByRole('button',{name:/Solo arretrati/}));
  expect(payment.getByText(/Mesi selezionati · 120/)).toBeTruthy();
  fireEvent.click(payment.getByRole('button',{name:/^1 mese/}));
  fireEvent.click(payment.getByRole('button',{name:'Selezione manuale'}));
  fill(payment.getByLabelText('Anno'),'2033');
  fireEvent.click(payment.getByRole('button',{name:/^12\/2033/}));
  fireEvent.click(payment.getByRole('button',{name:/Seleziona mesi aperti/}));
  expect(payment.getByRole('button',{name:/Riepilogo/}).disabled).toBe(false);
  fill(payment.getByLabelText('Anno'),'2034');
  fireEvent.click(payment.getByRole('button',{name:/^01\/2034/}));
  expect(payment.getByRole('alert').textContent).toContain('120 mesi');
  expect(payment.getByRole('button',{name:/Riepilogo/}).disabled).toBe(true);
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('distinguishes matches in prior years from an empty search and takes the plate back to the oldest debt',async()=>{
  api.getRentals.mockResolvedValueOnce({...finance,contracts:[{...lease,end_date:'2024-08-31'}]});
  setup();
  fill(await screen.findByRole('combobox',{name:'Anno'}),'2027');
  const input=screen.getByRole('searchbox');
  fill(input,'AA123BB');
  expect(screen.getByRole('status').textContent).toMatch(/Nessun contratto per questi filtri nel 2027.*Mensilità arretrate · 3/);
  expect(screen.queryByText(/Nessun risultato/)).toBeNull();
  fireEvent.click(button(/Vai al 2024/));
  expect(screen.getByLabelText('Anno').value).toBe('2024');
  expect(input.value).toBe('AA123BB');
  expect(screen.getByRole('table').textContent).toContain('Prova SRL');
  fill(input,'NO-MATCH');
  expect(screen.getByText('Nessun risultato per questi filtri')).toBeTruthy();
  expect(screen.queryByText(/Vai al/)).toBeNull();
});

it('opens cash totals by current holder and reservation, retaining the breakdown after closing a receipt',async()=>{
  const reserved={...slip,pending:true,balance_cents:11500,expenses:500,holder_id:6};
  const deposit={...slip,id:15,code:'DEPOSIT',kind:'deposit',balance_cents:5000,snapshot:{...slip.snapshot,lines:[]}};
  const excluded=[{...slip,id:16,method:'bank',code:'BANK'},{...slip,id:17,code:'VOID',reversed:true},
    {...slip,id:18,code:'SPENT',balance_cents:0}];
  api.getRentals.mockResolvedValueOnce({...adminFinance,receipts:[reserved,deposit,...excluded]});
  setup();
  fireEvent.click(await screen.findByText(/Controlli del responsabile/));
  fireEvent.click(button(/Contanti in custodia.*165,00/));
  const panel=name=>within(screen.getByRole('region',{name}));
  const all=panel('Contanti in custodia');
  expect(all.getAllByRole('button')).toHaveLength(3);
  expect(all.getByRole('button',{name:/Prova SRL.*Box 12.*Leo Test.*06–07\/2024.*ABCD.*115,00/})).toBeTruthy();
  fireEvent.click(button(/^Riservato per consegne.*115,00/));
  const held=panel('Riservato per consegne');
  expect(held.queryByText(/DEPOSIT/)).toBeNull();
  fireEvent.click(held.getByRole('button',{name:/ABCD/}));
  const dialog=within(screen.getByRole('dialog'));
  expect(dialog.getByText(/Ricevuta · 2026-ABCD/)).toBeTruthy();
  fireEvent.click(dialog.getByRole('button',{name:'Chiudi'}));
  expect(held.getByText(/ABCD/)).toBeTruthy();
  fireEvent.click(button(/^Disponibile.*50,00/));
  const available=panel('Disponibile');
  expect(available.queryByText(/ABCD/)).toBeNull();
  expect(available.getByRole('button',{name:/Ada Leone.*Cauzione.*DEPOSIT.*50,00/})).toBeTruthy();
  fireEvent.click(available.getByRole('button',{name:'Chiudi'}));
  expect(screen.queryByRole('region',{name:'Disponibile'})).toBeNull();
  expect(api.saveHandover).not.toHaveBeenCalled();
});

it('keeps global cash details inside the operator scope and explains a zero balance',async()=>{
  api.getRentals.mockResolvedValueOnce({...finance,manage_cash:false,receipts:[
    slip,{...slip,id:10,code:'OTHER',operator_id:6,holder_id:6}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(button(/Contanti in custodia.*120,00/));
  expect(screen.queryByText(/OTHER/)).toBeNull();
  fireEvent.click(button(/Riservato per consegne.*0,00/));
  expect(within(screen.getByRole('region',{name:'Riservato per consegne'})).getByText(/Nessuna ricevuta/)).toBeTruthy();
});

it('drills into owner totals, keeps the filter, opens the payout and links a fully spent receipt without paying it',async()=>{
  const line=(gross,expense)=>({month:'2024-06',share:'50',gross,expense,cents:gross-expense});
  const due={owner_id:2,receipt_id:9,account_id:1,cents:2800,lines:[line(3000,200)]};
  const payout={...op,kind:'payout',owner_id:1,owner_name:'Test Ada',cents:2800,items:[
    {receipt_id:9,cents:2800,lines:[line(3000,200)]}]};
  const spent={...slip,id:11,code:'SPENT',balance_cents:0,expenses:6000,holder_id:6};
  api.getRentals.mockResolvedValueOnce({...adminFinance,receipts:[slip,spent],outflows:[payout],owner_due:[due],
    owner_expenses_only:[{owner_id:1,receipt_id:11,lines:[line(6000,6000)]}]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Rendiconti'}));
  fireEvent.click(button('Versamenti ai proprietari'));
  fireEvent.click(button(/Incassato lordo.*120,00/));
  const panel=name=>within(screen.getByRole('region',{name}));
  expect(panel('Incassato lordo').getAllByRole('button',{name:/ABCD/})).toHaveLength(2);
  fill(screen.getByLabelText('Tutti i proprietari'),'1');
  expect(panel('Incassato lordo').getAllByRole('button',{name:/ABCD/})).toHaveLength(1);
  expect(button(/Incassato lordo.*90,00/)).toBeTruthy();
  fireEvent.click(button(/^Spese.*62,00/));
  const costs=panel('Spese');
  fireEvent.click(costs.getByRole('button',{name:/Test Ada #1.*06\/2024.*SPENT.*60,00/}));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Chiudi'}));
  fireEvent.click(button(/Già versato.*28,00/));
  const paid=panel('Già versato');
  expect(paid.queryByText(/SPENT/)).toBeNull();
  fireEvent.click(paid.getByRole('button',{name:/Rendiconto del versamento #44/}));
  expect(button('Stampa rendiconto')).toBeTruthy();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Chiudi'}));
  expect(screen.getByLabelText('Tutti i proprietari').value).toBe('1');
  fireEvent.click(button(/Netto da versare.*0,00/));
  expect(panel('Netto da versare').getByText(/Nessuna ricevuta/)).toBeTruthy();
  fill(screen.getByLabelText('Tutti i proprietari'),'2');
  expect(panel('Netto da versare').getByRole('button',{name:/Prova SRL #2.*28,00/})).toBeTruthy();
  expect(api.rentalOutflow).not.toHaveBeenCalled();
});

it('links the manager checks to held deposits and the expanded unallocated list',async()=>{
  const deposit={...slip,id:15,kind:'deposit',code:'DEPOSIT',balance_cents:5000,snapshot:{...slip.snapshot,lines:[]}};
  const pending={...slip,missing_shares:true,snapshot:{...slip.snapshot,property_id:8}};
  api.getRentals.mockResolvedValueOnce({...adminFinance,receipts:[deposit,pending]});
  setup();
  fireEvent.click(await screen.findByText(/Controlli del responsabile/));
  fireEvent.click(button(/Cauzioni in custodia.*50,00/));
  expect(screen.getByText('DEPOSIT')).toBeTruthy();
  expect(screen.queryByText(slip.code)).toBeNull();
  fireEvent.click(button('Registro'));
  fireEvent.click(screen.getByText(/Controlli del responsabile/));
  fireEvent.click(button(/Sospesi senza quote.*120,00/));
  expect(screen.getByText(/Sospesi senza attribuzione/).parentElement.open).toBe(true);
  expect(button('Modifica quote')).toBeTruthy();
  expect(api.rentalOutflow).not.toHaveBeenCalled();
});

const openingState=(status,entries,extra={})=>({...finance,company_id:7,can_adjust_month:true,
  contracts:[{...lease,opening:status ? {cutoff:'2027-01',entries,status,version:1,contract_revision:1} : null}],...extra});
const paper={state:'paid',source:'Quaderno pag. 8',cents:6000};
const openInitial=async()=>{
  fireEvent.click(await screen.findByRole('button',{name:'Situazione iniziale'}));
  fireEvent.click(button(/Prova SRL.*Box 12/));
  return within(screen.getByRole('dialog',{name:'Situazione iniziale'}));
};

it('saves a paper range with an exception and an advance across years as a draft',async()=>{
  const state=openingState(null,{}, {can_adjust_month:false});
  api.getRentals.mockResolvedValueOnce(state);
  api.saveRentalOpening.mockResolvedValueOnce(state);
  setup();
  const dialog=await openInitial();
  expect(dialog.getByLabelText('Anno').value).toBe('2024');
  fireEvent.click(button('Seleziona mesi da classificare'));
  fireEvent.click(dialog.getByRole('button',{name:/^giu .*Da classificare/i}));
  fill(dialog.getByLabelText('Riferimento o motivo'),paper.source);
  fireEvent.click(button('Pagato su carta'));
  fill(dialog.getByLabelText('Anno'),'2027');
  fireEvent.click(dialog.getByRole('button',{name:/^gen .*Ordinario/i}));
  expect(button('Da incassare').disabled).toBe(true);
  expect(dialog.getByLabelText('Riferimento o motivo').value).toBe('');
  expect(button('Pagato in anticipo').disabled).toBe(true);
  fill(dialog.getByLabelText('Riferimento o motivo'),paper.source);
  fireEvent.click(button('Pagato in anticipo'));
  expect(screen.queryByRole('button',{name:'Verifica e conferma'})).toBeNull();
  fireEvent.click(button('Salva bozza'));
  await screen.findByText(/Bozza salvata/);
  const [id,payload]=api.saveRentalOpening.mock.calls[0];
  expect(id).toBe(21);
  expect(payload).toMatchObject({company_id:7,revision:1,version:0,action:'draft',cutoff:'2027-01'});
  expect(Object.keys(payload.entries)).toHaveLength(31);
  expect(payload.entries['2024-06']).toBeUndefined();
  expect(payload.entries['2027-01']).toEqual(paper);
  expect(api.collectRent).not.toHaveBeenCalled();
});

it('previews the complete draft before activation and follows paper references from the register',async()=>{
  const entries={'2026-11':paper,'2026-12':{...paper,state:'review'},'2027-01':paper};
  const initial=openingState('draft',entries);
  initial.contracts[0].first_due='2026-11-01';
  api.getRentals.mockResolvedValueOnce(initial);
  api.saveRentalOpening.mockResolvedValueOnce({...initial,contracts:[{...initial.contracts[0],
    opening:{...initial.contracts[0].opening,status:'confirmed',version:2}}]});
  setup();
  await openInitial();
  fireEvent.click(button('Verifica e conferma'));
  expect(api.saveRentalOpening).not.toHaveBeenCalled();
  fireEvent.click(button('Conferma situazione iniziale'));
  await screen.findByText(/Situazione iniziale confermata/);
  fireEvent.click(button('Registro'));
  fireEvent.click(button(/11\/2026 .*Pagato su carta/));
  expect(within(screen.getByRole('dialog')).getByText(paper.source)).toBeTruthy();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Registra incasso'));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:/Prova SRL/}));
  expect(button(/^11\/2026/).disabled).toBe(true);
  expect(button(/^12\/2026/).disabled).toBe(true);
  fill(within(screen.getByRole('dialog')).getByLabelText('Anno'),'2027');
  expect(button(/^01\/2027/).disabled).toBe(true);
  expect(button(/^02\/2027/).disabled).toBe(false);
});

it('keeps the opening schedule read-only for a viewer even with manager data',async()=>{
  api.getRentals.mockResolvedValueOnce(openingState('draft',{'2026-12':paper}));
  setup({role:'viewer'});
  const dialog=await openInitial();
  expect(dialog.queryByText(/Salva bozza|Annulla bozza|Verifica e conferma/)).toBeNull();
  expect(dialog.queryByLabelText('Riferimento o motivo')).toBeNull();
});

it('opens a protected draft directly from the new lease dialog',async()=>{
  api.getRentals.mockResolvedValueOnce({...registry,company_id:7,today:'2026-12-21'});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Contratti'}));
  fireEvent.click(button('Nuovo contratto'));
  const modal=within(screen.getByRole('dialog'));
  const input=k=>modal.getByLabelText(itLabels['rentals.'+k]);
  fill(input('tenant'),'2');
  fill(input('start_date'),'2022-05-10');
  fill(input('first_due'),'2024-06');
  fill(input('rentEuro'),'60');
  fireEvent.click(input('openingFromBook'));
  expect(input('openingCutoff').value).toBe('2027-01');
  api.saveRentalContract.mockResolvedValueOnce({...openingState('draft',{}),saved_id:21});
  fireEvent.click(modal.getByRole('button',{name:'Riepilogo'}));
  expect(api.saveRentalContract).not.toHaveBeenCalled();
  const review=within(screen.getByRole('dialog',{name:'Riepilogo contratto'}));
  expect(review.getByText(/Primo mese in Flussio · 01\/2027/)).toBeTruthy();
  fireEvent.click(review.getByRole('button',{name:'Conferma e salva'}));
  const draft=within(await screen.findByRole('dialog',{name:'Situazione iniziale'}));
  expect(draft.getByLabelText('Anno').value).toBe('2024');
  expect(api.saveRentalContract.mock.calls[0][1].opening).toMatchObject({cutoff:'2027-01',company_id:7});
  expect(draft.getByRole('button',{name:'Verifica e conferma'}).disabled).toBe(true);
});

it('requires a reason to correct confirmed months and shows both values before submitting',async()=>{
  const state=openingState('confirmed',{'2026-12':paper});
  state.contracts[0].first_due='2026-12-01';
  api.getRentals.mockResolvedValueOnce(state);
  api.saveRentalOpening.mockResolvedValueOnce(state);
  setup();
  const dialog=await openInitial();
  fireEvent.click(dialog.getByRole('button',{name:/^dic .*Pagato su carta/i}));
  fill(dialog.getByLabelText('Riferimento o motivo'),'Pagina 8, da incassare');
  fireEvent.click(button('Da incassare'));
  fireEvent.click(button('Verifica e conferma'));
  expect(button('Conferma rettifica').disabled).toBe(true);
  expect(dialog.getByText(/Quaderno pag. 8.*→.*Pagina 8, da incassare/)).toBeTruthy();
  fill(dialog.getByLabelText('Motivo della modifica'),'Riga sbagliata');
  fireEvent.click(button('Conferma rettifica'));
  await waitFor(()=>expect(api.saveRentalOpening).toHaveBeenCalledWith(21,expect.objectContaining({
    reason:'Riga sbagliata',action:'correct',version:1,
  })));
});

it('offers only matching movements and discards the selection when the balance changes',async()=>{
  const state=openingState(null,{},{carryovers:[]});
  api.rentalCarryMovements.mockResolvedValueOnce({company_id:7,items:[{id:210,date:'2026-12-22',description:'Fondo box'}]})
    .mockResolvedValueOnce({company_id:7,items:[]})
    .mockResolvedValueOnce({company_id:7,items:[{id:211,date:'2026-12-21',description:'Altro fondo'}]});
  await openCarry(state);
  fireEvent.click(button(/Nuovo saldo/));
  const editor=within(screen.getByRole('dialog'));
  fill(editor.getByLabelText('Contratto'),'21');
  fill(editor.getByLabelText('Cauzione o mese già pagato'),'deposit');
  fill(editor.getByLabelText(/Ricevuto prima/),'120');
  fill(editor.getByLabelText(/Già restituito/),'20');
  fill(editor.getByLabelText('Conto di prima nota'),'1');
  fill(editor.getByLabelText('Riscontro in prima nota'),'movement');
  await editor.findByRole('option',{name:/22.12.2026.*#210.*Fondo box/});
  expect(api.rentalCarryMovements).toHaveBeenCalledWith(expect.objectContaining({contract_id:21,account_id:'1',cents:10000}));
  fill(editor.getByLabelText(/Entrata da collegare/),'210');
  fill(editor.getByLabelText(/Già restituito/),'25');
  await editor.findByText(/Nessuna entrata libera/);
  expect(editor.getByLabelText(/Entrata da collegare/).value).toBe('');
  fill(editor.getByLabelText(/Cerca per descrizione/),'#211');
  await editor.findByRole('option',{name:/#211/});
  fill(editor.getByLabelText(/Entrata da collegare/),'211');
  api.saveRentalCarry.mockResolvedValueOnce({...state,carryovers:[carryDraft],carry_id:34});
  fireEvent.click(button('Salva bozza'));
  await screen.findByRole('button',{name:'Verifica e conferma'});
  expect(api.saveRentalCarry).toHaveBeenCalledWith(expect.objectContaining({
    details:expect.objectContaining({mode:'movement',movement_id:211,returned:2500})}));
});

it('reloads custody after a competing refund, discards the stale dialog and never reposts',async()=>{
  const fund={...slip,id:34,code:'SI-34',carry:true,kind:'deposit',cents:10000,balance_cents:10000,
    holder_id:5,movement_id:null,snapshot:{...slip.snapshot,source:'Blocco 12',lines:[]}};
  const state=openingState(null,{},{opening_funds:[fund],receipts:[],outflows:[],carryovers:[]});
  // Initial register, cash entry and finally the reload after the conflict.
  api.getRentals.mockResolvedValueOnce(state).mockResolvedValueOnce(state)
    .mockResolvedValueOnce({...state,opening_funds:[{...fund,balance_cents:0}]});
  api.rentalOutflow.mockRejectedValueOnce({code:'RENTAL_COMMITTED'});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(button(/SI-34/));
  fireEvent.click(button(/Restituisci cauzione/));
  fireEvent.click(button(/Riepilogo · 100/));
  fireEvent.click(button(/Conferma restituzione/));
  expect((await screen.findByRole('alert')).textContent).toContain('Saldi aggiornati');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(button(/Contanti in custodia.*0,00/).textContent).not.toContain('100,00');
  expect(api.rentalOutflow).toHaveBeenCalledTimes(1);
  expect(api.getRentals).toHaveBeenCalledTimes(3);
});

it('shows gross, cost, prior payment and net separately in the payout and printed copy',async()=>{
  const lines=[{month:'2024-07',share:'40',gross:2400,expense:200,paid:1000,cents:1200}];
  const due={owner_id:1,receipt_id:9,account_id:1,cents:1200,lines};
  const source={...slip,code:'SI-14',carry:true,cents:4500};
  const payout={...op,kind:'payout',owner_id:1,owner_name:'Test Ada',cents:1200,items:[due]};
  const state={...adminFinance,opening_funds:[source],receipts:[]};
  api.getRentals.mockResolvedValueOnce({...state,owner_due:[due]});
  api.rentalOutflow.mockResolvedValueOnce({...state,outflow_id:1,outflows:[payout]});
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Rendiconti'}));
  fireEvent.click(button('Versamenti ai proprietari'));
  fireEvent.click(button(/Test Ada · 12/));
  function check(container) {
    for(const text of ['Lordo','24,00','2,00','Già versato','10,00','12,00']) expect(container.textContent).toContain(text);
    expect(container.textContent).not.toContain('14,00');
  }
  check(screen.getByRole('dialog'));
  fireEvent.click(screen.getByRole('checkbox',{name:source.code}));
  fireEvent.click(button(/Riepilogo · 12/));
  fireEvent.click(button(/Confermo il versamento/));
  await screen.findByText('Uscita registrata in prima nota.');
  check(document.querySelector('.rent-print-sheet'));
});

it('filters both lists for the current month, preserves search and ignores the displayed year',async()=>{
  const future={...lease,id:32,property_id:9,plates:['BB345CC'],start_date:'2027-02-01',first_due:'2027-02-01'};
  api.getRentals.mockResolvedValueOnce({...finance,contracts:[lease,future],
    units:[unit,{...unit,property_id:9,name:'Box 13',unit_number:'13',external_id:'IMM-000009'}]});
  setup();
  const free=/Solo liberi/;
  fireEvent.click(await screen.findByRole('button',{name:free}));
  fireEvent.click(button('Anno successivo'));
  expect(screen.queryByText('Box 12')).toBeNull();
  expect(screen.getByText(/Locato da 02\/2027/)).toBeTruthy();
  fireEvent.click(button(/Immobili 2/));
  fireEvent.click(button(free));
  expect(screen.queryByText('Box 12')).toBeNull();
  expect(screen.getByText('Box 13')).toBeTruthy();
  fill(screen.getByRole('searchbox'),'Box 12');
  expect(screen.getByText(itLabels['rentals.noResults'])).toBeTruthy();
  fireEvent.click(button(free));
  expect(screen.getByText('Box 12')).toBeTruthy();
});

it('keeps collection available without giving access to contract changes',async()=>{
  api.getRentals.mockResolvedValueOnce({...finance,can_manage_contracts:false,manage_cash:false});
  setup();
  fireEvent.click(await screen.findByText('Apri contratto'));
  const dialog=within(screen.getByRole('dialog'));
  expect(dialog.getByRole('button',{name:'Registra incasso'}).matches(':disabled')).toBe(false);
  for(const key of ['rate','term','details','exception'])
    expect(dialog.queryByText(itLabels['rentals.action_'+key])).toBeNull();
  fireEvent.click(button('Chiudi'));
  fireEvent.click(button('Contratti'));
  expect(screen.queryByText('Nuovo contratto')).toBeNull();
});

it('grants contract management independently of cash collection',async()=>{
  api.getRentals.mockResolvedValueOnce({...finance,operators:[{id:6,name:'Leo Test',enabled:false,manage_contracts:false}]});
  api.saveRentalOperator.mockResolvedValueOnce(finance);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(screen.getByText(itLabels['rentals.manageOperators']));
  fireEvent.click(screen.getByLabelText(itLabels['rentals.canManageContracts']));
  fireEvent.click(button('Salva'));
  expect(api.saveRentalOperator).toHaveBeenCalledWith(6,{name:'Leo Test',enabled:false,manage_contracts:true,edit_contacts:false});
});

const deskProfile={role:'operatore',access_scope:'real_estate'};
const deskRegistry={...finance,directory_admin:false,manage_cash:false,rentals_only:true,
  can_adjust_month:false,can_manage_contracts:false,can_view_statements:false};

it('allows delegated rent collection without finance access and hides unassigned sections on a direct link',async()=>{
  api.getRentals.mockResolvedValueOnce(deskRegistry);
  render(<MemoryRouter initialEntries={['/real-estate/rentals/statements']}><RentalsPage/></MemoryRouter>,
    {modules:deskProfile});
  const nav=within(await screen.findByRole('group',{name:'Locazioni'}));
  expect(nav.getByRole('button',{name:'Registro'}).getAttribute('aria-pressed')).toBe('true');
  for (const name of ['Rendiconti','Situazione iniziale','Cruscotto']) expect(nav.queryByRole('button',{name})).toBeNull();
  fireEvent.click(button('Registra incasso'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(api.rentalCarryMovements).not.toHaveBeenCalled();
});

it('grants statement reading separately and without giving the desk collection or contract powers',async()=>{
  api.getRentals.mockResolvedValueOnce({...finance,operators:[{id:6,name:'Leo Test',enabled:false,rentals_only:true}]});
  api.saveRentalOperator.mockResolvedValueOnce(finance);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:'Cassa'}));
  fireEvent.click(screen.getByText(itLabels['rentals.manageOperators']));
  fireEvent.click(screen.getByLabelText(itLabels['rentals.canViewStatements']));
  fireEvent.click(button('Salva'));
  expect(api.saveRentalOperator).toHaveBeenCalledWith(6,{
    name:'Leo Test',enabled:false,manage_contracts:false,edit_contacts:false,view_statements:true,
  });
});

it('opens periodic statements read-only, then drops the full statement snapshot on revocation',async()=>{
  api.getRentals.mockResolvedValueOnce({...deskRegistry,can_view_statements:true,can_collect:false,
    receipts:[slip],statement_payments:[],owner_due:[{receipt_id:slip.id,owner_id:1,cents:6000,
      lines:[{month:'2024-06',share:'100',gross:6000,expense:0,cents:6000}]}]}).mockResolvedValueOnce(deskRegistry);
  api.rentalPermissions.mockResolvedValueOnce(deskRegistry);
  setup(deskProfile);
  fireEvent.click(await screen.findByRole('button',{name:'Rendiconti'}));
  expect(screen.getByRole('region',{name:'Rendiconto periodico'})).toBeTruthy();
  expect(screen.getByText('Stampa rendiconto')).toBeTruthy();
  expect(screen.queryByText('Versamenti ai proprietari')).toBeNull();
  expect(screen.queryByText('Registra incasso')).toBeNull();
  fireEvent.focus(window);
  await waitFor(()=>expect(api.getRentals).toHaveBeenCalledTimes(2));
  await screen.findByRole('button',{name:'Registro'});
  expect(screen.queryByText('Stampa rendiconto')).toBeNull();
  expect(screen.queryByRole('button',{name:'Rendiconti'})).toBeNull();
});

it('keeps contractual paper openings separate from carryovers and the accounting directory',async()=>{
  api.getRentals.mockResolvedValueOnce({...deskRegistry,can_manage_contracts:true});
  setup(deskProfile);
  fireEvent.click(await screen.findByRole('button',{name:'Situazione iniziale'}));
  expect(screen.queryByText(itLabels['rentals.carryTitle'])).toBeNull();
  fireEvent.click(button(/Contatti 2/));
  expect(screen.queryByText(itLabels['rentals.companyList'])).toBeNull();
  fireEvent.click(button(/Immobili 1/));
  fireEvent.click(screen.getByText('Box 12'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(document.querySelector('a[href^="/registry"]')).toBeNull();
});

it('revokes editing and collection on focus without a page reload',async()=>{
  api.getRentals.mockResolvedValueOnce({...finance,operator_id:9,manage_cash:false,can_manage_contracts:true,can_collect:true});
  api.rentalPermissions.mockResolvedValue({can_manage_contracts:false,can_collect:false});
  setup();
  fireEvent.click(await screen.findByText('Apri contratto'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.focus(window);
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByText('Apri contratto'));
  const dialog=within(screen.getByRole('dialog'));
  expect(dialog.queryByText('Registra incasso')).toBeNull();
  expect(dialog.queryByText(itLabels['rentals.action_rate'])).toBeNull();
});

it('offers only delivery details to a delegated operator and submits no protected fields',async()=>{
  const state={...registry,directory_admin:false,can_edit_contacts:true,can_manage_contracts:false,
    parties:[{...parties[1],revision:4}]};
  api.getRentals.mockResolvedValueOnce(state);
  setup();
  fireEvent.click(await screen.findByRole('button',{name:/Contatti 1/}));
  fireEvent.click(button(/Prova SRL/));
  fireEvent.click(button('Modifica recapiti'));
  const dialog=within(screen.getByRole('dialog'));
  expect(dialog.queryByLabelText(itLabels['rentals.tax_id'])).toBeNull();
  fill(dialog.getByLabelText('Indirizzo di recapito'),'Via Prova');
  api.saveRentalParty.mockResolvedValueOnce(state);
  fireEvent.click(dialog.getByRole('button',{name:'Salva'}));
  await waitFor(()=>expect(api.saveRentalParty).toHaveBeenCalledWith(2,{
    revision:4,phone:undefined,email:undefined,delivery_address:'Via Prova'
  }));
});
