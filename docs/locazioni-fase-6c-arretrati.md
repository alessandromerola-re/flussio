# Locazioni 6C · Incassi al cambio di anno

La pagina del registro è `/real-estate/rentals`. Il collegamento precedente `/immobiliare/locazioni` e `/real-estate` portano al registro conservando parametri e frammento. Immobili e Contratti si aprono rispettivamente da `/real-estate/properties` e `/real-estate/contracts`. Le altre schede hanno un indirizzo inglese sotto `/real-estate/rentals`. Permessi e interfaccia italiana restano disponibili come prima.

## Come registrare un pagamento

- Nel registro annuale, **Anni precedenti** indica gli arretrati del contratto prima dell'anno in vista. Tocca il riquadro per partire dalla rata più vecchia. La segreteria vede anche il primo mese insoluto, il numero di rate e il totale.
- Se apri direttamente gennaio mentre risultano mesi precedenti da pagare, Flussio segnala i mesi saltati prima del riepilogo. **Sostituisci con** propone lo stesso numero di rate partendo dalle più vecchie, ai rispettivi canoni storici. Controlla il totale prima della conferma. **Aggiungi** permette invece di estendere il pagamento.
- Se l'affittuario paga volutamente i mesi scelti, nel riepilogo premi **Mantieni selezione** e poi **Conferma incasso**. I mesi saltati restano aperti. Il dettaglio interno della ricevuta conserva l'operatore, l'ora di Roma, i mesi e gli importi lasciati aperti al momento dell'incasso. Questi dati non vengono aggiunti alle copie A4.
- Il riepilogo dell'incasso distingue gli arretrati del contratto dalle somme di altri contratti dello stesso conduttore. L'ultimo incasso è la data dell'ultima ricevuta di canone valida emessa in Flussio per il contratto. Il registro cartaceo documenta i mesi coperti e può non riportare la data del pagamento.
- Gli arretrati escludono il mese corrente. In caso di pagamento anticipato il controllo considera anche il mese corrente ancora aperto. Le cauzioni seguono un percorso separato.

## Prova in TEST COLLAUDO

1. Con dati fittizi, aprire il registro 2027 con febbraio 2025 da 60 € e ottobre 2026 da 70 € ancora da pagare. Verificare che **Anni precedenti** mostri 130 € e il primo mese 02/2025. I mesi già incassati, gratuiti, in bozza o da verificare non devono essere proposti.
2. Aprire gennaio da 80 €. Sostituire con febbraio 2025 e verificare il totale di 60 €. Ripetere con gennaio e febbraio 2027 selezionati insieme, verificando il passaggio da 160 € a 130 €. Fino alla conferma non deve comparire alcun movimento.
3. Provare a mantenere solo gennaio. Controllare che la conferma resti disabilitata fino alla scelta esplicita, poi verificare ricevuta interna, copie A4 e prima nota. Controllare che i due mesi precedenti siano ancora insoluti.
4. Ripetere su due sessioni. Se un operatore salda il mese più vecchio dopo l'apertura del riepilogo dell'altro, il secondo incasso con l'elenco obsoleto deve essere bloccato. Ricaricare il registro e riesaminare i mesi.
5. Con un secondo immobile dello stesso conduttore, verificare che il relativo debito sia solo informativo. Verificare che l'avviso non modifichi una cauzione.

## Distribuzione

Aggiornare insieme backend e frontend e ricaricare gli eventuali dispositivi aperti. Il server controlla l'elenco dei mesi precedenti sotto il blocco aziendale e rifiuta conferme mancanti o superate. Una vecchia interfaccia deve essere ricaricata per poter confermare un incasso fuori ordine. Questa modifica utilizza lo schema 023 della 6B senza ulteriori migrazioni. Se il NAS è ancora alla 6A, seguire prima le precauzioni per la [migrazione della 6B](locazioni-fase-6b.md). Le verifiche di avvio in produzione restano separate.
