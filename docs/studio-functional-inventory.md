# Studio — inventario funzionale di riferimento (STU-0)

Data: 31 dicembre 2026, Europe/Rome. Riferimento: `main` al commit `fb0e5bbd372d5fdfeef562f71d0eefe3b3eaaf0d`, prima delle modifiche Studio.

L'inventario deriva dalla lettura di routing, pagine, servizi, controlli delle autorizzazioni e test della repository. **Presente nel codice** non significa **collaudato in produzione**: questa ricognizione non ha eseguito operazioni sui dati né test. Le esecuzioni automatiche del blocco Studio devono essere riportate nella PR con risultati e limiti. Le versioni effettivamente installate su NAS, porte 9808 e 9809, non sono state ricontrollate.

Il prototipo `Flussio-Studio-prototipo.html` è il riferimento visivo. I comportamenti elencati qui sono il riferimento funzionale da conservare. Non sostituire i servizi reali con lo stato dimostrativo o restringere le funzioni alle cinque sezioni simulate.

## 1. Contratti trasversali

| ID | Comportamento verificato nel codice | Fonte | Prova di parità e destinazione |
| --- | --- | --- | --- |
| X01 | Sessione, login con/senza «ricordami», refresh e logout; un cambio di contesto invalida risposte ormai obsolete. | `frontend/src/services/api.js`, `utils/authStorage.js`, `pages/LoginPage.jsx`; `backend/src/routes/auth.js` | `frontend/test/auth-storage.test.js`, `api-refresh.test.js`, `test-dom/LoginPage.test.jsx`; backend `auth.test.js`. STU-2. |
| X02 | Azienda selezionata e ruolo verificato dal profilo corrente; selettore nascosto quando esiste una sola azienda. L'elenco aziende può aggiornarsi senza perdere la bozza corrente. | `frontend/src/App.jsx`, `utils/companyStorage.js`, `modules/CompanyCapabilities.jsx` | `AppShell.test.jsx`, `CompanyCapabilities.test.jsx`, backend `users-multicompany.test.js`. STU-2. |
| X03 | Profilo negato fino al caricamento; aggiornamento su focus/visibilità/rifiuto del modulo. Cambio azienda/versione/ruolo non deve mostrare i dati del contesto precedente. | `CompanyCapabilities.jsx`, `ModuleNotice.jsx`, `services/api.js` | `CompanyCapabilities.test.jsx`, `AppShell.test.jsx`; errori e retry, transizioni A→B→A. STU-2/6. |
| X04 | Navigazione raggruppata, drawer mobile con focus e chiusura, scorciatoie inferiori e menu completo; URL e query sono contratti esterni. | `App.jsx`, `routes.jsx`, `utils/rentalPaths.js` | `AppShell.test.jsx`, `RentalRoutes.test.jsx`; percorrere tutte le rotte sotto. STU-2. |
| X05 | Traduzioni IT/EN; date di calendario e timestamp coerenti con Europe/Rome; importi in centesimi dove previsto. | `frontend/src/i18n/{index.js,it.json,en.json}`, `utils/{date,currency}.js`, pagine e servizi | `date.test.js`, `rental-contract-summary.test.js`, test DOM su date UTC/Roma. Ripetere tutti i moduli in IT/EN. STU-1/2/6. |
| X06 | Modali condivise, blocco chiusura durante invio, gestione focus; avvisi, caricamenti, vuoti, errori e retry non sono elementi decorativi eliminabili. | `components/{Modal,ErrorBoundary,PageLoader}.jsx`; pagine | Test DOM delle pagine; tastiera, Escape, overlay e doppio clic sulle operazioni. STU-1 e ogni modulo. |
| X07 | Icone operative decorative con etichetta del comando; logo azienda e icone browser sono personalizzazioni distinte. Risposte branding obsolete non sostituiscono il contesto nuovo. | `components/{AppIcon,BrandMark}.jsx`, `utils/brandingIcons.js`, `services/publicBranding.js`, `App.jsx` | `AppShell.test.jsx`, `SettingsAdminPage.test.jsx`; nuovi test default/fallback e dispositivi fisici. STU-1. |
| X08 | Disponibilità dei conti, flussi, margine e cauzioni hanno significati distinti. I totali non si ricavano dalla sola pagina visibile. | `utils/financialSemantics.js`, `DashboardPage.jsx`, `JobDetailPage.jsx`, `PropertyDetailPage.jsx`, backend report/transazioni | `financial-semantics.test.js`, test dettagli/report, backend saldi/allocazioni. STU-3/4/5. |

I nomi dei test senza prefisso in questa sezione indicano `frontend/test` oppure `frontend/test-dom` secondo l'estensione. La matrice dei test completa per area è nella sezione 6.

## 2. Ruoli, moduli e deleghe

