import { describe, expect, it } from "vitest";
import { localizePokemonForm, parseRegionalForms, type RawVariety } from "@/lib/pokemonForms";

const variety = (name: string, isDefault = false): RawVariety => ({
  is_default: isDefault,
  pokemon: { name, url: "" },
});

describe("parseRegionalForms", () => {
  it("keeps alola, galar, hisui and paldea forms only", () => {
    const tauros = parseRegionalForms([
      variety("tauros", true),
      variety("tauros-paldea-combat-breed"),
      variety("tauros-paldea-blaze-breed"),
      variety("tauros-paldea-aqua-breed"),
    ]);
    expect(tauros.map((form) => form.form)).toEqual([
      "paldea-combat-breed",
      "paldea-blaze-breed",
      "paldea-aqua-breed",
    ]);
    expect(tauros[0]).toEqual({
      form: "paldea-combat-breed",
      region: "paldea",
      breed: "combat-breed",
      key: "tauros_paldea_combat_breed",
    });

    expect(
      parseRegionalForms([variety("vulpix", true), variety("vulpix-alola")]).map(
        (form) => `${form.form}:${form.key}`,
      ),
    ).toEqual(["alola:vulpix_alola"]);
    expect(
      parseRegionalForms([variety("meowth", true), variety("meowth-galar")]).map(
        (form) => form.form,
      ),
    ).toEqual(["galar"]);
    expect(
      parseRegionalForms([variety("typhlosion", true), variety("typhlosion-hisui")]).map(
        (form) => form.form,
      ),
    ).toEqual(["hisui"]);
  });

  it("excludes totem, cap and zen variants and unrelated forms", () => {
    const forms = parseRegionalForms([
      variety("pikachu", true),
      variety("pikachu-alola-cap"),
      variety("pikachu-rock-star"),
      variety("raticate-alola-totem"),
      variety("mimikyu-busted-totem"),
      variety("mimikyu-alola-zen"),
    ]);

    expect(forms).toEqual([]);
  });

  it("ignores varieties that do not start with the default species name", () => {
    const forms = parseRegionalForms([
      variety("pikachu", true),
      variety("raichu-alola"),
      variety("pikachu-alola"),
      variety("pikachu-alola"),
    ]);

    expect(forms.map((form) => form.form)).toEqual(["alola"]);
  });

  it("returns an empty list for missing varieties", () => {
    expect(parseRegionalForms(undefined)).toEqual([]);
    expect(parseRegionalForms([])).toEqual([]);
  });
});

describe("localizePokemonForm", () => {
  const form = { form: "hisui", region: "hisui" as const, breed: "", key: "typhlosion_hisui" };

  it("puts the region after the species in Italian and before it in English", () => {
    expect(localizePokemonForm("Typhlosion", form, "it", "di Hisui")).toBe("Typhlosion di Hisui");
    expect(localizePokemonForm("Typhlosion", form, "en", "Hisuian")).toBe("Hisuian Typhlosion");
  });

  it("appends the breed label when present", () => {
    const tauros = {
      form: "paldea-combat-breed",
      region: "paldea" as const,
      breed: "combat-breed",
      key: "tauros_paldea_combat_breed",
    };

    expect(localizePokemonForm("Tauros", tauros, "it", "di Paldea", "Razza Combattente")).toBe(
      "Tauros di Paldea (Razza Combattente)",
    );
    expect(localizePokemonForm("Tauros", tauros, "en", "Paldean", "Combat Breed")).toBe(
      "Paldean Tauros (Combat Breed)",
    );
  });

  it("falls back to a readable breed suffix when no translation is given", () => {
    const tauros = {
      form: "paldea-blaze-breed",
      region: "paldea" as const,
      breed: "blaze-breed",
      key: "tauros_paldea_blaze_breed",
    };

    expect(localizePokemonForm("Tauros", tauros, "it", "di Paldea")).toBe(
      "Tauros di Paldea (blaze breed)",
    );
  });
});
