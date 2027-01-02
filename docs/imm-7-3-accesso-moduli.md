# IMM 7.3 · Accesso per azienda

## Configurazione

In **Utenti**, aprire la persona e scegliere **Aree accessibili** per ciascuna azienda. Il ruolo determina le operazioni consentite. L’area limita dove esercitarle. Un modulo disattivato resta indisponibile e un modulo in sola lettura impedisce le modifiche anche con una delega attiva.

| Area | Apertura | Dati e operazioni |
| --- | --- | --- |
| Tutte le aree | Dashboard | Moduli abilitati secondo ruolo e deleghe. È il valore iniziale per i profili esistenti e quello degli amministratori. |
| Solo Prima Nota | Dashboard | Contabilità, anagrafiche contabili, immobili e commesse usati dai movimenti secondo le abilitazioni aziendali. Locazioni esclusa. |
| Solo Immobiliare | Registro | Locazioni con le relative anagrafiche. Accesso diretto alla contabilità, alle esportazioni generali e agli allegati contabili escluso. |

Per la segreteria usare il ruolo **Operatore** e **Solo Immobiliare**. In Locazioni, nella gestione operatori della Cassa, il responsabile assegna separatamente incassi, recapiti, contratti e consultazione dei rendiconti. Le deleghe esistenti restano memorizzate quando si restringe l’area. Ricontrollarle prima di riattivare un accesso. La consultazione dei rendiconti richiede un responsabile identificabile e non autorizza versamenti. Un incasso genera il movimento collegato anche per chi non può aprire Prima Nota.

Il profilo è interno all’azienda. L’accesso dei singoli proprietari ai soli beni di competenza resta una fase successiva.

## Collaudo su 9809

1. Verificare un backup ripristinabile del solo collaudo prima delle migrazioni additive 026 e 027. Usare frontend e backend della stessa revisione. Riservare le prove a TEST COLLAUDO con dati fittizi.
2. Controllare che l’amministratore conservi entrambe le aree. Aprire una sessione operatore distinta su PC e tablet. Verificare il registro e l’assenza di voci contabili anche nel menu mobile.
3. Aprire un segnalibro di Movimenti e un collegamento ad allegato contabile. Nessun dato finanziario deve essere visualizzato. Verificare anche la direzione opposta con Solo Prima Nota.
4. Verificare la delega di incasso prima e dopo l’abilitazione. Su un contratto di prova emettere una ricevuta, ristamparla, confrontare con l’unico movimento in Prima Nota dalla sessione amministrativa e controllare cassa e consegna.
5. Attivare e revocare la consultazione dei rendiconti. Confrontare le quote con il responsabile. L’operatore non deve poter disporre versamenti. Provare le deleghe a contratti e recapiti separatamente.
6. Cambiare area mentre la sessione è aperta. Verificare il rifiuto della richiesta successiva e l’aggiornamento della navigazione al ritorno nella finestra. Controllare anche il cambio azienda e il caso Immobiliare in sola lettura o disattivato.

Le API rileggono l’abilitazione aziendale a ogni richiesta. La sessione aggiorna la navigazione anche al ritorno in primo piano e periodicamente. Prima di tornare a un backend precedente disattivare gli accessi limitati, perché la versione precedente ignora il vincolo sulle aree.
