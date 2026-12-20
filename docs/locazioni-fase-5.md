# Locazioni · Fase 5 · Consegna a Codex

## Incarico

Completa la revisione delle sette schede di Locazioni in Flussio. Parti dal lavoro già presente sul ramo `codex/locazioni-5-registro-controlli`, basato su `352f5024070085475e04c0ca1105d09f39bdd568` (PR #166). Controlla prima lo stato Git e le eventuali modifiche successive. Se il ramo contiene già questa bozza, evita di riapplicare la patch. Il riferimento funzionale è la Fase 4 descritta in [locazioni-fase-4.md](locazioni-fase-4.md).

Mantieni il registro annuale come pagina iniziale. La segreteria deve poter cercare per targa e incassare in pochi tocchi. Il responsabile deve poter risalire dagli importi alle singole ricevute, agli immobili, ai mesi e alle spese. Mantieni i controlli lato server, il conteggio indipendente delle consegne e la separazione fra aziende. Niente migrazioni previste, importazioni iniziali, dati reali o cambi di versione di PostgreSQL. Evita deploy, tag, merge e modifiche al QNAP. La Fase 6 è separata.

## Stato della bozza

La bozza è parziale e riguarda il frontend. Non è pronta da distribuire.

- In `frontend/src/utils`, `rentalReview.js` gestisce attribuzione delle uscite, totali e mesi saltati. `rentalBalances.js` ricostruisce mensilità aperte, posizioni da verificare e quota previsionale. `rentalRegister.js` espone le quote storiche.
- In `frontend/src/pages`, `RentalReceipts.jsx`, `RentalOutflows.jsx`, `RentalHandovers.jsx` e `RentalPayment.jsx` abbozzano storico, totali, dettaglio spese e conferma delle mensilità non consecutive.
- `RentalsPage.jsx`, `RentalRegister.jsx` e `RentalOverview.jsx` collegano le nuove viste, la scheda anagrafica, le scadenze, la ricerca per targa e il pannello per il responsabile. I comandi per i semestri e il menu sono solo parzialmente integrati.

## Lavoro residuo in ordine di priorità

1. **Rendi utilizzabile la bozza.** Completa le chiavi mancanti in `frontend/src/i18n/it.json` e `en.json`, incluse quelle dinamiche. Aggiorna i suggerimenti per ricerca, clic sulle celle e filtro proprietario. Distingui data di incasso, mesi di competenza e quota. Crea e importa `frontend/src/styles/rentalOverview.css` o integra gli stili del modulo. Nessuna chiave grezza in interfaccia.
2. **Cassa e incassi.** Verifica la distinzione tra operatore autore e cassa interessata. Le spese precedenti alla consegna restano associate alla cassa originale. Uno storno in contanti effettuato dal responsabile va attribuito a chi custodiva il denaro. Gli storni bancari restano consultabili in Ricevute e prima nota. Verifica gli accessi separatamente per operatore, responsabile e sola lettura. Non ampliare la visibilità dello storico. Mostra contanti totali, quota riservata e disponibilità. Verifica che il conteggio non duplichi ricevute o movimenti. Distingui numero e importo dei documenti validi, importo originario degli stornati e cauzioni ancora custodite. Controlla la ricerca per numero di movimento e mese di competenza, anche quando il mese di emissione coincide con la ricerca.
3. **Registro, immobili e contratti.** Prova incasso diretto da un mese aperto, ricevuta da un mese pagato, contratto dal nome del box e scheda dal conduttore. L'incasso generico propone il mese più vecchio. Garantisci l'avviso sulle lacune, il riepilogo, i limiti di 120 mesi e l'assenza di doppio invio. Verifica le viste annuale, arretrati complessivi, anni precedenti, tutti i contratti e cessati con residuo. Mantieni separato il mese corrente e calcola i mesi conclusi in base a `registry.today`. Escludi mesi futuri, importi a zero, mesi precedenti al primo gestito, cauzioni, sovrapposizioni e posizioni incerte. Rendi accessibili le anomalie sotto “Da verificare”. Le annualità future e i filtri per parco, corsia, proprietario e targa devono restituire risultati coerenti. La somma complessiva non va aggiunta ai suoi sottoinsiemi.
4. **Anagrafiche.** Controlla sia la ricerca per targa sia l'apertura dal registro. Mostra recapiti, contratti, documenti validi e stornati, cauzioni e residui. Targhe, chiavi e telecomandi vanno distinti per contratto. Verifica modifica dati, chiusura dei dialoghi sovrapposti, ritorno al contesto iniziale e divieti di scrittura.
5. **Rendiconti.** `RentalSettlements.jsx` deve ancora usare `owner`, `setOwner`, `editUnit` e `showMissing` passati dalla pagina. Conserva il filtro per ID passando da Previsione a Versamenti e viceversa. Mostra separatamente canone intero, quota prevista per competenza, incassato, spese, già versato, netto da versare e sospesi senza attribuzione. Etichetta il periodo di ogni totale. Per i sospesi apri la ricevuta o l'editor dell'immobile corretto da `snapshot.property_id`, poi torna allo stesso elenco. Verifica decorrenze delle quote e arrotondamento per resti maggiori come in `backend/src/services/rentalSettlements.js`. L'anteprima non deve generare scritture.
6. **PC e tablet.** Verifica 1440×900, 1024×768 e 768×1024. Rendi il menu richiudibile solo per Locazioni dove serve, sempre riapribile, con filtri compatti e comandi adatti al tocco. Lascia i 12 mesi come impostazione iniziale e i due semestri come alternativa. Verifica stampa del registro, doppia ricevuta A4, rendiconto e assenza di dati interni sulla copia del cliente. Mantieni separate le prove fisiche ancora da eseguire.

## Casi da trasformare in test automatici

Usa dati sintetici e importi interi in centesimi. Non inserire nel codice identificativi specifici dei dati di prova.

| Prova | Risultato atteso |
| --- | --- |
| Storno bancario e storno in contanti dello stesso autore, operatore diverso dal responsabile | Solo lo storno contanti figura nello storico della cassa corretta. Saldo invariato rispetto alla Fase 4. |
| Ottobre, novembre e dicembre 2024 aperti a 60 € ciascuno, clic su dicembre e aggiunta di ottobre | Riepilogo 120 €, novembre segnalato. Mantieni selezione lascia aperto novembre. Aggiungi novembre porta a 180 €. Fino a gennaio 2025 si arriva a 240 €. |
| A parte nel 2022, gestito da giugno 2024, termina a febbraio 2026. Canone 60 €, da aprile 2025 80 €, solo maggio 2025 40 €. Pagato giugno–settembre 2024 | 17 mesi aperti, 1.200 €. |
| B gestito da giugno ad agosto 2024, 60 € al mese. Pagati giugno e luglio, agosto stornato | 1 mese aperto, 60 €. Selezionando il 2027, A e B insieme mostrano 18 mesi e 1.260 € negli anni precedenti. Ripartizione 2024, 2025 e 2026 rispettivamente 240 €, 860 € e 160 €. |
| Proprietario al 60% per luglio e agosto su B, luglio incassato, 5 € di spesa complessiva, 33 € già versati | 120 € interi, 72 € previsti di quota, 36 € lordi incassati per lui, 3 € di spese, 33 € versati, residuo zero. |
| Quattro ricevute valide di canone per 360 €, una cauzione da 120 € interamente restituita, due storni | 5 documenti validi per 480 €, 2 stornati separati, cauzioni in custodia zero. |
| Consegna parziale con spesa e due profili, conteggio errato poi corretto | Il denaro resta riservato fino alla conferma corretta. Nessun doppio movimento. Il resto rimane nella cassa del mittente. |

## Verifica e consegna

Nella cartella `frontend`, installa se necessario le dipendenze con `npm ci`. Esegui `npm test` e `npm run build`. Per le prove mirate usa `node --test test/rental-register.test.js test/rental-receipts.test.js` e `npx vitest run test-dom/RentalsPage.test.jsx`. Aggiungi test dedicati ai nuovi helper e ai percorsi di interfaccia. Eventuali test backend richiedono un database locale usa e getta perché il setup ricrea lo schema pubblico.

Al passaggio iniziale sono verdi i 7 test mirati delle funzioni esistenti, i 19 test di interfaccia esistenti e la build. Quattro controlli sintetici locali hanno verificato arretrati, novembre saltato, attribuzione della cassa e quota previsionale. Vanno resi permanenti. Non dichiarare verificato il collaudo con utenti reali o stampante senza una prova.

Consegna un riepilogo in italiano con modifiche, test effettivamente eseguiti, limiti e procedura di collaudo. Lascia il merge all'utente. Prima della pubblicazione elimina da questa nota eventuali indicazioni di lavoro superate e conservala come guida di collaudo.
