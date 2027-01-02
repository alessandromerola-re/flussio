import { render } from './helpers/moduleRender.jsx';
import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RegistryPage from '../src/pages/RegistryPage.jsx';
import { api } from '../src/services/api.js';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, options = {}) => ({
      'pages.registry.title': 'Anagrafiche',
      'pages.registry.accounts': 'Conti',
      'pages.registry.categories': 'Categorie',
      'pages.registry.contacts': 'Contatti',
      'pages.registry.jobs': 'Commesse',
      'pages.registry.properties': 'Immobili',
      'pages.registry.selectRegistry': 'Seleziona anagrafica',
      'pages.registry.tools': 'Strumenti anagrafica',
      'pages.registry.status': 'Stato',
      'pages.registry.sort': 'Ordina',
      'pages.registry.sortNameAsc': 'Nome A–Z',
      'pages.registry.sortNameDesc': 'Nome Z–A',
      'pages.registry.sortStatus': 'Attivi prima',
      'pages.registry.searchPlaceholder': `Cerca tra ${options.entity}…`,
      'pages.registry.results': `di ${options.total} elementi`,
      'pages.registry.loading': `Caricamento ${options.entity}…`,
      'pages.registry.loadError': 'Impossibile caricare',
      'pages.registry.noResults': 'Nessun risultato',
      'pages.registry.emptyFiltered': 'Modifica la ricerca',
      'pages.registry.emptyTitle': `Nessun elemento in ${options.entity}`,
      'pages.registry.emptyDescription': 'Aggiungi il primo elemento',
      'pages.registry.createFirst': 'Crea il primo elemento',
      'pages.movements.income': 'Entrata',
      'pages.movements.expense': 'Uscita',
      'labels.active': 'Attivo',
      'labels.inactive': 'Inattivo',
      'labels.jobOpen': 'Attiva',
      'labels.jobClosed': 'Chiusa',
      'labels.bank': 'Banca',
      'forms.openingBalance': 'Saldo iniziale',
      'forms.currentBalance': 'Saldo attuale',
      'forms.search': 'Cerca',
      'forms.propertyCode': 'Codice immobile',
      'buttons.exportCsv': 'Esporta CSV',
      'pages.movements.importCsv': 'Importa CSV',
      'pages.movements.selectCsv': 'Seleziona un file CSV',
      'pages.registry.importConfirm': 'Importa e aggiorna',
      'pages.registry.importSummary': `Righe valide ${options.ok} · Create ${options.created} · Aggiornate ${options.updated} · Errori ${options.errors}`,
      'buttons.new': 'Nuovo',
      'buttons.save': 'Salva',
      'buttons.cancel': 'Annulla',
      'buttons.close': 'Chiudi',
      'forms.name': 'Nome',
      'forms.jobExpectedRevenue': 'Ricavi previsti',
      'forms.jobExpectedCost': 'Costi previsti',
      'forms.parentCategory': 'Categoria superiore',
      'forms.defaultCategory': 'Categoria predefinita',
      'forms.email': 'Email',
      'forms.phone': 'Telefono',
      'pages.jobs.expectedMargin': 'Margine previsto',
      'common.notSet': 'Non impostato',
      'buttons.edit': 'Modifica',
      'buttons.delete': 'Elimina',
      'buttons.details': 'Dettagli',
      'buttons.retry': 'Riprova',
      'buttons.reset': 'Reset',
      'common.all': 'Tutti',
      'common.none': 'Nessuno',
    }[key] || key),
  }),
}));

vi.mock('../src/services/api.js', () => ({
  api: {
    getAccounts: vi.fn(),
    getCategories: vi.fn(),
    getContacts: vi.fn(),
    getRentalDirectory: vi.fn(),
    getProperties: vi.fn(),
    getJobs: vi.fn(),
    updateAccount: vi.fn(),
    updateJob: vi.fn(),
    updateContact: vi.fn(),
    importEntityCsv: vi.fn(),
  },
}));

vi.mock('../src/utils/permissions.js', () => ({ canPermission: () => true }));

