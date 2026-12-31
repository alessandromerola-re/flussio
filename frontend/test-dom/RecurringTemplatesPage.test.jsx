import { render } from './helpers/moduleRender.jsx';
import React from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import RecurringTemplatesPage from '../src/pages/RecurringTemplatesPage.jsx';
import { StudioAppearance } from '../src/components/studio/StudioAppearance.jsx';
import { api } from '../src/services/api.js';
import { canPermission } from '../src/utils/permissions.js';
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key.startsWith('errors.') ? `${key} translated` : key }) }));
vi.mock('../src/utils/permissions.js', () => ({ canPermission: vi.fn(() => true) }));
vi.mock('../src/services/api.js', () => ({ api: Object.fromEntries(['getRecurringTemplates','getRecurringStatus','getRecurringRuns','getAccounts','getCategories','getContacts','getProperties','getJobs','createRecurringTemplate','updateRecurringTemplate','generateRecurringDue','generateRecurringTemplateNow','setRecurringTemplateActive','importEntityCsv','exportEntityCsv'].map((key) => [key, vi.fn()])) }));
const template = { id: 4, title: 'Affitto', frequency: 'monthly', interval: 1, start_date: '2026-09-01', amount: 100, movement_type: 'income', account_id: 1, account_name: 'Banca', is_active: true, next_run_at: '2026-10-01' };
const setup = () => render(<MemoryRouter><RecurringTemplatesPage /></MemoryRouter>);
beforeEach(() => {
  vi.clearAllMocks(); canPermission.mockReturnValue(true);
  api.getRecurringTemplates.mockResolvedValue([template]); api.getRecurringStatus.mockResolvedValue({ generator_enabled: false });
  api.getAccounts.mockResolvedValue([{ id: 1, name: 'Banca', is_active: true }]);
  for (const key of ['getCategories','getContacts','getProperties','getJobs']) api[key].mockResolvedValue([]);
  api.createRecurringTemplate.mockResolvedValue({ id: 5 }); api.updateRecurringTemplate.mockResolvedValue(template);
  api.getRecurringRuns.mockResolvedValue({ rows: [{ id: 1, cycle_key: '2026-09', run_at: '2026-09-01', run_type: 'auto', generated_movement_id: 9 }], has_more: true });
});

it('shows module suspension, prevents generation and reactivation while allowing deactivation', async () => {
  const suspended = { ...template, module_suspension: { code: 'MODULE_READ_ONLY', module: 'jobs' } };
  api.getRecurringTemplates.mockResolvedValue([suspended]); api.getRecurringStatus.mockResolvedValue({ generator_enabled: true });
  api.setRecurringTemplateActive.mockResolvedValue({ ...suspended, is_active: false });
  setup(); await screen.findByText(/modules.names.jobs.*errors.MODULE_READ_ONLY/);
  expect(screen.getByRole('button', { name: 'buttons.generateNow' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'buttons.deactivate' }).disabled).toBe(false);
  fireEvent.click(screen.getByText('buttons.deactivate'));
  await waitFor(() => expect(api.setRecurringTemplateActive).toHaveBeenCalledWith(4, false));
  expect(screen.getByRole('button', { name: 'buttons.activate' }).disabled).toBe(true);
  expect(api.generateRecurringTemplateNow).not.toHaveBeenCalled();
});

it('keeps Base templates editable with optional modules disabled and preserves historical links', async () => {
  api.getRecurringTemplates.mockResolvedValue([{ ...template, job_id: 8, property_id: 9 }]);
  api.getJobs.mockRejectedValue(Object.assign(new Error('disabled'), { code: 'MODULE_DISABLED' }));
  api.getProperties.mockRejectedValue(Object.assign(new Error('disabled'), { code: 'MODULE_DISABLED' }));
  setup(); await screen.findByText('Affitto'); expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByText('buttons.edit'));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('forms.name'), { target: { value: 'Base edit' } });
  fireEvent.submit(dialog.querySelector('form'));
  await waitFor(() => expect(api.updateRecurringTemplate).toHaveBeenCalledWith(4, expect.objectContaining({ job_id: 8, property_id: 9, title: 'Base edit' })));
});

