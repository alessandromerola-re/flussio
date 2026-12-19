# Locazioni · Prova degli incassi e delle consegne

La migrazione 020 estende il database esistente. Aggiornare insieme backend e frontend in collaudo dopo il backup. Prima della prova verificare la versione installata e che la migrazione risulti applicata. Non occorre aggiornare PostgreSQL.

## Configurazione

- Selezionare un’azienda di prova con Immobiliare attivo, un conto Cassa e, per la prova dei bonifici, un conto Banca.
- In **Locazioni → Cassa → Operatori e abilitazioni** il super amministratore può personalizzare il nome mostrato e abilitare alla riscossione utenti con permesso di scrittura nell’azienda. In assenza di un nome, Flussio propone quello ricavato dall’identificativo di accesso. Lo storico conserva anche l’ID.
- I super amministratori possono incassare. Per le conferme vale lo stesso responsabile delle deroghe mensili. In presenza di più super amministratori attivi, impostare nel backend `RENTAL_ADJUSTMENT_USER_ID` sull’ID del responsabile. L’operatore che prepara una consegna deve essere distinto da chi la accetta.

## Prova con due utenti e dati fittizi

1. Creare un contratto di prova da 60 € al mese. Dal Registro scegliere **Registra incasso**, individuare il contratto e verificare la proposta del mese più vecchio. Selezionare due mesi. Fino alla conferma nessun incasso viene registrato.
2. Confermare 120 € in contanti. Verificare due segni di spunta, una ricevuta, un movimento in entrata da 120 € e una sola variazione del saldo del conto. La categoria di entrata **Canoni di locazione** viene creata al primo incasso se assente.
3. Riaprire una mensilità pagata, controllare la ricevuta e l’anteprima di stampa A4 verticale. Le copie cliente e archivio hanno lo stesso codice. Il progressivo annuale appare solo sulla copia archivio. Ristampare non genera un altro incasso.
4. Registrare un terzo mese in contanti e un quarto con bonifico. La cassa personale deve mostrare 180 €. Il conto bancario aumenta di 60 €. Controllare anche l’elenco Ricevute.
5. Con **Prepara consegna** selezionare solo la ricevuta da 120 €. La cassa rimane a 180 € e la ricevuta selezionata non può essere inclusa in un’altra consegna.
6. Accedere come responsabile, aprire la consegna e controllare il dettaglio. Un conteggio di 110 € deve bloccare la conferma. Con 120 € la conferma trasferisce la custodia al responsabile. Restano 60 € all’operatore, senza alcun nuovo movimento di prima nota.
7. Provare una seconda consegna da 60 € e annullarla mentre è in attesa. La ricevuta torna disponibile e lo storico resta consultabile.

## Confini della versione

L’incasso copre mensilità intere di un contratto alla volta, anche su più anni, con un massimo di 120 mesi per ricevuta. La data di registrazione è quella corrente in Italia. Il documento viene ricostruito dai dati salvati all’emissione. Prima dell’uso effettivo verificare intestazione, modalità di emissione e bollo con il consulente.

Le registrazioni collegate sono protette dalle modifiche e cancellazioni ordinarie in prima nota. Non è ancora disponibile lo storno di una ricevuta emessa. Riscossione e restituzione delle cauzioni, spese di cassa e riparto ai proprietari sono separati da questo flusso. Il rendiconto annuale continua a rappresentare i canoni previsti.
