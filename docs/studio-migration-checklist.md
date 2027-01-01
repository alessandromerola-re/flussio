# Studio — controlli per i blocchi di migrazione

Riferimento funzionale: [inventario STU-0](studio-functional-inventory.md), commit iniziale `fb0e5bbd372d5fdfeef562f71d0eefe3b3eaaf0d`. Data inventario: 31 dicembre 2026.

Gli elementi spuntati descrivono lavoro effettivamente svolto. I risultati e i limiti delle verifiche STU-1 sono in studio-foundations.md e nella PR #191; la checklist non certifica il collaudo NAS o su dispositivi fisici.

## STU-0 — inventario

- [x] Verificati routing e alias storici, query contestuali e mappa della navigazione.
- [x] Censiti i moduli di pagina e i sottopercorsi dell'Immobiliare.
- [x] Mappati ruoli, capability, moduli, deleghe e diritti distinti di incasso/contratti/contatti.
- [x] Identificate le regole da preservare: allocazioni multiple, export su tutte le pagine, conservazione dei collegamenti storici, snapshot report, idempotenza delle registrazioni, ricevute/cassa/riporti.
- [x] Registrata la differenza tra demo e prodotto: scelta manuale dei mesi con conferma degli arretrati lasciati aperti.
- [x] Mappate le suite automatiche disponibili senza attribuire risultati non eseguiti.
- [x] Baseline frontend prima degli edit: 89 test Node e 264 test DOM in 17 file superati; log verificati nell'inventario.
- [ ] Verificare e annotare le versioni realmente installate su 9808/9809 prima del collaudo NAS.

## STU-1 — fondazioni e icona

- [x] Colori e componenti comuni Studio definiti in modo centralizzato; stati chiaro/scuro, focus, disabilitato/errore, tipografia e dimensioni coerenti.
- [x] Set duotono leggero integrato senza cambiare significato delle azioni; fallback dei nomi e dimensioni compatibili con gli usi esistenti.
- [x] Nuovo monogramma predefinito petrolio/bianco; un'unica sorgente e derivati appropriati per browser, Apple Touch e manifest.
- [x] Personalizzazioni aziendali prioritarie, logo distinto dall'icona, risposta obsoleta ignorata, variante mancante con default coerente.
- [x] Asset pronti prima dell'avvio applicativo e quando il branding non risponde; tipo MIME e cache coerenti.
- [x] Test mirati su ciò che cambia, suite di regressione pertinenti e build; registrare anche limiti/skip.
- [x] Verifica visiva PC/tablet/mobile dei componenti e piccoli formati dell'icona; non confondere preview componenti con migrazione completa delle pagine.

## STU-2 — navigazione e tema

- [x] [Testata e menu Studio](studio-shell.md) adattati a PC, tablet e mobile. Scorciatoie condizionate dai moduli e dai permessi dell’azienda corrente.
- [x] Accesso e recupero password responsive. Verificati cambio azienda, lingua, navigazione da tastiera e ritorno del focus.
- [x] Cambio tema senza ricreare la pagina. Verificati filtro, dati in compilazione, persistenza, sincronizzazione tra schede e gestione dello storage indisponibile.
- [x] Grafici con colori per entrambi i temi e regole per la stampa. Prove nel browser con dati dimostrativi.
- [ ] Collaudo dei flussi reali con sessione e rinnovo, dispositivi touch, stampa fisica e permessi effettivi su 9809.

## STU-3 — Prima nota

- [x] [Prima nota Studio](studio-prima-nota.md) con tabella, schede su telefono, dettaglio, creazione, modifica, eliminazione consentita e blocco delle registrazioni da Locazioni.
- [x] Riepilogo aziendale separato dai risultati, filtri rapidi e avanzati, collegamenti da report e ricorrenti, paginazione ed esportazione su tutte le pagine.
- [x] Giroconti, conservazione delle ripartizioni e dei collegamenti in sola lettura, allegati, recupero del caricamento e gestione degli errori del CSV.
- [ ] Confronto su 9809 con dati di prova, file reali, dispositivi touch, tastiere virtuali e Safari.

## STU-4 — nucleo

Per le verifiche di parità e le prove su 9809 vedere [Nucleo finanziario Studio](studio-nucleo.md).

- [ ] Tutte le rotte dell'inventario restano raggiungibili sotto gli stessi permessi e moduli.
- [ ] Dashboard, anagrafiche, commesse/immobili, ricorrenti e report avanzati conservano ogni opzione, totale e collegamento.
- [ ] Nei report, configurazione applicata e snapshot restano distinti dalla bozza successiva; niente rilancio implicito di export scaduti.

## STU-5 — Immobiliare

Per il confronto fra dispositivi e le prove a due operatori vedere [Immobiliare Studio](studio-immobiliare.md).

- [ ] Registro annuale/semestrale e per unità, ricerca, targhe, filtri, identità storiche, debiti di contratti terminati e «Solo liberi».
- [ ] Rubrica, collegamenti espliciti, quote/proprietari, contratti, sovrapposizioni, variazioni/eccezioni, motivo e storico.
- [ ] Incassi rapidi/manuali, anticipi, conferma mensilità lasciate aperte, canoni/cauzioni, prezzi storici e limiti.
- [ ] Conflitti richiedono rilettura; esito incerto mantiene chiave richiesta; doppio clic non produce un secondo movimento/ricevuta.
- [ ] Archivio, codice/lettura immagine, ristampa e doppia copia A4, privacy tra copia interna e cliente.
- [ ] Cassa per custode, conteggio per tagli, consegne parziali/conferma indipendente, spese, restituzioni e storni.
- [ ] Morosità, rendiconti, quote storiche, liquidazioni, lordo/costi/versato/netto, aperture e riporti senza doppia entrata.
- [ ] Revoca deleghe durante l'uso, profili operatore/amministratore/sola lettura e prova tra due persone.

## STU-6 — Amministrazione e rifiniture

- [x] Adattate le aree Utenti, Moduli e Impostazioni ai componenti Studio e ai due temi.
- [x] Aggiunti test DOM su filtri, accessi, storico, anteprime, finestre e recupero dopo errori di caricamento.
- [ ] Eseguire le [prove di accettazione AD01–AD03](studio-amministrazione.md) su 9809.

## STU-7 — collaudo e rilascio

- [ ] IT/EN, zoom, tastiera, focus, touch, stati vuoti/errore, testi lunghi e stampa verificati.
- [ ] Collaudo fisico Safari iPhone/iPad e browser supportati; cache favicon e aggiunta/aggiornamento Home verificati senza promettere sostituzione automatica universale.
- [ ] Ambiente 9809 con dati di prova, confronto con release di riferimento e risultati documentati.
- [ ] Backup e ritorno alla release precedente preparati prima del passaggio a 9808.
- [ ] Approvazione del collaudo/rilascio ottenuta. L'autorizzazione a sviluppare Studio non è un rilascio in produzione.
