# Locazioni · Fase 6A · Situazione iniziale

## Scopo e limiti

La scheda per contratto riporta i pagamenti dal quaderno. Ogni mese ha il canone effettivo del piano, comprese variazioni ed eccezioni. Il riferimento è un testo breve, ad esempio “Quaderno 2026, pag. 8, riga 4”. Usare lo stesso riferimento per più mesi coperti dalla stessa ricevuta cartacea. Per un pagamento parziale o dubbio scegliere **Da verificare** e indicare il motivo.

L'apertura non emette ricevute, non avanza il contatore, non genera incassi in prima nota e non attribuisce denaro alle casse o ai proprietari. I rendiconti previsionali continuano a mostrare i canoni pattuiti. La cauzione mostrata è quella concordata. La custodia iniziale, le cauzioni già riscosse e i residui da versare appartengono alla Fase 6B.

## Preparazione

1. Prima di aggiornare il collaudo, salvare una copia ripristinabile del database di test. Distribuire insieme il backend e il frontend della stessa versione. Il sistema applica la migrazione 022 con PostgreSQL 18. Controllare l'azienda e usare soltanto dati fittizi.
2. In **Contratti → Nuovo contratto** indicare inizio effettivo, primo mese da gestire, eventuale fine e canone. Per un contratto riportato dal quaderno selezionare **Ricostruisci i pagamenti dal quaderno**. Il primo mese in Flussio proposto è gennaio 2027, modificabile prima del primo salvataggio. Il contratto e la bozza vengono salvati insieme. Senza questa opzione il contratto segue da subito il piano ordinario.
3. Per un contratto esistente aprire **Situazione iniziale**, scegliere il parco e cercare per conduttore, immobile o targa. Verificare anche codice IMM e periodo. Lo stesso conduttore può avere più contratti, anche cessati. Prima del primo salvataggio il registro esistente rimane invariato. Salvare subito una bozza vuota se occorre sospendere le mensilità storiche durante la verifica.
4. In bozza i mesi precedenti al passaggio e gli anticipi inseriti restano esclusi da incassi e arretrati. Le normali mensilità dal passaggio in avanti continuano a seguire il contratto. Una ricevuta Flussio valida prevale e rimane consultabile. I mesi gratuiti e fuori periodo sono esclusi.
5. Con **Pagato fino a** selezionare i mesi ancora da classificare entro la data indicata. Cambiare anno o semestre per togliere le eccezioni. Verificare quantità, importo e intervalli, inserire la fonte e premere **Pagato su carta**. Classificare gli altri mesi come **Da incassare** o **Da verificare**. Per un mese successivo già saldato scegliere **Pagato in anticipo**. Salvare la bozza prima di chiudere. Il filtro **Bozza** consente di riprenderla.
6. Il responsabile delle rettifiche apre la scheda salvata, controlla il riepilogo, espande i gruppi per confrontare i riferimenti e conferma. Risolvere prima le celle da classificare. Le sospensioni esplicite restano protette. Se il piano è cambiato ricontrollare le cifre e salvare di nuovo. Per modificare una scheda confermata occorrono verifica e motivo. Lo storico mostra operatore, data, valori precedenti e nuovi.
7. Per una bozza errata il responsabile può usare **Annulla bozza** con motivazione. I mesi senza ricevuta tornano al piano ordinario. La cancellazione della bozza non elimina il contratto. Il primo mese in Flussio è fisso dopo il primo salvataggio della scheda. Se è errato, annullare la bozza e ricrearla prima della conferma.

## Prova in un solo parco fittizio

Creare un box con due proprietari e un contratto senza scadenza dal 2022, primo mese gestito giugno 2024, canone 60 €, cauzione pattuita 120 €. Annotare saldi contanti, progressivo, movimenti e importi da versare prima della prova.

| Stato al passaggio di gennaio 2027 | Mesi | Importo |
| --- | ---: | ---: |
| Pagati sul quaderno | 28 | 1.680 € |
| Da incassare, giugno 2024 e ottobre 2026 | 2 | 120 € |
| Da verificare, dicembre 2026 | 1 | 60 € |
| Totale giugno 2024 – dicembre 2026 | 31 | 1.860 € |
| Anticipo separato, gennaio 2027 | 1 | 60 € |

- Ricaricare dopo la conferma. Confrontare cassa, ricevute, prima nota, contatore e saldi proprietari con i valori iniziali. Nessuno deve cambiare.
- Dal registro selezionare **P**, **A** e **?**. Verificare la fonte o il motivo. Il comando di incasso deve offrire giugno 2024. Dicembre sospeso e gennaio anticipato devono rimanere indisponibili anche selezionandoli direttamente.
- Rettificare dicembre come pagato sul quaderno. Registrare un nuovo incasso di 60 € per giugno 2024. Deve apparire una sola ricevuta con data attuale e competenza giugno 2024. Restano 60 € su ottobre 2026. Stornare il nuovo incasso e controllare che si riapra soltanto giugno.
- Provare segreteria, responsabile e sola lettura. Ripetere con un contratto cessato, un subentro, un mese gratuito e una variazione del canone. Cambiare azienda con la scheda aperta e verificare che la bozza non passi alla seconda azienda.

## Integrità e distribuzione

La migrazione 022 conserva la chiave unica per azienda, contratto e mese in `rental_paid_months`. Ogni mese coperto ha una sola origine, ricevuta o versione storica. Le nuove versioni in `rental_openings` si aggiungono alle precedenti. Il server ricontrolla azienda, ruolo, versione, date, importi e ricevute nella transazione. Conferme e incassi usano lo stesso blocco aziendale. Il nuovo invio della medesima richiesta restituisce la versione già salvata.

Dopo aver confermato pagamenti storici, evitare di riavviare il solo backend precedente sullo schema aggiornato. Quel codice identifica i pagamenti tramite il solo riferimento alla ricevuta. Per un ripristino coordinare la versione applicativa e la copia del database, conservando eventuali operazioni successive. La distribuzione in produzione è una decisione separata.
