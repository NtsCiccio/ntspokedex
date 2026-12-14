import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { type GenerationMatch, MIN_SEARCH_LENGTH, searchSpecies } from "@/lib/search";
import { fetchAllGenerationsWithRegions, fetchSpeciesIndex } from "@/services/pokeapi";

/** Every species matching the term, with the generation it belongs to. */
export function useGlobalSearch(term: string): GenerationMatch[] {
  const species = useQuery({
    queryKey: ["species"],
    queryFn: fetchSpeciesIndex,
    staleTime: Number.POSITIVE_INFINITY,
    // the species index is ~120 kB: load it only when the user actually searches
    enabled: term.trim().length >= MIN_SEARCH_LENGTH,
  });
  // same key and query as the sidebar stats: the cache is shared, nothing is fetched twice
  const generations = useQuery({
    queryKey: ["generations"],
    queryFn: fetchAllGenerationsWithRegions,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const generationOf = useMemo(() => {
    const map = new Map<number, { id: number; name: string }>();
    for (const generation of generations.data ?? []) {
      for (const id of generation.speciesIds) {
        map.set(id, { id: generation.id, name: generation.name });
      }
    }
    return map;
  }, [generations.data]);

  return useMemo(() => {
    if (!species.data) return [];

    return searchSpecies(species.data, term).flatMap((entry) => {
      const generation = generationOf.get(entry.id);
      if (!generation) return [];
      return [{ ...entry, generationId: generation.id, generationName: generation.name }];
    });
  }, [species.data, generationOf, term]);
}
