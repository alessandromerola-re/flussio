import { fireEvent, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { ReceiptDialog } from '../src/pages/RentalReceipts.jsx';
import { ReceiptMark } from '../src/pages/ReceiptCode.jsx';
import { api } from '../src/services/api.js';
import itLabels from '../src/i18n/it.json';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => itLabels[key] || key }) }));
vi.mock('../src/services/api.js', () => ({ api: { collectRent: vi.fn(), rentalOutflow: vi.fn() } }));

const label = key => itLabels['rentals.' + key];
const receipt = {
  id: 21, kind: 'rent', code: '2027-WPTC-EGE4', issued_on: '2027-01-02', cents: 14000, method: 'cash',
  operator_id: 7, operator_name: 'Operatore interno', internal_number: 54321, movement_id: 98765,
  snapshot: {
    company: 'TEST COLLAUDO', tenant: 'Doe John', property_id: 5, unit: 'Box TEST n. 021',
    unit_kind: 'garage', location: 'Demo Locazioni 021 · TEST · 021 · Via di prova 021',
    owners: 'Alfa Riservato, Beta Riservato', account: 'Cassa interna',
    lines: [{ month: '2026-04', cents: 7000 }, { month: '2026-05', cents: 7000 }],
  },
};

function openReceipt(data = receipt, overrides = {}) {
  const props = {
    receipt: structuredClone(data), label, close: vi.fn(), inspect: vi.fn(), choose: vi.fn(), writable: true,
    registry: { operator_id: 7, can_collect: true, can_adjust_month: true, units: [{ property_id: 5, kind: 'villa' }] },
    ...overrides,
  };
  render(<ReceiptDialog {...props} />);
  return props;
}

afterEach(() => vi.restoreAllMocks());

const click = name => fireEvent.click(screen.getByRole('button', { name }));
const printSheet = () => document.querySelector('.rent-print-sheet');
const preview = () => screen.getByRole('dialog', { name: 'Anteprima ricevuta' }).querySelector('.receipt-preview');

function qrPath(code) {
  const holder = document.createElement('div');
  holder.innerHTML = renderToStaticMarkup(<ReceiptMark code={code} />);
  return holder.querySelector('svg path:last-child').getAttribute('d');
}

