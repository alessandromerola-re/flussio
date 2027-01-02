# IMM 7.4A · Tipologie di immobili

In Immobiliare → Immobili, il selettore Tipologia affianca il simbolo al valore scelto. Restano disponibili Box, Posto auto, Locale commerciale, Appartamento, Deposito e Altro. Si aggiungono Villa, Ufficio e Terreno. Una pertinenza ha un tipo proprio. Il nome suggerito segue il tipo finché l'utente non ne scrive uno. I nomi esistenti e la classificazione Altro restano invariati.

Il componente `UnitKindIcon` riceve il tipo dell'unità. La galleria di sviluppo `/dev/studio.html` permette di confrontare le nove coppie a colori e in bianco e nero. I simboli accompagnano sempre il testo. Un tipo mancante o sconosciuto dà il simbolo generico.

Le nuove ricevute di canoni e cauzioni conservano `snapshot.unit_kind` dal registro all'emissione. Per una ristampa usare questo valore anche se la tipologia è stata modificata. Non ricavarlo dal nome o dalla causale `kind`. Le ricevute pregresse e i riporti restano intatti. L'impaginazione e le altre viste sono previste nelle fasi successive.

## Verifiche sul solo 9809

1. Verificare backup ripristinabile di database e allegati di `flussio-collaudo`, porta 9809. Annotare le immagini precedenti. Per questa fase servono entrambe le immagini con lo stesso tag `collaudo-9809-<SHA completo>`. Conservare porte, volumi, configurazione e `RECURRING_GENERATOR_ENABLED=false`. La visibilità dei Ricorrenti nel menu è indipendente dal generatore.
2. Verificare la migrazione 028, la salute dei servizi, il log di avvio del generatore disattivato e i pulsanti di generazione disabilitati. Confrontare i conteggi con il backup. Prima di tornare a un backend precedente verificare se sono già stati usati i nuovi tipi. In quel caso non degradare o riclassificare i dati automaticamente.
3. In TEST COLLAUDO aprire la scheda di un immobile. Provare le nove scelte in chiaro e scuro, controllare che il nome resti invariato e annullare. In creazione provare il numero 021, il nome automatico e uno manuale. Verificare anche la sola lettura.
4. Su dati fittizi isolati emettere un canone e una cauzione. Cambiare la tipologia e controllare che solo le nuove emissioni cambino tipo. Ripetendo una richiesta, verificare che la ricevuta e il movimento rimangano unici. Non modificare la produzione.
