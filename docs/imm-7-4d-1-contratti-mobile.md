# IMM 7.4D.1 · Contratti e Canoni previsti su mobile

Quando il pannello dispone di 700 px o meno, ogni riga diventa una scheda con immobile, conduttore, periodo e importi. Le etichette seguono il mese, il filtro dei contratti e la lingua. In Canoni previsti, selezionando un proprietario, la quota resta espandibile e il totale distingue canone intero e quota prevista.

Lo stesso elemento HTML conserva intestazioni, ordine di lettura e comandi. Su schermo largo resta la tabella, con una larghezza minima per le colonne degli importi. Le regole per le schede si applicano solo a schermo. La stampa usa la tabella A4 orizzontale. Il Registro annuale mantiene le proprie viste.

## Verifica su TEST COLLAUDO · 9809

1. Verificare che la generazione dei Ricorrenti sia spenta. Aggiornare solo il frontend. Non sono necessarie migrazioni.
2. Controllare Contratti e Rendiconti → Canoni previsti a 320 × 700, 375 × 667 e 390 × 844. Nessuna intestazione deve coprire i dati. Usare Tab per raggiungere contratto e conduttore, aprirli e chiuderli senza salvare.
3. Cambiare mese, passare a Tutti i contratti e Cessati con arretrati, quindi tornare all’anno selezionato. In Canoni previsti filtrare un proprietario, espandere la quota e verificare i totali.
4. Confrontare in verticale e in orizzontale, in chiaro e scuro, con la tabella su tablet e PC. Verificare che il Registro mantenga i dodici mesi e che in stampa le intestazioni compaiano una volta per pagina senza etichette ripetute nelle celle.
5. Se necessario ripristinare il solo frontend di collaudo con il tag precedente e ricontrollare porta e generatore.
