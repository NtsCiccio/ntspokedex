import { describe, expect, it } from "vitest";
import { localizePokemonName } from "@/lib/pokemonNames";

describe("localizePokemonName", () => {
  it("uses the display names from the map", () => {
    expect(localizePokemonName(772, "Type-null", "it")).toBe("Tipo Zero");
    expect(localizePokemonName(772, "Type-null", "en")).toBe("Type: Null");
    expect(localizePokemonName(29, "Nidoran-f", "en")).toBe("Nidoran♀");
  });

  it("falls back to the API name", () => {
    expect(localizePokemonName(1, "Bulbasaur", "it")).toBe("Bulbasaur");
  });
});
