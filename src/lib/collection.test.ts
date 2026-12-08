import assert from "node:assert/strict";
import test from "node:test";
import type { Pokemon } from "../types/pokemon.ts";
import { filterPokemon, parseOwnedIds } from "./collection.ts";

test("parseOwnedIds keeps integers and rejects invalid input", () => {
  assert.deepEqual(parseOwnedIds("[1,2,3]"), [1, 2, 3]);
  assert.deepEqual(parseOwnedIds('[1,"2",3.5,null]'), [1]);
  assert.deepEqual(parseOwnedIds("[1,1,2]"), [1, 2]);
  assert.deepEqual(parseOwnedIds("\uFEFF[4]"), [4]);
  assert.throws(() => parseOwnedIds("{}"));
  assert.throws(() => parseOwnedIds("not json"));
});

const bulbasaur: Pokemon = { id: 1, name: "Bulbasaur", sprite: "", types: ["grass"] };
const pikachu: Pokemon = { id: 25, name: "Pikachu", sprite: "", types: ["electric"] };
const list = [bulbasaur, pikachu];
const owned = new Set([1]);

test("filterPokemon filters by name, number and owned status", () => {
  assert.deepEqual(
    filterPokemon(list, "pika", "all", owned).map((p) => p.id),
    [25],
  );
  assert.deepEqual(
    filterPokemon(list, "25", "all", owned).map((p) => p.id),
    [25],
  );
  assert.deepEqual(
    filterPokemon(list, "", "owned", owned).map((p) => p.id),
    [1],
  );
  assert.deepEqual(
    filterPokemon(list, "", "missing", owned).map((p) => p.id),
    [25],
  );
  assert.deepEqual(
    filterPokemon(list, "  ", "all", owned).map((p) => p.id),
    [1, 25],
  );
});
