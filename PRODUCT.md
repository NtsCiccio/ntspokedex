# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Utente primario: collezionista (incluso il maintainer) che vuole tracciare la propria collezione Pokémon mentre gioca. Il progetto è open source e pubblicamente installabile: chiunque può usare l'app per gestire la propria collezione in locale. Contesto d'uso tipico: consultazione rapida durante o attorno a una sessione di gioco, su desktop.

## Product Purpose

NTS Pokedex è un tracker personale veloce per sapere quali Pokémon sono posseduti e quali mancano, organizzati per generazione. Il successo è poter segnare/consultare lo stato della propria collezione in pochi secondi, senza account né dipendenze da servizi proprietari. Si differenzia da un sito Pokémon generico perché mette al centro il progresso personale (posseduti/mancanti per generazione) e mantiene i dati della collezione locali e controllabili dall'utente (import/export JSON).

## Positioning

Un Pokédex desktop leggero, locale-first e open source, orientato al tracking della collezione personale invece che alla sola consultazione di informazioni.

## Operating Context

- Uso su desktop tramite app Tauri con UI web (React/Vite).
- I dati informativi dei Pokémon (nomi, tipi, sprite, dettagli) vengono caricati da PokeAPI.
- La collezione "posseduti" è gestita localmente sul dispositivo dell'utente.
- L'utente può esportare e importare la collezione come file JSON per backup o trasferimento manuale.
- Lingua UI: italiano e inglese (i18next; lingua sorgente: italiano).

## Capabilities and Constraints

Funzionalità confermate (stato attuale):

- Sfogliare Pokémon per generazione.
- Cercare/filtrare Pokémon (es. tutti / catturati / mancanti).
- Visualizzare dettagli di un Pokémon.
- Marcare/unmarcare un Pokémon come posseduto.
- Esportare la collezione in JSON e importarla da JSON.
- Tema chiaro/scuro.

Vincoli confermati:

- Nessun account, nessun backend obbligatorio.
- Persistenza collezione in locale (attualmente `localStorage`).
- Dati Pokémon da PokeAPI.
- UI bilingue IT/EN.

Fatti aperti (non decisi):

- Una futura app Android è possibile come progetto/target separato; non è in scope per questo target di design.
- Nessuna decisione su sincronizzazione cloud, account o condivisione online.

## Brand Commitments

- Nome prodotto: "NTS Pokedex" / `ntspokedex` (nome tecnico package/binary).
- Progetto open source (repository pubblico).
- Nessun altro asset di brand, tono o vincolo visivo è stato dichiarato vincolante.

## Evidence on Hand

- Codice sorgente esistente in questo repository (Tauri + React + TypeScript + Tailwind/shadcn UI).
- Dati e immagini Pokémon provenienti da PokeAPI.
- File di localizzazione: `src/locales/it.json`, `src/locales/en.json`.
- Nessun testimonial, case study, metrica utente, pricing o materiale marketing reale fornito. Non inventare prove o claim.

## Product Principles

1. **Locale prima di tutto**: la collezione appartiene all'utente, funziona senza account e resta sotto il suo controllo.
2. **Tracciamento rapido**: segnare e verificare "posseduto/mancante" deve richiedere il minimo sforzo.
3. **Chiarezza sul progresso**: lo stato della collezione per generazione deve essere leggibile a colpo d'occhio.
4. **Affidabile e portabile**: import/export JSON evita lock-in e rende i dati recuperabili.
5. **Open source, senza fronzoli**: funzionalità concrete prima di feature superflue.

## Accessibility & Inclusion

- UI disponibile in italiano e inglese.
- Nessun requisito di accessibilità specifico aggiuntivo è stato dichiarato (oltre alle buone pratiche standard del web). Da confermare se servono target specifici (es. contrasto/WCAG).
