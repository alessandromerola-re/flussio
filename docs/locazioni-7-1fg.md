# IMM 7.1F e 7.1G · Collaudo 9809

Un solo aggiornamento di flussio-collaudo dopo il merge e la pubblicazione delle immagini. Usare le due immagini della stessa revisione di main. Nessuna nuova migrazione o modifica alle impostazioni. Lasciare invariata la produzione 9808.

## IMM 7.1F · Rendiconti

Il responsabile trova due schede accanto a Canoni previsti e Versamenti ai proprietari.

### Morosità

- L'elenco usa la data aziendale e comprende tutti gli anni gestiti. Conta le mensilità scadute e ancora aperte. Esclude il mese corrente, le anomalie, le rate coperte e le voci sospese del quaderno.
- Ordinare per prima mensilità insoluta o per importo decrescente. Combinare ricerca, parco, palazzo, proprietario e stato del contratto. Aprire la riga per verificare gli importi mensili e raggiungere la scheda del contratto.
- Il filtro per proprietario seleziona i mesi in cui era titolare. L'importo è il debito intero del conduttore. In comproprietà evitare di sommare le viste filtrate dei singoli titolari.

### Rendiconto periodico

- Selezionare un proprietario e i mesi di competenza, estremi inclusi. Un estremo vuoto lascia aperto quel lato dell'intervallo. Senza limiti sono inclusi tutti i mesi.
- Il report mostra la situazione aggiornata dei mesi selezionati, anche per versamenti eseguiti successivamente. La data di incasso è indicata sul documento. Il report non ricostruisce il saldo contabile alla data di fine periodo.
- Il lordo è la quota attribuita al proprietario. Tolte le spese e le somme già versate, comprese quelle all'avvio, il residuo coincide con cassa più banca. Le quote dei versamenti registrati provengono dai riparti salvati. Sono esclusi storni, cauzioni e incassi ancora da ripartire.
- Aprire la ricevuta o il versamento per vedere il documento originale completo. Tornare al rendiconto per stampare il prospetto del solo proprietario e delle sole mensilità selezionate. Per eseguire un pagamento resta disponibile la scheda Versamenti ai proprietari, con conti distinti.

## IMM 7.1G · Contratti e anagrafiche

- Confrontare la scheda contratto con la stessa posizione nell'anagrafica del conduttore. Controllare stato, decorrenza, primo mese gestito, scadenza, canone iniziale, variazioni, storico e dotazioni.
- Il canone di riferimento segue le variazioni e le eccezioni del mese. Per i cessati si vede l'ultimo mese gestito, per i futuri il primo. Gli incassi sommano le ricevute valide dei canoni, compresi gli anticipi. Cauzioni, saldi iniziali e storni restano separati.
- Il residuo a oggi è la somma degli arretrati e del mese corrente aperto. Le mensilità già pagate sul quaderno riducono il residuo senza creare un nuovo incasso. Controllare l'avviso sulle voci sospese.
- Nella creazione o modifica, Riepilogo permette di controllare e correggere i dati prima di Conferma e salva. Lasciando vuoto il primo mese gestito si usa il mese della decorrenza. La scelta di ricostruire il quaderno mostra anche il mese di avvio in Flussio. Un'eventuale nuova anagrafica creata durante la compilazione viene salvata separatamente.

## Prove integrate su TEST COLLAUDO

1. A dati invariati rispetto al 26 dicembre 2026 attendersi 2.100 € di arretrati su 30 mensilità, di cui 1.140 € su due contratti cessati. Il mese corrente di 70 € è separato. Al cambio mese ricalcolare i valori in base alla data aziendale.
2. Confrontare i rendiconti senza limiti con i versamenti e il cruscotto. Nel campione della 7.1E sono 415 € di cassa e 60 € in banca. Confrontare un mese singolo con un documento su più mesi e provare una selezione invertita. Verificare che ogni stampa contenga solo il proprietario selezionato.
3. Cercare il box 021 e verificare separatamente il rapporto cessato e quello in corso. Controllare in anagrafica che le due posizioni rimangano distinte.
4. Su dati fittizi, simulare un contratto con decorrenza precedente al primo mese gestito e una variazione motivata. Tornare indietro dal riepilogo, controllare che i campi siano conservati e annullare. Per la prova di scrittura usare un caso dedicato. Riaprire e verificare lo storico e l'assenza di movimenti generati dal salvataggio.
5. Con un profilo di segreteria verificare che le schede del responsabile siano assenti. Ripetere le prove con e senza delega contratti e con sola lettura. Completare su tablet fisico e A4.