const renderPage = (tab='jobs') => render(<MemoryRouter initialEntries={['/registry?tab='+tab]}><RegistryPage /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  api.getAccounts.mockResolvedValue([
    { id: 1, name: 'Banca aziendale', type: 'bank', opening_balance: 100, balance: 250, is_active: true },
    { id: 2, name: 'Vecchia cassa', type: 'cash', opening_balance: 0, balance: 0, is_active: false },
  ]);
  api.getCategories.mockResolvedValue([
    { id: 3, name: 'Manutenzione', direction: 'expense', parent_id: 2, is_active: true },
    { id: 1, name: 'Immobili', direction: 'expense', parent_id: null, is_active: true },
    { id: 2, name: 'Costi', direction: 'expense', parent_id: 1, is_active: true },
  ]);
  api.getContacts.mockResolvedValue([]);
  api.getRentalDirectory.mockResolvedValue({ parties: [], units: [], contracts: [] });
  api.getProperties.mockResolvedValue([{ id: 5, name: 'Appartamento Centro', external_id: 'IMM-000005', is_active: true }]);
  api.getJobs.mockResolvedValue([]);
});

describe('RegistryPage scalable responsive UX', () => {
  it('keeps accounting properties and contacts without loading the rental directory for finance only', async () => {
    api.getProperties.mockResolvedValue([{id: 5, name: 'Box 12', in_rentals: true, is_active: true}]);
    api.getContacts.mockResolvedValue([{id: 8, name: 'Contatto contabile', rental_party_id: 7, is_active: true}]);
    render(<MemoryRouter initialEntries={['/registry?tab=properties']}><RegistryPage /></MemoryRouter>,
      {modules: {role: 'operatore', access_scope: 'finance'}});
    const row = await screen.findByText('Box 12');
    expect(row.closest('a')?.getAttribute('href')).toBe('/registry/properties/5');
    expect(screen.queryByText('rentals.rentalsList')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Contatti' }));
    expect((await screen.findByText('Contatto contabile')).closest('a')).toBeNull();
    expect(api.getRentalDirectory).not.toHaveBeenCalled();
    expect(document.querySelector('a[href^="/real-estate"]')).toBeNull();
  });
  it('does not close a fresh draft after browser back while a previous update is pending', async () => {
    let finish;
    api.updateAccount.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    function WithBack() {
      const navigate = useNavigate();
      return <><button onClick={() => navigate(-1)}>Back</button><RegistryPage /></>;
    }
    render(<MemoryRouter initialEntries={['/registry?tab=categories', '/registry?tab=accounts']} initialIndex={1}>
      <WithBack />
    </MemoryRouter>);
    await screen.findByText('Banca aziendale');
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifica' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(api.updateAccount).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'Categorie' });
    fireEvent.click(screen.getByRole('button', { name: 'Nuovo' }));
    const name = () => within(screen.getByRole('dialog')).getByLabelText('Nome');
    fireEvent.change(name(), { target: { value: 'Nuova categoria' } });
    await act(async () => finish({}));
    expect(name().value).toBe('Nuova categoria');
    expect(api.getAccounts).toHaveBeenCalledTimes(2);
  });

  it('loads only the active registry and exposes a mobile selector', async () => {
    renderPage();
    await waitFor(() => expect(api.getJobs).toHaveBeenCalledTimes(1));
    expect(api.getAccounts).not.toHaveBeenCalled();
    expect(api.getCategories).not.toHaveBeenCalled();

    const mobileSelector = screen.getByRole('combobox', { name: 'Seleziona anagrafica' });
    fireEvent.change(mobileSelector, { target: { value: 'properties' } });
    expect(await screen.findByText('Appartamento Centro')).toBeTruthy();
    expect(screen.getByText(/IMM-000005/)).toBeTruthy();
    expect(api.getProperties).toHaveBeenCalledTimes(1);
  });

  it('filters by status, searches locally and reports the visible count', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Conti' }));
    expect(await screen.findByText('Banca aziendale')).toBeTruthy();

    const toolbar = screen.getByRole('region', { name: 'Strumenti anagrafica' });
    fireEvent.change(within(toolbar).getByLabelText('Stato'), { target: { value: 'inactive' } });
    expect(screen.queryByText('Banca aziendale')).toBeNull();
    expect(screen.getByText('Vecchia cassa')).toBeTruthy();
    expect(within(toolbar).getByText('1')).toBeTruthy();

    fireEvent.change(within(toolbar).getByLabelText('Cerca'), { target: { value: 'inesistente' } });
    expect(screen.getByText('Nessun risultato')).toBeTruthy();
  });

  it('renders every category hierarchy level with its complete path', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Categorie' }));
    expect(await screen.findByText('Manutenzione')).toBeTruthy();
    expect(screen.getByText('Immobili / Costi / Manutenzione')).toBeTruthy();
    expect(document.querySelector('[data-depth="2"]')).toBeTruthy();
  });

  it('shows a stable error state and retries only on request', async () => {
    api.getJobs.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    renderPage();

    expect(await screen.findByText('Impossibile caricare')).toBeTruthy();
    expect(api.getJobs).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Riprova' }));
    await waitFor(() => expect(api.getJobs).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Nessun elemento in Commesse')).toBeTruthy();
  });
});

