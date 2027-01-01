import { render } from './helpers/moduleRender.jsx';
import React from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import AdvancedReportsPage from '../src/pages/AdvancedReportsPage.jsx';
import { api } from '../src/services/api.js';
import { canPermission } from '../src/utils/permissions.js';
import { ADV_REPORT_TEMPLATES } from '../src/utils/advancedReportTemplates.js';
vi.mock('react-chartjs-2', () => ({Bar: () => <canvas data-testid="bar-chart" />, Line: () => <canvas data-testid="line-chart" />, Pie: () => <canvas data-testid="pie-chart" />}));
vi.mock('react-i18next', async () => {
  const { default: it } = await import('../src/i18n/it.json');
  const t = (key, values) => {
    if (key.startsWith('errors.MODULE_')) return `${key} translated`;
    if (['pages.reportsAdvanced.openRow', 'pages.reportsAdvanced.openSaved', 'pages.reportsAdvanced.update'].includes(key)) {
      return it[key].replace(/{{(\w+)}}/g, (_, field) => values[field]);
    }
    return key;
  };
  return { useTranslation: () => ({ t }) };
});
vi.mock('../src/utils/permissions.js', () => ({ canPermission: vi.fn(() => true) }));
vi.mock('../src/services/api.js', () => ({ api: Object.fromEntries(['getAccounts','getCategories','getContacts','getJobs','getProperties','listSavedReports','runAdvancedReport','exportAdvancedReportCsv','createSavedReport','updateSavedReport','deleteSavedReport'].map((key) => [key, vi.fn()])) }));
const Location = () => <output data-testid="location">{useLocation().search}</output>;
const setup = () => render(<MemoryRouter><AdvancedReportsPage /><Location /></MemoryRouter>);
const response = (spec, rows = [{ bucket: '2026-09', income_sum_cents: 10000, expense_sum_cents: 2000, net_sum_cents: 8000, count: 2 }]) => ({ spec, rows, export_snapshot: {id:'snapshot-test',expires_at:'2026-09-13T10:00:00Z'}, totals: { income_sum_cents: 10000, expense_sum_cents: 2000, net_sum_cents: 8000, count: 2 } });
beforeEach(() => {
  vi.clearAllMocks();
  canPermission.mockReturnValue(true);
  for (const key of ['getAccounts','getCategories','getContacts','getJobs','getProperties','listSavedReports']) api[key].mockResolvedValue([]);
  api.runAdvancedReport.mockImplementation(async (spec) => response(spec));
  api.exportAdvancedReportCsv.mockRejectedValue(new Error('offline'));
});
it('keeps export and result columns bound to the applied configuration after edits', async () => {
  setup(); expect(screen.getByRole('button', { name: 'buttons.exportCsv' }).disabled).toBe(true);
  fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  const applied = api.runAdvancedReport.mock.calls[0][0];
  fireEvent.change(screen.getByLabelText('pages.movements.dateFrom'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByLabelText('pages.reportsAdvanced.metrics.count'));
  expect(screen.getByText('reportsIntegrity.unapplied')).toBeTruthy();
  expect(within(screen.getByRole('table')).getByText('pages.reportsAdvanced.metrics.count')).toBeTruthy();
  fireEvent.click(screen.getByText('buttons.exportCsv'));
  await waitFor(() => expect(api.exportAdvancedReportCsv).toHaveBeenCalledWith({snapshot_id: 'snapshot-test'}));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByLabelText('Apri movimenti riga 1'));
  expect(screen.getByTestId('location').textContent).toContain(`date_from=${applied.dateFrom > '2026-09-01' ? applied.dateFrom : '2026-09-01'}`);
});
it('does not mark a time aggregate as missing a category', async () => {
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  expect(screen.getByRole('table').querySelector('tbody tr').style.backgroundColor).toBe('');
});
it('marks missing links only for a selected entity dimension', async () => {
  api.runAdvancedReport.mockImplementation(async (spec) => response(spec, [{ contact_id: null, contact_name: 'Missing contact', count: 1 }]));
  setup(); fireEvent.change(screen.getByLabelText('pages.reportsAdvanced.groupBy1'), { target: { value: 'contact' } });
  fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  expect(screen.getByRole('table').querySelector('tbody tr').style.backgroundColor).not.toBe('');
});
it('ignores older template responses and preserves edits made while running', async () => {
  const pending = [];
  api.runAdvancedReport.mockImplementation((spec) => new Promise((resolve) => pending.push({ spec, resolve })));
  setup();
  fireEvent.click(screen.getByText(ADV_REPORT_TEMPLATES[0].titleKey));
  fireEvent.click(screen.getByText(ADV_REPORT_TEMPLATES[1].titleKey));
  fireEvent.change(screen.getByLabelText('pages.movements.dateFrom'), { target: { value: '2025-01-01' } });
  await act(async () => { pending[1].resolve(response(pending[1].spec, [{ bucket: 'NEW', count: 1 }])); });
  await act(async () => { pending[0].resolve(response(pending[0].spec, [{ bucket: 'OLD', count: 1 }])); });
  expect(within(screen.getByRole('table')).getByText('NEW')).toBeTruthy();
  expect(screen.queryByText('OLD')).toBeNull();
  expect(screen.getByLabelText('pages.movements.dateFrom').value).toBe('2025-01-01');
});
it('clears old results on a new failing run and disables export', async () => {
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  api.runAdvancedReport.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('alert');
  expect(screen.queryByRole('table')).toBeNull(); expect(screen.getByRole('button', { name: 'buttons.exportCsv' }).disabled).toBe(true);
});

