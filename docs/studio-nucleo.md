# STU-4 — Nucleo finanziario

Le schermate riprendono [Prima nota Studio](studio-prima-nota.md). La navigazione, le rotte, i permessi, le API, i moduli attivi per azienda e le unità dei dati rimangono quelli dell’[inventario](studio-functional-inventory.md). Le pagine condividono caratteri, colori semantici, icone duotono, azioni, finestre e controlli. I fogli di stile specifici sono caricati con le rispettive pagine.

## Come verificare le schermate

| Area | Prove con dati di collaudo | Risultato da controllare |
| --- | --- | --- |
| Dashboard | Passare dal mese a un intervallo libero. Confrontare entrate, uscite e saldo. Aprire i movimenti e cambiare la dimensione delle due ripartizioni. | Il periodo applicato governa i risultati. Si possono leggere i valori dei grafici senza puntare il mouse. Sul telefono le ripartizioni usano anche liste compatte. |
| Anagrafiche | Passare fra conti, categorie, contatti, immobili e commesse. Provare ricerca, ordinamento, stato, ruolo, importazione ed esportazione. Cambiare scheda durante una risposta lenta. | Ogni scheda conserva i propri filtri. La rubrica mantiene identità e collegamenti. Un salvataggio precedente non chiude una nuova bozza. La selezione del CSV riparte vuota per ogni importazione. |
| Scheda immobile | Verificare recapiti, note, dati storici e flussi. Cambiare periodo, passare alla seconda pagina e aprire i movimenti collegati. | I totali comprendono l’intero periodo. Il filtro dei movimenti segue le date applicate. Il nuovo movimento conserva il riferimento all’immobile. |
| Scheda commessa | Provare una commessa chiusa, un costo oltre budget, un budget assente e un importo zero. Espandere indicatori e categorie. Esportare con date ancora in bozza. | La parte iniziale e il suo CSV coprono l’intera commessa. Il CSV della sezione periodo usa le date applicate. Un dato assente resta distinto da zero. |
| Ricorrenti | Con funzione visibile, verificare generatore spento, conto incompleto, modulo sospeso e storico. Cambiare frequenza e tema durante la compilazione. Annullare la conferma di generazione. | La bozza resta intatta. Lo storico apre il movimento preciso. I riferimenti storici restano preservati e le operazioni non disponibili sono bloccate. Il cambio di stile non abilita la generazione. |
| Report avanzati | Aprire gli 11 report pronti, un report salvato e un confronto. Esaminare budget, qualità dei dati e riconciliazione. Cambiare filtri dopo l’esecuzione, poi esportare. | Tabelle, schede su telefono e grafici derivano dallo stesso risultato. L’esportazione usa la copia del risultato già calcolato. Alla scadenza occorre una nuova esecuzione esplicita. |

## Verifiche prima del rilascio

- Ripetere sul 9809 in chiaro e scuro, con profili di sola lettura e scrittura, moduli disabilitati e contesti aziendali distinti. Usare dati fittizi per operazioni di scrittura.
- Verificare su PC, tablet nei due orientamenti e telefono, compresi 320 px con barra di scorrimento. Controllare scorrimento interno delle finestre, tastiera virtuale, focus, voci lunghe, stampa e anteprime CSV in italiano e inglese.
- Verificare il primo accesso e una scheda già aperta dopo l’aggiornamento. Se si vede la precedente interfaccia, ricaricare la pagina prima di confrontare le versioni.

I test DOM sotto `frontend/test-dom` esercitano le sei pagine tramite risposte simulate. Da `frontend` eseguire `npm test` e `npm run build`. Non sono necessarie migrazioni del database per questo intervento.

## STU-4.1 — Collaudo sul QNAP 9809

1. Per i report «Commesse – Previsto vs Consuntivo», «Confronto YoY» e «Confronto MoM», verificare su PC e tablet che la pagina rimanga nei bordi. Quando la tabella è più larga della finestra, raggiungere la colonna Azioni con lo scorrimento interno e con la tastiera. Ripetere a 820 e 1180 px e verificare le schede espandibili a 320 e 390 px.
2. Per provare Ricorrenti, aggiornare il ramo `collaudo/9809` alla revisione da collaudare. Dopo i test, il job `frontend-9809` pubblica dal blocco IMM 7.4A sia frontend sia backend per il QNAP amd64 con tag `collaudo-9809-<SHA completo>`. La variante frontend usa `VITE_SHOW_RECURRING=true` in fase di build. Il frontend ordinario mantiene il valore predefinito `false`. Le PR non pubblicano immagini.
3. In Container Station selezionare solo `flussio-collaudo` con porta `9809:80`. Verificare che il backend abbia `RECURRING_GENERATOR_ENABLED` impostato a `"false"` o assente (spento per default). Controllare nel log di avvio `Recurring generator disabled by env`. Se il generatore è attivo, fermare la prova e disabilitarlo sul solo collaudo prima del riavvio. La visibilità del menu non controlla il generatore.
4. Annotare il tag precedente e aggiornare l’immagine del solo frontend alla variante di prova. Conservare backend, database, porte e volumi. Controllare i tre servizi e `/api/health`. Ricaricare la pagina, aprire **Altro → Ricorrenti**, attendere il caricamento e verificare il messaggio di generazione spenta. I comandi per generare subito o per scadenza devono essere disabilitati. Provare una bozza e annullarla, quindi confrontare i totali della Prima nota.
5. Per tornare al frontend ordinario ripristinare il tag annotato sul 9809 e ricaricare il browser. La produzione 9808 non usa la variante di prova.