it('uses Base registries when modules are disabled, including direct links', async () => {
  render(<MemoryRouter initialEntries={['/registry?tab=jobs']}><RegistryPage /></MemoryRouter>, {modules:{jobs:'disabled',real_estate:'disabled'}});
  await screen.findByText('Banca aziendale');
  expect(api.getJobs).not.toHaveBeenCalled(); expect(api.getProperties).not.toHaveBeenCalled();
  expect(screen.queryByRole('button',{name:'Commesse'})).toBeNull(); expect(screen.queryByRole('button',{name:'Immobili'})).toBeNull();
  const selector=screen.getByRole('combobox',{name:'Seleziona anagrafica'});
  expect(Array.from(selector.options).map(option=>option.value)).toEqual(['accounts','categories','contacts']);
});
it('keeps read-only registry details and export while removing mutations and import', async () => {
  api.getJobs.mockResolvedValue([{id:7,title:'Historic job',name:'Historic job'}]);
  render(<MemoryRouter initialEntries={['/registry?tab=jobs']}><RegistryPage /></MemoryRouter>, {modules:{jobs:'read_only'}});
  await screen.findByText('Historic job'); expect(screen.getByRole('status').textContent).toBe('modules.ui.readOnly');
  expect(screen.queryByRole('button',{name:'Nuovo'})).toBeNull(); expect(screen.queryByRole('button',{name:'Modifica'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Elimina'})).toBeNull(); expect(screen.queryByText('Importa CSV')).toBeNull();
  expect(screen.getByText('Esporta CSV')).toBeTruthy(); expect(screen.getByRole('button',{name:'Dettagli'})).toBeTruthy();
});

it('does not download a pending module export after its page is unmounted', async () => {
  let resolve; api.exportEntityCsv=vi.fn(()=>new Promise(r=>{resolve=r;}));
  URL.createObjectURL=vi.fn();
  const page=renderPage(); await waitFor(()=>expect(api.getJobs).toHaveBeenCalled());
  fireEvent.click(screen.getByText('Esporta CSV')); expect(api.exportEntityCsv).toHaveBeenCalledTimes(1);
  page.unmount(); await act(async()=>resolve({blob:new Blob(['Old job export']),headers:new Headers()}));
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

it('opens Contacts instead of read-only Jobs, shows both roles and preserves the exact linked identity',async()=>{
  api.getContacts.mockResolvedValue([
    {id:30,name:'John Doe',rental_party_id:6,is_active:true,email:'test@example.invalid',phone:'123456'},
    {id:88,name:'Supplier',is_active:true},
  ]);
  api.getRentalDirectory.mockResolvedValue({
    parties:[{id:6,contact_id:30,kind:'person',role:'both',first_name:'John',last_name:'Doe'}],
    contracts:[{id:1,tenant_id:6,plates:['TEST019']}],
  });
  render(<MemoryRouter initialEntries={['/registry']}><RegistryPage /></MemoryRouter>,{modules:{jobs:'read_only'}});
  const profile=await screen.findByRole('link',{name:/Doe John/});
  expect(profile.getAttribute('href')).toBe('/real-estate/rentals/contacts?directory=30');
  expect(profile.textContent).toContain('John Doe');
  expect(profile.textContent).toContain('rentals.both');
  expect(screen.getByText('Supplier')).toBeTruthy();
  expect(api.getJobs).not.toHaveBeenCalled();
  const role=screen.getByRole('combobox',{name:'rentals.role'});
  for(const value of ['owner','tenant']){
    fireEvent.change(role,{target:{value}});
    expect(screen.queryByText('Supplier')).toBeNull();
    expect(screen.getByText('Doe John')).toBeTruthy();
  }
  fireEvent.change(role,{target:{value:''}});
  for(const value of ['John Doe','123456','TEST019']){
    fireEvent.change(screen.getByRole('searchbox'),{target:{value}});
    expect(screen.getByText('Doe John')).toBeTruthy();
  }
  expect(screen.queryByText('Supplier')).toBeNull();
  expect(screen.getByText('Doe John')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Commesse'}));
  await waitFor(()=>expect(api.getJobs).toHaveBeenCalled());
  expect(screen.getByText('modules.ui.readOnly')).toBeTruthy();
});

it('keeps company-only properties distinct, links owners by id and never activates a property on read',async()=>{
  api.getProperties.mockResolvedValue([
    {id:4,name:'Box 021',external_id:'IMM-000004',in_rentals:true,is_active:true},
    {id:1,name:'Solo azienda',external_id:'IMM-000001',in_rentals:false,is_active:true},
  ]);
  api.getRentalDirectory.mockResolvedValue({
    parties:[{id:2,kind:'person',first_name:'Ada',last_name:'Rossi'}],
    units:[{property_id:4,kind:'garage',lane:'Corsia B',unit_number:'021',shares:[{party_id:2,share:40}]}],
  });
  renderPage('properties');
  const box=await screen.findByRole('link',{name:/Corsia B/});
  expect(box.getAttribute('href')).toBe('/real-estate/properties?directory=4');
  expect(box.textContent).toContain('Rossi Ada');
  expect(box.textContent).toContain('40%');
  expect(screen.getByRole('link',{name:/Solo azienda/}).getAttribute('href')).toBe('/registry/properties/1');
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'Corsia B'}});
  expect(screen.queryByText('Solo azienda')).toBeNull();
  expect(screen.getByText('Box 021')).toBeTruthy();
});

it('keeps linked contacts reachable and retries without proposing an extra contact on a directory error',async()=>{
  api.getContacts.mockResolvedValue([{id:30,name:'John Doe',rental_party_id:6,is_active:true}]);
  api.getRentalDirectory.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
    parties:[{id:6,contact_id:30,kind:'person',role:'owner',first_name:'John',last_name:'Doe'}],
  });
  renderPage('contacts');
  await screen.findByText('rentals.directoryUnavailable');
  expect(screen.getByRole('link',{name:/John Doe/}).getAttribute('href')).toBe('/real-estate/rentals/contacts?directory=30');
  expect(screen.queryByText('rentals.useInRentals')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Riprova'}));
  await screen.findByText('Doe John');
  expect(screen.queryByText('rentals.directoryUnavailable')).toBeNull();
  expect(api.getRentalDirectory).toHaveBeenCalledTimes(2);
});

it('keeps finance usable without reading rental profiles when disabled',async()=>{
  api.getContacts.mockResolvedValue([{id:88,name:'Supplier',is_active:true}]);
  render(<MemoryRouter initialEntries={['/registry?tab=contacts']}><RegistryPage /></MemoryRouter>,{modules:{real_estate:'disabled'}});
  await screen.findByText('Supplier');
  expect(api.getRentalDirectory).not.toHaveBeenCalled();
  expect(screen.queryByText('rentals.rentalsList')).toBeNull();
});

describe('Studio registries', () => {
  it('keeps form data visible on an error and retries the same account', async () => {
    api.updateAccount.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({});
    renderPage('accounts');
    const row = (await screen.findByText('Banca aziendale')).closest('li');
    fireEvent.click(within(row).getByRole('button', { name: 'Modifica' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Nome'), { target: { value: 'Banca nuova' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Salva' }));
    await dialog.findByRole('alert');
    expect(dialog.getByLabelText('Nome').value).toBe('Banca nuova');
    fireEvent.click(dialog.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.updateAccount).toHaveBeenLastCalledWith(1, {
      name: 'Banca nuova', opening_balance: 100, is_active: true, type: 'bank',
    });
  });

  it('preserves zero, missing and negative expected margins and sends integer cents', async () => {
    api.getJobs.mockResolvedValue([
      { id: 8, title: 'Preventivo', is_active: true, expectedRevenueCents: 0, expectedCostCents: 150 },
      { id: 9, title: 'Nuova commessa', is_active: true, expectedRevenueCents: null, expectedCostCents: 0 },
    ]);
    renderPage();
    const row = (await screen.findByText('Preventivo')).closest('li');
    const otherRow = screen.getByText('Nuova commessa').closest('li');
    expect(within(row).getByText('Margine previsto').nextElementSibling.textContent).toMatch(/-1,50/);
    expect(within(otherRow).getByText('Margine previsto').nextElementSibling.textContent).toBe('Non impostato');
    fireEvent.click(within(row).getByRole('button', { name: 'Modifica' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByLabelText('Ricavi previsti').value).toBe('0.00');
    fireEvent.change(dialog.getByLabelText('Costi previsti'), { target: { value: '3.45' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(api.updateJob).toHaveBeenCalledWith(8, expect.objectContaining({
      expectedRevenueCents: 0, expectedCostCents: 345,
    })));
  });

  it('excludes the current category and its descendants from the parent picker', async () => {
    renderPage('categories');
    const row = (await screen.findByText('Costi')).closest('li');
    fireEvent.click(within(row).getByRole('button', { name: 'Modifica' }));
    const picker = within(screen.getByRole('dialog')).getByLabelText('Categoria superiore');
    expect(Array.from(picker.options, option => option.value)).toEqual(['', '1']);
    expect(picker.value).toBe('1');
  });

  it('allows only the default category on contacts linked to rental identities', async () => {
    api.getContacts.mockResolvedValue([{ id: 30, name: 'Rossi', rental_party_id: 6, is_active: true }]);
    renderPage('contacts');
    fireEvent.click(await screen.findByRole('button', { name: 'Categoria predefinita' }));
    const dialog = within(screen.getByRole('dialog'));
    for (const label of ['Nome', 'Telefono', 'Email', 'Stato']) {
      expect(dialog.getByLabelText(label).disabled).toBe(true);
    }
    const picker = dialog.getByLabelText('Categoria predefinita');
    await waitFor(() => expect(picker.options.length).toBe(4));
    fireEvent.change(picker, { target: { value: '3' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(api.updateContact).toHaveBeenCalledWith(30, expect.objectContaining({
      name: 'Rossi', default_category_id: 3,
    })));
  });

  it('keeps the active tab and filter after CSV import and never reuses a previous file', async () => {
    api.importEntityCsv.mockResolvedValue({ ok: 1, created: 1, updated: 0, errors: 1 });
    renderPage('accounts');
    await screen.findByText('Banca aziendale');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Banca' } });
    fireEvent.click(screen.getByText('Importa CSV'));
    const file = new File(['name\nCassa'], 'accounts.csv', { type: 'text/csv' });
    file.text = async () => 'name\nCassa';
    fireEvent.change(screen.getByLabelText('Seleziona un file CSV'), { target: { files: [file] } });
    await screen.findByText('name Cassa');
    fireEvent.click(screen.getByRole('button', { name: 'Importa e aggiorna' }));
    await screen.findByText(/Righe valide 1 .*Errori 1/);
    expect(api.importEntityCsv).toHaveBeenCalledWith('accounts', file);
    fireEvent.click(screen.getByText('Chiudi'));
    expect(screen.getByRole('searchbox').value).toBe('Banca');
    fireEvent.click(screen.getByRole('button', { name: 'Categorie' }));
    await screen.findByText('Manutenzione');
    fireEvent.click(screen.getByText('Importa CSV'));
    expect(screen.getByRole('button', { name: 'Importa e aggiorna' }).disabled).toBe(true);
    expect(screen.queryByText('name Cassa')).toBeNull();
    expect(screen.queryByText(/Righe valide/)).toBeNull();
  });
});
