# IMM 7.1E · Cruscotto e quadratura

## Accesso

La voce Locazioni apre il cruscotto per il responsabile delle rettifiche con gestione della cassa. Gli altri utenti entrano nel registro e conservano le proprie abilitazioni. I percorsi diretti sono `/real-estate/rentals/overview` e `/real-estate/rentals/register`. La data aziendale guida i controlli, indipendentemente dall’anno o dai filtri del registro. Aggiorna rilegge l’intero quadro.

## Criteri di lettura

- Le consegne pendenti sono già incluse nei contanti del custode. Il dettaglio apre la consegna selezionata e richiede un conteggio indipendente.
- Le proprietà da completare usano le quote attive nel mese corrente. I sospesi senza quote riguardano il riparto degli incassi per le rispettive mensilità.
- Le scadenze comprendono oggi e i successivi 30 giorni. Gli arretrati dei cessati escludono il mese corrente, i mesi sospesi e i contratti anomali.
- Lo storico comprende i quaderni in bozza o da verificare e i saldi in bozza. Una ricevuta valida prevale sul mese del quaderno.

## Controllo contabile

La verifica riguarda l’intera azienda e i soli fondi delle locazioni. I tre valori devono concordare per conto, al centesimo.

1. Dai canoni lordi e dalle cauzioni ricevute si sommano i residui iniziali confermati. Si sottraggono storni, restituzioni, spese e versamenti. Ogni uscita entra una volta anche se riguarda più ricevute.
2. Il residuo corrente somma i saldi dei documenti validi. Espandere la riga per vedere conto, custode, somme riservate e documento.
3. Il riscontro di prima nota somma le entrate e sottrae le uscite effettivamente attribuite ai conti sui movimenti di locazione. Si aggiungono soltanto i residui iniziali confermati come già inclusi nel saldo. Si verificano anche codice, riferimento, tipo, verso, importo e conto. Il saldo complessivo del conto può comprendere movimenti estranei alle locazioni.

Gli scostamenti sono sommati in valore assoluto per conto. Errori di collegamento possono richiedere verifica anche a scostamento monetario zero. Il pareggio contabile non certifica il contante fisico. Per contarne i tagli usare Cassa.

## Collaudo 9809

Aggiornare insieme frontend e backend della stessa revisione. Nessuna migrazione aggiuntiva. Per il primo controllo lasciare invariati i dati.

- Con il campione della 7.1D verificare 780 € di ricevute valide dopo gli storni, 75 € di spese, 120 € di cauzioni restituite e 110 € di versamenti. Attesi 415 € in cassa e 60 € in banca, a parità di registrazioni. I saldi iniziali già esauriti hanno effetto netto zero.
- Aprire un canone, una spesa, una cauzione e il residuo in custodia. Controllare i riferimenti in prima nota. Filtrare per conto e tornare al totale.
- Verificare che un operatore non riceva il campo `rental_postings` e che il percorso del cruscotto lo riporti al registro. Provare una consegna tra due persone solo su dati predisposti per il collaudo.
- Per simulare scarti usare i test automatici. Evitare rettifiche sui dati di collaudo solo per provocare un errore.
