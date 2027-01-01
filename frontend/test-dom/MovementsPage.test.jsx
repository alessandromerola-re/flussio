import { render } from './helpers/moduleRender.jsx';
import { Blob as PdfBlob } from 'node:buffer';
import React from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import MovementsPage from '../src/pages/MovementsPage.jsx';
import { api } from '../src/services/api.js';
import { openPdf } from '../src/utils/pdfPreview.js';

vi.mock('../src/utils/pdfPreview.js', () => ({ openPdf: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, options = {}) => ({
      'pages.movements.title': 'Prima nota',
      'pages.movements.new': 'Nuovo movimento',
      'pages.movements.latest': 'Ultimi movimenti',
      'pages.movements.details': 'Dettaglio movimento',
      'rentals.movement': 'Movimento',
      'pages.movements.date': 'Data',
      'pages.movements.type': 'Tipo',
      'pages.movements.amount': 'Importo',
      'pages.movements.description': 'Descrizione',
      'pages.movements.account': 'Conto',
      'pages.movements.category': 'Categoria',
      'pages.movements.contact': 'Contatto',
      'pages.movements.property': 'Immobile',
      'pages.movements.job': 'Commessa',
      'pages.movements.attachments': 'Allegati',
      'pages.movements.openAttachments': `Apri allegati (${options.count})`,
      'pages.movements.attachmentPreview': 'Anteprima allegato',
      'pages.movements.pdfPage': `Pagina ${options.page} di ${options.total}`,
      'pages.movements.pdfZoom': 'Zoom 200%',
      'pages.movements.pdfUnavailable': 'PDF non disponibile',
      'pages.movements.pdfProtected': 'PDF protetto',
      'pages.movements.attachmentsLoadError': 'Impossibile caricare gli allegati.',
      'pages.movements.retryAttachments': 'Riprova',
      'pages.movements.noAttachments': 'Nessun allegato',
      'pages.movements.attachmentDownloadError': 'Download non riuscito',
      'pages.movements.filters': 'Filtri',
      'pages.movements.search': 'Cerca movimenti',
      'pages.movements.searchPlaceholder': 'Cerca movimenti…',
      'pages.movements.results': `${options.count} movimenti`,
      'pages.movements.open': 'Apri',
      'pages.movements.next': 'Successiva',
      'pages.movements.previous': 'Precedente',
      'pages.movements.links': 'Collegamenti',
      'pages.movements.income': 'Entrata',
      'pages.movements.expense': 'Uscita',
      'pages.movements.transfer': 'Giroconto',
      'pages.movements.recurrence': 'Ricorrenza',
      'common.none': 'Nessuno',
      'common.all': 'Tutti',
      'common.loading': 'Caricamento…',
      'buttons.close': 'Chiudi',
      'buttons.edit': 'Modifica',
      'buttons.delete': 'Elimina',
      'buttons.upload': 'Carica',
      'buttons.download': 'Scarica',
      'buttons.reset': 'Reset',
      'buttons.exportCsv': 'Esporta CSV',
    }[key] || key),
  }),
}));

vi.mock('../src/services/api.js', () => ({
  api: {
    getTransactions: vi.fn(),
    getDashboardSummary: vi.fn().mockResolvedValue({ income_sum_cents: 0, expense_sum_cents: 0, net_sum_cents: 0 }),
    exportTransactions: vi.fn(),
    importMovementsCsv: vi.fn(),
    getAccounts: vi.fn(),
    getCategories: vi.fn(),
    getContacts: vi.fn(),
    getProperties: vi.fn(),
    getJobs: vi.fn(),
    getAttachments: vi.fn(),
    downloadAttachment: vi.fn(),
    uploadAttachment: vi.fn(),
    deleteAttachment: vi.fn(),
    updateTransaction: vi.fn(),
  },
}));

const rights = vi.hoisted(() => ({ writable: true }));
vi.mock('../src/utils/permissions.js', () => ({ canPermission: () => rights.writable }));

const movement = {
  id: 10,
  date: '2026-08-30',
  type: 'expense',
  amount_total: -450,
  description: 'Spese condominiali',
  category_name: 'Casa',
  contact_name: 'Amministratore Rossi',
  property_id: 1,
  property_name: 'Immobile Centro',
  job_name: null,
  attachment_count: 1,
  accounts: [{ account_id: 1, account_name: 'Banca', direction: 'out', amount: 450 }],
};

const renderPage = () => render(
  <MemoryRouter initialEntries={['/movements']}>
    <MovementsPage />
  </MemoryRouter>
);

