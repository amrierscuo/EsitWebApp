# EsitWebApp

Applicazione web per controllare temperatura, umidità e ventilatore delle stanze di un edificio. In ogni stanza c'è una scheda ESP8266 con sensore DHT11, che comunica tramite AWS IoT.

- L'**amministratore** crea le stanze e le assegna agli utenti.
- L'**utente** vede i dati in tempo reale delle proprie stanze, imposta le soglie e comanda il ventilatore.

## Prova la demo

Serve [Node.js](https://nodejs.org/) 22.9 o successivo. Non servono AWS, schede o database: le schede sono simulate e i dati spariscono alla chiusura.

```
npm install
npm run demo
```

Apri <http://localhost:5000> ed entra con uno di questi account di prova:

| Ruolo | Email | Password |
|---|---|---|
| Amministratore | `admin` | `admin-demo` |
| Utente | `utente@example.com` | `utente-demo` |

La demo risponde solo dal computer su cui gira.

## Uso con le schede reali

1. Crea il database PostgreSQL con `schema.sql` e aggiungi un amministratore alla tabella `admin`. Una password inserita in chiaro viene cifrata al primo accesso.
2. Copia `.env.example` in `.env` e compila i valori.
3. Per ogni scheda, compila `configuration.h` con WiFi, indirizzo AWS IoT e certificati, poi carica lo sketch.
4. Avvia con `npm start`.

Lo storico viene letto da una tabella DynamoDB per scheda, che ha per nome il MAC senza i due punti (per esempio `84F3EB76E99B`).

Il collegamento con AWS non è stato riprovato dopo il passaggio alle librerie attuali. La demo e i test usano schede simulate.

## Struttura

| Percorso | Contenuto |
|---|---|
| `app.js` | Avvio e configurazione |
| `src/` | Server, query, password e collegamento alle schede |
| `views/`, `public/` | Pagine, stile e script del browser |
| `schede/` | Codice Arduino delle schede, una cartella per dispositivo |
| `test/` | Test automatici, da avviare con `npm test` |
