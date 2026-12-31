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

Test mirati in `frontend/test-dom/MovementsPage.test.jsx` e `frontend/test-dom/MovementEditor.test.jsx`. Da `frontend` eseguire `npm test` e `npm run build` per la verifica completa.