beforeEach(() => {
  vi.clearAllMocks();
  rights.writable = true;
  api.getTransactions.mockResolvedValue({
    data: [movement],
    headers: new Headers({ 'X-Has-More': 'false', 'X-Total-Count': '1' }),
  });
  api.getAccounts.mockResolvedValue([{ id: 1, name: 'Banca' }]);
  api.getCategories.mockResolvedValue([{ id: 1, name: 'Casa', direction: 'expense' }]);
  api.getContacts.mockResolvedValue([{ id: 1, name: 'Amministratore Rossi' }]);
  api.getProperties.mockResolvedValue([{ id: 1, name: 'Immobile Centro' }]);
  api.getJobs.mockResolvedValue([]);
  api.getAttachments.mockResolvedValue([]);
});

// jsdom does not apply the responsive stylesheet. Reproduce the visibility
// switch without remounting rows, just as the browser does on rotation.
function showLayout(mobile) {
  document.querySelector('.ledger-table').hidden = mobile;
  document.querySelector('.ledger-cards').hidden = !mobile;
  document.querySelector('.ledger-create').hidden = mobile;
  document.querySelector('.ledger-fab').hidden = !mobile;
}

function twoMovements() {
  api.getTransactions.mockResolvedValue({
    data: [movement, { ...movement, id: 20, description: 'Secondo movimento', attachment_count: 2 }],
    headers: new Headers({ 'X-Has-More': 'false', 'X-Total-Count': '2' }),
  });
}

describe('MovementsPage responsive UX', () => {
  it('renders desktop and mobile movement views with result count and property', async () => {
    renderPage();

    expect(await screen.findByText('1 movimenti')).toBeTruthy();
    expect(document.querySelector('.movements-table')).toBeTruthy();
    expect(document.querySelector('.movement-mobile-card')).toBeTruthy();
    expect(screen.getAllByText('Immobile Centro').length).toBeGreaterThanOrEqual(2);
    expect(document.querySelector('button a')).toBeNull();
  });

  it.each([false, true])('preserves the draft and returns to the visible new button (mobile start: %s)', async mobile => {
    renderPage();
    await screen.findByText('1 movimenti');
    showLayout(mobile);
    const opener = screen.getByRole('button', { name: 'Nuovo movimento' });
    opener.focus();
    await userEvent.keyboard('{Enter}');
    const form = await screen.findByRole('dialog', { name: 'Nuovo movimento' });
    const input = within(form).getByLabelText('Descrizione');
    fireEvent.change(input, { target: { value: 'Bozza da conservare' } });
    showLayout(!mobile);
    expect(screen.getByRole('dialog')).toBe(form);
    expect(within(form).getByLabelText('Descrizione').value).toBe('Bozza da conservare');
    await userEvent.keyboard('{Escape}');
    const visible = screen.getByRole('button', { name: 'Nuovo movimento' });
    expect(visible).not.toBe(opener);
    expect(document.activeElement).toBe(visible);
  });

  it.each([false, true])('restores the same row after switching layout in detail or edit (edit: %s)', async edit => {
    twoMovements();
    renderPage();
    await screen.findByText('2 movimenti');
    showLayout(false);
    await userEvent.click(screen.getAllByRole('button', { name: 'Apri' })[1]);
    const detail = await screen.findByRole('dialog');
    if (edit) {
      await userEvent.click(within(detail).getByRole('button', { name: 'Modifica' }));
      await screen.findByRole('dialog', { name: 'Modifica #20' });
    }
    showLayout(true);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(document.querySelectorAll('.movement-mobile-open')[1]);
  });

  it('opens one complete detail dialog from the mobile card', async () => {
    renderPage();
    await waitFor(() => expect(document.querySelector('.movement-mobile-card')).toBeTruthy());
    const mobileCard = document.querySelector('.movement-mobile-open');
    fireEvent.click(mobileCard);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Dettaglio movimento')).toBeTruthy();
    expect(within(dialog).getByText('Movimento #10')).toBeTruthy();
    expect(within(dialog).getByText('Immobile Centro')).toBeTruthy();
    expect(within(dialog).getByText('Banca')).toBeTruthy();
  });

  it('offers a property field in creation and neutral advanced filters', async () => {
    renderPage();
    await screen.findByText('1 movimenti');

    fireEvent.click(screen.getAllByRole('button', { name: 'Nuovo movimento' })[0]);
    const createDialog = await screen.findByRole('dialog');
    expect(within(createDialog).getByLabelText('Immobile')).toBeTruthy();
    fireEvent.click(within(createDialog).getByLabelText('Chiudi finestra'));

    fireEvent.click(screen.getByRole('button', { name: /^Filtri/ }));
    const propertyFilter = screen.getByLabelText('Immobile');
    expect(within(propertyFilter).getByRole('option', { name: 'Tutti' })).toBeTruthy();
    expect(screen.getByLabelText('Ricorrenza')).toBeTruthy();
    expect(screen.getByLabelText('Allegati')).toBeTruthy();
  });
});

