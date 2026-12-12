# Product

<!-- impeccable:product-schema 1 -->

## Platform

desktop + android (Tauri 2)

## Users

Utente primario: collezionista (incluso il maintainer) che vuole tracciare la propria collezione Pokémon mentre gioca. L'app è open source e pubblicamente scaricabile: chiunque può usarla, senza account.

Contesti d'uso:

- Desktop (Windows, Linux, macOS): sessione di gioco o inventario, consultazione rapida.
- Android (telefono): consultazione al volo mentre si gioca, senza aprire il PC.

Fuori target: utenti che vogliono un social, scambi online o un Pokédex enciclopedico con tutte le meccaniche di gioco.

## Product Purpose

NTS Pokédex è un tracker personale veloce per sapere quali Pokémon sono posseduti e quali mancano, organizzati per generazione. Il successo è segnare o verificare lo stato della collezione in pochi secondi, senza account né servizi proprietari. Si differenzia da un sito Pokémon generico perché mette al centro il progresso personale e tiene i dati in locale, sotto il controllo dell'utente.

## Positioning

Un Pokédex leggero, locale-first e open source, orientato al tracking della collezione invece che alla sola consultazione.

## Operating Context

- App Tauri 2 con UI React/Vite; stesso codice per desktop e Android.
- Dati Pokémon e sprite da PokeAPI, carte TCG e prezzi da TCGdex, a runtime: serve rete per consultare, non per vedere la collezione.
- Collezione salvata sul dispositivo (`localStorage`, chiavi `ownedPokemon` e `ownedCards`).
- Backup e trasferimento manuale via export/import JSON e CSV.
- UI bilingue italiano/inglese (i18next, lingua sorgente: italiano).

## Capabilities and Constraints

Funzionalità attuali:

- Sfogliare per generazione, con barra di avanzamento e conteggio `posseduti/totali`.
- Cercare per nome o numero e filtrare per tutti / posseduti / mancanti, dentro la generazione attiva.
- Cercare anche fuori dalla generazione attiva: i risultati nelle altre generazioni vengono proposti con la generazione di appartenenza e un clic porta lì.
- Annullare l'ultima azione di massa ("Completa il set", import) da un avviso.
- Segnare o togliere un Pokémon dalla collezione (card o dettaglio).
- Dettaglio con tipi, statistiche base e navigazione precedente/successivo, in una modale grande.
- Scaricare i mancanti di una generazione come `.txt`, con nomi localizzati.
- "Completa il set": segna come posseduti tutti i mancanti della generazione attiva, dopo conferma.
- Export/import della collezione in JSON e CSV, con scelta della cartella.
- Avviso di nuova release: pulsante nell'header che apre la pagina Releases di GitHub.
- Build distribuite: Windows portable, Linux AppImage, macOS app universale, Android APK firmato.

Vincoli:

- Nessun account, nessun backend.
- Persistenza locale in `localStorage`: cancellare il profilo dell'app cancella la collezione.
- PokeAPI e TCGdex come fonti a runtime: nessuna cache offline dei dati.
- Binari non firmati (Windows, macOS): SmartScreen e Gatekeeper avvisano.
- Android non ha auto-update: si reinstalla l'APK.
- UI solo scura, nessun selettore tema.

## Brand Commitments

- Nome prodotto: "NTS Pokédex" / `ntspokedex` (nome tecnico).
- Progetto open source, repository pubblico.
- Nessun asset di brand, tono o vincolo visivo vincolante oltre a quanto sopra.

## Evidence on Hand

- Codice in questo repository (Tauri + React + TypeScript + Tailwind + shadcn).
- Dati e immagini da PokeAPI.
- Localizzazioni: `src/locales/it.json`, `src/locales/en.json`.
- Nessun testimonial, metrica utente, pricing o materiale marketing: non inventare numeri o claim.

## Product Principles

1. **Locale prima di tutto**: la collezione appartiene all'utente e resta sotto il suo controllo.
2. **Tracciamento rapido**: segnare e verificare deve costare il minimo numero di clic.
3. **Progresso leggibile**: lo stato per generazione si deve capire a colpo d'occhio.
4. **Affidabile e portabile**: export/import evita lock-in e rende i dati recuperabili.
5. **Open source, senza fronzoli**: funzionalità concrete prima di feature superflue.

## Accessibility & Inclusion

- UI in italiano e inglese.
- Buone pratiche di base: aria-label sui pulsanti icona, focus visibile, target touch almeno 40px su mobile.
- Nessun requisito formale (WCAG) dichiarato. Da confermare se serve.

## Decisions

Decisioni prese e perché. Se ne cambi una, aggiorna questa tabella nello stesso commit.

