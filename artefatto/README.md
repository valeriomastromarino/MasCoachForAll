# Artefatto MasCoach (claude.ai)

Una pagina privata su claude.ai, da aprire anche dall'app Claude sul telefono o da installare come app sul computer,
per vedere al volo come stai e operare con gli allenamenti. I dati arrivano dal vivo dal tuo connettore MasCoach:
nel file non ci sono chiavi né dati personali.

- **Prontezza di oggi**: scheda colorata con la barra Recupero · Riduci · Pronto.
- **Oggi**: la seduta in programma con il profilo disegnato dai passi, "Chiedi al coach se va bene" e "Dettagli"
  (passi; Sposta e Cancella per quelle create dal coach). Senza seduta: "Chiedi al coach cosa fare".
- **Tre numeri**: HRV 7 gg (metodo Altini), sonno di stanotte, forma (TSB).
- **Prossimi giorni** (`calendario`): sedute ed eventi con profilo, passi, "Adatta con il coach"; per quelle del coach
  Sposta (`modifica_allenamento`) e Cancella (`cancella_allenamento`, doppia conferma); "Cancella le prove" (`cancella_prove`).
- **Ultime uscite** (`uscite`): le 3 più recenti, con "Analizza".
- **Coach**: sul telefono un foglio in basso con domande pronte, casella e microfono; da computer una colonna a destra.
  Risponde Claude con il tuo account, con il prompt del coach (`prompt-coach/prompt-pronto.txt`) e i 19 strumenti del
  connettore. Ogni scrittura su Intervals chiede conferma nella chat. La Scheda atleta la legge da quella salvata
  nell'app (`scheda_atleta`) oppure da quella salvata nella pagina; chat e scheda restano private nel tuo account.
  Domande a pulsanti, immagini, scelta del modello.
- **Voce**: il microfono detta il messaggio; la risposta a un messaggio dettato viene letta ad alta voce, e ogni
  risposta ha "Ascolta".
- **Installa app** (in alto, da computer): la pagina diventa un'app con la sua icona.
- Temi Auto / Day / Night (Auto segue claude.ai); aperta fuori da claude.ai mostra dati di esempio.

## Pubblicarla

In Claude Code (app desktop), nella cartella del progetto: **`/crea-artefatto`**.

Serve prima il connettore MasCoach su claude.ai (`/installa-mascoach`, passo 6) e il prompt con il tuo nome
(`node scripts/prompt-pronto.mjs --nome <Nome>`).

A mano, con lo strumento Artifact di Claude Code: pubblicare `artefatto/MasCoach-artefatto.html` (come `index.html`) con

- `files`: `coach-prompt.txt` = `prompt-coach/prompt-pronto.txt` (la pagina lo legge con `fetch`)
- `capabilities`: `mcp` con server `MasCoach` e i 19 strumenti (stato_di_oggi, andamento, storico, uscite,
  dettaglio_uscita, profilo_potenza, calendario, eventi, w_balance, fueling_log, libreria_allenamenti, piano_stagione,
  scheda_atleta, crea_allenamento, modifica_allenamento, cancella_allenamento, registra_carboidrati, salva_in_libreria,
  cancella_prove), `sample: {images: true}`, `db: {}`, `user: {}`, `dictation: {}`, `tts: {}`, `ui: {claims: "all"}`,
  `desktop: {}`
- Se dopo la pubblicazione in cima alla pagina compare uno stile base aggiunto dal server
  (`<!doctype html><html><head>…background:#fff…</head><body>`), toglierlo insieme al `</body></html>` finale.

Per aggiornarla (nuova versione della pagina o prompt cambiato) si ripubblica sullo stesso indirizzo, salvato in
`artefatto/indirizzo.txt` (non va su GitHub). Se in claude.ai mancano alcuni strumenti del connettore, ricollegare il
connettore MasCoach da Impostazioni → Connettori per aggiornarne l'elenco.