it('downloads one CSV and releases its URL after a successful export', async () => {
  api.exportAdvancedReportCsv.mockResolvedValue({ blob: new Blob(['count\n2']), headers: new Headers({ 'content-disposition': 'attachment; filename="report.csv"' }) });
  URL.createObjectURL = vi.fn(() => 'blob:report'); URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  fireEvent.click(screen.getByText('buttons.exportCsv')); fireEvent.click(screen.getByText('buttons.exportCsv'));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  expect(api.exportAdvancedReportCsv).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:report');
  click.mockRestore();
});

it('shows confirmed reconciliation and trusts an explicit non-truncated response at the limit', async () => {
  api.runAdvancedReport.mockImplementation(async (spec) => ({ ...response({ ...spec, limit: 1 }), truncated: false, reconciliation: { net_sum_cents: '0' }, amount_basis: 'account_allocations' }));
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  expect(screen.getByText('reportsIntegrity.reconciled')).toBeTruthy();
  expect(screen.getByText('reportsIntegrity.accountBasis')).toBeTruthy();
  expect(screen.queryByText('reportsIntegrity.limitHint')).toBeNull();
});

it('shows allocation differences without claiming that totals reconcile', async () => {
  api.runAdvancedReport.mockImplementation(async (spec) => ({ ...response(spec), reconciliation: { net_sum_cents: '-1000' } }));
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  expect(screen.getByText('reportsIntegrity.difference')).toBeTruthy();
  expect(screen.queryByText('reportsIntegrity.reconciled')).toBeNull();
});

it.each(['jobsBudgetVsActual', 'yoyMonthlyNet', 'momMonthlyExpenses'])(
  'keeps the actions column in the keyboard-scrollable table for %s',
  async template => {
    setup();
    fireEvent.click(screen.getByText(`reportsTemplates.${template}.title`));
    const table = await screen.findByRole('table');
    const actions = within(table).getByRole('columnheader', { name: 'pages.users.actions' });
    // An absolutely positioned sr-only label used to escape the wide table on desktop.
    expect(actions.querySelector('.sr-only')).toBeNull();
    expect(table.closest('[role="region"]').tabIndex).toBe(0);
    expect(within(table).getByRole('button', { name: 'Apri movimenti riga 1' })).toBeTruthy();
  }
);

it('renders comparison values and opens the previous applied period after editing dates',async()=>{
 api.runAdvancedReport.mockImplementation(async(spec)=>({spec,rows:[{bucket:'2026-09',current_from:'2026-09-01',current_to:'2026-09-12',previous_from:'2025-09-01',previous_to:'2025-09-12',current_cents:'20000',previous_cents:'0',delta_cents:'20000',change_pct:null,count:1}],columns:['current_cents','previous_cents','change_pct'],report_note:'calendarComparison'}));
 setup();fireEvent.click(screen.getByText('reportsTemplates.yoyMonthlyNet.title'));await screen.findByRole('table');
 expect(within(screen.getByRole('table')).getByText('—')).toBeTruthy();
 fireEvent.change(screen.getByLabelText('pages.movements.dateFrom'),{target:{value:'2020-01-01'}});
 fireEvent.click(within(screen.getByRole('table')).getByText('reportComparison.openPrevious'));
 expect(screen.getByTestId('location').textContent).toContain('date_from=2025-09-01');
 expect(screen.getByTestId('location').textContent).toContain('date_to=2025-09-12');
});
it('budget mode locks incompatible filters and exposes a way back to custom reports',async()=>{
 setup();fireEvent.click(screen.getByText('reportsTemplates.jobsBudgetVsActual.title'));await screen.findByRole('table');
 expect(screen.getByLabelText('pages.movements.dateFrom').disabled).toBe(true);
 expect(screen.getByLabelText('pages.movements.account').disabled).toBe(true);
 expect(screen.getByLabelText('pages.movements.job').disabled).toBe(false);
 fireEvent.click(screen.getByText('reportComparison.custom'));
 expect(screen.getByLabelText('pages.movements.dateFrom').disabled).toBe(false);
});

