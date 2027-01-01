import React from 'react';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render } from './helpers/moduleRender.jsx';
import { api } from '../src/services/api.js';
import RentalsPage from '../src/pages/RentalsPage.jsx';
import { rentalPaths } from '../src/utils/rentalPaths.js';
import itLabels from '../src/i18n/it.json';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => itLabels[key] || key }) }));
vi.mock('../src/services/api.js', () => ({ api: {
  getRentals: vi.fn(), rentalPermissions: vi.fn(), saveHandover: vi.fn(),
} }));

function registry(manager, status) {
  const receipt = { id: 9, code: '2027-ABCD-EFGH', operator_id: 6, operator_name: 'Leo Test',
    method: 'cash', cents: 12000, issued_on: '2027-01-01', movement_id: 241,
    snapshot: { tenant: 'Demo', unit: 'Box 12', lines: [{ month: '2026-12', cents: 12000 }] },
    pending: status === 'pending', handover_id: status ? 3 : null, holder_id: status === 'received' ? 5 : 6 };
  return {
    company_id: 7, operator_id: manager ? 5 : 6, today: '2027-01-01', manage_cash: manager,
    can_collect: true, can_adjust_month: manager, units: [], parties: [], contracts: [], owner_due: [],
    operators: [{ id: 5, name: 'Ada Leone', enabled: true, manager: true }, { id: 6, name: 'Leo Test', enabled: true }],
    receipts: [receipt], handovers: status ? [{ id: 3, status, sender_id: 6, receipt_ids: [9],
      prepared_at: '2027-01-01T10:00:00Z', cents: 12000, resolved_by: status === 'received' ? 5 : null }] : [],
  };
}

const button = name => screen.getByRole('button', { name });
const focus = () => act(async () => { fireEvent.focus(window); });
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(15000); });
const visibility = () => act(async () => { fireEvent(document, new Event('visibilitychange')); });