La visibilità di un comando non sostituisce il controllo server. Non dedurre permessi dal nome della persona, dalla presenza di dati nel payload o dal solo ruolo conservato al login.

| Ruolo aziendale | Lettura | Scrittura ordinaria | Eliminazione sensibile | Import anagrafiche/ricorrenti | Import movimenti | Export | Gestione utenti | Riconciliazione conti server |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| viewer | sì | no | no | no | no | no | no | no |
| operatore | sì | sì | no | no | no | no | no | no |
| editor | sì | sì | sì | sì | no | sì | no | no |
| admin | sì | sì | sì | sì | sì | sì | sì | sì |
| super_admin | sì | sì | sì | sì | sì | sì | sì | sì |

Fonti: `frontend/src/utils/permissions.js`, `backend/src/middleware/permissions.js`. Questa tabella è la base: capability dei moduli, stato, proprietà del record, deleghe e controlli specifici possono restringere l'operazione. La riconciliazione è una capacità server: non implica un comando visibile nel prototipo o in ogni pagina.

| Modulo/capability | Stato attuale nel catalogo | Vincoli da conservare |
| --- | --- | --- |
| Base: `finance`, `general_reports`, `recurring` | disponibile; Base sempre attivo | Ricorrenti ha anche il flag UI `VITE_SHOW_RECURRING` e il gate tecnico del generatore. |
| Commesse: `jobs`, `job_reports`, `job_links` | disponibile, dipende da Base | Separare consultazione, report e collegamento ai movimenti. |
| Immobiliare: `properties`, `property_reports`, `property_links` | disponibile, dipende da Base | La lettura non implica incasso o gestione contratti. |
| Family Office, Investimenti evoluti, Prezzi automatici, Crypto/Hyperliquid, API/Excel | catalogati ma `available: false` | Non presentarli come funzionalità realizzate da Studio né abilitarli. |

Gli stati sono `enabled`, `read_only`, `disabled`. Le nuove aziende iniziano con Base soltanto. Il piano di attivazione dei moduli richiede superadmin effettivo, versione coerente, anteprima e motivazione; i normali amministratori non acquisiscono il diritto di applicarlo. Fonti: `backend/src/modules/{catalog,policy,registry,access,management}.js`, `backend/src/routes/modules.js` e `frontend/src/pages/ModulesPage.jsx`.

Nelle locazioni, conservare distintamente `directory_admin`, `can_edit_contacts`, `can_manage_contracts`, `can_collect`, `can_adjust_month`, `manage_cash`, identità dell'operatore e deleghe sulle posizioni. Il posting richiede inoltre le capability di scrittura `properties`, `finance` e `property_links`. La revoca durante l'uso deve richiudere o invalidare il percorso senza inviare una richiesta con diritti precedenti.

## 3. Mappa completa delle destinazioni

| URL/contesto | Contenuto e accesso | Destinazione Studio |
| --- | --- | --- |
| `/login` | Accesso, visibilità password, ricordami, aiuto, riscatto codice di reset; redirect se già autenticato. | STU-2, stessa pagina pubblica. |
| `/dashboard` | Quadro finanziario e collegamenti ai movimenti. | STU-4. |
| `/movements` | Prima Nota, filtri da URL, dettaglio, operazioni e CSV. | STU-3. |
| `/registry?tab=accounts` | Conti. | STU-4, Anagrafiche. |
| `/registry?tab=categories` | Categorie gerarchiche. | STU-4, Anagrafiche. |
| `/registry?tab=contacts` | Contatti e collegamenti espliciti alla rubrica Immobiliare. | STU-4/5. |
| `/registry?tab=properties` | Immobili, dati condivisi e collegamenti al modulo. | STU-4/5. |
| `/registry?tab=jobs` | Commesse: elenco, creazione/modifica, apertura dettaglio. | STU-4; un'eventuale promozione a voce principale deve preservare questa rotta. |
| `/registry/properties/:id` | Dettaglio immobile, totali e movimenti, capability `properties`. | STU-4. |
| `/jobs/:id` | Dettaglio commessa, periodo e intera durata, capability `jobs`. | STU-4. |
| `/recurring` | Modelli e storico; visibile se flag tecnico UI abilitato. | STU-4. |
| `/reports/advanced` | Report personalizzati/pronti/salvati, grafici, confronto, budget, qualità ed export. | STU-4. |
| `/users` | Utenti/accessi, ammesso secondo `manage_users`. | STU-6. |
| `/modules` | Catalogo/stati/storico e operazioni superadmin. | STU-6. |
| `/settings` | Branding e gestione aziende secondo autorità effettiva. | STU-6; asset default STU-1. |
| `/real-estate/rentals` | Ingresso Immobiliare: quadro amministratore oppure registro secondo profilo. | STU-5. |
| `/real-estate/rentals/overview` | Quadro amministrativo, controlli e collegamenti; contenuto dipendente dal ruolo. | STU-5. |
| `/real-estate/rentals/register` | Registro annuale, per unità, annuale/semestrale e selezione delle posizioni. | STU-5. |
| `/real-estate/properties` | Unità e quote di proprietà. | STU-5. |
| `/real-estate/rentals/contacts` | Persone/aziende, proprietari/conduttori, profilo e corrispondenze con Prima Nota. | STU-5. |
| `/real-estate/contracts` | Contratti e modifiche autorizzate. | STU-5. |
| `/real-estate/rentals/receipts` | Incassi e archivio ricevute. | STU-5. |
| `/real-estate/rentals/cash` | Cassa, conteggi, consegne e operazioni. | STU-5. |
| `/real-estate/rentals/statements` | Previsioni, morosità, rendiconti e liquidazioni. | STU-5. |
| `/real-estate/rentals/opening` | Aperture da carta, correzioni e riporti. | STU-5. |
| `/immobiliare/locazioni`, `/real-estate` | Alias storici; redirect con query e hash conservati. | STU-2/5, compatibilità. |
| `/`, `/roadmap`, percorso ignoto | Redirect già definiti, nessuna nuova pagina Roadmap operativa. | STU-2. |