it('does not hide authorization failures as an unavailable optional module', async () => {
  api.getProperties.mockRejectedValue(Object.assign(new Error('forbidden'), { code: 'FORBIDDEN' }));
  setup(); await screen.findByRole('alert'); expect(screen.getByRole('button', { name: 'buttons.new' }).disabled).toBe(true);
});
it('keeps generation off and filters templates without executing anything', async () => {
  setup(); await screen.findByText('Affitto');
  expect(screen.getByText('pages.recurring.generatorOff')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'buttons.generateDue' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'buttons.generateNow' }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('forms.search'), { target: { value: 'missing' } });
  expect(screen.getByText('pages.registry.noResults')).toBeTruthy();
  expect(api.generateRecurringDue).not.toHaveBeenCalled(); expect(api.generateRecurringTemplateNow).not.toHaveBeenCalled();
});
it('opens a clean mobile form after editing and provides a visible save button', async () => {
  setup(); await screen.findByText('Affitto'); fireEvent.click(screen.getByText('buttons.edit'));
  expect(within(screen.getByRole('dialog')).getByLabelText('forms.name').value).toBe('Affitto');
  fireEvent.click(screen.getByLabelText('pages.movements.closeDialog'));
  fireEvent.click(screen.getByText('buttons.new'));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByLabelText('forms.name').value).toBe('');
  expect(within(dialog).getByRole('button', { name: 'buttons.save' }).className).not.toContain('desktop-only');
  fireEvent.change(within(dialog).getByLabelText('forms.name'), { target: { value: 'Nuova' } });
  fireEvent.change(within(dialog).getByLabelText('pages.movements.amount'), { target: { value: '25' } });
  fireEvent.change(within(dialog).getByLabelText('pages.movements.account'), { target: { value: '1' } });
  fireEvent.submit(dialog.querySelector('form'));
  await waitFor(() => expect(api.createRecurringTemplate).toHaveBeenCalledTimes(1));
  expect(api.updateRecurringTemplate).not.toHaveBeenCalled();
});
it('paginates execution history and links to the exact generated movement', async () => {
  setup(); await screen.findByText('Affitto'); fireEvent.click(screen.getByText('pages.recurring.history'));
  const link = await screen.findByRole('link', { name: 'pages.movements.open #9' });
  expect(link.getAttribute('href')).toBe('/movements?transaction_id=9');
  fireEvent.click(screen.getByText('pages.property.next'));
  await waitFor(() => expect(api.getRecurringRuns).toHaveBeenLastCalledWith(4, 20));
});
it('retries a failed load and prevents creation until configuration is available', async () => {
  api.getAccounts.mockRejectedValueOnce(new Error('offline'));
  setup(); await screen.findByRole('alert'); expect(screen.getByRole('button', { name: 'buttons.new' }).disabled).toBe(true);
  fireEvent.click(screen.getByText('buttons.retry')); await screen.findByText('Affitto');
});
it('allows viewers to inspect history without showing mutation controls', async () => {
  canPermission.mockReturnValue(false); setup(); await screen.findByText('Affitto');
  expect(screen.queryByText('buttons.new')).toBeNull(); expect(screen.queryByText('buttons.edit')).toBeNull();
  expect(screen.getByText('pages.recurring.history')).toBeTruthy();
});

it('renders UTC due dates and history near midnight on the Rome calendar day', async () => {
  api.getRecurringTemplates.mockResolvedValue([{ ...template, next_run_at: '2026-08-31T22:05:00Z' }]);
  api.getRecurringRuns.mockResolvedValue({ rows: [{ id: 1, cycle_key: '2026-09', run_at: '2026-08-31T22:05:00Z', run_type: 'auto' }], has_more: false });
  setup();
  expect(await screen.findByText('pages.recurring.nextRun: 01/09/2026')).toBeTruthy();
  fireEvent.click(screen.getByText('pages.recurring.history'));
  expect(await within(screen.getByRole('dialog')).findByText('01/09/2026')).toBeTruthy();
  expect(screen.queryByText(/31\/08\/2026/)).toBeNull();
});