async function open(data, tab = 'cash') {
  api.getRentals.mockResolvedValue(data);
  api.rentalPermissions.mockResolvedValue(data);
  await act(async () => {
    render(<MemoryRouter initialEntries={[rentalPaths[tab]]}><RentalsPage /></MemoryRouter>,
      { modules: { company: 7, role: data.manage_cash ? 'admin' : 'operatore' } });
  });
  expect(api.getRentals).toHaveBeenCalledTimes(1);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('shows a newly prepared handover to the manager on focus without losing the cash search', async () => {
  await open(registry(true));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Box 12' } });
  api.getRentals.mockResolvedValue(registry(true, 'pending'));
  await focus();
  expect(button(/Da confermare.*Consegna #3/)).toBeTruthy();
  expect(button(/Riservato per consegne 120,00/)).toBeTruthy();
  expect(screen.getByRole('searchbox').value).toBe('Box 12');
});

it('removes delivered cash from the sender on focus', async () => {
  await open(registry(false, 'pending'));
  expect(button(/Contanti in custodia 120,00/)).toBeTruthy();
  api.getRentals.mockResolvedValue(registry(false, 'received'));
  await focus();
  expect(button(/Contanti in custodia 0,00/)).toBeTruthy();
  expect(screen.queryByText(/Da confermare/)).toBeNull();
  expect(api.saveHandover).not.toHaveBeenCalled();
});

it('checks on entry and every 15 seconds only while cash is visible, and stops on exit', async () => {
  await open(registry(true), 'register');
  await tick();
  expect(api.getRentals).toHaveBeenCalledTimes(1);
  await act(async () => { fireEvent.click(button('Cassa')); });
  expect(api.getRentals).toHaveBeenCalledTimes(2);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  await visibility();
  await focus();
  await tick();
  expect(api.getRentals).toHaveBeenCalledTimes(2);
  hidden.mockReturnValue(false);
  await visibility();
  expect(api.getRentals).toHaveBeenCalledTimes(3);
  await tick();
  expect(api.getRentals).toHaveBeenCalledTimes(4);
  fireEvent.click(button('Registro'));
  await tick();
  await focus();
  expect(api.getRentals).toHaveBeenCalledTimes(4);
});

it('keeps the previous balance on a read failure and recovers on the next tick', async () => {
  await open(registry(true, 'pending'));
  api.getRentals.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(registry(true, 'received'));
  await focus();
  expect(button(/Riservato per consegne 120,00/)).toBeTruthy();
  expect(screen.getByText(itLabels['rentals.cashRefreshFailed'])).toBeTruthy();
  await tick();
  expect(screen.queryByText(itLabels['rentals.cashRefreshFailed'])).toBeNull();
  expect(button(/Riservato per consegne 0,00/)).toBeTruthy();
  expect(button(/La mia cassa.*120,00/)).toBeTruthy();
});

it.each(['company_id', 'operator_id'])('rejects a cash response for a different %s', async field => {
  await open(registry(true));
  api.getRentals.mockResolvedValueOnce({ ...registry(true, 'pending'), [field]: 99 });
  await focus();
  expect(api.getRentals).toHaveBeenCalledTimes(2);
  expect(button(/Riservato per consegne 0,00/)).toBeTruthy();
  expect(screen.queryByText(/Da confermare/)).toBeNull();
});

it('coalesces overlapping reads and ignores a late pending state after a local confirmation', async () => {
  const pending = registry(true, 'pending');
  const received = registry(true, 'received');
  await open(pending);
  let resolve;
  api.getRentals.mockReturnValueOnce(new Promise(done => { resolve = done; })).mockResolvedValue(received);
  await focus();
  await visibility();
  expect(api.getRentals).toHaveBeenCalledTimes(2);
  api.saveHandover.mockResolvedValueOnce(received);
  fireEvent.click(button(/Da confermare.*Consegna #3/));
  fireEvent.change(screen.getByLabelText(/Contanti effettivamente ricevuti/), { target: { value: '120' } });
  await act(async () => { fireEvent.click(button(/Confermo di aver/)); });
  expect(button(/La mia cassa.*120,00/)).toBeTruthy();
  await act(async () => { resolve(pending); });
  expect(button(/La mia cassa.*120,00/)).toBeTruthy();
  expect(screen.queryByText(/Da confermare/)).toBeNull();
  expect(api.saveHandover).toHaveBeenCalledTimes(1);
});

it('keeps the physical count through a reservation and requires a recount only when the money moves', async () => {
  await open(registry(false));
  fireEvent.click(screen.getByText('Conta per taglio'));
  const pieces = () => screen.getByLabelText(/^Pezzi .*20,00/);
  fireEvent.change(pieces(), { target: { value: '6' } });
  api.getRentals.mockResolvedValue(registry(false, 'pending'));
  await act(async () => { fireEvent.click(button('Aggiorna')); });
  expect(button(/Riservato per consegne 120,00/)).toBeTruthy();
  expect(pieces().value).toBe('6');
  expect(screen.getByText(/Cassa in pari/)).toBeTruthy();
  api.getRentals.mockResolvedValue(registry(false, 'received'));
  await tick();
  expect(pieces().value).toBe('6');
  expect(screen.getByText(itLabels['rentals.cashCountChanged'])).toBeTruthy();
  expect(screen.queryByText(/Cassa in pari|Eccedenza/)).toBeNull();
  fireEvent.click(button('Azzera conteggio'));
  expect(pieces().value).toBe('');
  expect(screen.queryByText(itLabels['rentals.cashCountChanged'])).toBeNull();
});

it('preserves an independent count and blocks the open handover after cancellation elsewhere', async () => {
  await open(registry(true, 'pending'));
  fireEvent.click(button(/Da confermare.*Consegna #3/));
  const field = () => screen.getByLabelText(/Contanti effettivamente ricevuti/);
  const confirm = () => button(/Confermo di aver/);
  fireEvent.change(field(), { target: { value: '120' } });
  await focus();
  expect(field().value).toBe('120');
  expect(confirm().disabled).toBe(false);
  api.getRentals.mockResolvedValue(registry(true, 'cancelled'));
  await tick();
  expect(field().value).toBe('120');
  expect(field().disabled).toBe(true);
  expect(confirm().disabled).toBe(true);
  expect(button('Annulla consegna').disabled).toBe(true);
  expect(screen.getByText(itLabels['rentals.cashHandoverChanged'])).toBeTruthy();
  expect(api.saveHandover).not.toHaveBeenCalled();
});

it('does not silently submit a receipt already reserved in another session', async () => {
  await open(registry(false));
  fireEvent.click(button('Prepara consegna'));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('checkbox'));
  const prepare = dialog.getByRole('button', { name: 'Prepara consegna' });
  expect(prepare.disabled).toBe(false);
  api.getRentals.mockResolvedValue(registry(false, 'pending'));
  await focus();
  expect(dialog.getByRole('checkbox').checked).toBe(true);
  expect(dialog.getByRole('checkbox').disabled).toBe(true);
  expect(dialog.getByRole('button', { name: /Box 12/ }).disabled).toBe(true);
  expect(prepare.disabled).toBe(true);
  expect(api.saveHandover).not.toHaveBeenCalled();
});

it('retains a draft operator name and adopts a change to an untouched delegation', async () => {
  const data = registry(true);
  await open(data);
  fireEvent.click(screen.getByText('Operatori e abilitazioni'));
  const name = screen.getByLabelText('Nome operatore #6');
  fireEvent.change(name, { target: { value: 'Prova' } });
  const next = registry(true);
  next.operators[1].edit_contacts = true;
  api.getRentals.mockResolvedValue(next);
  await focus();
  expect(name.value).toBe('Prova');
  expect(within(name.form).getByLabelText('Modifica recapiti').checked).toBe(true);
});

it('does not silently change a select-all handover when another receipt arrives', async () => {
  await open(registry(false));
  fireEvent.click(button('Prepara consegna'));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Seleziona tutte' }));
  const next = registry(false);
  next.receipts.push({ ...next.receipts[0], id: 10, code: '2027-OTHER' });
  api.getRentals.mockResolvedValue(next);
  await tick();
  expect(dialog.getByRole('button', { name: 'Prepara consegna' }).disabled).toBe(true);
  fireEvent.click(dialog.getByRole('button', { name: 'Chiudi' }));
  fireEvent.click(button('Prepara consegna'));
  expect(within(screen.getByRole('dialog')).getAllByRole('checkbox')).toHaveLength(2);
  expect(api.saveHandover).not.toHaveBeenCalled();
});

it('refreshes after a conflict on confirmation without sending a second write', async () => {
  await open(registry(true, 'pending'));
  fireEvent.click(button(/Da confermare.*Consegna #3/));
  fireEvent.change(screen.getByLabelText(/Contanti effettivamente ricevuti/), { target: { value: '120' } });
  api.saveHandover.mockRejectedValueOnce({ code: 'RENTAL_STALE' });
  api.getRentals.mockResolvedValue(registry(true, 'cancelled'));
  await act(async () => { fireEvent.click(button(/Confermo di aver/)); });
  expect(api.getRentals).toHaveBeenCalledTimes(2);
  expect(button(/Confermo di aver/).disabled).toBe(true);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Chiudi' }));
  expect(button(/Riservato per consegne 0,00/)).toBeTruthy();
  await tick();
  expect(api.saveHandover).toHaveBeenCalledTimes(1);
});
