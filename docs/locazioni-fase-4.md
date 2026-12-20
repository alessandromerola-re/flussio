# Locazioni · Fase 4

## Prima di aggiornare il collaudo

Usare un backup verificato del database di collaudo. Aggiornare insieme backend e frontend alla stessa versione. Verificare che il registro delle migrazioni riporti la 021. Questa versione mantiene PostgreSQL 18. Per un ripristino conservare insieme le immagini precedenti e il backup precedente alla 021. Evitare di avviare il vecchio backend su dati che includono uscite o cauzioni.

Le ricevute esistenti sono canoni. Le consegne mantengono gli importi originari per ricevuta. Le quote già presenti diventano la prima versione della proprietà, convenzionalmente da gennaio 1900. È una base per il calcolo, senza valore di data storica documentata. **Verificare le quote e i cambi di proprietà prima del primo versamento**, soprattutto per i canoni arretrati. In Immobili, modificare le quote e indicare il primo mese della nuova ripartizione. Lo storico mostra le decorrenze. Le nuove quote valgono fino alla versione successiva. Dopo un versamento non si possono riscrivere i mesi interessati.

## Dall’incasso al proprietario

- L’operatore abilitato può registrare una piccola spesa dalla propria cassa. Sceglie una ricevuta di canone in contanti, indica importo e motivo e controlla il riepilogo. La spesa riduce il residuo della ricevuta e la somma da consegnare. Può coprire al massimo quel residuo. Non si può imputarla a una cauzione o a una ricevuta già inclusa in un versamento.
- La preparazione della consegna riserva le ricevute scelte. Il responsabile conta il denaro e conferma l’importo. Se non coincide, la consegna resta aperta. Si può annullarla e riprepararla. Il passaggio di custodia non genera un secondo movimento di prima nota.
- In **Rendiconti → Versamenti ai proprietari** il responsabile trova i contanti che ha incassato direttamente o di cui ha confermato la consegna e gli incassi bancari registrati. I canoni senza quote complete sono segnalati a parte. Se anche un solo mese è privo di quote, tutta la ricevuta resta sospesa.
- Le spese si distribuiscono prima in proporzione ai canoni mensili della ricevuta, poi fra i titolari di ciascun mese. Per i centesimi si usano i resti maggiori. Si può scegliere un sottoinsieme fino a 500 ricevute dello stesso conto e proprietario. Ogni scelta comprende l’intera quota residua spettante a quel proprietario su quella ricevuta.
- **Confermare il versamento solo dopo aver consegnato il denaro.** Flussio registra l’uscita sul conto di origine. Non esegue bonifici. Stampare il rendiconto e riaprirlo dallo storico per risalire a immobile, conduttore, mesi, quote, spese, ricevute e movimento.
- La cauzione ha una ricevuta distinta e segue lo stesso iter di consegna al responsabile. È esclusa dal riparto. Il responsabile può restituirla in parte o per intero dalla ricevuta sul conto di origine, entro il residuo custodito. Per un deposito in contanti riscosso da altri occorre prima confermare la consegna.
- Lo storno integrale motivato è riservato al responsabile. Conserva documento e movimento originali, registra un’uscita compensativa e riapre le mensilità. Una consegna in attesa o un’uscita già collegata blocca lo storno. Le uscite confermate non hanno un comando di annullamento.

Il responsabile è il profilo già autorizzato alle rettifiche mensili. Con più super amministratori attivi verificare la configurazione di `RENTAL_ADJUSTMENT_USER_ID`. Il registro delle operazioni conserva autore, data, importo e collegamenti. Gli operatori vedono nello storico delle uscite le proprie registrazioni.

## Prova guidata in TEST COLLAUDO con dati fittizi

1. Creare un box con A al 100%. Da luglio 2024 impostare A al 40% e B al 60%. Inserire un contratto da giugno 2024 a 60 € mensili, con cauzione concordata di 120 €.
2. Come operatore, riscuotere giugno e luglio insieme per 120 € in contanti. Verificare le abbreviazioni italiane e il singolare con una sola ricevuta. Registrare 10 € di spesa con motivo. Riscuotere separatamente i 120 € di cauzione. La cassa deve contenere 230 €.
3. Preparare solo i 110 € di canoni netti. Fino alla conferma non devono essere disponibili per i proprietari. Provare 109 € e verificare il blocco, poi confermare 110 €. Restano 120 € all’operatore. Controllare che la prima nota non abbia un secondo incasso.
4. Verificare il dettaglio di A (55 € per giugno e 22 € per luglio) e di B (33 € per luglio). Simulare i due versamenti e verificare che la stessa quota non torni disponibile. Confrontare i rendiconti stampati con lo storico e verificare le due copie della ricevuta su un A4.
5. Consegnare separatamente i 120 € di cauzione. Verificare che il totale da versare ai proprietari rimanga zero. Registrare una restituzione di 75 € e controllare il residuo di 45 €. Un’ulteriore restituzione di 46 € deve essere respinta.
6. Su una ricevuta indipendente da 60 € di agosto provare lo storno con motivazione. Verificare mese riaperto, ricevuta storica segnalata come stornata e movimenti opposti. Ripetendo l’incasso deve comparire un codice diverso.

Prima dell’uso reale verificare l’intestazione, la gestione del bollo e la stampa sulla stampante dell’ufficio.
