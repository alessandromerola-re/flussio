# Locazioni · Fase 5 · Guida di collaudo

La pagina iniziale è il **Registro** dell’anno della data aziendale. Il server continua a gestire permessi, importi, codici dei documenti, prima nota e passaggi di custodia. Restano valide le [regole della Fase 4](locazioni-fase-4.md). La Fase 5 usa lo schema 021 e PostgreSQL 18 senza nuove migrazioni.

## Preparazione

Usare dati sintetici e importi interi in centesimi nelle prove automatiche. Preparare due aziende distinte e tre profili nella prima azienda, un operatore abilitato agli incassi, il responsabile autorizzato alle rettifiche e un utente in sola lettura. Predisporre un conto contanti e uno bancario. Per le prove che richiedono incassi o storni ripartire da uno scenario pulito.

Il responsabile autorizzato è individuato dal server. Con più super amministratori attivi si applica la configurazione di `RENTAL_ADJUSTMENT_USER_ID`. L’abilitazione a gestire gli operatori di cassa non assegna da sola i permessi di rettifica. Cambiando azienda, controllare che filtri, dialoghi, ricevute e saldi siano quelli della nuova azienda.

## Registro, Immobili e Contratti

1. Creare due box distinti, specificando parco, corsia, numero e targa sul rispettivo contratto. Aprire il primo dal nome del box nel registro. Aprire la scheda del conduttore dal suo nome. Controllare i periodi dei contratti anche in Immobili.
2. Registrare A con inizio nel 2022, primo mese gestito giugno 2024, fine febbraio 2026 e canone di 60 €. Impostare 80 € da aprile 2025 e 40 € solo a maggio 2025. Incassare giugno–settembre 2024. Per B gestire giugno–agosto 2024 a 60 €, incassare i tre mesi e stornare agosto con una ricevuta separata.
3. Con data aziendale successiva a febbraio 2026 selezionare il 2027. Aprire **Prima del 2027** e verificare la ripartizione. Ripetere con i filtri di parco, corsia, proprietario e targa. In Contratti confrontare anno selezionato, tutti i contratti e cessati con arretrati.

| Posizione | 2024 | 2025 | 2026 | Mesi aperti | Arretrati |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 180 € | 860 € | 160 € | 17 | 1.200 € |
| B | 60 € | 0 € | 0 € | 1 | 60 € |
| Totale | 240 € | 860 € | 160 € | 18 | 1.260 € |

Gli arretrati complessivi comprendono tutti i mesi conclusi prima di `registry.today`. I sottoinsiemi per anno sono già inclusi. Il mese corrente ha una voce separata. Il registro annuale mostra anche i canoni pianificati futuri. Le cauzioni, i mesi gratuiti e i mesi precedenti al primo gestito sono esclusi dagli arretrati. Con dati storici incompleti o sovrapposti, aprire **Da verificare**. La ricerca di un solo conduttore non deve nascondere il conflitto nei calcoli.

## Incasso e Anagrafiche

- Cercare A per targa e selezionare dicembre 2024. Aggiungere ottobre. Nel riepilogo di 120 € verificare l’avviso su novembre. **Mantieni selezione** permette di incassare soltanto ottobre e dicembre. In una seconda prova aggiungere novembre per arrivare a 180 € e gennaio 2025 per arrivare a 240 €. L’incasso generico propone il mese aperto più vecchio.
- Verificare che oltre 120 mesi la conferma sia bloccata. Confermare una volta, provare un doppio tocco e controllare che esistano una sola ricevuta e un solo movimento. Una cella pagata apre la ricevuta.
- In Anagrafiche cercare la targa e controllare recapiti, cauzione pattuita e custodita, residui, documenti validi e stornati. Con due contratti dello stesso conduttore verificare separatamente dotazioni e targhe. Modificare un recapito, riaprire una ricevuta e chiudere un dialogo alla volta. Verificare il ritorno alla stessa ricerca. In sola lettura controllare l’assenza di comandi di scrittura.

## Ricevute e Cassa

- Predisporre quattro ricevute valide per 360 € di canoni, una cauzione di 120 € interamente restituita e due documenti stornati. Attesi cinque documenti validi per 480 €, due stornati con il loro valore originario e zero cauzioni in custodia.
- Cercare `#` seguito dal numero del movimento. Cercare poi `08/2024`, `2024-08` o `agosto 2024`. Confrontare l’importo dei documenti interi con la sola competenza di agosto, escludendo gli storni. Una ricevuta emessa ad agosto per luglio si trova con la data completa di incasso, ad esempio `05/08/2024`.
- Incassare due volte 60 € in contanti come operatore. Spendere 5 € sulla prima ricevuta e preparare solo quella. Controllare 115 € in custodia, 55 € riservati e 60 € disponibili. Come responsabile provare a confermare 60 €, poi 55 €. Fino al conteggio corretto la consegna resta in attesa. Alla conferma restano 60 € al mittente, 55 € passano al responsabile e il numero dei movimenti resta identico. La spesa rimane nella cassa del mittente.
- Su due nuove ricevute dell’operatore, una bancaria e una in contanti, effettuare gli storni come responsabile. Solo lo storno contanti figura nello storico della cassa che custodiva il denaro. Controllare autore e cassa separatamente. Entrambi gli storni sono consultabili dal responsabile in Ricevute e in prima nota. Un operatore vede solo le proprie uscite. Verificare il blocco delle scritture in sola lettura e delle richieste relative a un’altra azienda.