Fonti: `frontend/src/routes.jsx`, `utils/rentalPaths.js`, `App.jsx`. La barra mobile della demo non può sostituire questo inventario. Tutte le destinazioni autorizzate restano raggiungibili dal menu completo.

## 4. Matrice funzionale per area

Le fonti di pagina sotto sono in `frontend/src/pages`, salvo indicazione diversa. Le verifiche nominate descrivono criteri da confrontare; non sono dichiarazioni di successo di un collaudo.

| ID | Funzione/azioni e dati da preservare | Fonte principale | Verifica di parità | Fase |
| --- | --- | --- | --- | --- |
| D01 | Periodi ultimi 30 giorni, mese corrente, ultimi 6 mesi, anno e date personalizzate; bozza distinta dal periodo applicato; aggiornamento. | `DashboardPage.jsx`, `utils/dashboardRange.js` | Stesso intervallo per ogni richiesta, confronto e collegamento. | STU-4 |
| D02 | KPI e saldo, entrate/uscite, andamento e confronti; giroconti esclusi dai flussi pertinenti. | `DashboardPage.jsx`, `utils/financialSemantics.js` | Zeri reali distinti da errore; importi esatti prima/dopo. | STU-4 |
| D03 | Ripartizione entrate/uscite per categoria, contatto, conto, commessa; top uscite; mobile usa liste compatte quando previsto. | `DashboardPage.jsx` | Dimensioni disabilitate secondo moduli; errore locale e retry non eliminano grafici riusciti. | STU-4 |
| M01 | Elenco paginato/ordinato, conteggio, tabella e schede mobile, dettaglio completo. | `MovementsPage.jsx`, `utils/pagination.js` | Identico record selezionato, totali non calcolati dalla pagina, pagina valida dopo eliminazione. | STU-3 |
| M02 | Filtri data, tipo, conto, categoria/sottocategorie, contatto, immobile, commessa, testo/descrizione, ricorrenza, allegati, campi mancanti, solo flussi, ordinamento; rimozione singola chip/reset. | `MovementsPage.jsx` | Filtri applicati, bozza e URL coerenti; reset sostituisce i vincoli URL senza ritardati ritorni dei vecchi risultati. | STU-3 |
| M03 | Crea/modifica con data, tipo, importo, descrizione, conto entrata/uscita, categoria, contatto, immobile, commessa; autocomplete e categoria del contatto. | `MovementsPage.jsx` | Campi e validazioni presenti; recupero dopo errori; precompilazione da `new=1` e contesto. | STU-3 |
| M04 | Giroconti e movimenti già suddivisi su più allocazioni; omissione di collegamenti storici non modificabili. | `MovementsPage.jsx`, backend `transactions.js`, moduli `access.js` | Non ridurre una ripartizione esistente a un solo conto. Stessi centesimi e saldi. | STU-3 |
| M05 | Eliminazione autorizzata; movimenti prodotti da locazioni protetti da edit/eliminazione ordinari; audit e storni competenti. | `MovementsPage.jsx`, backend transazioni/locazioni | Permessi e origine invariati; nessuna scorciatoia UI aggira il server. | STU-3 |
| M06 | Allegati: presenza/numero, singolo diretto, elenco multiplo, anteprima, download, upload/rimozione e limite 20 MB. | `MovementsPage.jsx`, `components/{MovementAttachmentsButton,AttachmentPreviewModal}.jsx` | Conteggio aggiornato; nome/formato; file non visualizzabile resta scaricabile; errore recuperabile e focus. | STU-1/3 |
| M07 | Salvataggio movimento con allegato: retry upload o conclusione senza allegato dopo creazione riuscita. | `utils/saveMovement.js`, `MovementsPage.jsx` | Nessun secondo movimento durante il recupero dell'upload. | STU-3 |
| M08 | CSV movimenti: anteprima import, risultati importati/saltati/errori; export dell'intera selezione filtrata e ordinata. | `MovementsPage.jsx`, backend `importExport.js`, `transactions.js` | Stesso risultato tra pagina 1 e successive, oltre i limiti di una pagina; rispetto ruoli. | STU-3 |
| A01 | Conti: nome, tipo cassa/banca/carta, saldo iniziale, attivo; CRUD consentito. | `RegistryPage.jsx`, backend `accounts.js` | Non eliminare conti con storico; saldo iniziale distinto dai flussi. | STU-4 |
| A02 | Categorie: nome, entrata/uscita, genitore e colore, attivo; gerarchia e percorsi completi. | `RegistryPage.jsx`, `utils/registryView.js`, backend `categories.js` | Figli e direzione coerenti, nessun ciclo; colore categoria non confuso con tema. | STU-4 |
| A03 | Contatti: identità, email, telefono, categoria predefinita, attivo; collegamenti espliciti con rubrica locazioni. | `RegistryPage.jsx`, `SharedDirectory.jsx`, `utils/directory.js`, `RentalForms.jsx` | Identità/ID e revisione conservati, nessuna fusione automatica per nome; errore rubrica non propone duplicazione. | STU-4/5 |
| A04 | Immobili: codice esterno, nome, indirizzo, note, contatto, attivo; immobili solo contabili distinti da unità locative. | `RegistryPage.jsx`, `PropertyDetailPage.jsx` | Lettura non attiva una nuova unità; link all'esatto record. | STU-4/5 |
| A05 | Tutte le anagrafiche: ricerca, stato, ordinamento, conteggio, scheda attiva e stato per scheda, import/export e gestione errori. | `RegistryPage.jsx` | Read-only conserva lettura/export consentito, rimuove mutazioni/import; nessun export dopo cambio contesto. | STU-4 |
| J01 | Commesse: codice, titolo, note, cliente, attiva/chiusa, ricavi/costi previsti, inizio/fine. | `RegistryPage.jsx`, `JobDetailPage.jsx` | Budget assenti e zeri distinti; margine previsto corretto; elenco conserva chiuse/inattive. | STU-4 |
| J02 | Dettaglio commessa: intera durata e periodo, ricavi/costi/margini e scostamenti, movimenti paginati, nuovo movimento contestuale, CSV periodo e durata. | `JobDetailPage.jsx`, `utils/jobCostVariance.js` | Totali completi, export del periodo applicato, non della bozza o sola pagina. | STU-4 |
| P01 | Dettaglio immobile: intervallo, totali completi, movimenti paginati, creazione contestuale. | `PropertyDetailPage.jsx` | Vuoti e errori distinti; no giroconti nei flussi pertinenti; nessuna perdita del filtro immobile. | STU-4 |
| RC01 | Ricorrenti: titolo, frequenza/intervallo/ancore, inizio/fine, importo/tipo/conto, categoria/contatto/immobile/commessa, note e stato. | `RecurringTemplatesPage.jsx` | Flag e sospensioni rispettati, conti mancanti/inattivi visibili, bozza pulita dopo precedente modifica. | STU-4 |
| RC02 | Ricorrenti: ricerca/stati, attivazione/disattivazione, genera ora/scadute, import/export, storico paginato e link al movimento esatto. | `RecurringTemplatesPage.jsx`, `components/RecurringHistory.jsx` | Storico leggibile anche a generatore spento; nessun doppio ciclo; conservare collegamenti storici non modificabili. | STU-4 |
| RP01 | Report avanzati: modelli pronti, configurazione/raggruppamenti/metriche/filtri, esecuzione e dettaglio verso Prima Nota. | `AdvancedReportsPage.jsx`, `utils/reportDrilldown.js` | Risultato, grafico e drilldown riferiti alla configurazione applicata anche dopo modifica della bozza. | STU-4 |
| RP02 | Report: confronti, budget commesse, qualità/dati mancanti, riconciliazione e troncamento; grafico secondo dati e misura. | `AdvancedReportsPage.jsx`, `components/ReportChart.jsx`, `utils/reportChart.js` | Valori firmati non diventano torte ingannevoli; vincoli budget e ritorno al report personalizzato. | STU-4 |
| RP03 | Report salvati: ricerca/apertura, crea/aggiorna/elimina secondo diritti e condivisione; export snapshot. | `AdvancedReportsPage.jsx`, backend `advancedReports.js` | Snapshot scaduto non rilanciato silenziosamente; revoca moduli e proprietà ricontrollate. | STU-4 |
| R01 | Registro locazioni annuale, semestrale, per contratto/per unità; anno, parco, edificio, proprietario, stato, ricerca e «Solo liberi». | `RentalRegister.jsx`, `RentalLedger.jsx`, `RentalSearch.jsx`, `utils/rentalRegister.js` | Stessa selezione tra viste/anni; identità di unità e contratto; nessun canone sui mesi non dovuti. | STU-5 |
| R02 | Ricerca esatta/parziale, targa, nomi invertiti, numeri box uguali in edifici distinti, ex/inquilini futuri e debiti di contratti terminati. | `RentalSearch.jsx`, `utils/{rentalLocations,rentalBalances}.js` | Non sostituire un inquilino non corrispondente; ricerca parziale scelta esplicitamente; arretrati storici distinguibili. | STU-5 |
| R03 | Rubrica persone/aziende, ruoli proprietario/conduttore/entrambi, dati fiscali e contatti/consegna; profilo con contratti, canoni, arretrati, cauzione e ricevute. | `RentalForms.jsx`, `RentalOverview.jsx`, `SharedDirectory.jsx` | Delegato modifica solo campi consentiti; collegamento confermato sulla revisione esaminata; ID mai desunto dal nome. | STU-5 |
| R04 | Unità: creazione/collegamento a immobile, codici/localizzazione/catasto/tipo, attivo e quote/proprietari nel periodo. | `RentalForms.jsx`, `RentalLocationFields.jsx` | Quote coerenti senza arrotondamenti distruttivi; cambio nome suggerito non cancella nome personalizzato. | STU-5 |
| R05 | Contratti: unità, conduttore, inizio/fine, primo mese dovuto, canone, cauzione, targhe, chiavi/telecomandi; riepilogo prima di confermare. | `RentalContractEditor.jsx`, `RentalLeaseFigures.jsx` | Nessuna sovrapposizione per mese, inclusi rinnovi futuri; deposito separato dal piano canoni. | STU-5 |
| R06 | Variazione canone da mese, eccezione sul singolo mese autorizzata, modifica termine/dotazioni, annullamento/ripristino consentito, motivazione e storico. | `RentalContractEditor.jsx`, backend `rentals.js` | Prima/dopo, revisione, autore e data; mesi già incassati protetti; diritti contratti distinti dall'incasso. | STU-5 |
| R07 | Incasso: riepilogo posizione; scelte mese più vecchio, due mesi, tutti aperti, arretrati dove pertinente e selezione manuale, anticipi. | `RentalPayment.jsx` | Prezzi storici, mesi pagati/a zero/sospesi/carta esclusi correttamente; limite 120 mesi senza troncamento silenzioso. | STU-5 |
| R08 | **Possibilità di lasciare mensilità aperte dopo conferma esplicita**, con ripartizione arretrati/corrente/futuri, `keepGaps` e `prior_open`. | `RentalPayment.jsx`, backend `rental-receipts.test.js` | Conservare scelta e conferma; NON importare dalla demo Studio il divieto assoluto di saltare arretrati. | STU-5 |
| R09 | Incasso canone/cauzione, metodo e conto, riepilogo, `request_key`, revisione; conflitti di concorrenza e verifica di esito incerto. | `RentalPayment.jsx`, `utils/rentalReceipts.js` | Invio unico; retry incerto conserva chiave; conflitto rilegge senza ripetere POST; registro e Prima Nota coerenti. | STU-5 |
| R10 | Ricevute: codice, ricerca, archivio, periodo/data/emittente/competenza, apertura e ristampa, copia cliente e interna; lettura immagine/codice. | `RentalReceipts.jsx`, `ReceiptCode.jsx`, `utils/scanReceiptSheet.js` | Due copie A4; dati privati solo dove previsti; non scegliere silenziosamente tra ricevute diverse; storico immutabile. | STU-5 |
| R11 | Cassa: custodia per operatore, contanti riservati/disponibili, dettaglio ricevute e operazioni, filtro data/emittente, conteggio per tagli. | `RentalReceipts.jsx`, `RentalCashCount.jsx`, `RentalTotals.jsx`, `utils/rentalCashCount.js` | Escludere bonifici/altri operatori; zero spiegato; conteggio fisico distinto dall'atteso. | STU-5 |
| R12 | Consegne: prepara selezionando ricevute anche parzialmente, ricevi con conteggio indipendente, annulla secondo stato; passaggio custodia. | `RentalHandovers.jsx`, backend locazioni | Conferma destinatario, riserva e residuo; nessuna seconda entrata contabile; cambio modalità azzera conteggio non applicabile. | STU-5 |
| R13 | Spese, restituzioni cauzioni e storni: beneficiario/proprietario, disponibilità e origine, motivo, documento operazione; compensazioni tracciate. | `RentalOutflows.jsx`, `RentalSettlements.jsx` | Non spendere cauzioni come canoni; storno riapre mesi una sola volta e conserva ricevuta originale. | STU-5 |
| R14 | Quadro amministrativo, riconciliazioni, anomalie, fondi senza allocazione, scadenze e collegamenti alla posizione/operazione corretta. | `RentalDashboard.jsx`, `RentalOverview.jsx`, `utils/{rentalReview,rentalReconciliation}.js` | Consultazione non registra operazioni; controlli e drilldown rispettano ambito operatore. | STU-5 |
| R15 | Morosità, previsioni, rendiconti proprietario/periodo, conti, lordo/costi/versato/netto e liquidazioni con quote storiche. | `RentalReports.jsx`, `RentalSettlements.jsx` | Proprietario per ID, solo dati del proprietario selezionato sulla stampa; ricevuta esaurita consultabile senza pagarla due volte. | STU-5 |
| R16 | Apertura da registro cartaceo: intervalli pagati, eccezioni/anticipi, fonti, bozze, verifica e attivazione; correzioni motivate. | `RentalOpening.jsx`, `utils/rentalOpening.js` | Nessuna falsa ricevuta/entrata; mesi da verificare distinti; nuovi incassi prevalgono e impediscono sovrascrittura. | STU-5 |
| R17 | Riporti e fondi pregressi: prove/documenti, importi incassati/resi/custoditi, collegamento movimenti compatibili, conferma amministratore e provenienza. | `RentalCarryovers.jsx`, backend `rental-carryovers.test.js` | Fondi non diventano nuove ricevute; movimento non riusato; cambi importo invalidano collegamento obsoleto. | STU-5 |
| R18 | Operatori: abilitazione incasso, gestione contratti, contatti e incarichi; aggiornamento dei diritti durante l'uso. | `RentalReceipts.jsx`, `RentalsPage.jsx`, backend locazioni | Revoca su focus; un delegato contratti non ottiene cassa, un incassatore non ottiene contratti. | STU-5/6 |
| AD01 | Utenti: elenco, ricerca/filtri, crea/modifica, accessi per azienda, ruolo e attivazione, stato globale solo se autorizzato; codice reset e visualizzazione controllata. | `UsersAdminPage.jsx`, backend `users.js` | Admin aziendale non altera altre aziende o stato globale; errore e invio duplicato gestiti. | STU-6 |
| AD02 | Moduli: catalogo, stati, disponibilità e dipendenze, target azienda, preview, motivo, applicazione/versione, storico paginato; cambio singolo/multiplo. | `ModulesPage.jsx`, backend moduli | Base immutabile; conflitto richiede nuova preview; annullamento elimina piano e motivo; target diverso non cambia azienda attiva. | STU-6 |
| AD03 | Impostazioni: carica/rimuovi logo, favicon/app icons, anteprima e conferma ripristino; gestione aziende per superadmin. | `SettingsAdminPage.jsx`, backend `settings.js`, `companies.js`, `publicBranding.js` | Icone aziendali prioritarie; logo separato; cancellazione azienda con nome esatto; errori non alterano cache elenco. | STU-1/6 |