const pdfAttachment = { id: 101, file_name: 'ricevuta.pdf', mime_type: 'application/pdf' };

describe('attachments directly from the movement list', () => {
  const destroy = vi.fn();
  const cancel = vi.fn();
  const draw = vi.fn();
  const getPage = vi.fn();
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:attachment-preview');
    URL.revokeObjectURL = vi.fn();
    api.downloadAttachment.mockResolvedValue(new PdfBlob(['PDF'], { type: 'application/pdf' }));
    draw.mockReturnValue({ cancel, promise: Promise.resolve() });
    getPage.mockResolvedValue({
      getViewport: ({ scale }) => ({ width: 600 * scale, height: 900 * scale }),
      render: draw, cleanup: vi.fn(),
    });
    openPdf.mockReturnValue({ destroy, promise: Promise.resolve({ numPages: 2, getPage }) });
  });

  it('updates the list shortcut immediately after uploading and removing an attachment in the detail', async () => {
    api.getTransactions.mockResolvedValue({ data: [{ ...movement, attachment_count: 0 }], headers: new Headers({ 'X-Has-More': 'false', 'X-Total-Count': '1' }) });
    api.uploadAttachment.mockResolvedValue(pdfAttachment);
    api.deleteAttachment.mockResolvedValue(null);
    api.getAttachments.mockResolvedValueOnce([]).mockResolvedValueOnce([pdfAttachment]).mockResolvedValueOnce([]);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();
    await screen.findByText('1 movimenti');
    expect(document.querySelector('.attachment-indicator')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apri' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(dialog.querySelector('input[type="file"]'), { target: { files: [new File(['PDF'], 'ricevuta.pdf', { type: 'application/pdf' })] } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Carica' }));
    await waitFor(() => expect(document.querySelectorAll('.attachment-indicator')).toHaveLength(2));
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Elimina' })[0]);
    await waitFor(() => expect(api.deleteAttachment).toHaveBeenCalledWith(101));
    await waitFor(() => expect(document.querySelector('.attachment-indicator')).toBeNull());
    confirm.mockRestore();
  });

  it.each(['.movements-table', '.movement-mobile-card'])('opens the only attachment from %s without opening the movement', async selector => {
    api.getAttachments.mockResolvedValue([pdfAttachment]);
    renderPage();
    await screen.findByText('1 movimenti');
    const button = within(document.querySelector(selector)).getByRole('button', { name: /Apri allegati/ });
    button.focus();
    await userEvent.keyboard('{Enter}');
    const preview = await screen.findByRole('dialog', { name: 'Anteprima allegato' });
    expect(within(preview).getByText('ricevuta.pdf')).toBeTruthy();
    const canvas = await within(preview).findByRole('img', { name: 'Pagina 1 di 2' });
    expect(canvas.tagName).toBe('CANVAS');
    expect(canvas.width * canvas.height).toBeLessThanOrEqual(4000000);
    expect(draw).toHaveBeenCalledWith(expect.objectContaining({ canvas }));
    expect(preview.querySelector('iframe')).toBeNull();
    expect(api.getAttachments).toHaveBeenCalledWith(10);
    expect(api.downloadAttachment).toHaveBeenCalledWith(101);
    expect(screen.queryByRole('heading', { name: 'Dettaglio movimento' })).toBeNull();
    expect(document.querySelector('button button')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('keeps the same photo and list on rotation (mobile start: %s)', async mobile => {
    twoMovements();
    api.getAttachments.mockResolvedValue([pdfAttachment, { id: 102, file_name: 'foto.png', mime_type: 'image/png' }]);
    const overflow = document.body.style.overflow;
    renderPage();
    await screen.findByText('2 movimenti');
    showLayout(mobile);
    const shortcut = () => screen.getByRole('button', { name: /Apri allegati.*Secondo movimento/ });
    const opener = shortcut();
    await userEvent.click(opener);
    const list = await screen.findByRole('dialog', { name: 'Allegati' });
    const file = await within(list).findByRole('button', { name: 'foto.png' });
    showLayout(!mobile);
    expect(screen.getByRole('dialog')).toBe(list);
    showLayout(mobile);
    await userEvent.click(file);
    const preview = await screen.findByRole('dialog', { name: 'Anteprima allegato' });
    const photo = await within(preview).findByAltText('foto.png');
    showLayout(!mobile);
    expect(screen.getByRole('dialog')).toBe(preview);
    expect(within(preview).getByAltText('foto.png')).toBe(photo);
    expect(preview.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(preview.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBe(list);
    expect(document.activeElement).toBe(file);
    expect(document.body.style.overflow).toBe('hidden');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe(overflow);
    expect(shortcut()).not.toBe(opener);
    expect(document.activeElement).toBe(shortcut());
    expect(api.getAttachments).toHaveBeenCalledTimes(1);
    expect(api.getAttachments).toHaveBeenCalledWith(20);
    expect(api.downloadAttachment).toHaveBeenCalledTimes(1);
    expect(api.downloadAttachment).toHaveBeenCalledWith(102);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('keeps the single PDF accessible when the layout changes during loading', async () => {
    let finish;
    api.getAttachments.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    renderPage();
    await screen.findByText('1 movimenti');
    showLayout(false);
    const shortcut = () => screen.getByRole('button', { name: /Apri allegati/ });
    const opener = shortcut();
    await userEvent.click(opener);
    const loading = await screen.findByRole('dialog', { name: 'Allegati' });
    showLayout(true);
    expect(screen.getByRole('dialog')).toBe(loading);
    finish([pdfAttachment]);
    const preview = await screen.findByRole('dialog', { name: 'Anteprima allegato' });
    await within(preview).findByRole('img', { name: 'Pagina 1 di 2' });
    await userEvent.click(within(preview).getByRole('button', { name: 'Chiudi' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).not.toBe('hidden');
    expect(shortcut()).not.toBe(opener);
    expect(document.activeElement).toBe(shortcut());
    expect(api.downloadAttachment).toHaveBeenCalledTimes(1);
  });

  const openOnlyPdf = async () => {
    api.getAttachments.mockResolvedValue([pdfAttachment]);
    renderPage();
    await screen.findByText('1 movimenti');
    showLayout(false);
    await userEvent.click(screen.getByRole('button', { name: /Apri allegati/ }));
    return within(await screen.findByRole('dialog', { name: 'Anteprima allegato' }));
  };

  it('retains the page and zoom on rotation without fetching or rendering twice', async () => {
    const viewer = await openOnlyPdf();
    await viewer.findByRole('img', { name: 'Pagina 1 di 2' });
    await userEvent.click(viewer.getByRole('button', { name: 'Precedente' }));
    await userEvent.click(viewer.getByRole('button', { name: 'Successiva' }));
    const page = await viewer.findByRole('img', { name: 'Pagina 2 di 2' });
    await userEvent.click(viewer.getByRole('button', { name: 'Successiva' }));
    await userEvent.click(viewer.getByRole('button', { name: 'Zoom 200%' }));
    showLayout(true);
    expect(viewer.getByRole('img', { name: 'Pagina 2 di 2' })).toBe(page);
    expect(page.classList.contains('is-zoomed')).toBe(true);
    expect(getPage.mock.calls).toEqual([[1], [2]]);
    expect(api.downloadAttachment).toHaveBeenCalledTimes(1);
    expect(openPdf).toHaveBeenCalledTimes(1);
    await userEvent.click(viewer.getByRole('button', { name: 'Precedente' }));
    await viewer.findByRole('img', { name: 'Pagina 1 di 2' });
  });

  it.each([['PasswordException', 'PDF protetto'], ['InvalidPDFException', 'PDF non disponibile']])(
    'keeps download and close available on %s', async (name, message) => {
      openPdf.mockImplementationOnce(() => { throw Object.assign(new Error(), { name }); });
      const viewer = await openOnlyPdf();
      expect((await viewer.findByRole('alert')).textContent).toBe(message);
      expect(viewer.getByRole('button', { name: 'Scarica' }).disabled).toBe(false);
      await userEvent.click(viewer.getByRole('button', { name: 'Chiudi' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

  it('cancels the pending page and frees the worker when the PDF is closed', async () => {
    let finish;
    draw.mockReturnValueOnce({ cancel, promise: new Promise(resolve => { finish = resolve; }) });
    await openOnlyPdf();
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(1));
    await userEvent.keyboard('{Escape}');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
    finish();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps retry accessible in the other layout without an automatic second request', async () => {
    api.getAttachments.mockRejectedValueOnce(new Error('Network')).mockResolvedValueOnce([]);
    renderPage();
    await screen.findByText('1 movimenti');
    showLayout(true);
    await userEvent.click(screen.getByRole('button', { name: /Apri allegati/ }));
    const alert = await screen.findByRole('alert');
    showLayout(false);
    expect(screen.getByRole('alert')).toBe(alert);
    expect(api.getAttachments).toHaveBeenCalledTimes(1);
    await userEvent.click(within(alert).getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByText('Nessun allegato')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Apri allegati/ }));
    expect(api.getAttachments).toHaveBeenCalledTimes(2);
  });

  it('lets the user choose among multiple attachments and return to the list', async () => {
    api.getAttachments.mockResolvedValue([pdfAttachment, { id: 102, file_name: 'foto.png', mime_type: 'image/png' }]);
    renderPage();
    await screen.findByText('1 movimenti');
    fireEvent.click(screen.getAllByRole('button', { name: /Apri allegati/ })[0]);
    const chooser = await screen.findByRole('dialog', { name: 'Allegati' });
    await waitFor(() => expect(within(chooser).getByRole('button', { name: 'foto.png' })).toBeTruthy());
    expect(api.downloadAttachment).not.toHaveBeenCalled();
    fireEvent.click(within(chooser).getByRole('button', { name: 'foto.png' }));
    const preview = await screen.findByRole('dialog', { name: 'Anteprima allegato' });
    await waitFor(() => expect(within(preview).getByAltText('foto.png')).toBeTruthy());
    expect(api.downloadAttachment).toHaveBeenCalledWith(102);
    await userEvent.keyboard('{Escape}');
    expect(await screen.findByRole('dialog', { name: 'Allegati' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Dettaglio movimento' })).toBeNull();
  });

  it('shows a retry after a failed list request and handles an attachment removed since listing', async () => {
    api.getAttachments.mockRejectedValueOnce(new Error('Network')).mockResolvedValueOnce([]);
    renderPage();
    await screen.findByText('1 movimenti');
    fireEvent.click(screen.getAllByRole('button', { name: /Apri allegati/ })[0]);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Impossibile caricare gli allegati.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByText('Nessun allegato')).toBeTruthy();
  });

  it('ignores a late attachment response after the dialog is closed', async () => {
    let resolve;
    api.getAttachments.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    renderPage();
    await screen.findByText('1 movimenti');
    fireEvent.click(screen.getAllByRole('button', { name: /Apri allegati/ })[0]);
    await screen.findByRole('dialog', { name: 'Allegati' });
    await userEvent.keyboard('{Escape}');
    resolve([pdfAttachment]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.downloadAttachment).not.toHaveBeenCalled();
  });

  it('keeps unsupported files downloadable and reports download errors inside the preview', async () => {
    api.getAttachments.mockResolvedValue([{ id: 103, file_name: 'documento.docx', mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }]);
    api.downloadAttachment.mockRejectedValueOnce(new Error('Network'));
    renderPage();
    await screen.findByText('1 movimenti');
    fireEvent.click(screen.getAllByRole('button', { name: /Apri allegati/ })[0]);
    const preview = await screen.findByRole('dialog', { name: 'Anteprima allegato' });
    expect(within(preview).getByText('pages.movements.previewNotAvailable')).toBeTruthy();
    fireEvent.click(within(preview).getByRole('button', { name: 'Scarica' }));
    expect(await within(preview).findByRole('alert')).toHaveProperty('textContent', 'Download non riuscito');
  });
});

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{useNavigationType()} {pathname}{search}</output>;
}

const renderLink = (path) => render(
  <MemoryRouter initialEntries={[path]}><LocationProbe /><MovementsPage /></MemoryRouter>
);

it('reset replaces the linked URL and reloads the full list even after a pending search', async () => {
  const page = renderLink('/movements?contact_id=1&limit=100&offset=30&sort_by=amount&sort_dir=asc&source=register');
  const reset = await screen.findByRole('button', { name:'Reset' });
  expect(api.getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({contact_id:'1',limit:100,offset:30}));
  fireEvent.change(screen.getByRole('searchbox'), {target:{value:'pending'}});
  fireEvent.click(reset);
  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('REPLACE /movements?source=register'));
  const defaults = expect.objectContaining({contact_id:'',q:'',limit:30,offset:0,sort_by:'date',sort_dir:'desc'});
  expect(api.getTransactions).toHaveBeenLastCalledWith(defaults);
  expect(api.getTransactions).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('searchbox').value).toBe('');
  const address = screen.getByTestId('location').textContent.split(' ')[1];
  page.unmount();
  renderLink(address);
  await screen.findByText('1 movimenti');
  expect(api.getTransactions).toHaveBeenLastCalledWith(defaults);
  expect(screen.queryByRole('button',{name:'Reset'})).toBeNull();
});

it('removing a single contact chip preserves other linked filters and restarts at page one', async () => {
  renderLink('/movements?contact_id=1&property_id=1&offset=30');
  fireEvent.click(await screen.findByRole('button',{name:/Contatto: Amministratore Rossi/}));
  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('REPLACE /movements?property_id=1'));
  expect(api.getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({contact_id:'',property_id:'1',offset:0}));
});

it('exports the same filters and order from either page and both CSV buttons', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  const oldCreate=URL.createObjectURL, oldRevoke=URL.revokeObjectURL;
  URL.createObjectURL=vi.fn(()=>'blob:movements');
  URL.revokeObjectURL=vi.fn();
  try {
    api.exportTransactions.mockResolvedValue({blob:new Blob(['csv']),headers:new Headers()});
    api.getTransactions.mockResolvedValue({ data:[movement], headers:new Headers({'X-Has-More':'true','X-Total-Count':'50'}) });
    renderLink('/movements?contact_id=1&sort_by=amount&sort_dir=asc');
    await screen.findByText('50 movimenti');
    fireEvent.click(screen.getByRole('button',{name:'Esporta CSV'}));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button',{name:'Successiva'}));
    await waitFor(() => expect(api.getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({offset:30})));
    fireEvent.click(screen.getByRole('button',{name:/Filtri/}));
    const actions=screen.getAllByRole('button',{name:'Esporta CSV'});
    expect(actions).toHaveLength(2);
    fireEvent.click(actions[1]);
    await waitFor(() => expect(click).toHaveBeenCalledTimes(2));
    const [[first],[second]]=api.exportTransactions.mock.calls;
    expect(first).toEqual(expect.objectContaining({contact_id:'1',sort_by:'amount',sort_dir:'asc'}));
    expect(first).not.toHaveProperty('limit');
    expect(first).not.toHaveProperty('offset');
    expect(second).toEqual(first);
  } finally {
    URL.createObjectURL=oldCreate;
    URL.revokeObjectURL=oldRevoke;
    click.mockRestore();
  }
});

it('preserves recurring execution deep links and exposes their filter chips', async () => {
  render(<MemoryRouter initialEntries={['/movements?transaction_id=10&recurring_template_id=4']}><MovementsPage /></MemoryRouter>);
  await waitFor(() => expect(api.getTransactions).toHaveBeenCalledWith(expect.objectContaining({ transaction_id: '10', recurring_template_id: '4' })));
  expect(screen.getByText(/Dettaglio movimento #10/)).toBeTruthy();
});

it('opens creation from a job with that job already selected', async () => {
  api.getJobs.mockResolvedValue([{ id: 7, title: 'Infissi', code: 'C7' }]);
  render(<MemoryRouter initialEntries={['/movements?job_id=7&new=1']}><MovementsPage /></MemoryRouter>);
  const dialog = await screen.findByRole('dialog');
  await waitFor(() => expect(within(dialog).getByLabelText('Commessa').value).toBe('7'));
  expect(api.getTransactions).toHaveBeenCalledWith(expect.objectContaining({ job_id: '7' }));
});

it('preserves report filters and lets users remove a single detail constraint', async () => {
  render(<MemoryRouter initialEntries={['/movements?cashflow_only=1&description_q=rent&missing_contact=1&category_id=1&include_category_children=1']}><MovementsPage /></MemoryRouter>);
  await waitFor(() => expect(api.getTransactions).toHaveBeenCalledWith(expect.objectContaining({ cashflow_only: '1', description_q: 'rent', missing_contact: '1', category_id: '1', include_category_children: '1' })));
  fireEvent.click(screen.getByRole('button', { name: /reportDetail.missing_contact/ }));
  await waitFor(() => expect(api.getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({ missing_contact: '', cashflow_only: '1', description_q: 'rent', category_id: '1', include_category_children: '1' })));
});

it('opens creation from a property with that property already selected', async () => {
  render(<MemoryRouter initialEntries={['/movements?property_id=1&new=1']}><MovementsPage /></MemoryRouter>);
  const dialog = await screen.findByRole('dialog');
  await waitFor(() => expect(within(dialog).getByLabelText('Immobile').value).toBe('1'));
  expect(api.getTransactions).toHaveBeenCalledWith(expect.objectContaining({ property_id: '1' }));
});

it('blocks revoked module deep links without silently querying unfiltered Base movements', async () => {
  render(<MemoryRouter initialEntries={['/movements?job_id=7&new=1']}><MovementsPage /></MemoryRouter>, {modules:{jobs:'disabled',real_estate:'disabled'}});
  await screen.findByText('errors.MODULE_DISABLED');
  expect(api.getTransactions).not.toHaveBeenCalled(); expect(api.getJobs).not.toHaveBeenCalled(); expect(api.getProperties).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull(); expect(screen.queryByText('Spese condominiali')).toBeNull();
});
it('edits Base fields without sending or deleting a historic read-only property link', async () => {
  api.updateTransaction=vi.fn().mockResolvedValue({id:10});
  render(<MemoryRouter><MovementsPage /></MemoryRouter>, {modules:{jobs:'disabled',real_estate:'read_only'}});
  await screen.findByText('1 movimenti'); fireEvent.click(document.querySelector('.movement-mobile-open'));
  const detail=await screen.findByRole('dialog'); expect(within(detail).queryByRole('button',{name:'Elimina'})).toBeNull();
  fireEvent.click(within(detail).getByRole('button',{name:'Modifica'}));
  const edit=await screen.findByRole('dialog'); expect(within(edit).getByLabelText('Immobile').disabled).toBe(true);
  expect(within(edit).getByLabelText('Immobile').value).toBe('1');
  fireEvent.change(within(edit).getByLabelText('Descrizione'),{target:{value:'Updated Base description'}});
  fireEvent.submit(edit.querySelector('form'));
  await waitFor(()=>expect(api.updateTransaction).toHaveBeenCalledTimes(1));
  const [id,payload]=api.updateTransaction.mock.calls[0]; expect(id).toBe(10); expect(payload.description).toBe('Updated Base description');
  expect(payload).not.toHaveProperty('property_id'); expect(payload).not.toHaveProperty('job_id'); expect(api.getJobs).not.toHaveBeenCalled();
});


it('editing split movements preserves every allocation and prevents silently replacing them with one account', async () => {
  const allocations = [
    { account_id: 1, account_name: 'Banca', direction: 'out', amount: 150 },
    { account_id: 2, account_name: 'Cassa', direction: 'out', amount: 300 },
  ];
  api.getTransactions.mockResolvedValue({ data: [{ ...movement, accounts: allocations }], headers: new Headers({ 'X-Has-More': 'false', 'X-Total-Count': '1' }) });
  api.getAccounts.mockResolvedValue([{ id: 1, name: 'Banca' }, { id: 2, name: 'Cassa' }]);
  api.updateTransaction.mockResolvedValue({ id: movement.id });
  renderPage();
  await screen.findByText('1 movimenti');
  fireEvent.click(screen.getAllByRole('button', { name: 'Apri' })[0]);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Modifica' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByLabelText('Importo').disabled).toBe(true);
  expect(within(dialog).getByLabelText('Tipo').disabled).toBe(true);
  expect(within(dialog).getByLabelText('Conto').disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('Descrizione'), { target: { value: 'Updated note' } });
  fireEvent.submit(dialog.querySelector('form'));
  await waitFor(() => expect(api.updateTransaction).toHaveBeenCalledWith(10, expect.objectContaining({ description: 'Updated note', accounts: allocations.map(({ account_id, direction, amount }) => ({ account_id, direction, amount })) })));
});

it('keeps company balances and monthly flow distinct from the filtered list and applies pending search', async () => {
  api.getAccounts.mockResolvedValue([{ id: 1, name: 'Banca', balance: '125.51' }, { id: 2, name: 'Cassa', balance: -15.11 }]);
  api.getDashboardSummary.mockResolvedValueOnce({ income_sum_cents: 9523, expense_sum_cents: 3001, net_sum_cents: 6522 });
  renderPage();
  const metrics = await screen.findByRole('region', { name: 'pages.movements.overview' });
  await waitFor(() => expect(metrics.textContent).toContain('110,40'));
  expect(metrics.textContent).toContain('65,22');
  expect(api.getDashboardSummary).toHaveBeenCalledWith(expect.objectContaining({ period: 'currentmonth' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'condominio' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Tipo' }), { target: { value: 'expense' } });
  await waitFor(() => expect(api.getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({
    type: 'expense', offset: 0, q: 'condominio',
  })));
  expect(api.getDashboardSummary).toHaveBeenCalledTimes(1);
  expect(metrics.textContent).toContain('110,40');
  expect(metrics.textContent).toContain('65,22');
});

it('keeps advanced fields as drafts and queries them together only when applied', async () => {
  renderPage();
  await screen.findByText('1 movimenti');
  fireEvent.click(screen.getByRole('button', { name: 'Filtri' }));
  fireEvent.change(screen.getByLabelText('Allegati'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('pages.movements.searchText'), { target: { value: 'spese' } });
  fireEvent.change(screen.getByLabelText('Conto'), { target: { value: '1' } });
  expect(api.getTransactions).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'buttons.apply' }));
  await waitFor(() => expect(api.getTransactions).toHaveBeenLastCalledWith(expect.objectContaining({
    has_attachments: '1', account_id: '1', q: 'spese', offset: 0,
  })));
  expect(screen.queryByLabelText('Allegati')).toBeNull();
});

it('keeps the movement visible on a failed attachment request and lets the user retry in the drawer', async () => {
  api.getAttachments.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([
    { id: 7, original_name: 'Conferma.png', mime_type: 'image/png' },
  ]);
  renderPage();
  await screen.findByText('1 movimenti');
  fireEvent.click(screen.getByRole('button', { name: 'Apri' }));
  const detail = within(screen.getByRole('dialog'));
  expect(await detail.findByText('Impossibile caricare gli allegati.')).toBeTruthy();
  fireEvent.click(detail.getByRole('button', { name: 'Riprova' }));
  const open = await detail.findByRole('button', { name: 'Conferma.png' });
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => 'blob:demo-preview');
  URL.revokeObjectURL = vi.fn();
  try {
    api.downloadAttachment.mockResolvedValueOnce(new Blob(['demo'], { type: 'image/png' }));
    fireEvent.click(open);
    const preview = await screen.findByRole('dialog', { name: 'Anteprima allegato' });
    expect((await within(preview).findByAltText('Conferma.png')).getAttribute('src')).toBe('blob:demo-preview');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:demo-preview'));
    expect(detail.getByText('Movimento #10')).toBeTruthy();
  } finally {
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
  }
  expect(api.getAttachments).toHaveBeenCalledTimes(2);
  expect(api.getTransactions).toHaveBeenCalledTimes(1);
});

it('ignores late attachments after opening another movement and preserves the rental lock', async () => {
  let finish;
  api.getAttachments.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce([]);
  api.getTransactions.mockResolvedValue([movement, { ...movement, id: 11, rental_code: 'R-11', description: 'Canone' }]);
  renderPage();
  await screen.findByText('2 movimenti');
  fireEvent.click(screen.getAllByRole('button', { name: 'Apri' })[0]);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Chiudi' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Apri' })[1]);
  const detail = within(screen.getByRole('dialog'));
  await detail.findByText('Nessun allegato');
  finish([{ id: 61, original_name: 'Other.pdf' }]);
  await waitFor(() => expect(detail.getByText('Movimento #11')).toBeTruthy());
  expect(detail.queryByText('Other.pdf')).toBeNull();
  expect(detail.queryByRole('button', { name: 'Modifica' })).toBeNull();
  expect(detail.queryByRole('button', { name: 'Elimina' })).toBeNull();
});

it('keeps read-only users out of write and CSV actions while allowing detail and preview', async () => {
  rights.writable = false;
  renderPage();
  await screen.findByText('1 movimenti');
  expect(screen.queryByRole('button', { name: 'Nuovo movimento' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Esporta CSV' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'pages.movements.importCsv' })).toBeNull();
  expect(screen.getAllByRole('button', { name: /Apri allegati/ })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Apri' }));
  const detail = within(screen.getByRole('dialog'));
  await detail.findByText('Nessun allegato');
  for (const name of ['Modifica', 'Elimina', 'Carica']) expect(detail.queryByRole('button', { name })).toBeNull();
});

it('requires a file to import, exposes partial CSV errors and refreshes the list and dashboard', async () => {
  api.importMovementsCsv.mockResolvedValue({ imported: 1, skipped: 2, errors: [{ line: 3, message: 'Data' }] });
  renderPage();
  await screen.findByText('1 movimenti');
  fireEvent.click(screen.getByRole('button', { name: 'pages.movements.importCsv' }));
  const confirm = screen.getByRole('button', { name: 'pages.movements.import' });
  expect(confirm.disabled).toBe(true);
  const csv = new File(['header'], 'esempio.csv', { type: 'text/csv' });
  fireEvent.change(screen.getByLabelText('pages.movements.selectCsv'), { target: { files: [csv] } });
  fireEvent.click(confirm);
  expect(await screen.findByText('pages.movements.importDone')).toBeTruthy();
  expect(await screen.findByText('pages.movements.importLine')).toBeTruthy();
  expect(api.importMovementsCsv).toHaveBeenCalledWith(csv);
  expect(api.getTransactions).toHaveBeenCalledTimes(2);
  expect(api.getDashboardSummary).toHaveBeenCalledTimes(2);
});

it('never silently detaches an existing contact while a replacement name is still being typed', async () => {
  api.getTransactions.mockResolvedValue([{ ...movement, contact_id: 1 }]);
  api.updateTransaction.mockResolvedValue({ id: 10 });
  renderPage();
  await screen.findByText('1 movimenti');
  fireEvent.click(screen.getByRole('button', { name: 'Apri' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Modifica' }));
  const editor = screen.getByRole('dialog');
  const contact = within(editor).getByRole('combobox', { name: 'Contatto' });
  expect(contact.value).toBe('Amministratore Rossi');
  fireEvent.change(contact, { target: { value: 'Rossi' } });
  fireEvent.submit(editor.querySelector('form'));
  expect(await within(editor).findByText('pages.movements.chooseContact')).toBeTruthy();
  expect(api.updateTransaction).not.toHaveBeenCalled();
  fireEvent.change(contact, { target: { value: '' } });
  fireEvent.submit(editor.querySelector('form'));
  await waitFor(() => expect(api.updateTransaction).toHaveBeenCalledWith(10, expect.objectContaining({ contact_id: null })));
});
