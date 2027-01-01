# STU-6 · Amministrazione e rifiniture

Le funzioni [AD01–AD03 dell’inventario](studio-functional-inventory.md) mantengono le API, i ruoli e i vincoli preesistenti. La migrazione riguarda il frontend. Il collaudo su NAS e dispositivi reali va registrato separatamente nella [checklist](studio-migration-checklist.md).

## Cosa verificare

| Area | Prova | Risultato atteso |
| --- | --- | --- |
| Utenti · AD01 | Cercare un indirizzo email o il nome tradotto di un ruolo. Combinare la ricerca con i filtri e azzerarli. | La ricerca lavora sull’elenco già caricato. Il conteggio cambia e nessun dato viene modificato. Un elenco vuoto si distingue da una ricerca senza risultati. |
| Accessi · AD01 | Confrontare amministratore aziendale e super amministratore. Aprire la modifica di un account disattivato con accesso aziendale ancora attivo. | Lo stato globale e l’abilitazione per azienda sono indipendenti. L’accesso aziendale da solo non riattiva l’account. L’amministratore aziendale opera solo sulla propria azienda. |
| Modifica · AD01 | Aggiungere una seconda azienda nella bozza, cambiare tema e ruolo, poi annullare. | Nessun doppione tra le aziende. Restano visibili l’ambito, la descrizione del ruolo e i dati in corso di modifica. Annullando non si salva. |
| Moduli · AD02 | Selezionare un’azienda di prova, aprire un’anteprima singola e una multipla, leggere impatto e dipendenze, poi annullare. Consultare lo storico. | L’azienda attiva della sessione rimane invariata. Stato attuale e proposta sono distinti. Base rimane bloccato. Annullando si chiudono anteprima e motivazione. Lo storico mostra anche gli eventi di sistema. |
| Impostazioni · AD03 | Confrontare anteprime, file sorgente e varianti delle icone, logo, collegamento a Movimenti ed elenco aziende. | Logo e icone hanno comandi separati. Le icone personalizzate hanno precedenza sulle predefinite. La gestione aziende è riservata al super amministratore e distingue l’azienda attiva. |

## Schermi, temi e accessibilità

- PC, ad esempio 1440 × 900. Provare la tastiera in entrambe le lingue, lo zoom al 200%, il ritorno del focus e la navigazione con Tab e Maiusc+Tab. Verificare che Esc agisca solo sulla finestra in primo piano.
- Tablet, ad esempio 820 × 1180 e in orizzontale. Provare nomi lunghi, comandi tattili, selettori e cambio tema con una bozza aperta. L’elenco utenti passa da quattro colonne a due secondo lo spazio disponibile.
- Telefono, da 320 a 430 px di larghezza. Controllare righe impilate, pulsanti e campi con la tastiera aperta e in orizzontale. Verificare che nessuna pagina richieda uno scorrimento orizzontale.
- Ripetere in chiaro e scuro. In anteprima di stampa verificare fondo chiaro, titoli leggibili, assenza di comandi e finestre di dialogo. Il codice di reset resta mascherato fino alla richiesta esplicita e viene rimosso dalla finestra alla chiusura.
- Controllare i messaggi di sola lettura, caricamento e errore. Se il browser non carica un componente dopo un aggiornamento, la schermata offre una ricarica manuale. Non vengono rieseguiti invii o salvataggi.

## Limiti delle prove

Le suite DOM usano dati simulati anche per codici di reset, errori, conferme di disattivazione, cancellazione azienda, applicazione di modifiche ai moduli e conflitti di versione. Il controllo visivo su 9809 può essere svolto aprendo e annullando le finestre, senza eseguire operazioni distruttive. Lasciare visibili i Ricorrenti con generazione automatica spenta. La distribuzione su 9808 resta separata.