## 5. Contratti API da non sostituire durante il restyling

Il punto unico è `frontend/src/services/api.js`. Restano gestione del token/refresh, `X-Company-Id`, revisione del contesto, controllo delle risposte tardive, errori strutturati e download blob. L'adattamento dei componenti non modifica payload, ID, centesimi, semantica dei campi omessi o requisiti di autorizzazione.

| Famiglia | Servizi già presenti | Fonte server |
| --- | --- | --- |
| Accesso e contesti | login, logout, reset password, refresh; elenco/creazione/eliminazione aziende; profilo capacità corrente. | `routes/{auth,companies,modules}.js`, middleware `auth`, `companyContext`, `permissions` |
| Anagrafiche | Conti, categorie, contatti, immobili e commesse: elenco, dettaglio dove previsto, creazione, aggiornamento, cancellazione. | `routes/{accounts,categories,contacts,properties,jobs}.js` |
| Movimenti | Query paginata, filtri e ordinamento, create/update/delete, import movimenti ed export di tutte le righe. | `routes/{transactions,importExport}.js` |
| Documenti | Elenco allegati per movimento, upload, download per ID, rimozione. | `routes/attachments.js` |
| Analisi | Riepilogo/pie dashboard, report commessa e CSV, run/export/salvataggi dei report avanzati. | `routes/{dashboard,reports,advancedReports}.js` |
| Ricorrenze | Elenco/dettaglio/stato generatore, create/update, cambio attivo, genera ora/scadute, storico runs, CSV. Il servizio espone anche delete: non inventare un nuovo pulsante UI nel rinnovo. | `routes/recurringTemplates.js` |
| Locazioni | Registro/permessi/rubrica, parti/unità/contratti, operatori, incassi, consegne, outflows, aperture e riporti, movimenti candidati ai riporti. | `routes/rentals.js` e servizi in `backend/src/services` |
| Amministrazione | Utenti/accessi/reset; metadati branding, logo, icone; branding pubblico e manifest. | `routes/{users,settings,publicBranding}.js` |