## Rendiconti

1. Per B impostare da luglio 2024 due quote del 40% e del 60%. Aprire la previsione 2024 e selezionare il secondo proprietario. Per luglio e agosto sono previsti 120 € interi e 72 € di quota. Aprire la quota per controllare i 36 € di ciascun mese. Le percentuali seguono il mese di competenza, con arrotondamento per resti maggiori e ordine delle quote a parità di resto.
2. Su una ricevuta del solo luglio da 60 €, registrare 5 € di spesa e confermare la consegna. L’anteprima del proprietario al 60% mostra 36 € lordi, 3 € di spese e 33 € netti. Annullarla e verificare che nulla sia stato scritto. Dopo un versamento di 33 € il residuo è zero. Verificare anche la quota completamente assorbita dalle spese.
3. Passare fra previsione e versamenti. Verificare che il proprietario selezionato resti lo stesso anche in caso di omonimia. La previsione riguarda l’anno visualizzato. I versamenti comprendono gli incassi ripartibili di tutti gli anni fino alla data aziendale, compresi quelli già versati nello storico. Le cauzioni sono escluse.
4. Per una ricevuta con una mensilità priva di quote, aprire **Sospesi senza quote** dai controlli del responsabile. L’intero residuo rimane sospeso, separato dal filtro proprietario. Aprire la ricevuta e poi l’immobile identificato da `snapshot.property_id`, anche se nel frattempo è stato rinominato. Tornare all’elenco, completare le quote con la giusta decorrenza e verificare il riparto.

## Fase 5.1 · Verifiche aggiuntive

Usare scenari separati con dati di prova. Restano invariati lo schema 021 e le autorizzazioni.

1. **Spesa integrale prima della consegna.** Con quote complete, incassare 60 € in contanti come operatore. Registrare 5 € e poi 55 € di spesa sulla stessa ricevuta. Dopo la prima spesa il residuo resta in cassa all’operatore. Dopo la seconda il responsabile vede 60 € lordi, 60 € di spese e 0 € netti nel rendiconto. Non ci sono consegne o versamenti da preparare per questa ricevuta. La prima nota conserva l’incasso e le due uscite originali. Ripetere con proprietà al 40% e 60%. Le due quote lorde e le relative spese valgono rispettivamente 24 € e 36 €. Se le quote mancano, verificare la voce «Spese da attribuire» con saldo zero fra i sospesi.
2. **Cassa.** Riprendere la consegna da 55 € in attesa con altri 60 € disponibili. Aprire i tre totali. Le due ricevute compongono i 115 € in custodia. Solo la prima è nei 55 € riservati, solo la seconda nei 60 € disponibili. Controllare cassa di appartenenza, conduttore, immobile, mensilità e apertura della ricevuta. Chiudendo la ricevuta il dettaglio resta aperto. Come operatore verificare che siano elencati solo i contanti nella propria cassa.
3. **Rendiconti.** Selezionare un proprietario e aprire i quattro totali. Controllare le singole quote per mese, le spese e il collegamento al documento originale. Un versamento che copre più ricevute va contato una sola volta. Da «Già versato» aprire anche il rendiconto stampabile. Cambiare proprietario e verificare che il dettaglio segua il filtro.
4. **Registro.** Nel 2027 cercare per targa un contratto cessato nel 2026 con debiti dal 2024. Il messaggio distingue l’assenza di contratti per il 2027 dalle mensilità arretrate. «Vai al 2024» apre l’anno della prima rata insoluta mantenendo la targa. Una targa inesistente mostra «Nessun risultato per questi filtri».

## PC, tablet e stampa

Controllare 1440×900, 1024×768 e 768×1024. Al primo accesso sono visibili dodici mesi. Provare entrambi i semestri e tornare alla vista annuale. La colonna del totale resta annuale. Su desktop il menu laterale si può nascondere e riaprire in Locazioni. Su tablet verticale si usa il menu mobile di Flussio. Uscendo da Locazioni la navigazione generale rimane invariata.

In anteprima verificare il registro orizzontale, la doppia ricevuta su un A4 verticale e il rendiconto del versamento. La copia cliente esclude progressivo interno, operatore e movimento. Verificare nella copia archivio il progressivo e l’operatore. **Prove fisiche separate** da completare con gli utenti e i dispositivi dell’ufficio comprendono leggibilità al tocco, margini, taglio delle copie, firma, spazio per il bollo e documenti con testi lunghi.

## Ripetere le verifiche automatiche

Con Node.js 24 eseguire `npm ci` se mancano le dipendenze. Nella cartella `frontend` eseguire i controlli mirati, la regressione e la build.

```sh
node --test test/rental-register.test.js test/rental-receipts.test.js test/rental-review.test.js
npx vitest run test-dom/RentalsPage.test.jsx
npm test
npm run build
```

Per il backend usare **esclusivamente un nuovo PostgreSQL 18 locale usa e getta**. Il setup dei test elimina e ricrea lo schema pubblico. Verificare host di loopback, porta, utente e database di `DATABASE_URL` prima di procedere. Non usare dati o connessioni di produzione o collaudo. Nella cartella `backend` eseguire `node --test --test-concurrency=1 tests/rental*.test.js` e `npm test`. Per i test degli script occorre Bash. Arrestare il cluster temporaneo al termine.
