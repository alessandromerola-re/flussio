import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { StudioAppearance } from '../src/components/studio/StudioAppearance.jsx';
import UsersAdminPage from '../src/pages/UsersAdminPage.jsx';
import { api, getIsSuperAdmin } from '../src/services/api.js';
import { canPermission } from '../src/utils/permissions.js';
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key }) }));
vi.mock('../src/utils/permissions.js', () => ({ canPermission: vi.fn(() => true) }));
vi.mock('../src/services/api.js', () => ({ getIsSuperAdmin: vi.fn(() => true), getActiveCompanyId: () => 1, api: Object.fromEntries(['getUsers', 'getCompanies', 'getUser', 'createUser', 'updateUser', 'createResetToken'].map((key) => [key, vi.fn()])) }));
const user = { id: 2, email: 'user@example.test', role: 'viewer', is_active: false, membership_active: true };
beforeEach(() => {
  vi.clearAllMocks(); canPermission.mockReturnValue(true); getIsSuperAdmin.mockReturnValue(true);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  api.getUsers.mockResolvedValue([user]);
  api.getCompanies.mockResolvedValue([{ id: 1, name: 'One' }]);
  api.getUser.mockResolvedValue({ ...user, memberships: [{ company_id: 1, role: 'viewer', is_active: true }] });
  api.createUser.mockResolvedValue({ id: 3 }); api.updateUser.mockResolvedValue(user);
});
it('translates roles and distinguishes company access from global status', async () => {
  render(<UsersAdminPage />); await screen.findByText(user.email);
  expect(screen.getByText('adminUx.roles.viewer')).toBeTruthy();
  expect(screen.getByText('adminUx.accessActive')).toBeTruthy();
  expect(screen.getByText('adminUx.globalInactive')).toBeTruthy();
});
it('hides add-access with one company and prevents duplicate choices with two', async () => {
  api.getCompanies.mockResolvedValue([{ id: 1, name: 'One' }, { id: 2, name: 'Two' }]);
  render(<UsersAdminPage />); await screen.findByText(user.email);
  fireEvent.click(screen.getByText('buttons.new'));
  fireEvent.click(screen.getByText('pages.users.addCompanyAccess'));
  expect(screen.queryByText('pages.users.addCompanyAccess')).toBeNull();
  expect(screen.getByLabelText('pages.users.selectCompany 2').value).toBe('2');
  expect(within(screen.getByLabelText('pages.users.selectCompany 2')).getByText('One').disabled).toBe(true);
});
it('does not offer a second access when only one company exists', async () => {
  render(<UsersAdminPage />); await screen.findByText(user.email); fireEvent.click(screen.getByText('buttons.new'));
  expect(screen.queryByText('pages.users.addCompanyAccess')).toBeNull();
});
it('assigns independent areas for each company without changing the selected roles', async () => {
  api.getCompanies.mockResolvedValue([{ id: 1, name: 'One' }, { id: 2, name: 'Two' }]);
  render(<UsersAdminPage />);
  await screen.findByText(user.email);
  fireEvent.click(screen.getByText('buttons.new'));
  const form = within(screen.getByRole('dialog'));
  fireEvent.change(form.getByLabelText('forms.email'), { target: { value: 'areas@example.test' } });
  fireEvent.change(form.getByLabelText('forms.password'), { target: { value: 'fixture' } });
  fireEvent.click(form.getByText('pages.users.addCompanyAccess'));
  const first = form.getByLabelText('pages.users.scope.label 1');
  const second = form.getByLabelText('pages.users.scope.label 2');
  expect(first.value).toBe('all');
  fireEvent.change(first, { target: { value: 'real_estate' } });
  fireEvent.change(form.getByLabelText('forms.role 1'), { target: { value: 'operatore' } });
  fireEvent.change(second, { target: { value: 'finance' } });
  fireEvent.submit(first.form);
  await waitFor(() => expect(api.createUser).toHaveBeenCalledWith(expect.objectContaining({
    memberships: [
      { company_id: 1, role: 'operatore', is_active: true, access_scope: 'real_estate' },
      { company_id: 2, role: 'viewer', is_active: true, access_scope: 'finance' },
    ],
  })));
});
it('displays the current area and sends an explicit change back to all areas', async () => {
  getIsSuperAdmin.mockReturnValue(false);
  localStorage.setItem('flussio_companies', JSON.stringify([{ id: 1, name: 'One' }]));
  api.getUsers.mockResolvedValue([{ ...user, access_scope: 'real_estate' }]);
  api.getUser.mockResolvedValue({ ...user, memberships: [
    { company_id: 1, role: 'viewer', is_active: true, access_scope: 'real_estate' },
  ] });
  render(<UsersAdminPage />);
  await screen.findByText('pages.users.scope.real_estate');
  fireEvent.click(screen.getByText('buttons.edit'));
  const scope = await screen.findByLabelText('pages.users.scope.label 1');
  expect(scope.value).toBe('real_estate');
  fireEvent.change(scope, { target: { value: 'all' } });
  fireEvent.submit(scope.form);
  await waitFor(() => expect(api.updateUser).toHaveBeenCalledWith(2, {
    memberships: [{ company_id: 1, role: 'viewer', is_active: true, access_scope: 'all' }],
  }));
});
it('locks all areas for admins while preserving the previous choice if the role is restored', async () => {
  render(<UsersAdminPage />);
  await screen.findByText(user.email);
  fireEvent.click(screen.getByText('buttons.new'));
  const role = screen.getByLabelText('forms.role 1');
  const scope = screen.getByLabelText('pages.users.scope.label 1');
  fireEvent.change(scope, { target: { value: 'finance' } });
  fireEvent.change(role, { target: { value: 'admin' } });
  expect(scope.disabled).toBe(true);
  expect(scope.value).toBe('all');
  fireEvent.change(role, { target: { value: 'viewer' } });
  expect(scope.disabled).toBe(false);
  expect(scope.value).toBe('finance');
});
it('locks all areas for a super administrator independently of the company role', async () => {
  api.getUser.mockResolvedValue({ ...user, is_super_admin: true, memberships: [
    { company_id: 1, role: 'viewer', is_active: true },
  ] });
  render(<UsersAdminPage />);
  fireEvent.click(await screen.findByText('buttons.edit'));
  const scope = await screen.findByLabelText('pages.users.scope.label 1');
  expect(scope.disabled).toBe(true);
  expect(scope.value).toBe('all');
});
it('requires confirmation before disabling company access', async () => {
  window.confirm.mockReturnValue(false);
  render(<UsersAdminPage />); await screen.findByText(user.email); fireEvent.click(screen.getByText('buttons.deactivate'));
  await waitFor(() => expect(window.confirm).toHaveBeenCalled());
  expect(api.updateUser).not.toHaveBeenCalled();
});
it('keeps reset secrets masked inside a dedicated dialog and clears them on close', async () => {
  api.createResetToken.mockResolvedValue({ token: 'fixture-only-reset-code', expires_at: '2026-09-06T22:00:00Z' });
  render(<UsersAdminPage />); await screen.findByText(user.email); fireEvent.click(screen.getByText('pages.users.generateReset'));
  const input = await screen.findByLabelText('pages.users.resetToken');
  expect(input.type).toBe('password');
  fireEvent.click(screen.getByText('adminUx.showToken')); expect(input.type).toBe('text');
  fireEvent.click(screen.getByText('buttons.close'));
  expect(screen.queryByDisplayValue('fixture-only-reset-code')).toBeNull();
});
it('catches reset failures and prevents duplicate requests while pending', async () => {
  let reject; api.createResetToken.mockReturnValue(new Promise((_, fail) => { reject = fail; }));
  render(<UsersAdminPage />); await screen.findByText(user.email);
  const button = screen.getByText('pages.users.generateReset'); fireEvent.click(button); fireEvent.click(button);
  expect(api.createResetToken).toHaveBeenCalledTimes(1);
  reject(new Error('offline')); await screen.findByRole('alert');
});
it('retries failed initial loading and makes no requests for viewers', async () => {
  api.getUsers.mockRejectedValueOnce(new Error('offline'));
  const view = render(<UsersAdminPage />); await screen.findByRole('alert');
  fireEvent.click(screen.getByText('buttons.retry')); await screen.findByText(user.email);
  view.unmount(); api.getUsers.mockClear(); canPermission.mockReturnValue(false);
  render(<UsersAdminPage />); expect(api.getUsers).not.toHaveBeenCalled();
});

