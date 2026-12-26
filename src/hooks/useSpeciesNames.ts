import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { localizePokemonName } from "@/lib/pokemonNames";
import { fetchSpeciesIndex } from "@/services/pokeapi";

/** Name of a species, or its number until the index is loaded (or when it cannot be). */
export function useSpeciesNames(language: string, enabled: boolean): (dexId: number) => string {
  const { data } = useQuery({
    // same key as the global search: the index is downloaded once
    queryKey: ["species"],
    queryFn: fetchSpeciesIndex,
    staleTime: Number.POSITIVE_INFINITY,
    enabled,
  });
  const names = useMemo(() => new Map(data?.map((entry) => [entry.id, entry.name])), [data]);
  return useCallback(
    (dexId) => {
      const name = names.get(dexId);
      return name ? localizePokemonName(dexId, name, language) : `#${dexId}`;
    },
    [names, language],
  );
}
