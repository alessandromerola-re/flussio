# IMM 7.4C · Icone di Immobiliare e impostazioni delle ricevute

L’icona affianca il nome dell’immobile nelle anagrafiche, nelle pertinenze, nel cruscotto, nella ricerca, nei contratti, nel registro, nella situazione iniziale e nei riporti. Compare anche durante l’incasso, in cassa, nelle consegne, nelle uscite, nelle ricevute e nei rendiconti. Le viste aggregate senza un singolo immobile mantengono il proprio simbolo. I selettori nativi mostrano l’icona della scelta corrente accanto al campo.

## Origine della tipologia

- Le schermate operative e i riporti usano la tipologia dell’unità nel registro autorizzato dell’azienda corrente. L’indice locale viene ricalcolato quando cambia il registro. La rubrica condivisa attiva le icone immobiliari solo nel modulo Immobiliare.
- Le ricevute, anche quando richiamate in cassa o in un rendiconto, usano la tipologia salvata all’emissione. Se manca o è sconosciuta compare il simbolo neutro. I nomi e le tipologie successive non modificano i documenti storici.
- Il testo rimane disponibile per ricerca, tastiera e lettori di schermo. Le icone sono decorative. Registro e rendiconti stampati usano contorni neri. La [ricevuta Studio Professional](imm-7-4b-ricevuta-studio.md) conserva la palette selezionata.

## Prova su TEST COLLAUDO · 9809

1. Verificare che il generatore dei Ricorrenti sia disattivato. Per questa modifica è sufficiente aggiornare il frontend. Non occorrono migrazioni né modifiche alle ricevute.
2. Confrontare la stessa unità in elenco, contratto, registro e incasso. Controllare anche il cambio di selezione e una ricevuta storica. Chiudere senza registrare operazioni.
3. Aprire sia **Anteprima e PDF** sia **Stampa A4**. Ogni apertura riparte da **Colori** e **Cliente + archivio**. Controllare le due copie e l’assenza dei proprietari. Per consegnare un PDF al cliente scegliere **Solo cliente** ed escludere così progressivo interno e operatore. Verificare anche **Bianco e nero** e la riapertura con le impostazioni predefinite.
4. In caso di ripristino, riapplicare al solo frontend di collaudo il tag precedente e ricontrollare porta, stato dei servizi e generatore.