it('preserves suspended historic links while editing Base fields with disabled modules', async () => {
  api.getRecurringTemplates.mockResolvedValue([{...template,job_id:7,property_id:8,module_suspension:{code:'MODULE_DISABLED',module:'jobs'}}]);
  render(<MemoryRouter><RecurringTemplatesPage /></MemoryRouter>, {modules:{jobs:'disabled',real_estate:'disabled'}});
  await screen.findByText('Affitto'); fireEvent.click(screen.getByRole('button',{name:'buttons.edit'}));
  const modal=await screen.findByRole('dialog');
  expect(within(modal).getByLabelText('pages.movements.job').value).toBe('7');
  expect(within(modal).getByLabelText('pages.movements.job').disabled).toBe(true);
  expect(within(modal).getByLabelText('pages.registry.properties').disabled).toBe(true);
  fireEvent.change(within(modal).getByLabelText('forms.name'),{target:{value:'Updated Base template'}});
  fireEvent.click(within(modal).getByText('buttons.save'));
  await waitFor(()=>expect(api.updateRecurringTemplate).toHaveBeenCalledTimes(1));
  const payload=api.updateRecurringTemplate.mock.calls[0][1]; expect(payload.title).toBe('Updated Base template');
  expect(payload).not.toHaveProperty('job_id'); expect(payload).not.toHaveProperty('property_id');
  expect(api.getJobs).not.toHaveBeenCalled(); expect(api.getProperties).not.toHaveBeenCalled();
});

it('retains the yearly schedule and draft across theme changes, then submits once from the modal footer', async () => {
  render(<StudioAppearance><MemoryRouter><RecurringTemplatesPage /></MemoryRouter></StudioAppearance>);
  await screen.findByText('Affitto');
  fireEvent.click(screen.getByRole('button', { name: 'buttons.edit' }));
  const dialog = within(screen.getByRole('dialog'));
  const change = (name, value) => fireEvent.change(dialog.getByLabelText(name), { target: { value } });
  change('forms.frequency', 'yearly');
  change('forms.month', '9');
  change('forms.day', '24');
  change('forms.notes', 'Prova');
  const theme = dialog.getByRole('button', { name: /^nav.use/ });
  fireEvent.click(theme);
  expect(dialog.getByLabelText('forms.notes').value).toBe('Prova');
  expect(dialog.getByLabelText('forms.day').value).toBe('24');
  fireEvent.click(theme);
  fireEvent.click(dialog.getByRole('button', { name: 'buttons.save' }));
  await waitFor(() => expect(api.updateRecurringTemplate).toHaveBeenCalledTimes(1));
  expect(api.updateRecurringTemplate).toHaveBeenCalledWith(4, expect.objectContaining({
    frequency: 'yearly', yearly_anchor_mm: 9, yearly_anchor_dd: 24, weekly_anchor_dow: null, notes: 'Prova',
  }));
});

it('does not send a CSV from a stale preview or before explicit confirmation', async () => {
  let resolveSlow;
  const slow = { text: () => new Promise(resolve => { resolveSlow = resolve; }) };
  const fresh = { text: async () => 'Nuovo file' };
  api.importEntityCsv.mockResolvedValue({ ok: 1, created: 1, updated: 0, errors: 0 });
  setup();
  await screen.findByText('Affitto');
  fireEvent.click(screen.getByRole('button', { name: 'pages.movements.importCsv' }));
  const dialog = within(screen.getByRole('dialog'));
  const picker = dialog.getByLabelText('pages.movements.selectCsv');
  const confirm = dialog.getByRole('button', { name: 'pages.registry.importConfirm' });
  fireEvent.change(picker, { target: { files: [slow] } });
  expect(confirm.disabled).toBe(true);
  fireEvent.change(picker, { target: { files: [fresh] } });
  await dialog.findByText('Nuovo file');
  resolveSlow('Vecchio file');
  expect(api.importEntityCsv).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await dialog.findByText('pages.registry.importSummary');
  expect(api.importEntityCsv).toHaveBeenCalledWith('recurring_templates', fresh);
  expect(dialog.queryByText('Vecchio file')).toBeNull();
  expect(confirm.disabled).toBe(true);
});

it('preserves the generation confirmation and never generates on cancellation', async () => {
  api.getRecurringStatus.mockResolvedValue({ generator_enabled: true });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  try {
    setup();
    await screen.findByText('Affitto');
    fireEvent.click(screen.getByRole('button', { name: 'buttons.generateNow' }));
    fireEvent.click(screen.getByRole('button', { name: 'buttons.generateDue' }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(api.generateRecurringDue).not.toHaveBeenCalled();
    expect(api.generateRecurringTemplateNow).not.toHaveBeenCalled();
  } finally { confirm.mockRestore(); }
});