it('does not claim email delivery when the API returns no reset code', async () => {
  api.createResetToken.mockResolvedValue({ token: null, delivery: 'email' });
  render(<UsersAdminPage />); await screen.findByText(user.email);
  fireEvent.click(screen.getByText('pages.users.generateReset'));
  expect(await screen.findByText('adminUx.resetDeliveryUnconfirmed')).toBeTruthy();
  expect(screen.queryByText('pages.users.resetByEmail')).toBeNull();
});

it('keeps company administrators scoped to their company when saving', async () => {
  getIsSuperAdmin.mockReturnValue(false);
  localStorage.setItem('flussio_companies', JSON.stringify([{ id: 1, name: 'One' }, { id: 2, name: 'Two' }]));
  render(<UsersAdminPage />); await screen.findByText(user.email);
  fireEvent.click(screen.getByText('buttons.edit'));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText('forms.email').disabled).toBe(true);
  expect(screen.queryByText('adminUx.globalActive')).toBeNull();
  expect(screen.queryByText('pages.users.addCompanyAccess')).toBeNull();
  fireEvent.submit(dialog.querySelector('form'));
  await waitFor(() => expect(api.updateUser).toHaveBeenCalledWith(2, { memberships: [{ company_id: 1, role: 'viewer', is_active: true }] }));
});

