import { moduleProfile } from './helpers/moduleRender.jsx';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App.jsx';
import ModulesPage from '../src/pages/ModulesPage.jsx';
import SettingsAdminPage from '../src/pages/SettingsAdminPage.jsx';
import { api } from '../src/services/api.js';
import { writeCompanies } from '../src/utils/companyStorage.js';
import { DEFAULT_BRANDING } from '../src/utils/defaultBranding.js';

vi.mock('../src/routes.jsx', () => ({
  default: ({ token, moduleFeedback }) => [
    { path: '/modules', element: <ModulesPage moduleFeedback={moduleFeedback} /> },
    { path: '/dashboard', element: token ? <div>Dashboard content<input aria-label="Page draft" defaultValue="" /></div> : <div>Login content</div> },
    { path: '/settings', element: <SettingsAdminPage /> },
    { path: '*', element: <div>Fallback content</div> },
  ],
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => ({
    'nav.dashboard': 'Dashboard',
    'nav.movements': 'Movimenti',
    'nav.registry': 'Anagrafiche',
    'nav.reportsAdvanced': 'Report avanzati',
    'nav.reportsShort': 'Report',
    'nav.users': 'Utenti',
    'nav.settings': 'Impostazioni',
    'nav.roadmap': 'Roadmap',
    'nav.firstNote': 'Prima nota',
    'nav.administration': 'Amministrazione',
    'nav.logout': 'Esci',
    'nav.openMenu': 'Apri menu',
    'nav.openAccountMenu': 'Apri menu account',
    'nav.closeMenu': 'Chiudi menu',
    'nav.mainMenu': 'Menu principale',
    'nav.mainContent': 'Contenuto principale',
    'nav.quickNavigation': 'Navigazione rapida',
    'nav.more': 'Altro',
    'common.company': 'Azienda',
    'common.language': 'Lingua',
    'common.user': 'Utente',
  }[key] || key) }),
}));

vi.mock('../src/utils/permissions.js', () => ({
  can: () => true,
  isRecurringEnabled: () => false,
}));

vi.mock('../src/services/publicBranding.js', () => ({ bootstrapPublicBrandingIcons: vi.fn() }));
vi.mock('../src/i18n/index.js', () => ({ setLanguage: vi.fn() }));

const jwt = (payload) => `header.${btoa(JSON.stringify(payload)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')}.signature`;
const deferred = () => {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
};

const renderApp = () => render(<MemoryRouter initialEntries={['/dashboard']}><App /></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  localStorage.setItem('flussio_token', jwt({ user_id: 1, email: 'utente@example.it', is_super_admin: true }));
  localStorage.setItem('flussio_role', 'admin');
  localStorage.setItem('flussio_company_id', '1');
  localStorage.setItem('flussio_companies', JSON.stringify([
    { id: 1, name: 'Windome', role: 'admin' },
    { id: 2, name: 'Famiglia', role: 'editor' },
  ]));
  vi.spyOn(api, 'getCurrentCapabilities').mockImplementation(async () => moduleProfile({company:Number(localStorage.getItem('flussio_company_id'))}));
  vi.spyOn(api, 'getBranding').mockResolvedValue({ has_logo: false, icons: { variants: {} } });
  vi.spyOn(api, 'logout').mockResolvedValue(null);
});

