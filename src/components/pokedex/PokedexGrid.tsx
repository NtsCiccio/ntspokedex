import { useQuery } from "@tanstack/react-query";
import { SearchX, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useGlobalSearch } from "@/hooks/useGlobalSearch";
import { useTypeTranslations } from "@/hooks/useTypeTranslations";
import { filterPokemon, missingPokemon } from "@/lib/collection";
import { downloadBlob } from "@/lib/download";
import { localizePokemonName } from "@/lib/pokemonNames";
import { outsideGeneration } from "@/lib/search";
import { fetchPokemonByGeneration } from "@/services/pokeapi";
import { OtherGenerationMatches } from "./OtherGenerationMatches";
import { PokemonCard } from "./PokemonCard";
import { PokemonDetailSheet } from "./PokemonDetailSheet";
import { PokemonSkeleton } from "./PokemonSkeleton";
import { StateMessage } from "./StateMessage";

interface Props {
  activeGen: string;
  searchTerm: string;
  statusFilter: string;
  ownedPokemon: Set<number>;
  onToggleOwned: (id: number) => void;
  ownedCards: Set<string>;
  onToggleCard: (dexId: number, cardId: string, cardIds: string[]) => void;
  onToggleVariant: (dexId: number, cardId: string, variant: string, cardIds: string[]) => void;
  onMarkAllOwned: (ids: number[]) => void;
  onGoToGeneration: (name: string) => void;
  onReset: () => void;
}

const SKELETON_KEYS = Array.from({ length: 24 }, (_, i) => `skeleton-${i}`);

export function PokedexGrid({
  activeGen,
  searchTerm,
  statusFilter,
  ownedPokemon,
  onToggleOwned,
  ownedCards,
  onToggleCard,
  onToggleVariant,
  onMarkAllOwned,
  onGoToGeneration,
  onReset,
}: Props) {
  const { t, i18n } = useTranslation();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["pokemon", activeGen],
    queryFn: () => fetchPokemonByGeneration(activeGen),
    staleTime: 1000 * 60 * 60,
  });

  const { data: typeTranslations } = useTypeTranslations();

  const filteredData = filterPokemon(data ?? [], searchTerm, statusFilter, ownedPokemon);
  // "missing" means not owned, regardless of the active search/status filters
  const missing = missingPokemon(data ?? [], ownedPokemon);

  const globalMatches = useGlobalSearch(searchTerm);
  const elsewhere = outsideGeneration(globalMatches, activeGen, statusFilter, ownedPokemon);

  const otherGenerationPanel =
    elsewhere.length > 0 ? (
      <OtherGenerationMatches matches={elsewhere} onGoToGeneration={onGoToGeneration} />
    ) : null;

  const downloadMissing = async () => {
    if (missing.length === 0) return;
    const names = missing.map((pokemon) =>
      localizePokemonName(pokemon.id, pokemon.name, i18n.language),
    );
    const blob = new Blob([names.join("\n")], { type: "text/plain" });
    const result = await downloadBlob(blob, `pokedex-missing-${activeGen}.txt`);
    if (result === "saved") {
      toast.success(t("download_success"));
    } else if (result === "failed") {
      toast.error(t("download_error"));
    }
  };

  const completeSet = () => {
    const missingIds = missing.map((pokemon) => pokemon.id);
    if (missingIds.length === 0) return;
    if (!window.confirm(t("complete_set_confirm", { total: missingIds.length }))) return;
    onMarkAllOwned(missingIds);
  };

  // filters changing under the open sheet close it; marking a Pokémon owned must not
  const previousFilters = useRef({ activeGen, searchTerm, statusFilter });
  useEffect(() => {
    const previous = previousFilters.current;
    const changed =
      previous.activeGen !== activeGen ||
      previous.searchTerm !== searchTerm ||
      previous.statusFilter !== statusFilter;
    previousFilters.current = { activeGen, searchTerm, statusFilter };
    if (changed) setSelectedId(null);
  }, [activeGen, searchTerm, statusFilter]);

  // 130px (not 135) keeps two columns at 320px even when a 15px scrollbar eats width
  const gridClasses =
    "grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3 pb-8 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:gap-4";

  if (isLoading) {
    return (
      <div className={gridClasses}>
        {SKELETON_KEYS.map((key) => (
          <PokemonSkeleton key={key} />
        ))}
      </div>
    );
  }

  if (isError || !data) {
    return (
      <StateMessage
        className="rounded-xl border border-dashed"
        icon={<TriangleAlert className="h-8 w-8 text-destructive" />}
        title={t("error_title")}
        hint={t("error_hint")}
        action={
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            {t("retry")}
          </Button>
        }
      />
    );
  }

  const trimmedSearch = searchTerm.trim().toLowerCase();

  if (filteredData.length === 0) {
    const hasFilters = trimmedSearch.length > 0 || statusFilter !== "all";

    return (
      <>
        {otherGenerationPanel}
        <StateMessage
          className="rounded-xl border border-dashed"
          icon={<SearchX className="h-8 w-8 text-muted-foreground" />}
          title={t("empty_title")}
          hint={t("empty_hint")}
          action={
            hasFilters && (
              <Button variant="outline" size="sm" onClick={onReset}>
                {t("reset_filters")}
              </Button>
            )
          }
        />
      </>
    );
  }

  const selectedIndex = filteredData.findIndex((pokemon) => pokemon.id === selectedId);
  const previous = selectedIndex > 0 ? filteredData[selectedIndex - 1] : null;
  const next =
    selectedIndex >= 0 && selectedIndex < filteredData.length - 1
      ? filteredData[selectedIndex + 1]
      : null;

  return (
    <>
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <Button size="sm" onClick={completeSet} disabled={missing.length === 0}>
          {t("complete_set")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={downloadMissing}
          disabled={missing.length === 0}
        >
          {t("download_missing")}
        </Button>
      </div>
      {otherGenerationPanel}
      <div className={gridClasses}>
        {filteredData.map((pokemon) => (
          <PokemonCard
            key={pokemon.id}
            pokemon={pokemon}
            isOwned={ownedPokemon.has(pokemon.id)}
            typeTranslations={typeTranslations}
            onSelect={() => setSelectedId(pokemon.id)}
            onToggleOwned={onToggleOwned}
          />
        ))}
      </div>

      <PokemonDetailSheet
        pokemonId={selectedId}
        isOpen={selectedId !== null}
        onClose={() => setSelectedId(null)}
        isOwned={selectedId !== null && ownedPokemon.has(selectedId)}
        onToggleOwned={onToggleOwned}
        ownedCards={ownedCards}
        onToggleCard={onToggleCard}
        onToggleVariant={onToggleVariant}
        position={selectedIndex >= 0 ? selectedIndex + 1 : 0}
        total={filteredData.length}
        onPrevious={previous ? () => setSelectedId(previous.id) : undefined}
        onNext={next ? () => setSelectedId(next.id) : undefined}
      />
    </>
  );
}