it('keeps the chart metric tied to the applied result while the draft changes', async () => {
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByTestId('line-chart');
  const chartMetric = screen.getByLabelText('reportChart.metric');
  expect(within(chartMetric).getByText('pages.reportsAdvanced.metrics.count')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('pages.reportsAdvanced.metrics.count'));
  expect(within(chartMetric).getByText('pages.reportsAdvanced.metrics.count')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('reportChart.kind'), {target:{value:'bar'}});
  expect(screen.getByTestId('bar-chart')).toBeTruthy();
});
it('explains why signed data cannot be rendered as a pie', async () => {
  api.runAdvancedReport.mockImplementation(async spec => response(spec, [{bucket:'2026-09', net_sum_cents:-100, count:1}]));
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  fireEvent.change(screen.getByLabelText('reportChart.metric'), {target:{value:'net_sum_cents'}});
  fireEvent.change(screen.getByLabelText('reportChart.kind'), {target:{value:'pie'}});
  expect(screen.getByText('reportChart.pieNegative')).toBeTruthy();
  expect(screen.queryByTestId('pie-chart')).toBeNull();
});
it('mobile detail cards preserve the applied row drilldown', async () => {
  setup();
  fireEvent.change(screen.getByLabelText('pages.movements.dateFrom'), {target:{value:'2026-09-01'}});
  fireEvent.change(screen.getByLabelText('pages.movements.dateTo'), {target:{value:'2026-09-30'}});
  fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  const card = document.querySelector('.report-result-card');
  expect(card.querySelector('summary').textContent).toContain('2026-09');
  fireEvent.click(card.querySelector('summary'));
  fireEvent.click(within(card).getByRole('button'));
  expect(screen.getByTestId('location').textContent).toContain('date_to=2026-09-30');
});

it('does not silently rerun an expired snapshot export', async () => {
  api.exportAdvancedReportCsv.mockRejectedValue(Object.assign(new Error('expired'), {code:'REPORT_SNAPSHOT_EXPIRED'}));
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  fireEvent.click(screen.getByText('buttons.exportCsv'));
  expect(await screen.findByText('reportsSnapshot.expired')).toBeTruthy();
  expect(api.runAdvancedReport).toHaveBeenCalledTimes(1);
  expect(api.exportAdvancedReportCsv).toHaveBeenCalledTimes(1);
});
it('searches saved reports and keeps the saved spec when opening a match', async () => {
  const savedSpec = {dateFrom:'2026-01-01',dateTo:'2026-12-31',groupBy:['month'],metrics:['count'],filters:{type:'all'}};
  api.listSavedReports.mockResolvedValue([{id:1,name:'Affitti',spec_json:savedSpec},{id:2,name:'Costi',spec_json:savedSpec}]);
  setup(); await screen.findByText('Affitti');
  fireEvent.change(screen.getByLabelText('reportsSnapshot.search'),{target:{value:'AFFI'}});
  expect(screen.queryByText('Costi')).toBeNull();
  fireEvent.click(screen.getByText('Affitti')); await screen.findByRole('table');
  expect(api.runAdvancedReport).toHaveBeenCalledWith(savedSpec);
  fireEvent.change(screen.getByLabelText('reportsSnapshot.search'),{target:{value:'nessuno'}});
  expect(screen.getByText('reportsSnapshot.noSaved')).toBeTruthy();
});

