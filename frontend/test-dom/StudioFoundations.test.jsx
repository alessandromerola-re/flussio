import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import enLabels from '../src/i18n/en.json';
import AppIcon, { appIconAliases } from '../src/components/AppIcon.jsx';
import {
  StudioButton, StudioField, StudioBadge, StudioCard, StudioModal,
  StudioAttachmentList, StudioMovementAttachments,
} from '../src/components/studio/index.js';
import { attachmentIconName } from '../src/components/studio/StudioAttachments.jsx';

describe('Studio foundations preserve native controls and meaning', () => {
  it('keeps legacy icon aliases, classes and dimensions with decorative duotone geometry', () => {
    const { container, rerender } = render(<AppIcon name="attachment" size={18} className="existing-class" />);
    const svg = container.querySelector('svg');
    expect(svg.getAttribute('data-icon')).toBe('paperclip');
    expect(svg.getAttribute('viewBox')).toBe('0 0 256 256');
    expect(svg.getAttribute('width')).toBe('18');
    expect(svg.getAttribute('class')).toContain('existing-class');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('fill')).toBe('currentColor');
    expect(svg.querySelector('[opacity="0.2"]')).not.toBeNull();
    for (const name of Object.keys(appIconAliases)) {
      rerender(<AppIcon name={name} />);
      expect(container.querySelector('svg path')).not.toBeNull();
    }
    rerender(<AppIcon name="not-a-known-icon" />);
    expect(container.querySelector('svg').getAttribute('data-icon')).toBe('list');
    rerender(<AppIcon name="__proto__" />);
    expect(container.querySelector('svg').getAttribute('data-icon')).toBe('list');
  });

  it('does not accidentally submit forms and blocks repeated actions while loading', () => {
    const submit = vi.fn(event => event.preventDefault());
    const click = vi.fn();
    const { rerender } = render(<form onSubmit={submit}><StudioButton onClick={click}>Salva</StudioButton></form>);
    fireEvent.click(screen.getByRole('button', { name: 'Salva' }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
    rerender(<form onSubmit={submit}><StudioButton type="submit" loading onClick={click}>Salva</StudioButton></form>);
    const button = screen.getByRole('button', { name: 'Salva' });
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('associates labels, caller descriptions, hint and error without losing native field props', () => {
    render(<><p id="external-hint">Messaggio comune</p><StudioField label="Importo" required inputMode="decimal" aria-describedby="external-hint" hint="In euro" error="Importo non valido" /></>);
    const input = screen.getByLabelText('Importo');
    expect(input.required).toBe(true);
    expect(input.getAttribute('inputmode')).toBe('decimal');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const texts = input.getAttribute('aria-describedby').split(' ').map(id => document.getElementById(id)?.textContent);
    expect(texts).toEqual(['Messaggio comune', 'In euro', 'Importo non valido']);
  });

  it('renders select and textarea natively and labels status/card without relying on colour', () => {
    render(<StudioCard title="Situazione"><StudioBadge tone="warning" icon="warning">Scaduto</StudioBadge><StudioField as="select" label="Conto" defaultValue="cash"><option value="cash">Cassa</option></StudioField><StudioField as="textarea" label="Note" defaultValue="Bozza" /></StudioCard>);
    expect(screen.getByRole('region', { name: 'Situazione' })).not.toBeNull();
    expect(screen.getByText('Scaduto')).not.toBeNull();
    expect(screen.getByRole('combobox', { name: 'Conto' }).value).toBe('cash');
    expect(screen.getByRole('textbox', { name: 'Note' }).value).toBe('Bozza');
  });

  it('theme changes do not remount fields or discard the current draft', () => {
    function Draft() {
      const [theme, setTheme] = useState('light');
      return <div className="studio-surface" data-studio-theme={theme}>
        <StudioButton onClick={() => setTheme('dark')}>Scuro</StudioButton>
        <StudioField label="Descrizione" defaultValue="" />
      </div>;
    }
    render(<Draft />);
    fireEvent.change(screen.getByLabelText('Descrizione'), { target: { value: 'Bozza da conservare' } });
    fireEvent.click(screen.getByRole('button', { name: 'Scuro' }));
    expect(screen.getByLabelText('Descrizione').value).toBe('Bozza da conservare');
  });
});

describe('Studio wrappers reuse modal and attachment behaviour', () => {
  it('honours dismissal lock, nested Escape and focus restoration of the shared Modal', async () => {
    function Dialogs() {
      const [parent, setParent] = useState(false);
      const [child, setChild] = useState(false);
      return <div className="studio-surface"><StudioButton onClick={() => setParent(true)}>Apri</StudioButton>
        <StudioModal isOpen={parent} onClose={() => setParent(false)} title="Genitore" dismissible={!child}>
          <StudioButton onClick={() => setChild(true)}>Secondo dialogo</StudioButton>
        </StudioModal>
        <StudioModal isOpen={child} onClose={() => setChild(false)} title="Figlio"><StudioField label="Dato" /></StudioModal>
      </div>;
    }
    render(<Dialogs />);
    const trigger = screen.getByRole('button', { name: 'Apri' });
    trigger.focus();
    fireEvent.click(trigger);
    const second = screen.getByRole('button', { name: 'Secondo dialogo' });
    second.focus();
    fireEvent.click(second);
    expect(screen.getByRole('dialog', { name: 'Figlio' })).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Figlio' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Genitore' })).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(second));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('localises the icon button and skips hidden, disabled and untabbable controls in both directions', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'en', resources: { en: { translation: enLabels } }, keySeparator: false });
    render(<I18nextProvider i18n={i18n}><StudioModal isOpen title="Details" onClose={vi.fn()}>
      <button>Save</button>
      <button tabIndex={-1}>Skip</button>
      <div hidden><button>Hidden</button></div>
      <fieldset disabled><input /></fieldset>
      <input type="hidden" />
    </StudioModal></I18nextProvider>);
    const close = screen.getByRole('button', { name: 'Close dialog' });
    expect(close.querySelector('svg[data-icon="x"][aria-hidden="true"]')).not.toBeNull();
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save' }));
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
  });

  it('preserves child focus and the original opener when the parent closes first', () => {
    function Dialogs({ parent = false, child = false }) {
      return <>
        <button>Apri</button>
        <StudioModal isOpen={parent} title="Genitore" onClose={vi.fn()}><button>Dettaglio</button></StudioModal>
        <StudioModal isOpen={child} title="Figlio" onClose={vi.fn()} closeLabel="Chiudi dettaglio">
          <input aria-label="Nota" />
        </StudioModal>
      </>;
    }
    const overflow = document.body.style.overflow;
    const { rerender } = render(<Dialogs />);
    const opener = screen.getByRole('button', { name: 'Apri' });
    opener.focus();
    rerender(<Dialogs parent />);
    screen.getByRole('button', { name: 'Dettaglio' }).focus();
    rerender(<Dialogs parent child />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Chiudi dettaglio' }));
    const note = screen.getByLabelText('Nota');
    note.focus();
    rerender(<Dialogs child />);
    expect(document.activeElement).toBe(note);
    expect(document.body.style.overflow).toBe('hidden');
    rerender(<Dialogs />);
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).toBe(overflow);
  });

  it('disables the existing close button while a modal is non-dismissible', () => {
    const close = vi.fn();
    render(<div className="studio-surface"><StudioModal isOpen title="Invio" dismissible={false} onClose={close}>Attendi</StudioModal></div>);
    const button = screen.getByRole('button', { name: 'Chiudi finestra' });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).not.toHaveBeenCalled();
  });

  it('keeps known files and downloads reachable after a refresh error', () => {
    const open = vi.fn(), download = vi.fn(), retry = vi.fn();
    const file = { id: 8, original_name: 'Contabilità.xlsx', mime_type: 'application/octet-stream' };
    render(<StudioAttachmentList files={[file]} error="Aggiornamento non riuscito" onRetry={retry} onOpen={open} onDownload={download} />);
    fireEvent.click(screen.getByRole('button', { name: 'Contabilità.xlsx' }));
    fireEvent.click(screen.getByRole('button', { name: 'Scarica: Contabilità.xlsx' }));
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Riprova' }));
    expect(open).toHaveBeenCalledWith(file);
    expect(download).toHaveBeenCalledWith(file);
    expect(retry).toHaveBeenCalledTimes(1);
    expect(attachmentIconName(file)).toBe('file-xls');
    expect(attachmentIconName({ original_name: 'senza-estensione' })).toBe('file');
  });

  it('represents no attachments without an inactive or misleading action', () => {
    render(<StudioMovementAttachments movement={{ attachment_count: 0 }} />);
    expect(screen.getByLabelText('Nessun allegato').textContent).toBe('—');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
