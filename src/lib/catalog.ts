import { isBrowserPwa } from "./pwa";

// The PWA reads Pokémon data through its own server, which keeps a copy; the desktop and Android
// apps have no server by default and ask the public sources directly.
const local = isBrowserPwa();

export const POKEAPI_BASE = local ? "/catalog/pokeapi" : "https://pokeapi.co/api/v2";
export const TCGDEX_BASE = local ? "/catalog/tcgdex" : "https://api.tcgdex.net/v2";
export const SPRITES_BASE = local
  ? "/catalog/sprites"
  : "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";
