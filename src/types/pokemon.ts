export interface PokemonDetailResponse {
  id: number;
  name: string;
  height: number;
  weight: number;
  sprites: {
    front_default: string;
    front_shiny?: string;
    other?: {
      "official-artwork"?: { front_default: string; front_shiny?: string };
    };
  };
  types: { slot: number; type: { name: string; url: string } }[];
  stats: { base_stat: number; stat: { name: string } }[];
}

export interface Pokemon {
  id: number;
  name: string;
  sprite: string;
  types: string[];
}

export interface PokemonStat {
  name: string;
  value: number;
}

export type RegionalFormRegion = "alola" | "galar" | "hisui" | "paldea";

export interface PokemonForm {
  form: string;
  region: RegionalFormRegion;
  breed: string;
  key: string;
}

export interface PokemonDetail {
  id: number;
  localizedName: string;
  sprite: string;
  shinySprite?: string;
  types: string[];
  height: number;
  weight: number;
  stats: PokemonStat[];
  forms?: PokemonForm[];
}

export interface GenerationWithRegion {
  id: number;
  name: string;
  region: string | null;
  speciesIds: number[];
}

export interface GenerationListResponse {
  results: { name: string; url: string }[];
}

export interface GenerationDetailResponse {
  pokemon_species: { name: string; url: string }[];
  main_region?: { name: string };
}

export interface PokemonSpeciesResponse {
  name?: string;
  names: { language: { name: string }; name: string }[];
  varieties?: {
    is_default: boolean;
    pokemon: { name: string; url: string };
  }[];
}

export interface TypeListResponse {
  results: { name: string; url: string }[];
}

export interface TypeDetailResponse {
  names: { language: { name: string }; name: string }[];
  pokemon?: { slot: number; pokemon: { name: string; url: string } }[];
}