Il backend contiene anche scaffolding e utilità non rappresentate da una pagina operativa corrente. Studio non ne annuncia nuove funzioni. Fonti di montaggio: `backend/src/app.js`; sorgenti di verità per l'isolamento multi-azienda e la valutazione dei moduli: `backend/src/modules/access.js` e `policy.js`.

## 6. Baseline di test disponibile

Baseline frontend eseguita sul riferimento prima degli edit applicativi e verificata nei log: **89/89 test Node e 264/264 test DOM in 17 file superati**, nessun test Node saltato. La suite backend completa non è validata localmente: il tentativo senza `DATABASE_URL` e l'avvio del database isolato, bloccato nei probe di inizializzazione, sono stati interrotti. La verifica completa con PostgreSQL 18, frontend e build Docker è poi riuscita nella [CI della baseline documentale](https://github.com/alessandromerola-re/flussio/actions/runs/52992885483), commit `2bc47d772e46c70651cba367d2110fa36405df3a`, senza modifiche applicative. Questi risultati costituiscono la baseline, non attestano le successive modifiche Studio; la PR #191 riporta i controlli sul commit consegnato.

`frontend/package.json` definisce `test` come Node test runner più Vitest e `build` come controllo duplicati dashboard più Vite. `backend/package.json` esegue Node test runner con concorrenza 1. I test che richiedono database usano `backend/tests/_db.js`: disponibilità, ambiente isolato e risultati vanno verificati, non assunti.

