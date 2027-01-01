# STU-5 — Immobiliare Studio

La pagina Locazioni usa la navigazione Studio, le icone duotono e i colori semantici del tema attivo. I percorsi di [Immobiliare](studio-functional-inventory.md) mantengono le autorizzazioni e le chiamate esistenti. Questa fase riguarda il frontend e non richiede migrazioni.

## Registro e navigazione

- Su PC e tablet il registro apre la griglia annuale. La prima colonna resta visibile durante lo scorrimento orizzontale. Restano disponibili i due semestri e la scheda per immobile.
- Fino a 700 pixel di larghezza la prima vista è la scheda box o immobile. Il saldo e le azioni vengono prima dei dodici mesi. «Totali del registro» espande gli aggregati. Le posizioni da verificare e i dettagli aperti restano in vista.
- Cambiare orientamento o tema mantiene la scelta fra griglia e scheda finché la pagina rimane montata. Il pulsante a quattro riquadri mostra tutte le sezioni quando la barra scorre. Il cruscotto resta riservato ai profili abilitati.
- I colori delle mensilità sono accompagnati da simboli e descrizioni. Le lettere P e A continuano a identificare le informazioni del registro cartaceo.

## Prove di parità sul collaudo

Usare un’azienda di prova e dati fittizi. Confrontare i totali iniziali e finali su PC, tablet verticale e orizzontale, telefono, in chiaro e in scuro. Verificare anche la navigazione da tastiera, l’ingrandimento del testo e il ritorno alle sezioni da un collegamento diretto.

| Area | Cosa verificare |
| --- | --- |
| Registro, immobili, rubrica e contratti | Cercare targa, immobile e persona. Provare «Solo liberi», griglia, semestri, scheda, contratto terminato con residui, quote, eccezioni motivate e sovrapposizioni. Controllare le informazioni storiche. |
| Incassi e ricevute | Confrontare selezione automatica e manuale, anticipi e cauzioni. Tornare da Verifica a Selezione. Controllare avviso per mesi saltati, doppio clic, esito incerto e conflitti. Per ogni incasso confermato verificare un solo movimento e una sola ricevuta. Cercare per codice, provare la scansione e ristampare. |
| Cassa, spese e consegne | Contare per tagli, registrare una spesa di prova, provare storno e restituzione. Effettuare una consegna parziale tra due persone diverse. Verificare i residui per custode prima e dopo l’accettazione. |
| Morosità e rendiconti | Confrontare canoni previsti, arretrati, periodi, versamenti, costi, lordo e netto per proprietario. Verificare il dettaglio delle quote storiche e la stampa delle liquidazioni. |
| Aperture e riporti | Confrontare bozza, verifica e conferma delle mensilità cartacee. Provare saldi iniziali e collegamenti ai movimenti compatibili. Escludere duplicazioni in Prima Nota. |

Ripetere le operazioni pertinenti con amministratore, operatore e profilo in sola lettura. Revocare una delega durante una sessione di prova e verificare la rilettura dei permessi senza reinvio automatico.

Controllare su carta il registro annuale, i rendiconti e le due copie A4 della ricevuta. La copia cliente deve escludere il progressivo interno e i dati riservati all’operatore. Lasciare aperte le voci della [checklist](studio-migration-checklist.md) fino alle verifiche effettive.

## STU-7.3 · Cassa in due sessioni

Su TEST COLLAUDO usare due utenti distinti e lasciare la Cassa aperta su entrambi. Verificare su PC, tablet e telefono nei due temi.

1. Preparare una consegna parziale come operatore. Il responsabile deve vedere la nuova riserva al ritorno sulla finestra o al controllo successivo, ogni 15 secondi a pagina visibile. Provare anche «Aggiorna» e il rientro dal Registro.
2. Confermare con il conteggio esatto. Controllare che la custodia passi al responsabile e che il totale resti invariato. Ripetere annullando una seconda consegna mentre il responsabile la sta contando. La finestra conserva i pezzi inseriti e impedisce di confermare la consegna annullata.
3. Mantenere selezione, ricerca e conteggio durante un aggiornamento. Una semplice riserva non sposta denaro. Se cambiano le somme fisicamente in cassa, verificare l'avviso e ricominciare con «Azzera conteggio».
4. Interrompere la rete di prova durante una lettura. I valori precedenti devono restare visibili con un avviso. Al ripristino controllare il riallineamento e l'assenza di operazioni duplicate. Le finestre di incasso e spesa sospendono la lettura completa fino alla chiusura.
