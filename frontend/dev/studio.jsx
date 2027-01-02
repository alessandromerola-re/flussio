import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/i18n/index.js';
// Include current application CSS deliberately: foundations must coexist with it.
import '../src/styles/index.css';
import '../src/styles/studio-components.css';
import './studio.css';
import AppIcon from '../src/components/AppIcon.jsx';
import UnitKindIcon, { unitKinds } from '../src/icons/studio/UnitKindIcon.jsx';
import itLabels from '../src/i18n/it.json';
import { studioIconNames } from '../src/icons/studio/icons.jsx';
import {
  StudioButton, StudioField, StudioBadge, StudioCard, StudioModal,
  StudioAttachmentList, StudioAttachmentPreview, StudioMovementAttachments,
} from '../src/components/studio/index.js';
import { applyStudioTheme, bootstrapStudioTheme } from '../src/utils/studioTheme.js';

const initialTheme = bootstrapStudioTheme({ target: document.documentElement });
const files = [
  { id: 'preview-image', original_name: 'Anteprima-Studio.svg', mime_type: 'image/svg+xml' },
  { id: 'preview-sheet', original_name: 'Rendiconto-dimostrativo.xlsx', mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  { id: 'preview-pdf', original_name: 'Contratto-con-un-nome-molto-lungo-per-verificare-la-leggibilita-su-mobile.pdf', mime_type: 'application/pdf' },
];
const previewSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="780" height="440" viewBox="0 0 780 440"><rect width="780" height="440" rx="24" fill="#e7f5f2"/><rect x="48" y="52" width="684" height="336" rx="20" fill="#ffffff"/><text x="88" y="140" fill="#087b77" font-family="Arial,sans-serif" font-size="38" font-weight="700">Flussio Studio</text><text x="88" y="202" fill="#19333e" font-family="Arial,sans-serif" font-size="23">Allegato dimostrativo</text><text x="88" y="262" fill="#596c75" font-family="Arial,sans-serif" font-size="19">Prova della finestra di anteprima esistente.</text></svg>';

function Preview() {
  const [theme, setTheme] = useState(initialTheme);
  const [description, setDescription] = useState('Manutenzione box A01');
  const [amount, setAmount] = useState('125,50');
  const [modal, setModal] = useState(false);
  const [preview, setPreview] = useState(null);
  const [attachmentState, setAttachmentState] = useState('ready');
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const changeTheme = next => {
    applyStudioTheme(next, { target: document.documentElement, persist: true });
    setTheme(next);
  };
  const download = file => {
    setStatus('Download dimostrativo richiesto: ' + file.original_name + '. Nessun file reale collegato.');
  };
  return <main className="studio-surface studio-preview">
    <header className="studio-preview__header">
      <div>
        <p className="studio-preview__eyebrow">Flussio · Studio</p>
        <h1>Un linguaggio comune.</h1>
        <p className="studio-muted">Tavola di verifica delle fondazioni. Componenti isolati, dati dimostrativi.</p>
      </div>
      <div className="studio-preview__themes" role="group" aria-label="Tema componenti">
        <StudioButton variant={theme === 'light' ? 'primary' : 'secondary'} aria-pressed={theme === 'light'} onClick={() => changeTheme('light')}>Chiaro</StudioButton>
        <StudioButton variant={theme === 'dark' ? 'primary' : 'secondary'} aria-pressed={theme === 'dark'} onClick={() => changeTheme('dark')}>Scuro</StudioButton>
      </div>
    </header>
    <div className="studio-preview__grid">
      <StudioCard title="Azioni chiare" description="Stessa geometria, gerarchia e significato.">
        <div className="studio-preview__row">
          <StudioButton variant="primary" icon="plus" onClick={() => setModal(true)}>Nuovo movimento</StudioButton>
          <StudioButton icon="download-simple" onClick={() => setStatus('Esportazione dimostrativa selezionata.')}>Esporta</StudioButton>
          <StudioButton variant="quiet" icon="funnel">Filtri</StudioButton>
          <StudioButton variant="danger" icon="trash">Elimina</StudioButton>
          <StudioButton disabled icon="lock-key">Non disponibile</StudioButton>
          <StudioButton loading>Salvataggio…</StudioButton>
        </div>
      </StudioCard>
      <StudioCard title="Segnali riconoscibili" description="Il colore accompagna sempre un simbolo e un testo.">
        <div className="studio-preview__row">
          <StudioBadge tone="success" icon="check-circle">Pagato</StudioBadge>
          <StudioBadge icon="clock">Da pagare</StudioBadge>
          <StudioBadge tone="warning" icon="warning">Scaduto</StudioBadge>
          <StudioBadge tone="danger" icon="x-circle">Errore</StudioBadge>
          <StudioBadge tone="info" icon="info">Informazione</StudioBadge>
          <StudioBadge tone="brand" icon="circle-half">Parziale</StudioBadge>
        </div>
      </StudioCard>
      <StudioCard title="Campi e compilazione" description="Cambia tema: i valori inseriti restano nella bozza.">
        <div className="studio-preview__fields">
          <StudioField label="Descrizione" value={description} onChange={event => setDescription(event.target.value)} />
          <StudioField label="Importo (€)" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} hint="Mantiene il valore durante il cambio tema." />
          <StudioField label="Conto" as="select" defaultValue="cash"><option value="cash">Cassa contanti</option><option value="bank">Conto operativo</option></StudioField>
          <StudioField label="Esempio di errore" defaultValue="-10" error="Inserisci un importo positivo." />
          <StudioField label="Campo disabilitato" disabled value="Gestito dal sistema" readOnly />
          <StudioField label="Note" as="textarea" defaultValue="Una nota dimostrativa, conservata nel componente." />
        </div>
      </StudioCard>
      <StudioCard title="Allegati" description="Nome, formato, anteprima e disponibilità del file rimangono distinti.">
        <div className="studio-preview__row studio-preview__attachment-controls" role="group" aria-label="Stato elenco allegati">
          {['ready', 'empty', 'loading', 'error'].map((value, index) => <StudioButton key={value} aria-pressed={attachmentState === value} onClick={() => setAttachmentState(value)} variant={attachmentState === value ? 'primary' : 'secondary'}>{['Disponibili', 'Vuoto', 'Caricamento', 'Errore'][index]}</StudioButton>)}
        </div>
        <StudioAttachmentList files={['ready', 'error'].includes(attachmentState) ? files : []}
          loading={attachmentState === 'loading'} error={attachmentState === 'error' ? 'Un aggiornamento non è riuscito. I documenti già disponibili restano consultabili.' : ''}
          onRetry={() => setAttachmentState('ready')} onOpen={setPreview} onDownload={download} />
        <p className="studio-muted">Nessun documento: <StudioMovementAttachments movement={{ attachment_count: 0 }} /></p>
      </StudioCard>
    </div>
    <StudioCard title="Tipologie di immobili" description="A sinistra il tema attivo, a destra la versione per la stampa in bianco e nero.">
      <div className="studio-preview__icons studio-preview__units">
        {unitKinds.map(kind => <div key={kind}>
          <div className="studio-preview__row">
            <UnitKindIcon kind={kind} size={32} />
            <span className="studio-preview__paper"><UnitKindIcon kind={kind} size={32} monochrome /></span>
          </div>
          <span>{itLabels['rentals.' + kind]}</span>
        </div>)}
      </div>
    </StudioCard>
    <StudioCard title="Icone duotono leggero" description={studioIconNames.length + " SVG ufficiali locali, inclusi i comandi e i temi."}>
      <StudioField label="Cerca un’icona" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="paperclip, arrows, calendar…" />
      <div className="studio-preview__icons">
        {studioIconNames.filter(name => name.includes(query.toLowerCase())).map(name => <div key={name}>
          <AppIcon name={name} size={28} /><span>{name}</span>
        </div>)}
      </div>
    </StudioCard>
    <p className="studio-preview__notice" role="status">{status || 'La tavola non registra operazioni e non chiama le API del gestionale.'}</p>
    <StudioModal isOpen={modal} onClose={() => setModal(false)} title="Nuovo movimento"
      description="Verifica del componente modale e conservazione della bozza."
      actions={<><StudioButton onClick={() => setModal(false)}>Annulla</StudioButton><StudioButton variant="primary" icon="check" onClick={() => { setModal(false); setStatus('Conferma dimostrativa. Nessuna registrazione effettuata.'); }}>Conferma prova</StudioButton></>}>
      <div className="studio-preview__fields">
        <div className="studio-preview__row">
          <StudioBadge tone="brand" icon="hand-coins">Entrata</StudioBadge>
          <StudioButton variant="quiet" onClick={() => changeTheme(theme === 'light' ? 'dark' : 'light')}>Tema {theme === 'light' ? 'scuro' : 'chiaro'}</StudioButton>
        </div>
        <StudioField label="Descrizione movimento" value={description} onChange={event => setDescription(event.target.value)} />
        <StudioField label="Importo movimento (€)" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} />
        <StudioField label="Note movimento" as="textarea" placeholder="Aggiungi una nota…" />
        <StudioAttachmentList files={[files[0]]} onOpen={setPreview} onDownload={download} />
      </div>
    </StudioModal>
    <StudioAttachmentPreview isOpen={Boolean(preview)} attachment={preview} onClose={() => setPreview(null)}
      fetchPreviewBlob={async file => {
        if (file.mime_type === 'image/svg+xml') return new Blob([previewSvg], { type: 'image/svg+xml' });
        throw new Error('Facsimile non disponibile');
      }} onDownload={download} />
  </main>;
}

createRoot(document.getElementById('studio-preview')).render(<Preview />);