it('keeps Base reports usable when optional lookup modules are disabled', async () => {
  api.getJobs.mockRejectedValueOnce({code:'MODULE_DISABLED'}); api.getProperties.mockRejectedValueOnce({code:'MODULE_DISABLED'});
  setup(); await waitFor(() => expect(api.getProperties).toHaveBeenCalled());
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
});
it('shows a blocked saved report without replacing the current draft or running it', async () => {
  api.listSavedReports.mockResolvedValueOnce([{id:14,name:'Blocked budget',spec_json:null,module_access:{allowed:false,code:'MODULE_DISABLED'}}]);
  setup(); const blocked=await screen.findByRole('button',{name:'Apri report Blocked budget'});
  expect(blocked.disabled).toBe(true); expect(screen.getByText('errors.MODULE_DISABLED translated')).toBeTruthy();
  fireEvent.click(blocked); expect(api.runAdvancedReport).not.toHaveBeenCalled();
});
it('shows a module revocation reason for frozen downloads and never creates a download URL', async () => {
  const create=URL.createObjectURL=vi.fn();
  api.exportAdvancedReportCsv.mockRejectedValueOnce({code:'MODULE_DISABLED'});
  setup(); fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table');
  fireEvent.click(screen.getByText('buttons.exportCsv')); expect((await screen.findByRole('alert')).textContent).toContain('errors.MODULE_DISABLED translated');
  expect(create).not.toHaveBeenCalled();
});
it('shows module errors from direct runs instead of a generic server error', async () => {
  api.runAdvancedReport.mockRejectedValueOnce({code:'MODULE_DISABLED'});
  setup();fireEvent.click(screen.getByText('buttons.runReport'));
  expect((await screen.findByRole('alert')).textContent).toContain('errors.MODULE_DISABLED translated');expect(screen.queryByRole('table')).toBeNull();
});

