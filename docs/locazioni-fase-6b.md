# Locazioni 6B · Saldi al passaggio

In **Locazioni → Situazione iniziale**, la scheda **Mensilità dal quaderno** registra quali mesi risultano pagati. Usa **Saldi iniziali** solo per ricostruire denaro ricevuto prima del passaggio e somme già regolate. Ogni voce SI ha una storia propria. La conferma lascia invariati i progressivi delle ricevute e il saldo del conto in prima nota.

## Dal quaderno alla conferma

1. Scegli **Nuovo saldo**, contratto e causale. È ammessa una cauzione iniziale per contratto e una voce per ogni mensilità già confermata come pagata su carta. La cauzione può essere inserita anche senza mensilità pregresse.
2. Indica il documento di origine. Per i canoni inserisci la spesa documentata ed eventuali versamenti già eseguiti per ciascun proprietario. Il riparto usa le quote del mese. Per le cauzioni indica quanto ricevuto e quanto già restituito.
3. Conta il denaro e indica l'importo verificato per quella voce, anche se zero. Per un residuo positivo scegli custode e conto. Per un conto bancario il custode deve essere un responsabile.
4. Scegli il conto e collega un’entrata già presente, libera e di pari importo. Puoi cercarla per numero o descrizione. La lista mostra fino a 50 risultati per volta, dal più recente, compatibili con l’immobile o privi di immobile. Il numero compare anche nel dettaglio di prima nota. Se cambi conto o residuo, scegli di nuovo il movimento. In alternativa seleziona **Già incluso nel saldo del conto** solo dopo aver verificato il saldo contabile. Un movimento cumulativo non è frazionabile. Se il denaro manca in prima nota, lascia la voce in bozza e riconcilia prima il conto.
5. Salva e ricontrolla. L'operatore abilitato alla riscossione può preparare le proprie bozze. Il responsabile conferma oppure annulla con motivo. Risolvi le differenze, le fonti mancanti e le quote incomplete prima della conferma. Se i dati del contratto cambiano, rivedi e salva di nuovo la bozza.
6. Apri **Verbale di quadratura** per stampare il riepilogo dell'azienda. I totali comprendono tutte le voci confermate ai valori iniziali. Le bozze e le voci annullate sono visibili separatamente nel dettaglio. Confronta il totale di ciascun custode con il denaro effettivo, verificando le fonti anche quando il conto ha saldo sufficiente.

Le somme da versare ai proprietari e le cauzioni spiegano il totale in custodia. Sommarle di nuovo raddoppierebbe il denaro. Dopo il passaggio consulta Cassa e Rendiconti per i residui correnti. Una consegna trasferisce la custodia alla conferma del destinatario. Solo le successive uscite effettive generano i rispettivi movimenti. Un saldo già usato in una consegna o uscita rimane protetto dall'annullamento.

## Verifiche in collaudo

- Ricevuti 120 € di cauzione, già restituiti 20 €. Verificare 100 € in custodia, nessun canone e nessuna nuova entrata. Dopo la consegna al responsabile, rimborsare 100 €. Due richieste simultanee devono produrre una sola uscita.
- Canone di 60 €, spesa di 5 €, quote 40% e 60%, già versati 10 € al primo proprietario. Attesi 12 € e 33 €, con 45 € complessivi in custodia. Dopo il versamento di 12 € devono rimanere 33 €.
- Provare una differenza di 10 €, una fonte mancante, quote incomplete, un conto insufficiente e il riuso dello stesso movimento. Verificare che nessuna voce irregolare diventi disponibile.
- Verificare l'azzeramento del riferimento tra due gruppi di mesi e l'ora di Roma nello storico anche da un dispositivo con un altro fuso orario.

## Ripetizione delle prove dopo la correzione 6B.1

1. In un’azienda di prova crea una sola entrata libera da 100 €. Per una cauzione residua di 100 € verifica la ricerca per descrizione e per numero, il cambio conto e il cambio importo. Apri due bozze diverse con la stessa entrata. Dopo la prima conferma verifica il rifiuto della seconda e l’esclusione dell’entrata dalla ricerca. L’annullamento motivato della prima voce, se inutilizzata, la rende di nuovo disponibile.
2. Apri in due finestre il rimborso dello stesso residuo. Invia entrambe le richieste. Verifica una sola uscita e il saldo aggiornato anche nella finestra del tentativo respinto. In caso di errore di rete ricarica e verifica lo storico prima di riprovare.
3. Controlla il riparto del canone da 60 € dell’esempio precedente. Per il primo proprietario verifica 24 € lordi, 2 € di spese, 10 € già versati, 12 € netti. Ripeti in anteprima, rendiconto e ristampa di un versamento della 6B già registrato. Nel riepilogo di quel proprietario i versamenti passano da 10 € a 22 € e il residuo da 12 € a zero. La quota del secondo proprietario resta di 33 €.

La 6B.1 usa lo schema 023. Aggiornare insieme backend e frontend. Le ristampe recuperano l’acconto dal riparto salvato al passaggio, senza modificare i movimenti storici.

## Aggiornamento

La migrazione 023 modifica anche le righe delle uscite. Prima dell'aggiornamento salvare e verificare una copia del database di collaudo. Aggiornare insieme backend e frontend. Verificare la migrazione, confrontare i totali precedenti e svolgere le prove con dati fittizi. Per tornare alla versione precedente dopo aver usato i saldi, ripristinare insieme versione e copia coerente dei dati, valutando le operazioni registrate nel frattempo. Il passaggio in produzione è separato.
