import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../src/App.jsx';
import { api } from '../src/services/api.js';
import routes from '../src/routes.jsx';
import { rentalPaths } from '../src/utils/rentalPaths.js';
import { moduleProfile } from './helpers/moduleRender.jsx';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('../src/services/publicBranding.js', () => ({ bootstrapPublicBrandingIcons: vi.fn() }));
vi.mock('../src/i18n/index.js', () => ({ setLanguage: vi.fn() }));
const pages = vi.hoisted(() => ({ dashboard: vi.fn(() => 'Dashboard page'), rentals: vi.fn(() => 'Rentals page') }));
vi.mock('../src/pages/DashboardPage.jsx', () => ({ default: pages.dashboard }));
vi.mock('../src/pages/RentalsPage.jsx', () => ({ default: pages.rentals }));

const companies = [
  { id: 1, name: 'A', role: 'operatore', access_scope: 'all' },
  { id: 2, name: 'B', role: 'operatore', access_scope: 'real_estate' },
];
const profile = (access_scope, company = 1, real_estate = 'enabled') =>
  moduleProfile({ company, role: 'operatore', access_scope, real_estate });
const Location = () => {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="location">{pathname}{search}{hash}</output>;
};
const open = path => render(<MemoryRouter initialEntries={[path]}><App /><Location /></MemoryRouter>);
const location = () => screen.getByTestId('location').textContent;
const company = () => screen.getByLabelText('common.company');
const hrefs = node => within(node).queryAllByRole('link').map(a => a.getAttribute('href'));
const navigation = key => screen.getByRole('navigation', { name: 'nav.' + key });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('flussio_token', 'fixture-session');
  localStorage.setItem('flussio_company_id', '1');
  localStorage.setItem('flussio_companies', JSON.stringify(companies));
  vi.stubEnv('VITE_SHOW_RECURRING', 'true');
  vi.spyOn(api, 'getBranding').mockResolvedValue({});
  vi.spyOn(api, 'getCurrentCapabilities').mockResolvedValue(profile('real_estate'));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it('logs in straight to the verified register without showing accounting menus or loading the dashboard', async () => {
  localStorage.clear();
  vi.spyOn(api, 'login').mockResolvedValue({ token: 'new-session', role: 'operatore', default_company_id: 1, companies });
  let resolve;
  api.getCurrentCapabilities.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  open('/login');
  fireEvent.change(screen.getByLabelText('forms.email'), { target: { value: 'test@example.invalid' } });
  fireEvent.change(screen.getByLabelText('forms.password'), { target: { value: 'example' } });
  fireEvent.click(screen.getByRole('button', { name: 'buttons.login' }));
  await waitFor(() => expect(api.getCurrentCapabilities).toHaveBeenCalled());
  expect(hrefs(navigation('sections'))).toEqual([]);
  expect(hrefs(navigation('quickNavigation'))).toEqual([]);
  await act(async () => resolve(profile('real_estate')));
  await screen.findByText('Rentals page');
  expect(location()).toBe(rentalPaths.register);
  expect(screen.getByRole('link', { name: 'Flussio' }).getAttribute('href')).toBe(rentalPaths.register);
  for (const key of ['sections', 'quickNavigation']) expect(hrefs(navigation(key))).toEqual(['/real-estate/rentals']);
  fireEvent.click(screen.getByRole('button', { name: 'nav.more' }));
  expect(hrefs(screen.getByRole('dialog'))).toEqual(['/real-estate/rentals']);
  expect(screen.queryByText('nav.firstNote')).toBeNull();
  expect(screen.getByText('nav.logout')).toBeTruthy();
  expect(pages.dashboard).not.toHaveBeenCalled();
});

it('does not register financial, admin, recurring or accounting detail routes for rentals-only access', () => {
  const allowed = routes({token:'test', profile: profile('real_estate')}).map(route => route.path);
  for (const path of ['/dashboard','/movements','/registry','/registry/properties/:id','/jobs/:id',
    '/recurring','/reports/advanced','/users','/settings','/modules']) expect(allowed).not.toContain(path);
});

it('shows a disabled module notice without falling back to accounting when real estate is unavailable', async () => {
  api.getCurrentCapabilities.mockResolvedValue(profile('real_estate', 1, 'disabled'));
  open('/movements?search=old#private');
  await screen.findByText('errors.MODULE_DISABLED');
  expect(location()).toBe(rentalPaths.register);
  expect(hrefs(navigation('quickNavigation'))).toEqual([]);
  expect(pages.dashboard).not.toHaveBeenCalled();
  expect(pages.rentals).not.toHaveBeenCalled();
});

it('honours verified scope on company change and live reassignment even when the cached list says otherwise', async () => {
  api.getCurrentCapabilities.mockResolvedValueOnce(profile('finance')).mockResolvedValueOnce(profile('real_estate', 2));
  open('/immobiliare/locazioni?tab=register');
  await screen.findByText('Dashboard page');
  expect(location()).toBe('/dashboard');
  expect(pages.rentals).not.toHaveBeenCalled();
  expect(hrefs(navigation('sections'))).toContain('/movements');
  expect(document.querySelector('a[href^="/real-estate"]')).toBeNull();
  fireEvent.change(company(), { target: { value: '2' } });
  await screen.findByText('Rentals page');
  expect(location()).toBe(rentalPaths.register);
  expect(screen.queryByText('Dashboard page')).toBeNull();
  api.getCurrentCapabilities.mockResolvedValue(profile('finance', 2));
  fireEvent.focus(window);
  await screen.findByText('Dashboard page');
  expect(location()).toBe('/dashboard');
  expect(document.querySelector('a[href^="/real-estate"]')).toBeNull();
  expect(screen.queryByText('Rentals page')).toBeNull();
});
