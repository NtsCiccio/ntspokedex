import assert from "node:assert/strict";
import test from "node:test";
import { localizePokemonName } from "./pokemonNames.ts";

test("localizePokemonName uses display names from the map", () => {
  assert.equal(localizePokemonName(772, "Type-null", "it"), "Tipo Zero");
  assert.equal(localizePokemonName(772, "Type-null", "en"), "Type: Null");
  assert.equal(localizePokemonName(29, "Nidoran-f", "en"), "Nidoran♀");
});

test("localizePokemonName falls back to the API name", () => {
  assert.equal(localizePokemonName(1, "Bulbasaur", "it"), "Bulbasaur");
});
