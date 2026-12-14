import { useQuery } from "@tanstack/react-query";
import { mapLimit } from "@/lib/concurrency";
import { fetchCardsForDex, fetchTcgCard } from "@/services/tcgdex";
import type { TcgCardDetail } from "@/types/tcgdex";

const DETAIL_CONCURRENCY = 4;

export function usePokemonCards(dexId: number | null, language: string, enabled: boolean) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["tcgCards", dexId, language],
    queryFn: async () => {
      if (dexId === null) return [];
      const briefs = await fetchCardsForDex(dexId, language);
      let failures = 0;
      const details = await mapLimit(briefs, DETAIL_CONCURRENCY, async (brief) => {
        try {
          return await fetchTcgCard(brief.id, language);
        } catch {
          failures += 1;
          return null;
        }
      });
      // one broken card must not hide the rest of the list
      if (failures > 0) console.error(`${failures} card(s) failed to load`);
      const loaded = details.filter((card): card is TcgCardDetail => card !== null);
      // every detail failing means the source is down, not that the Pokémon has no cards
      if (briefs.length > 0 && loaded.length === 0) throw new Error("no card details loaded");
      return loaded;
    },
    enabled: enabled && dexId !== null,
    staleTime: 1000 * 60 * 60 * 24,
    retry: 1,
  });

  return { cards: data ?? [], isLoading, isError, refetch };
}
