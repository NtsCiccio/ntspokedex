import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { fetchAllGenerationsWithRegions } from "@/services/pokeapi";

export interface GenerationStat {
  id: number;
  name: string;
  region: string | null;
  total: number;
  owned: number;
}

export function useGenerationStats(ownedPokemon: Set<number>) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["generations"],
    queryFn: fetchAllGenerationsWithRegions,
    staleTime: Infinity,
  });

  const stats = useMemo<GenerationStat[]>(
    () =>
      (data ?? []).map((generation) => ({
        id: generation.id,
        name: generation.name,
        region: generation.region,
        total: generation.speciesIds.length,
        owned: generation.speciesIds.reduce(
          (count, id) => count + (ownedPokemon.has(id) ? 1 : 0),
          0,
        ),
      })),
    [data, ownedPokemon],
  );

  return { stats, isLoading, isError, refetch };
}
