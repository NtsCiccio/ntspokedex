# NTS Pokédex

Pokédex desktop per tenere traccia dei Pokémon posseduti, generazione per generazione. Dati da
[PokeAPI](https://pokeapi.co), collezione salvata in `localStorage` con import/export JSON.
Stack: Tauri 2, React 19, Vite 8, TanStack Query, Tailwind CSS 4, i18next (IT/EN).

## Sviluppo

```bash
npm ci
npm run tauri -- dev
```

Altri comandi:

```bash
npm test        # unit test (Vitest + Testing Library)
npm run test:watch   # test in watch mode
npm run build   # typecheck + build frontend
npm run tauri -- build   # app + bundle per la piattaforma corrente
```

## Release portable (GitHub Actions)

`CI` gira su ogni push verso `main`/`master` e su ogni pull request: test Vitest, build web e
`cargo check` dell'app Tauri. `Desktop builds` parte **solo** con un tag `v*` (o a mano da
**Actions → Run workflow**) e crea la release:

| Piattaforma | File                                         | Note                                                                                                                                       |
| ----------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Windows     | `ntspokedex-<version>-windows-x64.exe`       | exe singolo, nessuna installazione; richiede il runtime WebView2 (incluso in Windows 10/11); SmartScreen può avvisare perché non è firmato |
| Linux       | `ntspokedex-<version>-linux-x86_64.AppImage` | `chmod +x` e avvia; richiede `webkit2gtk-4.1` e, su alcune distro, `libfuse2`                                                              |
| macOS       | `ntspokedex-<version>-macos-universal.zip`   | `.app` universale (Intel + Apple Silicon), nessuna installazione; firma ad-hoc, non notarizzata                                            |

Per pubblicare:

```bash
# la versione in src-tauri/tauri.conf.json deve corrispondere al tag
git tag v0.2.1
git push origin v0.2.1
```

Con un run manuale i file finiscono solo negli artifact del run, senza release. Ogni release
include anche `SHA256SUMS.txt`. La build macOS ha firma ad-hoc
ma non è notarizzata: al primo avvio usa tasto destro → Apri, oppure
`xattr -dr com.apple.quarantine /percorso/ntspokedex.app`.

"Portable" qui significa nessuna installazione. La collezione resta nel profilo utente del
sistema (WebView2/WebKit), quindi per spostarla su un altro PC usa Esporta/Importa dall'app.
