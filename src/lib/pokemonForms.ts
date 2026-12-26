import type { PokemonForm, RegionalFormRegion } from "@/types/pokemon";

export interface RawVariety {
  is_default: boolean;
  pokemon: { name: string; url: string };
}

const REGIONAL_SUFFIX = /^(alola|galar|hisui|paldea)(?:-(.+))?$/;
const EXCLUDED_BREED = /(^|-)(totem|cap|zen)(-|$)/;

// Only the four regional form families belong to the collection; totem, cap
// and zen forms are game variants, not separate collectible forms.
export function parseRegionalForms(varieties: RawVariety[] | undefined): PokemonForm[] {
  if (!varieties || varieties.length === 0) return [];
  const baseName = (varieties.find((variety) => variety.is_default) ?? varieties[0]).pokemon.name;
  const seen = new Set<string>();
  const forms: PokemonForm[] = [];

  for (const variety of varieties) {
    if (variety.is_default) continue;
    const name = variety.pokemon?.name;
    if (typeof name !== "string" || !name.startsWith(`${baseName}-`)) continue;
    const suffix = name.slice(baseName.length + 1);
    const match = REGIONAL_SUFFIX.exec(suffix);
    if (!match) continue;
    if (match[2] && EXCLUDED_BREED.test(match[2])) continue;
    const region = match[1] as RegionalFormRegion;
    const breed = match[2] ?? "";
    const form = breed ? `${region}-${breed}` : region;
    if (seen.has(form)) continue;
    seen.add(form);
    forms.push({
      form,
      region,
      breed,
      key: `${baseName}_${form}`.replace(/-/g, "_"),
    });
  }

  return forms;
}

export function localizePokemonForm(
  speciesName: string,
  form: PokemonForm,
  language: string,
  regionLabel: string,
  breedLabel = form.breed.replace(/-/g, " "),
): string {
  const breed = form.breed && breedLabel ? ` (${breedLabel})` : "";
  if (language === "it") return `${speciesName} ${regionLabel}${breed}`;
  return `${regionLabel} ${speciesName}${breed}`;
}
