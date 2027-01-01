import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import SettingsAdminPage from '../src/pages/SettingsAdminPage.jsx';
import { api, getIsSuperAdmin, getRole } from '../src/services/api.js';
import { DEFAULT_BRANDING } from '../src/utils/defaultBranding.js';
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key }) }));
vi.mock('../src/services/api.js', () => ({ getIsSuperAdmin: vi.fn(() => true), getRole: vi.fn(() => 'super_admin'), getActiveCompanyId: vi.fn(() => '1'), setActiveCompanyId: vi.fn(), setRole: vi.fn(), api: Object.fromEntries(['getBranding', 'getCompanies', 'createCompany', 'deleteCompany', 'downloadBrandLogo', 'downloadBrandIcon', 'uploadBrandLogo', 'deleteBrandLogo', 'uploadBrandIcons', 'deleteBrandIcons', 'importMovementsCsv'].map((key) => [key, vi.fn()])) }));
const setup = () => render(<MemoryRouter><SettingsAdminPage /></MemoryRouter>);
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  vi.clearAllMocks(); getIsSuperAdmin.mockReturnValue(true); getRole.mockReturnValue('super_admin');
  api.getBranding.mockResolvedValue({ has_logo: false }); api.getCompanies.mockResolvedValue([{ id: 1, name: 'One' }]);
  api.createCompany.mockResolvedValue({ id: 2 }); api.deleteCompany.mockResolvedValue({});
  vi.spyOn(window, 'confirm').mockReturnValue(false);
});

it('shows both Studio icon sizes and identifies the active company', async () => {
  api.getCompanies.mockResolvedValueOnce([{ id: 2, name: 'Two' }, { id: 1, name: 'One' }]);
  setup();
  await screen.findByText('adminUx.advanced');
  const preview = screen.getByRole('region', { name: 'pages.settings.faviconSectionTitle' });
  expect(Array.from(preview.querySelectorAll('img'), img => img.getAttribute('src'))).toEqual([
    DEFAULT_BRANDING.variants.favicon.url, DEFAULT_BRANDING.variants.apple_touch_icon.url,
  ]);
  expect(within(preview).getByRole('button', { name: 'pages.settings.restoreDefaultIcons' }).disabled).toBe(true);
  const current = await screen.findByText('modules.currentCompany');
  expect(within(current.closest('li')).getByText('One')).toBeTruthy();
});

it('keeps a selected icon available after uploading the company logo', async () => {
  setup();
  await screen.findByText('adminUx.advanced');
  await screen.findByText('One');
  const logo = new File(['logo'], 'company.png', { type: 'image/png' });
  const icon = new File(['icon'], 'app.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Logo'), { target: { files: [logo] } });
  fireEvent.change(screen.getByLabelText('pages.settings.iconFile'), { target: { files: [icon] } });
  fireEvent.click(screen.getByRole('button', { name: 'pages.settings.uploadLogo' }));
  await screen.findByText('pages.settings.saved');
  expect(api.uploadBrandLogo).toHaveBeenCalledWith(logo);
  expect(api.uploadBrandIcons).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'pages.settings.uploadLogo' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'pages.settings.uploadIcons' }));
  await screen.findByText('pages.settings.iconSaved');
  expect(api.uploadBrandIcons).toHaveBeenCalledWith(icon);
  expect(api.uploadBrandLogo).toHaveBeenCalledTimes(1);
});

it('supports creating the first company without seeding defaults', async () => {
  api.getCompanies.mockResolvedValueOnce([]);
  setup();
  await screen.findByText('pages.settings.noCompanies');
  expect(screen.queryByRole('button', { name: 'buttons.delete' })).toBeNull();
  fireEvent.change(screen.getByLabelText('pages.settings.companyName'), { target: { value: ' One ' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'pages.settings.seedDefaults' }));
  fireEvent.click(screen.getByRole('button', { name: 'pages.settings.createCompany' }));
  await screen.findByText('One');
  expect(api.createCompany).toHaveBeenCalledWith({ name: 'One', seed_defaults: false });
  expect(screen.queryByText('pages.settings.noCompanies')).toBeNull();
});

