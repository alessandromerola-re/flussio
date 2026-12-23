# Locazioni 6C · Incassi al cambio di anno

La pagina del registro è `/real-estate/rentals`. Il collegamento precedente `/immobiliare/locazioni` e `/real-estate` portano al registro conservando parametri e frammento. Immobili e Contratti si aprono rispettivamente da `/real-estate/properties` e `/real-estate/contracts`. Le altre schede hanno un indirizzo inglese sotto `/real-estate/rentals`. Permessi e interfaccia italiana restano disponibili come prima.

## Come registrare un pagamento

- Nel registro annuale, **Anni precedenti** indica gli arretrati del contratto prima dell'anno in vista. Tocca il riquadro per partire dalla rata più vecchia. La segreteria vede anche il primo mese insoluto, il numero di rate e il totale.
- Se apri direttamente gennaio mentre risultano mesi precedenti da pagare, Flussio segnala i mesi saltati prima del riepilogo. **Sostituisci con** propone lo stesso numero di rate partendo dalle più vecchie, ai rispettivi canoni storici. Controlla il totale prima della conferma. **Aggiungi** permette invece di estendere il pagamento.
- Se l'affittuario paga volutamente i mesi scelti, nel riepilogo premi **Mantieni selezione** e poi **Conferma incasso**. I mesi saltati restano aperti. Il dettaglio interno della ricevuta conserva l'operatore, l'ora di Roma, i mesi e gli importi lasciati aperti al momento dell'incasso. Questi dati non vengono aggiunti alle copie A4.
- Il riepilogo dell'incasso distingue gli arretrati del contratto dalle somme di altri contratti dello stesso conduttore. L'ultimo incasso è la data dell'ultima ricevuta di canone valida emessa in Flussio per il contratto. Il registro cartaceo documenta i mesi coperti e può non riportare la data del pagamento.
- Gli arretrati escludono il mese corrente. In caso di pagamento anticipato il controllo considera anche il mese corrente ancora aperto. Le cauzioni seguono un percorso separato.

## Fase 6C.1 · Controlli nel registro

- **Arretrati contratto cessato** identifica il precedente conduttore con il nome, il mese di fine contratto, il totale e il primo mese insoluto. Il riquadro resta sull’immobile anche quando la griglia annuale è vuota o la locazione è cambiata. Se il vecchio contratto compare già nella griglia, il riquadro resta sulla sua riga. Toccalo per partire dal primo insoluto del vecchio contratto. Con accesso di sola lettura si apre la scheda. Gli importi sono già compresi negli arretrati complessivi.
- Nell’avviso di incasso, **Arretrati** comprende le rate dei mesi conclusi che stai saltando. **Mese corrente** compare solo se resta aperto. Ad esempio, selezionando gennaio 2027 a dicembre 2026, 840 € arretrati più 70 € di dicembre danno 910 € ancora da pagare. Il riepilogo distingue anche gli eventuali mesi futuri saltati. Il totale da incassare resta quello dei mesi selezionati.
- Se il server blocca un incasso perché i dati sono cambiati, Flussio chiude la finestra, aggiorna il registro e mantiene anno e filtri. Ricontrolla le mensilità prima di procedere. Se la lettura fallisce, **Riprova** ricarica solo i dati. In caso di esito incerto della registrazione per problemi di rete, verifica le ricevute o riprova dalla stessa finestra con gli stessi dati.

## Prova in TEST COLLAUDO

1. Con dati fittizi, aprire il registro 2027 con febbraio 2025 da 60 € e ottobre 2026 da 70 € ancora da pagare. Verificare che **Anni precedenti** mostri 130 € e il primo mese 02/2025. I mesi già incassati, gratuiti, in bozza o da verificare non devono essere proposti.
2. Aprire gennaio da 80 €. Sostituire con febbraio 2025 e verificare il totale di 60 €. Ripetere con gennaio e febbraio 2027 selezionati insieme, verificando il passaggio da 160 € a 130 €. Fino alla conferma non deve comparire alcun movimento.
3. Provare a mantenere solo gennaio. Controllare che la conferma resti disabilitata fino alla scelta esplicita, poi verificare ricevuta interna, copie A4 e prima nota. Controllare che i due mesi precedenti siano ancora insoluti.
4. Ripetere su due sessioni. Se un operatore salda il mese più vecchio dopo l'apertura del riepilogo dell'altro, il secondo incasso deve essere bloccato. Verificare che il registro si aggiorni automaticamente conservando l’anno e i filtri. Deve esserci una sola ricevuta. Riaprendo gennaio, controllare che serva una nuova decisione per saltare gli altri insoluti.
5. Con un secondo immobile dello stesso conduttore, verificare che il relativo debito sia solo informativo. Verificare che l'avviso non modifichi una cauzione.
6. Su un immobile con contratto cessato e insoluti, controllare la riga in un anno senza contratto e poi con un altro inquilino. Aprire il riquadro del contratto cessato e verificare intestatario e prima rata. Aprire una cella del nuovo contratto e verificare che i vecchi debiti restino separati.
7. Nel caso dei 910 € indicato sopra verificare l’avviso e il riepilogo, poi aggiungere dicembre alla selezione. Devono restare 840 € di arretrati e 140 € da incassare.

## Distribuzione

Aggiornare insieme backend e frontend e ricaricare gli eventuali dispositivi aperti. Il server controlla l'elenco dei mesi precedenti sotto il blocco aziendale e rifiuta conferme mancanti o superate. Una vecchia interfaccia deve essere ricaricata per poter confermare un incasso fuori ordine. Questa modifica utilizza lo schema 023 della 6B senza ulteriori migrazioni. Se il NAS è ancora alla 6A, seguire prima le precauzioni per la [migrazione della 6B](locazioni-fase-6b.md). Le verifiche di avvio in produzione restano separate.