| #   | Decisione                                                             | Perché                                                                            | Conseguenza accettata                                                                                   |
| --- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | Tauri 2 invece di Electron o sito web                                 | binari piccoli, memoria bassa, stesso codice per desktop e Android                | ecosistema plugin più piccolo; alcune API vanno aggiunte come plugin                                    |
| 2   | `localStorage` invece di file o database                              | zero backend, zero migrazioni, salvataggio automatico banale                      | dati persi cancellando il profilo dell'app; il backup è l'export                                        |
| 3   | PokeAPI a runtime, dataset non incluso                                | dati sempre aggiornati e app leggera                                              | serve rete per consultare; nessun uso offline dei dati                                                  |
| 4   | Solo UI scura                                                         | una palette sola da mantenere e contrasto già verificato                          | niente tema chiaro per chi lo preferisce                                                                |
| 5   | Componenti shadcn/ui invece di widget ad hoc                          | coerenza visiva, accessibilità già curata                                         | niente CSS "una tantum" per nuovi controlli                                                             |
| 6   | i18next con italiano come lingua sorgente                             | stringhe nuove nascono in italiano, l'inglese segue                               | ogni stringa visibile passa da `t()`                                                                    |
| 7   | JSON e CSV come formati di scambio                                    | uno leggibile a macchina, uno apribile in foglio di calcolo                       | due parser da mantenere, entrambi testati                                                               |
| 8   | Azioni distruttive con conferma (import, completa il set)             | evitano di sovrascrivere la collezione per un clic sbagliato                      | un clic in più nelle azioni di massa                                                                    |
| 9   | Release tag-driven con GitHub Actions                                 | una release per tag `vX.Y.Z`, artefatti sempre uguali                             | il tag deve combaciare con la versione (la CI lo verifica)                                              |
| 10  | Nessun auto-update: avviso + link a GitHub                            | il portable Windows non si può aggiornare e Android richiede install manuale      | l'utente scarica a mano; nessuna chiave di firma update da custodire                                    |
| 11  | Windows portable `.exe` invece di installer                           | avvio senza installazione, niente UAC                                             | SmartScreen avvisa; niente auto-update né integrazione nel sistema                                      |
| 12  | Android solo `aarch64`                                                | build CI molto più corta, telefoni moderni sono arm64                             | niente APK per dispositivi arm32/x86                                                                    |
| 13  | Versione in 5 file allineata a mano                                   | un solo numero verificato dalla CI                                                | bump da ricordare in `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock` |
| 14  | Carte TCG da TCGdex, gratis e senza chiave                            | stampe e varianti in italiano senza backend né chiavi                             | copertura limitata ai set presenti su TCGdex; prezzi presi da Cardmarket                                |
| 15  | Possesso a due livelli: carta e variante                              | si può dire "ho la carta" senza scegliere quale variante                          | due liste (`ownedPokemon`, `ownedCards`); una variante posseduta implica la carta                       |
| 16  | Prezzi indicativi in EUR, nessun link esterno                         | l'app non promette valutazioni né assume responsabilità sul mercato               | l'utente verifica altrove; cambiare valuta è solo una preferenza da aggiungere                          |
| 17  | Dettaglio in modale grande, full-screen su telefono                   | lo stesso contenuto deve restare leggibile su desktop e sotto la safe area mobile | su desktop non si vede più la griglia ai lati della modale                                              |
| 18  | Una carta posseduta implica il Pokémon; l'ultima carta toglie il flag | spuntare le stampe non deve richiedere di segnare anche il Pokémon                | togliendo l'ultima stampa il Pokémon torna mancante anche se era stato segnato a mano                   |

## Roadmap

Ordinata per valore rispetto al costo. Non è un impegno: è la lista da cui si pesca.

**Prossimo (alto valore, basso costo)**

1. **Più collezioni** (una per gioco o per persona) con nome e switch.
2. **Salvataggio su file** oltre a `localStorage`, così cancellare il profilo non distrugge la collezione.
3. **Versione web** pubblicata su GitHub Pages: si usa dal browser senza installare.

**Successivo (valore alto, costo medio)**

4. **Altre lingue UI** (ES, DE, FR): i nomi dei Pokémon sono già localizzati da PokeAPI.
5. **Dataset offline** (nomi, tipi, sprite in cache) per l'uso senza rete.

**Dopo (costo alto o valore di nicchia)**

6. **Auto-update vero** con installer NSIS su Windows.
7. **Varianti** (shiny, forme regionali) come stato separato dal posseduto.

Fatte: annulla sulle azioni di massa, ricerca oltre la generazione attiva, riepilogo con percentuale e generazioni quasi complete (0.6.x); carte TCG con varianti e prezzi indicativi (0.8.0).

Scartate per ora: account e sincronizzazione cloud, scambi o social, meccaniche di gioco, statistiche competitive.
