# STU-3 · Prima nota

La pagina `/movements` applica le [fondazioni Studio](studio-foundations.md) e la [navigazione](studio-shell.md) alle funzioni censite nell’[inventario](studio-functional-inventory.md). L’implementazione riguarda il frontend. Le API, i permessi e il modello dei dati restano quelli della versione precedente.

## Lettura e navigazione

| Schermo | Elenco | Dettaglio e operazioni |
| --- | --- | --- |
| PC | Tabella con data, descrizione, contatto, categoria, conti, collegamenti, tipo, importo e allegati | Il testo del movimento e la freccia aprono il pannello laterale. La graffetta gestisce i documenti senza aprire il movimento. |
| Tablet da 768 a 1090 px | Il tipo si sposta sotto la descrizione per mantenere visibili importi e allegati | Controlli touch e pannello con scorrimento interno. |
| Telefono fino a 767 px | Schede con data, tipo, importo e collegamenti. La graffetta è un comando indipendente. | Il pulsante di inserimento resta sopra la barra mobile. Nei moduli le azioni restano separate dal contenuto scorrevole. |

Il cambio tema conserva lo stato dei filtri e della compilazione. Le etichette sono disponibili in italiano e inglese. I file e le anteprime riutilizzano i controlli esistenti, compresa la chiusura con Esc e il ritorno del focus.

## Riepilogo e filtri

- La disponibilità somma in centesimi i saldi dei conti dell’azienda, già comprensivi dei saldi iniziali. Le tre cifre successive usano la stessa API della dashboard dal primo giorno del mese a oggi, secondo il fuso Europe/Rome. I giroconti sono esclusi dai flussi. Una cifra mancante appare come un trattino.
- Il riepilogo aziendale è indipendente dai filtri e dalla paginazione. Il conteggio dei risultati si riferisce all’elenco. I saldi e i flussi vengono aggiornati dopo le operazioni che cambiano i movimenti.
- La ricerca è immediata con breve attesa. Tipo e conto sono filtri rapidi. Nel pannello esteso si modificano anche periodo, categoria, contatto, immobile, commessa, ricorrenza, presenza di file, testo e ordinamento. «Applica» conferma la selezione. I vincoli dei collegamenti da report e ricorrenti rimangono riconoscibili e rimovibili.
- Entrambi i pulsanti di esportazione usano i filtri applicati e l’ordine scelto su tutte le pagine. L’importazione richiede la selezione del CSV e una conferma, poi indica righe importate, saltate, numero di errori e i primi tre errori segnalati.

## Prove di regressione

1. Con almeno due pagine di risultati, confrontare riepilogo e dashboard, applicare una ricerca, passare alla pagina seguente e verificare conteggio, ordinamento ed esportazione. Ripetere partendo da un collegamento di report o ricorrente.
2. Aprire il dettaglio dal testo e dalla scheda mobile. Controllare le azioni consentite con profilo amministratore e in sola lettura, un movimento bloccato dalle locazioni, un collegamento storico e un modulo disattivato.
3. Provare entrata, uscita e giroconto, compreso il rifiuto di due conti uguali. Modificare la descrizione di un movimento ripartito, controllare che le quote rimangano invariate e che il tema conservi la bozza.
4. Provare zero, uno e più allegati, anteprima immagine/PDF, formato da scaricare, errore di rete, chiusura prima della risposta, inserimento e rimozione. In caso di caricamento fallito dopo il salvataggio, riprovare con lo stesso identificativo oppure concludere senza allegato.
5. Con file di prova verificare anche importazione parziale e righe rifiutate. I test automatici simulano le chiamate. Il collaudo su 9809 con dati di prova, tastiera virtuale, Safari e file reali rimane distinto.

## STU-7.1 · Rotazione e ritorno del focus

Su 9809 usare TEST COLLAUDO e lasciare la generazione dei Ricorrenti disattivata. Verificare entrambi i versi tra 390 × 844 e 844 × 390, poi tra PC e mobile. Provare anche lo zoom attraversando la soglia CSS di 767 px.

1. Filtrare la Prima nota e aprire la graffetta di un movimento con più file. Ruotare con la lista aperta e poi con una foto in anteprima. La finestra deve restare visibile con lo stesso file, senza ripetere la richiesta. Tab e Maiusc+Tab restano nella finestra attiva.
2. Premere Esc per tornare alla foto nell’elenco e di nuovo Esc per chiudere. Verificare lo scorrimento della pagina, i filtri e il focus sulla graffetta visibile dello stesso movimento. Con un solo PDF basta una chiusura. Riprovare anche durante il caricamento e sul messaggio di errore.
3. Aprire Nuovo movimento con Invio, compilare la descrizione e cambiare formato. Controllare la bozza, poi uscire senza salvare. Il focus deve tornare al comando Nuovo visibile. Ripetere dal dettaglio e dalla modifica della seconda riga. A formato invariato verificare il ritorno al pulsante esatto di apertura.
4. Controllare anche Gestione utenti, sia con Esc sia con Chiudi. I test DOM simulano la visibilità delle due viste. La rotazione fisica e lo zoom del browser richiedono un collaudo separato.

Test mirati in `frontend/test-dom/MovementsPage.test.jsx` e `frontend/test-dom/MovementEditor.test.jsx`. Da `frontend` eseguire `npm test` e `npm run build` per la verifica completa.

## STU-7.2 · Anteprima PDF

L’elenco e il dettaglio usano la stessa finestra. Dopo il download autorizzato dell’allegato, Flussio carica PDF.js in locale e disegna la pagina richiesta su un canvas. Il lettore, il worker, i font e i decoder vengono serviti dal frontend. La build copia le risorse della versione installata in `dist/pdfjs/<versione>/`. Il documento non viene inviato a servizi esterni.

Una sola pagina è visibile alla volta. Il limite di quattro milioni di pixel contiene il consumo di memoria anche sui dispositivi mobili. Lo zoom ingrandisce la pagina nel riquadro. Per cercare o selezionare il testo, usare le funzioni accessibili del lettore preferito o stampare, scegliere «Scarica» e aprire l’originale. I PDF protetti richiedono un lettore che accetti la password.

### Verifica sul 9809

1. In TEST COLLAUDO aprire la graffetta del movimento 186 del 22/10/2026 e scegliere il PDF tra i due file. Verificare che sia leggibile il contenuto della pagina. Ripetere dal dettaglio in tema scuro. Verificare anche la foto e il ritorno del focus con Esc.
2. Con un PDF multipagina cambiare pagina, attivare lo zoom al 200% e ruotare tra 390 × 844 e 844 × 390. Ripetere a 768 × 1024, 1024 × 768 e 1366 × 768. Pagina e zoom restano selezionati. Lo scorrimento orizzontale riguarda solo il documento ingrandito.
3. Provare la chiusura durante il caricamento. In caso di errore o documento protetto devono restare disponibili «Scarica» e «Chiudi». La lettura locale e il disegno hanno ciascuno un limite di 30 secondi.

Il test Node `test/pdf-render.test.js` usa due pagine sintetiche e controlla i pixel disegnati quando il supporto nativo opzionale è disponibile. I test DOM verificano collegamento con Prima nota, pagine, zoom, annullamento, errori e focus. La verifica del documento del NAS resta separata.