describe('App mobile-first shell', () => {
  it('displays the verified company role on desktop and mobile after a change without another login', async () => {
    api.getCurrentCapabilities.mockResolvedValue(moduleProfile({role:'viewer'}));
    renderApp();
    await screen.findByText('Dashboard content');
    expect(screen.getByText('viewer', {selector:'small'})).toBeTruthy();
    api.getCurrentCapabilities.mockResolvedValue(moduleProfile({role:'operatore'}));
    fireEvent.focus(window);
    await screen.findByText('operatore', {selector:'small'});
    fireEvent.click(screen.getByRole('button', {name:'Apri menu account'}));
    const drawer = screen.getByRole('dialog', {name:'Menu principale'});
    expect(within(drawer).getByText('operatore', {selector:'small'})).toBeTruthy();
    expect(screen.queryByText('viewer', {selector:'small'})).toBeNull();
  });

  it('exposes grouped navigation and the five-item quick mobile navigation', async () => {
    renderApp();
    expect(screen.getByRole('navigation', { name: 'Navigazione rapida' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Navigazione rapida' }).querySelectorAll('a,button')).toHaveLength(5);
    expect(screen.getByText('Prima nota')).toBeTruthy();
    expect(screen.getByText('Amministrazione')).toBeTruthy();
    expect(await screen.findByText('Dashboard content')).toBeTruthy();
  });

  it('opens and closes a focusable mobile drawer', async () => {
    renderApp();
    expect(screen.queryByLabelText('Menu principale')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apri menu' }));
    expect(screen.getByRole('dialog', { name: 'Menu principale' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Chiudi menu' })));
    fireEvent.click(screen.getByRole('button', { name: 'Chiudi menu' }));
    await waitFor(() => expect(screen.queryByLabelText('Menu principale')).toBeNull());
  });

  it('switches company context and role without assigning window.location', async () => {
    renderApp();
    const selectors = screen.getAllByLabelText('Azienda');
    fireEvent.change(selectors[0], { target: { value: '2' } });
    expect(localStorage.getItem('flussio_company_id')).toBe('2');
    expect(localStorage.getItem('flussio_role')).toBe('editor');
    expect(document.querySelector('.active-company-label')?.textContent).toBe('Famiglia');
  });

  it('hides the company selector when only one context is available', () => {
    localStorage.setItem('flussio_companies', JSON.stringify([{ id: 1, name: 'Windome', role: 'admin' }]));
    renderApp();
    expect(screen.queryByLabelText('Azienda')).toBeNull();
  });

  it('ignores a stale branding response after switching company', async () => {
    const firstBranding = deferred();
    api.getBranding
      .mockReset()
      .mockReturnValueOnce(firstBranding.promise)
      .mockResolvedValueOnce({ has_logo: false, icons: { updated_at: 'new-brand', variants: {} } });

    renderApp();
    fireEvent.change(screen.getAllByLabelText('Azienda')[0], { target: { value: '2' } });

    await waitFor(() => {
      const manifest = document.head.querySelector('link[data-branding-icon="manifest"]');
      expect(manifest?.getAttribute('href')).toContain('company_id=2');
      expect(manifest?.getAttribute('href')).toContain('new-brand');
    });

    firstBranding.resolve({ has_logo: false, icons: { updated_at: 'old-brand', variants: {} } });
    await Promise.resolve();

    const manifest = document.head.querySelector('link[data-branding-icon="manifest"]');
    expect(manifest?.getAttribute('href')).toContain('company_id=2');
    expect(manifest?.getAttribute('href')).not.toContain('old-brand');
  });

  it('keeps a valid company logo and favicon when the Apple icon download fails', async () => {
    const logo = new Blob(['logo'], { type: 'image/png' });
    const favicon = new Blob(['favicon'], { type: 'image/png' });
    const previousCreate = URL.createObjectURL, previousRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(blob => blob === logo ? 'blob:company-logo' : 'blob:company-favicon');
    URL.revokeObjectURL = vi.fn();
    api.getBranding.mockResolvedValue({ has_logo: true, icons: { updated_at: 'partial-brand', variants: { favicon: { available: true }, apple_touch_icon: { available: true } } } });
    vi.spyOn(api, 'downloadBrandLogo').mockResolvedValue(logo);
    vi.spyOn(api, 'downloadBrandIcon').mockImplementation(variant => variant === 'favicon' ? Promise.resolve(favicon) : Promise.reject(new Error('Apple icon missing')));
    const view = renderApp();
    try {
      await waitFor(() => expect(document.head.querySelector('link[data-branding-icon="icon"]')?.getAttribute('href')).toBe('blob:company-favicon'));
      expect(screen.getAllByRole('img', { name: 'Logo azienda' }).every(image => image.getAttribute('src') === 'blob:company-logo')).toBe(true);
      expect(document.head.querySelector('link[data-branding-icon="apple"]')?.getAttribute('href')).toBe(DEFAULT_BRANDING.variants.apple_touch_icon.url);
      expect(document.head.querySelector('link[data-branding-icon="manifest"]')?.getAttribute('href')).toContain('company_id=1&v=partial-brand');
      expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    } finally {
      view.unmount(); URL.createObjectURL = previousCreate; URL.revokeObjectURL = previousRevoke;
    }
  });

  it('revokes fulfilled stale downloads after a company switch even when another old variant fails', async () => {
    const oldLogoDownload = deferred();
    const oldLogo = new Blob(['old logo']), oldApple = new Blob(['old Apple']), newFavicon = new Blob(['new favicon']);
    const urls = new Map([[oldLogo, 'blob:old-logo'], [oldApple, 'blob:old-apple'], [newFavicon, 'blob:new-favicon']]);
    const previousCreate = URL.createObjectURL, previousRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(blob => urls.get(blob)); URL.revokeObjectURL = vi.fn();
    api.getBranding.mockResolvedValueOnce({ has_logo: true, icons: { updated_at: 'old-partial', variants: { favicon: { available: true }, apple_touch_icon: { available: true } } } })
      .mockResolvedValue({ has_logo: false, icons: { updated_at: 'new-company', variants: { favicon: { available: true } } } });
    vi.spyOn(api, 'downloadBrandLogo').mockReturnValue(oldLogoDownload.promise);
    vi.spyOn(api, 'downloadBrandIcon').mockImplementation(variant => {
      if (localStorage.getItem('flussio_company_id') === '2') return Promise.resolve(newFavicon);
      return variant === 'favicon' ? Promise.reject(new Error('Old favicon missing')) : Promise.resolve(oldApple);
    });
    const view = renderApp();
    try {
      await waitFor(() => expect(api.downloadBrandLogo).toHaveBeenCalledTimes(1));
      fireEvent.change(screen.getAllByLabelText('Azienda')[0], { target: { value: '2' } });
      await waitFor(() => expect(document.head.querySelector('link[data-branding-icon="icon"]')?.getAttribute('href')).toBe('blob:new-favicon'));
      await act(async () => { oldLogoDownload.resolve(oldLogo); await oldLogoDownload.promise; });
      await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:old-logo'));
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:old-apple');
      expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:new-favicon');
      expect(document.head.querySelector('link[data-branding-icon="icon"]')?.getAttribute('href')).toBe('blob:new-favicon');
      expect(document.head.querySelector('link[data-branding-icon="apple"]')?.getAttribute('href')).toBe(DEFAULT_BRANDING.variants.apple_touch_icon.url);
      expect(document.head.querySelector('link[data-branding-icon="manifest"]')?.getAttribute('href')).toContain('company_id=2&v=new-company');
      expect(document.querySelector('img[src="blob:old-logo"]')).toBeNull();
    } finally {
      view.unmount(); URL.createObjectURL = previousCreate; URL.revokeObjectURL = previousRevoke;
    }
  });
});

it('preserves a draft on an unchanged refresh and clears it on a changed module version', async () => {
  renderApp(); const input=await screen.findByLabelText('Page draft');
  fireEvent.change(input,{target:{value:'Company-specific draft'}});
  fireEvent.focus(window); await waitFor(()=>expect(api.getCurrentCapabilities).toHaveBeenCalledTimes(2));
  expect(screen.getByLabelText('Page draft').value).toBe('Company-specific draft');
  api.getCurrentCapabilities.mockResolvedValueOnce(moduleProfile({version:'1',jobs:'read_only'}));
  fireEvent.focus(window); await waitFor(()=>expect(screen.getByLabelText('Page draft').value).toBe(''));
});
it('unmounts previous company content while awaiting the new profile and offers retry on failure', async () => {
  renderApp(); await screen.findByText('Dashboard content');
  api.getCurrentCapabilities.mockRejectedValueOnce(new Error('offline'));
  fireEvent.change(screen.getAllByLabelText('Azienda')[0],{target:{value:'2'}});
  expect(screen.queryByText('Dashboard content')).toBeNull();
  const error=await screen.findByRole('alert'); expect(error.textContent).toContain('modules.ui.loadError');
  api.getCurrentCapabilities.mockResolvedValueOnce(moduleProfile({company:2,role:'editor'}));
  fireEvent.click(screen.getByText('buttons.retry')); await screen.findByText('Dashboard content');
  expect(localStorage.getItem('flussio_role')).toBe('editor');
});

it('adds a newly created company to the selector without signing out or switching the active company', async () => {
  const original = { id: 1, name: 'Windome' };
  const created = { id: 3, name: 'TEST COLLAUDO' };
  localStorage.setItem('flussio_companies', JSON.stringify([{ ...original, role: 'super_admin' }]));
  vi.spyOn(api, 'getCompanies').mockResolvedValueOnce([original]).mockResolvedValue([original, created]);
  vi.spyOn(api, 'createCompany').mockResolvedValue({ company: created, seeded: true });
  render(<MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>);
  await screen.findByText('Windome', { selector: 'strong' });
  expect(screen.queryByLabelText('Azienda')).toBeNull();
  const token = localStorage.getItem('flussio_token');
  const profileCalls = api.getCurrentCapabilities.mock.calls.length;
  fireEvent.change(screen.getByLabelText('pages.settings.companyName'), { target: { value: 'TEST COLLAUDO' } });
  fireEvent.click(screen.getByRole('button', { name: 'pages.settings.createCompany' }));
  const selector = await screen.findByLabelText('Azienda');
  expect(within(selector).getByRole('option', { name: 'TEST COLLAUDO' }).value).toBe('3');
  expect(selector.value).toBe('1');
  expect(localStorage.getItem('flussio_company_id')).toBe('1');
  expect(localStorage.getItem('flussio_token')).toBe(token);
  expect(api.getCurrentCapabilities).toHaveBeenCalledTimes(profileCalls);
  expect(await screen.findByText('pages.settings.companyCreated')).toBeTruthy();
  expect(api.createCompany).toHaveBeenCalledWith({ name: 'TEST COLLAUDO', seed_defaults: true });
  expect(JSON.parse(localStorage.getItem('flussio_companies')).find(company => company.id === 3).role).toBe('super_admin');
  fireEvent.change(selector, { target: { value: '3' } });
  await screen.findByText('Dashboard content');
  expect(localStorage.getItem('flussio_company_id')).toBe('3');
  expect(document.querySelector('.active-company-label').textContent).toBe('TEST COLLAUDO');
});

it('updates desktop and mobile selectors without remounting the current page or losing a draft', async () => {
  renderApp();
  const input = await screen.findByLabelText('Page draft');
  fireEvent.change(input, { target: { value: 'Unsaved text' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apri menu' }));
  const profileCalls = api.getCurrentCapabilities.mock.calls.length;
  act(() => writeCompanies([
    { id: 1, name: 'Windome', role: 'admin' }, { id: 3, name: 'New company', role: 'super_admin' },
  ]));
  const selectors = screen.getAllByLabelText('Azienda');
  expect(selectors).toHaveLength(2);
  for (const selector of selectors) {
    expect(within(selector).getByRole('option', { name: 'New company' })).toBeTruthy();
    expect(within(selector).queryByRole('option', { name: 'Famiglia' })).toBeNull();
    expect(selector.value).toBe('1');
  }
  expect(screen.getByLabelText('Page draft')).toBe(input);
  expect(input.value).toBe('Unsaved text');
  expect(api.getCurrentCapabilities).toHaveBeenCalledTimes(profileCalls);
});

it('updates the selector when the cached list changes in another tab', async () => {
  renderApp();
  await screen.findByText('Dashboard content');
  localStorage.setItem('flussio_companies', JSON.stringify([
    { id: 1, name: 'Windome', role: 'admin' }, { id: 3, name: 'Other tab company', role: 'super_admin' },
  ]));
  fireEvent(window, new StorageEvent('storage', { key: 'flussio_companies' }));
  expect(within(screen.getByLabelText('Azienda')).getByRole('option', { name: 'Other tab company' })).toBeTruthy();
});

it('removes a deleted active company and selects an available company', async () => {
  vi.spyOn(api, 'getCompanies').mockResolvedValueOnce([{ id: 1, name: 'Windome' }, { id: 2, name: 'Famiglia' }]).mockResolvedValue([{ id: 2, name: 'Famiglia' }]);
  vi.spyOn(api, 'deleteCompany').mockResolvedValue(null);
  render(<MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>);
  const companyRow = (await screen.findByText('Windome', { selector: 'strong' })).closest('li');
  fireEvent.click(within(companyRow).getByRole('button', { name: 'buttons.delete' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('adminUx.typeCompanyName'), { target: { value: 'Windome' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'buttons.delete' }));
  await waitFor(() => expect(localStorage.getItem('flussio_company_id')).toBe('2'));
  await waitFor(() => expect(document.querySelector('.active-company-label')?.textContent).toBe('Famiglia'));
  expect(screen.queryByLabelText('Azienda')).toBeNull();
  expect(JSON.parse(localStorage.getItem('flussio_companies')).map(company => company.id)).toEqual([2]);
});

it('updates the rentals menu on both transitions and preserves confirmation across a version remount',async()=>{
  let state='enabled',version=1;
  const snapshot=()=>({
    company_id:1,version:String(version),enforcement_ready:true,
    modules:[{code:'real_estate',state,available:true,dependencies:['core']}],
  });
  api.getCurrentCapabilities.mockImplementation(async()=>moduleProfile({version:String(version),role:'super_admin',real_estate:state}));
  vi.spyOn(api,'getCompanies').mockResolvedValue([{id:1,name:'Windome'}]);
  vi.spyOn(api,'getCompanyModules').mockImplementation(async()=>snapshot());
  vi.spyOn(api,'getCompanyModuleEvents').mockResolvedValue({company_id:1,events:[],next_cursor:null});
  vi.spyOn(api,'previewCompanyModules').mockImplementation(async(id,{changes})=>({
    company_id:1,version:String(version),can_apply:true,
    impact:[{module:'real_estate',from:state,to:changes[0].state,records:'5',linked_movements:'2',active_recurring:'0'}],
  }));
  vi.spyOn(api,'applyCompanyModules').mockImplementation(async(id,{changes})=>{
    state=changes[0].state;
    version+=1;
    return {...snapshot(),operation_id:'saved'};
  });

  render(<MemoryRouter initialEntries={['/modules']}><App /></MemoryRouter>);
  for(const next of ['disabled','enabled']){
    const toggle=await screen.findByRole('switch',{name:'modules.names.real_estate'});
    expect(Boolean(screen.queryByText('rentals.title'))).toBe(next==='disabled');
    fireEvent.click(toggle);
    const confirm=await screen.findByText('modules.confirm.'+next);
    expect(Boolean(screen.queryByText('rentals.title'))).toBe(next==='disabled');
    fireEvent.change(screen.getByLabelText('modules.reason'),{target:{value:'Test menu'}});
    fireEvent.click(confirm);
    await waitFor(()=>expect(Boolean(screen.queryByText('rentals.title'))).toBe(next==='enabled'));
    expect(await screen.findByText('modules.applied')).toBeTruthy();
    expect((await screen.findByRole('switch')).getAttribute('aria-checked')).toBe(String(next==='enabled'));
  }
  expect(api.applyCompanyModules).toHaveBeenCalledTimes(2);
  expect(api.getCompanyModules).toHaveBeenCalledTimes(3);
});