it('does not replace the cached company list when creation fails', async () => {
  api.createCompany.mockRejectedValueOnce(new Error('offline'));
  setup(); await screen.findByText('One');
  const cached = localStorage.getItem('flussio_companies');
  fireEvent.change(screen.getByLabelText('pages.settings.companyName'), { target: { value: 'New company' } });
  fireEvent.click(screen.getByRole('button', { name: 'pages.settings.createCompany' }));
  await screen.findByRole('alert');
  expect(localStorage.getItem('flussio_companies')).toBe(cached);
  expect(api.getCompanies).toHaveBeenCalledTimes(1);
});

it('ignores a company list response after unmount', async () => {
  let resolve;
  api.getCompanies.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  localStorage.setItem('flussio_companies', JSON.stringify([{ id: 9, name: 'New session' }]));
  const view = setup();
  await waitFor(() => expect(api.getCompanies).toHaveBeenCalled());
  view.unmount();
  await act(async () => resolve([{ id: 1, name: 'Old session' }]));
  expect(JSON.parse(localStorage.getItem('flussio_companies'))).toEqual([{ id: 9, name: 'New session' }]);
});
it('keeps a single import path and hides technical icon details initially', async () => {
  setup(); await screen.findByText('One');
  expect(screen.getByRole('link', { name: 'nav.movements' }).getAttribute('href')).toBe('/movements');
  expect(screen.queryByText('CSV')).toBeNull();
  expect(screen.getByText('adminUx.advanced').closest('details').open).toBe(false);
  expect(api.importMovementsCsv).not.toHaveBeenCalled();
});
it('requires the exact company name and prevents duplicate deletion', async () => {
  let resolve; api.deleteCompany.mockReturnValue(new Promise((done) => { resolve = done; }));
  setup(); await screen.findByText('One'); fireEvent.click(screen.getByText('buttons.delete'));
  const dialog = screen.getByRole('dialog'); const button = within(dialog).getByRole('button', { name: 'buttons.delete' });
  expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('adminUx.typeCompanyName'), { target: { value: 'One' } });
  fireEvent.click(button); fireEvent.click(button);
  expect(api.deleteCompany).toHaveBeenCalledTimes(1); expect(api.deleteCompany).toHaveBeenCalledWith(1);
  resolve({}); await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
it('keeps deletion failures inside the dialog', async () => {
  api.deleteCompany.mockRejectedValue(new Error('offline'));
  setup(); await screen.findByText('One'); fireEvent.click(screen.getByText('buttons.delete'));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(screen.getByLabelText('adminUx.typeCompanyName'), { target: { value: 'One' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'buttons.delete' }));
  expect(await within(dialog).findByRole('alert')).toBeTruthy();
});
it('does not expose company management to an ordinary administrator', async () => {
  getIsSuperAdmin.mockReturnValue(false); getRole.mockReturnValue('admin');
  setup(); await waitFor(() => expect(api.getBranding).toHaveBeenCalled());
  expect(api.getCompanies).not.toHaveBeenCalled(); expect(screen.queryByText('pages.settings.companiesTitle')).toBeNull();
});

it('does not allocate preview URLs when an asset finishes after unmount', async () => {
  let resolve;
  api.getBranding.mockResolvedValue({ has_logo: true });
  api.downloadBrandLogo.mockReturnValue(new Promise((done) => { resolve = done; }));
  URL.createObjectURL = vi.fn(() => 'blob:test'); URL.revokeObjectURL = vi.fn();
  const view = setup(); await waitFor(() => expect(api.downloadBrandLogo).toHaveBeenCalled());
  view.unmount();
  await act(async () => { resolve(new Blob(['test'])); });
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

it('requires confirmation before resetting custom icons', async () => {
  api.getBranding.mockResolvedValue({ icons: { has_custom: true } });
  setup(); await screen.findByText('One');
  fireEvent.click(screen.getByText('pages.settings.restoreDefaultIcons'));
  expect(window.confirm).toHaveBeenCalledWith('adminUx.resetIconsConfirm');
  expect(api.deleteBrandIcons).not.toHaveBeenCalled();
});
