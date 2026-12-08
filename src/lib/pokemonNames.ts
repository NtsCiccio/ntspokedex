// Display names that differ from the API slug (e.g. "Nidoran-f" → "Nidoran♀").
// Generated from PokeAPI's pokemon_species_names.csv; regenerate when new species are added.
const NAMES: Record<number, { en: string; it: string }> = {
  29: { en: "Nidoran♀", it: "Nidoran♀" },
  32: { en: "Nidoran♂", it: "Nidoran♂" },
  83: { en: "Farfetch’d", it: "Farfetch’d" },
  122: { en: "Mr. Mime", it: "Mr. Mime" },
  250: { en: "Ho-Oh", it: "Ho-Oh" },
  439: { en: "Mime Jr.", it: "Mime Jr." },
  474: { en: "Porygon-Z", it: "Porygon-Z" },
  669: { en: "Flabébé", it: "Flabébé" },
  772: { en: "Type: Null", it: "Tipo Zero" },
  785: { en: "Tapu Koko", it: "Tapu Koko" },
  786: { en: "Tapu Lele", it: "Tapu Lele" },
  787: { en: "Tapu Bulu", it: "Tapu Bulu" },
  788: { en: "Tapu Fini", it: "Tapu Fini" },
  865: { en: "Sirfetch’d", it: "Sirfetch’d" },
  866: { en: "Mr. Rime", it: "Mr. Rime" },
  984: { en: "Great Tusk", it: "Grandizanne" },
  985: { en: "Scream Tail", it: "Codaurlante" },
  986: { en: "Brute Bonnet", it: "Fungofurioso" },
  987: { en: "Flutter Mane", it: "Crinealato" },
  988: { en: "Slither Wing", it: "Alirasenti" },
  989: { en: "Sandy Shocks", it: "Peldisabbia" },
  990: { en: "Iron Treads", it: "Solcoferreo" },
  991: { en: "Iron Bundle", it: "Saccoferreo" },
  992: { en: "Iron Hands", it: "Manoferrea" },
  993: { en: "Iron Jugulis", it: "Colloferreo" },
  994: { en: "Iron Moth", it: "Falenaferrea" },
  995: { en: "Iron Thorns", it: "Spineferree" },
  1001: { en: "Wo-Chien", it: "Wo-Chien" },
  1002: { en: "Chien-Pao", it: "Chien-Pao" },
  1003: { en: "Ting-Lu", it: "Ting-Lu" },
  1004: { en: "Chi-Yu", it: "Chi-Yu" },
  1005: { en: "Roaring Moon", it: "Lunaruggente" },
  1006: { en: "Iron Valiant", it: "Eroeferreo" },
  1009: { en: "Walking Wake", it: "Acquecrespe" },
  1010: { en: "Iron Leaves", it: "Fogliaferrea" },
  1020: { en: "Gouging Fire", it: "Vampeaguzze" },
  1021: { en: "Raging Bolt", it: "Furiatonante" },
  1022: { en: "Iron Boulder", it: "Massoferreo" },
  1023: { en: "Iron Crown", it: "Capoferreo" },
};

export function localizePokemonName(id: number, fallback: string, language: string): string {
  const entry = NAMES[id];
  if (!entry) return fallback;
  return language === "it" ? entry.it : entry.en;
}
