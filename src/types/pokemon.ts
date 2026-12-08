export interface PokemonDetailResponse {
  id: number;
  name: string;
  height: number;
  weight: number;
  sprites: {
    front_default: string;
    other?: { "official-artwork": { front_default: string } };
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

export interface PokemonDetail {
  id: number;
  localizedName: string;
  sprite: string;
  types: string[];
  height: number;
  weight: number;
  stats: PokemonStat[];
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
  names: { language: { name: string }; name: string }[];
}

export interface TypeListResponse {
  results: { name: string; url: string }[];
}

export interface TypeDetailResponse {
  names: { language: { name: string }; name: string }[];
}
