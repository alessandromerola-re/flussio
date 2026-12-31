import React from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { render } from './helpers/moduleRender.jsx';
import { StudioAppearance } from '../src/components/studio/StudioAppearance.jsx';
import itLabels from '../src/i18n/it.json';
import MovementsPage from '../src/pages/MovementsPage.jsx';
import { api } from '../src/services/api.js';
import { STUDIO_THEME_STORAGE_KEY } from '../src/utils/studioTheme.js';

vi.mock('../src/services/api.js', () => ({
  api: {
    getTransactions: vi.fn(),
    getDashboardSummary: vi.fn().mockResolvedValue({ income_sum_cents: 0, expense_sum_cents: 0, net_sum_cents: 0 }),
    getAccounts: vi.fn(),
    getCategories: vi.fn(),
    getContacts: vi.fn(),
    getProperties: vi.fn(),
    getJobs: vi.fn(),
    createTransaction: vi.fn(),
    uploadAttachment: vi.fn(),
  },
}));
vi.mock('../src/utils/permissions.js', () => ({ canPermission: () => true }));

const i18n = createInstance();
beforeAll(async () => {
  await i18n.init({ lng: 'it', resources: { it: { translation: itLabels } }, keySeparator: false });
});
beforeEach(() => {
  vi.clearAllMocks();
  api.getTransactions.mockResolvedValue({ data: [], headers: new Headers({ 'X-Total-Count': '0' }) });
  api.getAccounts.mockResolvedValue([{ id: 11, name: 'Cassa' }, { id: 22, name: 'Banca' }]);
  api.getCategories.mockResolvedValue([]);
  api.getContacts.mockResolvedValue([]);
  api.getJobs.mockResolvedValue([]);
  api.getProperties.mockResolvedValue([]);
  api.createTransaction.mockResolvedValue({ id: 81 });
  api.uploadAttachment.mockResolvedValue({});
});
afterEach(() => {
  localStorage.removeItem(STUDIO_THEME_STORAGE_KEY);
  document.documentElement.removeAttribute('data-studio-theme');
});

async function openEditor() {
  render(
    <MemoryRouter initialEntries={['/movements']}>
      <I18nextProvider i18n={i18n}>
        <StudioAppearance><MovementsPage /></StudioAppearance>
      </I18nextProvider>
    </MemoryRouter>
  );
  const launch = await screen.findAllByRole('button', { name: 'Nuovo movimento' });
  fireEvent.click(launch[0]);
  const editor = within(await screen.findByRole('dialog', { name: 'Nuovo movimento' }));
  fireEvent.change(editor.getByLabelText('Importo'), { target: { value: '81.25' } });
  return editor;
}

async function failAttachment() {
  api.uploadAttachment.mockRejectedValueOnce(new Error('Upload failed'));
  const editor = await openEditor();
  fireEvent.change(editor.getByLabelText('Conto'), { target: { value: '11' } });
  const file = new File(['PDF'], 'documento.pdf', { type: 'application/pdf' });
  fireEvent.change(editor.getByLabelText('Allegati'), { target: { files: [file] } });
  fireEvent.click(editor.getByRole('button', { name: 'Salva' }));
  await editor.findByRole('alert');
  expect(api.createTransaction).toHaveBeenCalledTimes(1);
  expect(api.uploadAttachment).toHaveBeenCalledWith(81, file);
  return { editor, file };
}

it('locks the saved movement and retries the attachment on its existing ID without another transaction', async () => {
  const { editor, file } = await failAttachment();
  for (const label of ['Tipo', 'Importo', 'Data', 'Conto', 'Descrizione', 'Immobile', 'Commessa']) {
    expect(editor.getByLabelText(label).disabled).toBe(true);
  }
  expect(editor.getByLabelText('Allegati').disabled).toBe(false);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.click(editor.getByRole('button', { name: 'Riprova allegato' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.createTransaction).toHaveBeenCalledTimes(1);
  expect(api.uploadAttachment).toHaveBeenCalledTimes(2);
  expect(api.uploadAttachment).toHaveBeenLastCalledWith(81, file);
});

it('can finish without an attachment after an upload error and refreshes the ledger only', async () => {
  const { editor } = await failAttachment();
  const loads = api.getTransactions.mock.calls.length;
  fireEvent.click(editor.getByRole('button', { name: 'Concludi senza allegato' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.createTransaction).toHaveBeenCalledTimes(1);
  expect(api.uploadAttachment).toHaveBeenCalledTimes(1);
  expect(api.getTransactions).toHaveBeenCalledTimes(loads + 1);
});

it('rejects equal transfer accounts and saves both correct legs after changing theme', async () => {
  const editor = await openEditor();
  fireEvent.change(editor.getByLabelText('Tipo'), { target: { value: 'transfer' } });
  expect(editor.queryByLabelText('Categoria')).toBeNull();
  fireEvent.change(editor.getByLabelText('Conto origine'), { target: { value: '11' } });
  fireEvent.change(editor.getByLabelText('Conto destinazione'), { target: { value: '11' } });
  fireEvent.click(editor.getByRole('button', { name: 'Salva' }));
  expect(editor.getByRole('alert').textContent).toContain(itLabels['errors.VALIDATION_TRANSFER_ACCOUNTS']);
  expect(api.createTransaction).not.toHaveBeenCalled();

  fireEvent.change(editor.getByLabelText('Conto destinazione'), { target: { value: '22' } });
  fireEvent.click(editor.getByRole('button', { name: 'Passa al tema scuro' }));
  expect(document.documentElement.dataset.studioTheme).toBe('dark');
  expect(editor.getByLabelText('Importo').value).toBe('81.25');
  expect(editor.getByText('Cassa → Banca')).toBeTruthy();
  fireEvent.click(editor.getByRole('button', { name: 'Salva' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.createTransaction).toHaveBeenCalledTimes(1);
  expect(api.createTransaction).toHaveBeenCalledWith(expect.objectContaining({
    type: 'transfer', amount_total: 81.25, category_id: null,
    accounts: [
      { account_id: 11, direction: 'out', amount: 81.25 },
      { account_id: 22, direction: 'in', amount: 81.25 },
    ],
  }));
  expect(api.uploadAttachment).not.toHaveBeenCalled();
});