| Area | Test presenti nel riferimento | Cosa non attestano da soli |
| --- | --- | --- |
| Shell/sessioni | DOM `AppShell`, `CompanyCapabilities`, `LoginPage`; unit `auth-storage`, `api-refresh`, `permissions`; backend `auth`, `reset-code`, `users-multicompany`, `permissions` | Uso su browser/dispositivo reale, cache Safari, bilanciamento visivo e focus completo. |
| Prima Nota/allegati | DOM `MovementsPage`; unit `pagination`, `save-movement`; backend `transactions-balance`, `transactions-pagination`, `pre-collaudo-review`, `import-export`, `multipart` | Tutti i formati di file e dataset reali, resa grafica/touch dei nuovi comandi. |
| Dashboard/dettagli | DOM `DashboardPage`, `JobDetailPage`, `PropertyDetailPage`; unit `dashboard-range`, `financial-semantics`, `job-cost-variance`, `date`; backend `job-export`, `property-detail` | Leggibilità dei grafici con i due temi e impaginazione di schermi stretti. |
| Anagrafiche | DOM `RegistryPage`, `RentalDirectory`; unit `registry-view`; backend `import-export`, `rental-directory`, `pre-collaudo-review` | Testo lungo, zoom, densità e tastiera del sistema Studio. |
| Report | DOM `AdvancedReportsPage`; unit `report-chart`, `report-drilldown`; backend `advanced-reports-golden`, `report-comparisons-unit`, `report-snapshots`, `module-report-capabilities`, `module-report-enforcement` | Confronto visivo di ogni configurazione/grafico e stampa su carta. |
| Ricorrenti | DOM `RecurringTemplatesPage`; backend `recurring-generation`, `recurring-history`, `recurring-technical-gate`, `recurring-utils`, `module-import-recurring` | Esecuzione del worker nella configurazione NAS corrente. |
| Immobiliare | DOM `RentalsPage`, `RentalRoutes`, `RentalDirectory`, `ReceiptCode`; unit `rental-{register,receipts,reports,review,opening,reconciliation,contract-summary}` | Sessione con due operatori reali, stampante A4, videocamera e scansioni nelle condizioni d'ufficio. |
| Locazioni server | `rental-{registry,registry-unit,pricing,contracts,receipts,settlements,openings,carryovers,directory}` | Stato del database NAS e riscontro fisico dei contanti. |
| Moduli/admin | DOM `ModulesPage`, `UsersAdminPage`, `SettingsAdminPage`; backend `company-modules`, `module-{access,activation,enforcement,policy,ui-profile}`, `users-multicompany` | Disponibilità operativa dei deployment e backup effettuato. |
| Distribuzione | Backend `backup-scripts`, `migrations`; script `scripts/validate_production_bundle.sh` e documentazione deploy | Esecuzione di backup/restore sul NAS, versione effettivamente in uso o approvazione al rilascio. |