function checkCopies(sheet, tone, both, data = receipt) {
  const copies = [...sheet.querySelectorAll('.rent-copy')];
  expect(copies.map(c => c.dataset.copy)).toEqual(both ? ['client', 'archive'] : ['client']);
  const qr = qrPath(data.code);
  for (const copy of copies) {
    expect(copy.dataset.tone).toBe(tone);
    const icon = copy.querySelector('[data-unit-kind]');
    expect(icon.dataset.unitKind).toBe(data.snapshot.unit_kind || 'other');
    expect(icon.dataset.monochrome).toBe(tone === 'mono' ? 'true' : undefined);
    expect(copy.querySelector('[aria-label="Flussio"]')).toBeTruthy();
    expect(copy.querySelector('.receipt-mark svg path:last-child').getAttribute('d')).toBe(qr);
    for (const text of [data.code, data.snapshot.company, data.snapshot.tenant, data.snapshot.unit,
      data.snapshot.location, data.issued_on.split('-').reverse().join('/'), 'Ricevuta di pagamento',
      'centoquaranta/00', label('method_' + data.method), label('receiptSignature')]) {
      expect(copy.textContent).toContain(text);
    }
    expect(copy.textContent).toMatch(/140,00\s*€/);
    expect(copy.outerHTML).not.toMatch(/Proprietari|Alfa Riservato|Beta Riservato|Cassa interna|Movimento #98765/);
  }
  expect(copies[0].textContent).toContain('Copia cliente');
  expect(copies[0].outerHTML).not.toMatch(/Copia archivio|Operatore interno|Progressivo interno|54321/);
  if (both) {
    expect(copies[1].textContent).toContain('Copia archivio');
    expect(copies[1].textContent).toContain(data.operator_name);
    expect(copies[1].textContent).toMatch(/Progressivo interno\s*54321/);
  }
}

it('defaults to two colour copies and limits output to the client on request', () => {
  const { receipt: opened, choose, inspect } = openReceipt();
  const printed = [];
  vi.spyOn(window, 'print').mockImplementation(() => printed.push(printSheet().cloneNode(true)));
  checkCopies(printSheet(), 'color', true);
  click('Anteprima e PDF');
  const checkAndPrint = (tone, both) => {
    const dialog = within(screen.getByRole('dialog', { name: 'Anteprima ricevuta' }));
    for (const [name, pressed] of [['Solo cliente', !both], ['Cliente + archivio', both],
      ['Colori', tone === 'color'], ['Bianco e nero', tone === 'mono']]) {
      expect(dialog.getByRole('button', { name, pressed })).toBeTruthy();
    }
    checkCopies(preview(), tone, both);
    click('Stampa / Salva PDF');
    checkCopies(printed.at(-1), tone, both);
  };
  checkAndPrint('color', true);
  expect(screen.getByText(label('receiptArchiveHint'))).toBeTruthy();
  click('Solo cliente');
  checkAndPrint('color', false);
  expect(screen.queryByText(label('receiptArchiveHint'))).toBeNull();
  click('Bianco e nero');
  checkAndPrint('mono', false);
  click('Cliente + archivio');
  checkAndPrint('mono', true);
  expect(printed).toHaveLength(4);
  expect(opened).toEqual(receipt);
  expect(api.collectRent).not.toHaveBeenCalled();
  expect(api.rentalOutflow).not.toHaveBeenCalled();
  expect(choose).not.toHaveBeenCalled();
  expect(inspect).not.toHaveBeenCalled();
});

it('starts A4, direct browser print and each fresh preview with both copies in colour', () => {
  const { choose, close } = openReceipt();
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  click('Stampa A4');
  checkCopies(preview(), 'color', true);
  checkCopies(printSheet(), 'color', true);
  expect(preview().textContent).toContain('Aprile – Maggio 2026');
  click('Solo cliente');
  click('Bianco e nero');
  checkCopies(printSheet(), 'mono', false);
  fireEvent.keyDown(document, { key: 'Escape' });
  checkCopies(printSheet(), 'color', true);
  click('Anteprima e PDF');
  checkCopies(preview(), 'color', true);
  click('Indietro');
  expect(print).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  click('Registra spesa');
  expect(choose).toHaveBeenCalledWith('expense');
});

it('retains the original code and unit name but uses a neutral icon for a historical receipt without a type', () => {
  const legacy = structuredClone(receipt);
  legacy.code = '2026-CAEMCHE7L7';
  legacy.issued_on = '2026-12-31';
  delete legacy.snapshot.unit_kind;
  openReceipt(legacy, { writable: false });
  expect(screen.queryByRole('button', { name: 'Storna ricevuta' })).toBeNull();
  click('Anteprima e PDF');
  click('Solo cliente');
  checkCopies(preview(), 'color', false, legacy);
  checkCopies(printSheet(), 'color', false, legacy);
});

it('prints bank deposits without a rental period or rent heading', () => {
  const deposit = { ...receipt, kind: 'deposit', method: 'bank', snapshot: { ...receipt.snapshot, lines: [] } };
  openReceipt(deposit);
  click('Stampa A4');
  for (const sheet of [preview(), printSheet()]) {
    checkCopies(sheet, 'color', true, deposit);
    for (const copy of sheet.querySelectorAll('.rent-copy')) {
      expect(copy.textContent).toContain('Deposito cauzionale');
      expect(copy.textContent).not.toMatch(/Mensilità|Canone di locazione/);
    }
  }
});

it('allows zooming a narrow preview without scaling or changing the print portal', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () {
    return this.matches('.receipt-preview') ? 760 : 0;
  });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function () {
    return this.matches('.receipt-viewport') ? 380 : 0;
  });
  openReceipt();
  click('Anteprima e PDF');
  const region = screen.getByRole('region', { name: 'Anteprima ricevuta' });
  const original = printSheet().outerHTML;
  click('Ingrandisci');
  expect(region.tabIndex).toBe(0);
  expect(printSheet().outerHTML).toBe(original);
  click('Adatta');
  expect(region.hasAttribute('tabindex')).toBe(false);
  expect(printSheet().outerHTML).toBe(original);
});

it('warns before printing overlong copies and keeps all 120 discontinuous months on each document', async () => {
  // jsdom has no layout. Only the physical print copy overflows its half of an A4.
  const measure = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.matches('.rent-print-sheet .rent-copy')) return new DOMRect(0, 0, 760, 600);
    return measure.call(this);
  });
  const lines = Array.from({ length: 120 }, (_, i) => ({
    month: new Date(Date.UTC(2006, i * 2, 1)).toISOString().slice(0, 7), cents: 7000,
  }));
  openReceipt({ ...receipt, cents: 840000, snapshot: { ...receipt.snapshot, lines } });
  click('Stampa A4');
  const dialog = within(screen.getByRole('dialog', { name: 'Anteprima ricevuta' }));
  expect((await dialog.findByRole('status')).textContent).toContain(label('receiptExtended'));
  for (const sheet of [preview(), printSheet()]) {
    expect(sheet.dataset.extended).toBe('true');
    const copies = sheet.querySelectorAll('.rent-copy');
    expect(copies).toHaveLength(2);
    for (const copy of copies) {
      expect(copy.textContent).toContain('Gennaio 2006');
      expect(copy.textContent).toContain('Novembre 2025');
      expect(copy.textContent.match(/(?:Gennaio|Marzo|Maggio|Luglio|Settembre|Novembre) 20\d\d/g)).toHaveLength(120);
    }
  }
});
