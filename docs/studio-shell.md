# Studio · Navigazione e tema (STU-2)

La navigazione usa le rotte dell’[inventario STU-0](studio-functional-inventory.md) e i componenti delle [fondazioni](studio-foundations.md). Le pagine operative mantengono le proprie regole e i propri dati.

## Accessi

| Larghezza disponibile | Comandi visibili |
| --- | --- |
| Oltre 1000 px | Testata con azienda, tema e profilo. Barra orizzontale con le sezioni abilitate e «Altro». |
| Oltre 767 px e fino a 1000 px | Barra compatta. Anagrafiche e Ricorrenti sono raggiungibili da «Altro». |
| Fino a 767 px | Testata con azienda, sole o luna e profilo. Barra inferiore con Home, Prima nota, Immobili, Report e Altro. Se Immobiliare manca, il terzo posto passa a Commesse e poi ad Anagrafiche. |

- «Altro» apre prima le sezioni. Il profilo apre prima le preferenze, con azienda, tema, lingua e uscita. Il menu condivide gestione del focus, tasto Esc e blocco dello scorrimento con le finestre modali.
- Il profilo verificato per l’azienda attiva governa le scorciatoie ai moduli e le voci di amministrazione. Commesse apre la scheda esistente di Anagrafiche. Ricorrenti usa la configurazione già presente. I controlli delle rotte e delle API restano autonomi.
- La testata usa il logo configurato oppure il marchio Studio. Nel registro delle locazioni la barra orizzontale parte visibile anche sui tablet. «Nascondi menu» lascia disponibili l’azienda, il tema e il profilo.
- Accesso, recupero e reimpostazione password utilizzano una colonna sotto 860 px e due da 860 px.

## Tema

La pagina HTML legge la preferenza prima del primo disegno. `StudioAppearance` applica `data-studio-theme` senza ricreare le rotte. La scelta vale per il browser e l’origine corrente e si sincronizza tra le schede attraverso gli eventi di storage. La chiave è `flussio_studio_theme_v1`. Senza una preferenza valida si parte in chiaro. Se la scrittura è bloccata il tema resta utilizzabile nella pagina aperta.

Il selettore è disponibile anche prima dell’accesso. Sole e luna portano a 72 gli SVG del set locale. I grafici usano il tema corrente e una tavolozza chiara in stampa. Le regole di compatibilità in `studio-legacy.css` sono limitate allo schermo e accompagnano la migrazione progressiva delle pagine.

## Come verificare

1. Eseguire `npm test` e `npm run build` da `frontend`. Controllare in particolare AppShell, LoginPage, StudioCharts e studio-theme.
2. Cambiare tema nella login con email compilata, ricaricare e verificare la preferenza. Ripetere durante una ricerca in Prima nota e su un grafico.
3. Provare due aziende con abilitazioni diverse. Verificare anche la selezione di una singola azienda, le rotte dirette, il ruolo in sola lettura e la chiusura del menu da tastiera.
4. Verificare il registro in orizzontale, i dodici mesi e il pulsante «Registra incasso». Alternare «Nascondi menu» e «Mostra menu». Su telefono controllare lo spazio per la barra inferiore e i pulsanti mobili.

### STU-7.2 · Navigazione con zoom

Lo zoom può produrre larghezze frazionarie in pixel CSS. A 767,2 px la barra superiore deve essere già compatta. Fino a 767 px la barra inferiore la sostituisce e il pulsante di aggiunta resta sopra i comandi.

1. Con tutti i moduli visibili e la generazione dei Ricorrenti spenta, aprire Prima nota in Edge. Variare la larghezza e lo zoom intorno a 767 e 1000 px. Provare anche 766, 767,2, 768, 1000,2 e 1001 px.
2. Controllare che sia visibile una sola barra di navigazione e che «Altro» sia raggiungibile senza scorrere in orizzontale. Provare con e senza una finestra di dialogo aperta.
3. Dalla barra compatta aprire «Altro» e verificare Anagrafiche e Ricorrenti. Ripetere sulla pagina Ricorrenti e controllare che «Altro» indichi la sezione attiva.

Il test `node --test test/studio-shell.test.js` eseguito da `frontend` controlla le condizioni CSS, i selettori e l'ordine delle regole. La resa a zoom reale richiede la prova in Edge.

Le prove di sviluppo usano il browser a dimensioni simulate e dati dimostrativi. Restano separati il collaudo su 9809, i dispositivi fisici, la tastiera virtuale, Safari e la stampa delle ricevute. Vedere la [checklist](studio-migration-checklist.md).