I nomi di tabella sono stem dei file `.test.jsx` in `frontend/test-dom`, `.test.js` in `frontend/test` e `backend/tests`. Non sono conteggi di prove passate.

## 7. Verifiche di parità da completare durante la migrazione

- Eseguire i test pertinenti e registrare commit, comando, ambiente, successi/fallimenti/skip. Uno skip per mancanza di database non equivale a test passato.
- Confrontare lo stesso scenario, record e ruolo tra release di riferimento e Studio; conservare autorizzazioni, importi, totali, export e stampe.
- PC, tablet e mobile: nessuna azione autorizzata scompare; UI a 360/390, 768/1024 e 1366/1920 px, due orientamenti, zoom e contenuti lunghi. Gli schermi simulati non attestano il collaudo fisico.
- Chiaro/scuro: testo, simboli, dati, selezione, errori, disabilitati, grafici e tooltip; evitare codifiche affidate solo al colore. Cambio tema senza azzerare bozze e filtri.
- Tabelle/registro: scorrimento solo dove necessario; intestazioni/colonna unità leggibili; nessuna compressione che nasconda mesi o importi.
- Focus, nomi accessibili, tastiera, target touch, blocco invio e recupero errori. Stampe A4 chiare indipendentemente dal tema attivo.
- Primo accesso senza personalizzazione, branding personalizzato, cambio azienda rapido, errore branding, reset volontario, favicon 16/32 px e icone Home iOS/Android.
- Verifica installazioni 9809/9808, dati di prova e rilascio resta distinta dall'inventario e non è stata svolta qui.

