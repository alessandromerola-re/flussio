# Studio — fondazioni STU-1

Stato del 31 dicembre 2026: fondazioni implementate sul riferimento funzionale di [STU-0](studio-functional-inventory.md). La [checklist](studio-migration-checklist.md) separa il lavoro concluso dalle successive migrazioni e dal collaudo NAS.

Per la successiva integrazione nell’applicazione e i due nuovi simboli del tema vedere [navigazione e tema STU-2](studio-shell.md).

## Cosa cambia in STU-1

- `AppIcon` usa 70 SVG ufficiali Phosphor Duotone locali; gli alias esistenti, `size`, `className` e il fallback rimangono compatibili. Le pagine che già usano il componente ricevono le nuove icone.
- Il default browser/app diventa il monogramma a tre tratti bianchi su petrolio `#087B77`, ricostruito dal riferimento allegato. Favicon SVG/ICO, PNG 16/32, Apple Touch 180 e manifest 192/512 derivano da un solo SVG.
- Le icone aziendali disponibili hanno precedenza per singola variante. Una variante assente o un file perso ricade sul default; non vengono modificati upload o metadati aziendali. Il logo resta separato.
- Sono disponibili token e primitive Studio per pulsanti, campi, badge, card, modali e allegati. I colori sono dedicati ai due temi, con focus visibile, target da 44 px e rispetto del movimento ridotto. La stampa forza colori leggibili su carta.

Il CSS delle primitive è isolato: questa PR non sostituisce shell, pagine o regole applicative e non attiva il tema scuro sull'interfaccia legacy. Il selettore globale, la navigazione e il login Studio appartengono a STU-2. Non sono previste nuove dipendenze runtime né migrazioni dati.

## Uso nelle prossime migrazioni

Importare `studio-tokens.css` e `studio-components.css` per la superficie migrata; applicare `studio-surface` al contenitore e `data-studio-theme="light"` oppure `"dark"` al relativo ambito. I componenti si importano da `src/components/studio/index.js`.

`studioTheme.js` centralizza la chiave `flussio_studio_theme_v1`, lettura, scrittura e inizializzazione. Gli helper tollerano storage non disponibile. Il cambio tema modifica l'attributo del contenitore, senza cambiare chiavi React o rimontare form. `studioThemeHeadScript()` prepara l'inizializzazione prima del disegno della pagina; durante STU-1 viene usata solo nel documento di verifica.

`StudioModal` riusa la modale esistente e la sua gestione di focus, Escape e scroll. `StudioMovementAttachments` e `StudioAttachmentPreview` riusano i controlli esistenti; `StudioAttachmentList` è solo presentazionale e lascia al chiamante richieste, upload, download, permessi ed errori. Le etichette sono passate dal chiamante: la migrazione delle pagine deve continuare a usare la traduzione IT/EN esistente.

## Tavola locale per verifica

Dal percorso `frontend`, installare le dipendenze con `npm ci` e avviare `npm run dev`. Aprire `/dev/studio.html` sull'indirizzo indicato da Vite. La tavola è fuori dal routing applicativo e dal build input di produzione: usa dati dimostrativi, non effettua operazioni contabili e non chiama le API del gestionale.

Contiene azioni, campi, badge, elenco delle 70 icone, allegati con stati vuoto/caricamento/errore, modale e anteprima annidata. La preferenza del tema sopravvive al reload; i dati dimostrativi dei form ripartono dai valori iniziali al reload. La gestione della lingua importata resta quella dell'app esistente: la tolleranza allo storage negato è verificata sugli helper del tema, non sull'intera applicazione.

## Asset e manutenzione

Le istruzioni per rigenerare il marchio sono in [README-branding.md](../frontend/scripts/README-branding.md). `node frontend/scripts/generate-branding.mjs --check` verifica che i derivati siano aggiornati. La sorgente è `frontend/public/branding/studio-v1/mark.svg`; i metadati frontend/backend sono generati dalla stessa definizione.

Gli SVG operativi, la provenienza e la licenza sono in `frontend/src/icons/studio`. Per rigenerare il JSX: `node frontend/scripts/generate-studio-icons.mjs`. La licenza è inclusa anche in `frontend/public/licenses/phosphor-icons-MIT.txt`, copiato nel pacchetto prodotto. La build Docker copia gli asset pubblici; Nginx serve il manifest con MIME corretto e restituisce 404 per asset branding mancanti.

## Verifiche e limiti

Verificati localmente suite Node e DOM del frontend, test HTTP del branding senza database, generazione degli asset e build Vite. I conteggi finali e il risultato della suite completa backend/PostgreSQL e delle build Docker sono riportati nella PR, che costituisce il verbale della verifica sul commit consegnato.

Verifica browser della tavola a 1440×1000, 820×1180 e 390×844, con entrambi i temi, senza overflow orizzontale osservato. Controllati conservazione dei campi al cambio tema, bozza della modale, anteprima annidata, Escape e ripristino del focus, stati allegati e persistenza della preferenza. La login legacy carica i nuovi riferimenti alle icone. Non sono stati verificati dispositivi fisici, Safari iOS, aggiunta alla Home, stampa fisica o installazioni NAS; questi punti rimangono nella checklist del collaudo. Nessun deploy effettuato.
