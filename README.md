# NTS Pokédex

Un Pokédex desktop per tenere traccia della propria collezione: quali Pokémon hai, quali ti
mancano e a che punto sei generazione per generazione.

Niente account, niente cloud, niente pubblicità. L'app gira sul tuo computer, i dati dei Pokémon
arrivano da [PokeAPI](https://pokeapi.co) e la tua collezione resta salvata in locale.

## Cosa puoi fare

- **Sfogliare per generazione** — dalla prima alla nona, con il progresso di ogni generazione
  sempre visibile nella barra laterale.
- **Cercare e filtrare** — per nome o numero, e filtrare tra tutti, posseduti e mancanti.
- **Segnare i posseduti** — un clic sulla card (o dal dettaglio) per aggiungere o togliere un
  Pokémon dalla collezione.
- **Vedere i dettagli** — tipi, statistiche base e navigazione rapida al Pokémon precedente o
  successivo.
- **Carte TCG** — nel dettaglio di ogni Pokémon, tutte le sue stampe con set, rarità, varianti
  segnabili e prezzo indicativo in euro.
- **Scaricare i mancanti** — per ogni generazione, un file `.txt` con i soli nomi dei Pokémon che
  non possiedi, già nella lingua dell'interfaccia.
- **Esportare e importare** — backup e trasferimento di Pokémon e carte in **JSON**, o dei soli
  Pokémon in **CSV**, con scelta della cartella in cui salvare.
- **Italiano e inglese** — l'interfaccia segue la lingua scelta e la ricorda al riavvio.

## Come funziona

Le generazioni sono nella barra laterale, con una barra di avanzamento e il conteggio
`posseduti/totali`. La griglia mostra i Pokémon della generazione attiva; da qui puoi cercare,
filtrare e segnare ciò che hai. Il totale della collezione è sempre in fondo alla barra laterale.

La collezione viene salvata automaticamente sul dispositivo a ogni modifica. Non c'è niente da
premere per salvare.

## I tuoi dati

- La collezione è salvata **solo sul tuo computer**, nel profilo dell'app.
- Non viene inviato nulla a server tuoi o di terzi: non esistono account né sincronizzazione.
- I dati e le immagini dei Pokémon vengono richiesti a PokeAPI, quindi serve una connessione a
  internet per consultare il Pokédex. La collezione, invece, è disponibile anche senza rete.
- Per non perdere la collezione, usa **Esporta** e conserva il file. **Importa** lo ripristina o
  lo sposta su un altro computer.
- Se cambi computer o cancelli il profilo dell'app, la collezione locale può andare persa: il file
  esportato è il tuo backup.

## Download e installazione

Le versioni pronte all'uso sono nella pagina **Releases** del repository. Sono portable: non
serve installare nulla.

| Piattaforma | File                                         | Note                                                                                                                                                                         |
| ----------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows     | `ntspokedex-<version>-windows-x64.exe`       | exe singolo; richiede WebView2, già incluso in Windows 10/11. SmartScreen può avvisare perché l'eseguibile non è firmato                                                     |
| Linux       | `ntspokedex-<version>-linux-x86_64.AppImage` | `chmod +x` e avvia; richiede `webkit2gtk-4.1` e, su alcune distro, `libfuse2`                                                                                                |
| macOS       | `ntspokedex-<version>-macos-universal.zip`   | app universale Intel + Apple Silicon. Firma ad-hoc non notarizzata: al primo avvio usa tasto destro → Apri, oppure `xattr -dr com.apple.quarantine /percorso/ntspokedex.app` |

Ogni release include anche `SHA256SUMS.txt` per verificare i file scaricati.

## Dati e crediti

- Dati, sprite e informazioni dei Pokémon: [PokeAPI](https://pokeapi.co).
- Carte TCG e prezzi indicativi: [TCGdex](https://tcgdex.dev), con dati da Cardmarket e TCGplayer.
  I prezzi possono non riflettere il valore reale.
- Pokémon e nomi correlati sono marchi di Nintendo, Creatures Inc. e GAME FREAK Inc. Questo è un
  progetto amatoriale, non affiliato né approvato da Nintendo o da The Pokémon Company.