## 8. Confini e copertura

Sono censiti tutti i moduli di pagina presenti in `frontend/src/pages` al commit di riferimento, raggruppando i sottocomponenti delle locazioni nelle funzioni R01–R18. Le regole server e i servizi senza una pagina non vengono trasformati automaticamente in nuovi comandi.

STU-0 fornisce la mappa per iniziare STU-1. Non certifica la parità di un'interfaccia ancora da migrare. La checklist accanto a questo documento distingue l'inventario completato dalle verifiche esecutive e manuali ancora necessarie.

## 9. Campi e configurazioni da confrontare senza semplificazioni

Questa lista integra la matrice: preservare i nomi dei campi trasmessi e tutte le condizioni di visibilità/sola lettura del codice di riferimento.

- **Movimento:** `date`, `type`, `amount_total`, `description`, `account_in`, `account_out`, `category_id`, `contact_id`, `property_id`, `job_id`; in modifica, mantenere la struttura delle allocazioni esistenti. Allegati hanno stato e salvataggio separati dal movimento.
- **Filtri movimento:** `cashflow_only`, `description_q`, `include_category_children`, `missing_account`, `missing_category`, `missing_contact`, `missing_job`, `missing_property`, `recurring_template_id`, `transaction_id`, `date_from`, `date_to`, `type`, `account_id`, `category_id`, `contact_id`, `property_id`, `job_id`, `q`, `is_recurring`, `has_attachments`, `sort_by`, `sort_dir`, `limit`, `offset`. Non ridurli ai pochi filtri dimostrati nel prototipo.
- **Ricorrente:** `title`, `frequency`, `interval`, `start_date`, `end_date`, `amount`, `movement_type`, `account_id`, `category_id`, `contact_id`, `property_id`, `job_id`, `notes`, `is_active`, `weekly_anchor_dow`, `yearly_anchor_mm`, `yearly_anchor_dd`. Il calendario previsto e lo storico eseguito sono dati distinti.
- **Persona/azienda Immobiliare:** `kind`, `role`, `first_name`, `last_name`, `business_name`, `tax_id`, `vat_number`, `fiscal_address`, `phone`, `email`, `delivery_address`; collegamento esplicito e versione della rubrica. Il delegato sui contatti non deve inviare gli altri campi protetti.
- **Unità e contratto:** mantenere dati catastali/localizzazione, collegamenti immobili, decorrenza delle quote e proprietà, revisione, soggetto, durata, primo mese dovuto, prezzi storici ed eccezioni, cauzione, targhe, chiavi/telecomandi e motivazione delle modifiche. Il piano mensile non è una lista di incassi.
- **Report:** mantenere tutti i modelli in `frontend/src/utils/advancedReportTemplates.js`, comprese variazioni mensili/annuali, budget, qualità e ricorrenza; configurazione, raggruppamenti, metriche, filtri, grafico e permessi specifici. Un diverso nome o una diversa grafica non cambia il significato economico.