it('removes revoked dimensions and disables their templates while Base reports still run', async () => {
  render(<MemoryRouter><AdvancedReportsPage /></MemoryRouter>, {modules:{jobs:'disabled',real_estate:'disabled'}});
  await waitFor(()=>expect(api.listSavedReports).toHaveBeenCalled());
  expect(screen.queryByLabelText('pages.movements.job')).toBeNull(); expect(screen.queryByLabelText('pages.movements.property')).toBeNull();
  const groups=screen.getByLabelText('pages.reportsAdvanced.groupBy1');
  expect(Array.from(groups.options).some(option=>['job','property'].includes(option.value))).toBe(false);
  expect(api.getJobs).not.toHaveBeenCalled(); expect(api.getProperties).not.toHaveBeenCalled();
  const budget=ADV_REPORT_TEMPLATES.find(template=>template.spec.reportKind==='budget');
  expect(screen.getByText(budget.titleKey).closest('button').disabled).toBe(true);
  fireEvent.click(screen.getByText('buttons.runReport')); await screen.findByRole('table'); expect(api.runAdvancedReport).toHaveBeenCalledTimes(1);
});
it('opens and exports a read-only specific report but disables save, replacement and delete', async () => {
  const spec={dateFrom:'2026-09-01',dateTo:'2026-09-30',reportKind:'standard',groupBy:['job'],metrics:['count'],filters:{type:'all'}};
  api.listSavedReports.mockResolvedValue([{id:42,name:'Read-only jobs',spec_json:spec,module_access:{allowed:true}}]);
  render(<MemoryRouter><AdvancedReportsPage /></MemoryRouter>, {modules:{jobs:'read_only'}});
  fireEvent.click(await screen.findByRole('button',{name:'Apri report Read-only jobs'})); await screen.findByRole('table');
  expect(screen.getByRole('button', { name: 'buttons.exportCsv' }).disabled).toBe(false); expect(screen.getByRole('button', { name: 'Aggiorna report' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'buttons.delete' }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('pages.reportsAdvanced.groupBy1'),{target:{value:'month'}});
  expect(screen.getByRole('button', { name: 'Aggiorna report' }).disabled).toBe(true); // The old saved spec remains protected.
  expect(api.updateSavedReport).not.toHaveBeenCalled(); expect(api.deleteSavedReport).not.toHaveBeenCalled();
});

it('keeps the complete catalogue in Studio with keyboard shortcuts and no stale export copy', async () => {
  setup();
  const catalogue = screen.getByRole('region', { name: 'pages.reportsAdvanced.readyReports' });
  expect(catalogue.closest('.studio-core.studio-surface')).toBeTruthy();
  const templates = within(catalogue).getAllByRole('button');
  expect(templates).toHaveLength(11);
  ADV_REPORT_TEMPLATES.forEach((template, i) => {
    expect(templates[i].textContent).toContain(template.titleKey);
    expect(templates[i].querySelector('svg').dataset.icon).not.toBe('list');
    expect(templates[i].disabled).toBe(false);
  });
  fireEvent.click(screen.getByRole('button', { name: 'pages.reportsAdvanced.readyReports' }));
  expect(document.activeElement).toBe(catalogue);
  fireEvent.click(templates[1]);
  await screen.findByRole('table');
  expect(templates[1].getAttribute('aria-current')).toBe('true');
  expect(screen.getByText(/reportsSnapshot.hint/)).toBeTruthy();
  expect(screen.queryByText('reportsIntegrity.exportHint')).toBeNull();
});

it('keeps filtered account allocations and disallows two time dimensions after a primary grouping change', async () => {
  api.getCategories.mockResolvedValueOnce([{ id: 8, name: 'Spese' }]);
  api.getAccounts.mockResolvedValueOnce([{ id: 43, name: 'Cassa' }]);
  setup();
  await screen.findByRole('option', { name: 'Cassa' });
  const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change('pages.movements.account', '43');
  change('pages.movements.category', '8');
  fireEvent.click(screen.getByLabelText('pages.reportsAdvanced.includeCategoryChildren'));
  change('pages.reportsAdvanced.recurring', '0');
  change('pages.reportsAdvanced.hasAttachments', '1');
  change('pages.reportsAdvanced.groupBy1', 'category');
  change('pages.reportsAdvanced.groupBy2', 'day');
  change('pages.reportsAdvanced.groupBy1', 'month');
  expect(screen.getByLabelText('pages.reportsAdvanced.groupBy2').value).toBe('');
  fireEvent.click(screen.getByText('buttons.runReport'));
  await screen.findByRole('table');
  expect(api.runAdvancedReport).toHaveBeenCalledWith(expect.objectContaining({
    groupBy: ['month'],
    filters: expect.objectContaining({ accountId: 43, categoryId: 8, includeCategoryChildren: false, isRecurring: false, hasAttachments: true }),
  }));
});

it('does not expose saved controls, snapshot details or export to a viewer', async () => {
  canPermission.mockReturnValue(false);
  render(<MemoryRouter><AdvancedReportsPage /></MemoryRouter>, { modules: { role: 'viewer' } });
  fireEvent.click(screen.getByText('buttons.runReport'));
  await screen.findByRole('table');
  expect(screen.queryByText('buttons.exportCsv')).toBeNull();
  expect(screen.queryByText(/reportsSnapshot.hint/)).toBeNull();
  expect(screen.queryByLabelText('pages.reportsAdvanced.savedName')).toBeNull();
  expect(screen.queryByText('pages.reportsAdvanced.savedReports')).toBeNull();
});

it('keeps missing-link reports read-only and lets the user choose the expected dimensions', async () => {
  api.runAdvancedReport.mockImplementation(async spec => ({
    spec, rows: [{ dimension: 'contact', missing_count: 7, total_count: 20, missing_pct: 35 }],
    columns: ['dimension', 'missing_count', 'total_count', 'missing_pct'], report_note: 'qualityLinks',
  }));
  setup();
  fireEvent.click(screen.getByText('reportsTemplates.dataQualityMissingLinks.title'));
  const table = await screen.findByRole('table');
  expect(within(table).getByText('35%')).toBeTruthy();
  expect(within(table).queryByRole('button')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: 'pages.reportsAdvanced.groupOptions.contact' }));
  fireEvent.click(screen.getByText('buttons.runReport'));
  await screen.findByRole('table');
  expect(api.runAdvancedReport.mock.calls.at(-1)[0].qualityDimensions).toEqual(['account', 'category', 'contact']);
});

it('confirms explicitly before updating a saved report and keeps its sharing choice', async () => {
  const spec = { dateFrom: '2026-01-01', dateTo: '2026-01-31', groupBy: ['month'], metrics: ['count'], filters: { type: 'all' } };
  api.listSavedReports.mockResolvedValue([{ id: 77, name: 'Affitti', spec_json: spec, is_shared: true }]);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  try {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Apri report Affitti' }));
    await screen.findByRole('table');
    const update = screen.getByRole('button', { name: 'Aggiorna report' });
    fireEvent.click(update);
    expect(confirm).toHaveBeenCalledWith('pages.reportsAdvanced.confirmUpdate');
    expect(api.updateSavedReport).not.toHaveBeenCalled();
    fireEvent.click(update);
    await waitFor(() => expect(api.updateSavedReport).toHaveBeenCalledWith(77, {
      name: 'Affitti', spec_json: spec, is_shared: true,
    }));
  } finally { confirm.mockRestore(); }
});