it('combines a local search with independent membership and account filters', async () => {
  const editor = { id: 3, email: 'another@example.test', role: 'editor', is_active: true, membership_active: false };
  api.getUsers.mockResolvedValue([user, editor]);
  render(<UsersAdminPage />);
  await screen.findByText(user.email);
  const search = screen.getByRole('searchbox', { name: 'pages.users.search' });
  const status = screen.getByLabelText('pages.users.filterStatus');
  fireEvent.change(search, { target: { value: '  EdItOR ' } });
  expect(screen.queryByText(user.email)).toBeNull();
  expect(screen.getByText(editor.email)).toBeTruthy();
  fireEvent.change(status, { target: { value: 'enabled' } });
  expect(screen.getByText('pages.users.noMatches')).toBeTruthy();
  fireEvent.change(search, { target: { value: 'USER@' } });
  expect(screen.getByText(user.email)).toBeTruthy();
  fireEvent.change(search, { target: { value: '' } });
  fireEvent.change(status, { target: { value: 'disabled' } });
  expect(screen.getByText(editor.email)).toBeTruthy();
  expect(screen.queryByText(user.email)).toBeNull();
  fireEvent.change(status, { target: { value: 'global' } });
  expect(screen.getByText(user.email)).toBeTruthy();
  expect(screen.queryByText(editor.email)).toBeNull();
  fireEvent.click(screen.getByText('pages.users.clearFilters'));
  expect(status.value).toBe('');
  expect(screen.getByText(editor.email)).toBeTruthy();
  expect(api.getUsers).toHaveBeenCalledTimes(1);
  expect(api.updateUser).not.toHaveBeenCalled();
});

it('keeps unsaved user details when switching the theme in the dialog', async () => {
  render(<StudioAppearance><UsersAdminPage /></StudioAppearance>);
  await screen.findByText(user.email);
  fireEvent.click(screen.getByText('buttons.new'));
  const dialog = within(screen.getByRole('dialog'));
  const field = dialog.getByLabelText('forms.email');
  fireEvent.change(field, { target: { value: 'draft@example.test' } });
  const toggle = dialog.getByRole('button', { name: /nav.use(Dark|Light)/ });
  const previous = toggle.getAttribute('aria-label');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-label')).not.toBe(previous);
  expect(dialog.getByLabelText('forms.email').value).toBe('draft@example.test');
  fireEvent.click(toggle);
  fireEvent.click(dialog.getByText('buttons.close'));
  expect(api.createUser).not.toHaveBeenCalled();
  expect(api.getUsers).toHaveBeenCalledTimes(1);
});

it.each(['Escape', 'Close'])('returns focus to the correct edit button after an async load and %s', async method => {
  const second = { ...user, id: 3, email: 'second@example.test' };
  api.getUsers.mockResolvedValueOnce([user, second]);
  let resolveDetail;
  api.getUser.mockReturnValueOnce(new Promise(resolve => { resolveDetail = resolve; }));
  render(<main tabIndex={-1}><UsersAdminPage /></main>);
  const row = await screen.findByRole('group', { name: second.email });
  const opener = within(row).getByRole('button', { name: 'buttons.edit' });
  opener.focus();
  expect(document.activeElement).toBe(opener);
  fireEvent.click(within(opener).getByText('buttons.edit'));
  expect(api.getUser).toHaveBeenCalledWith(second.id);
  expect(opener.closest('fieldset').disabled).toBe(true);
  // jsdom ignores blur() on a disabled button. Move through the page to
  // reproduce Edge leaving focus on the body while the request is pending.
  const page = screen.getByRole('main');
  page.focus();
  page.blur();
  expect(document.activeElement).toBe(document.body);
  resolveDetail({ ...second, memberships: [{ company_id: 1, role: 'viewer', is_active: true }] });
  const dialog = await screen.findByRole('dialog');
  expect(dialog.contains(document.activeElement)).toBe(true);
  if (method === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
  else fireEvent.click(within(dialog).getByRole('button', { name: 'buttons.close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(opener);
  expect(api.updateUser).not.toHaveBeenCalled();

  const create = screen.getByRole('button', { name: 'buttons.new' });
  create.focus();
  fireEvent.click(create);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(document.activeElement).toBe(create);
});

it('does not save a global deactivation when its confirmation is declined', async () => {
  api.getUser.mockResolvedValueOnce({ ...user, is_active: true,
    memberships: [{ company_id: 1, role: 'viewer', is_active: true }] });
  window.confirm.mockReturnValue(false);
  render(<UsersAdminPage />);
  await screen.findByText(user.email);
  fireEvent.click(screen.getByText('buttons.edit'));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByLabelText('adminUx.globalActive'));
  fireEvent.submit(dialog.querySelector('form'));
  expect(window.confirm).toHaveBeenCalledWith('adminUx.globalDisableConfirm');
  expect(api.updateUser).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog')).toBe(dialog);
});
