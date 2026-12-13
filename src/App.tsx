import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { DataPanel } from "@/components/layout/DataPanel";
import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import { PokedexGrid } from "@/components/pokedex/PokedexGrid";
import { PokedexToolbar } from "@/components/pokedex/PokedexToolbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useGenerationStats } from "@/hooks/useGenerationStats";
import {
  cardIsOwned,
  clearCardsForDex,
  type ExportFormat,
  ownsAnyCard,
  parseCardDex,
  parseCollection,
  parseOwnedCards,
  parseOwnedIds,
  serializeCollection,
  toggleCardOwned,
  toggleVariantOwned,
} from "@/lib/collection";
import { downloadBlob } from "@/lib/download";

function loadOwnedIds(): number[] {
  try {
    return parseOwnedIds(localStorage.getItem("ownedPokemon") ?? "[]");
  } catch {
    // localStorage is user-editable: a corrupted value must not block startup
    return [];
  }
}

function withoutId(ids: Set<number>, id: number): Set<number> {
  if (!ids.has(id)) return ids;
  const next = new Set(ids);
  next.delete(id);
  return next;
}

function loadOwnedCards(): string[] {
  try {
    return parseOwnedCards(localStorage.getItem("ownedCards") ?? "[]");
  } catch {
    return [];
  }
}

// card id -> dex number: card ids are set-local, so the app cannot derive this later
function loadCardDex(): Record<string, number> {
  try {
    return parseCardDex(localStorage.getItem("ownedCardDex") ?? "{}");
  } catch {
    return {};
  }
}

export default function App() {
  const { t } = useTranslation();
  const [activeGen, setActiveGen] = useState("generation-i");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [ownedPokemon, setOwnedPokemon] = useState<Set<number>>(() => new Set(loadOwnedIds()));
  const [ownedCards, setOwnedCards] = useState<Set<string>>(() => new Set(loadOwnedCards()));
  const [cardDex, setCardDex] = useState<Record<string, number>>(loadCardDex);
  const [dataOpen, setDataOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    pokemon: number[];
    cards: string[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = useGenerationStats(ownedPokemon);
  const activeStat = stats.find((stat) => stat.name === activeGen);

  useEffect(() => {
    try {
      localStorage.setItem("ownedPokemon", JSON.stringify(Array.from(ownedPokemon)));
    } catch {
      // storage full or disabled: keep the in-memory state instead of crashing
    }
  }, [ownedPokemon]);

  useEffect(() => {
    try {
      localStorage.setItem("ownedCards", JSON.stringify(Array.from(ownedCards)));
    } catch {
      // storage full or disabled: keep the in-memory state instead of crashing
    }
  }, [ownedCards]);

  useEffect(() => {
    try {
      localStorage.setItem("ownedCardDex", JSON.stringify(cardDex));
    } catch {
      // storage full or disabled: keep the in-memory state instead of crashing
    }
  }, [cardDex]);

  // remember which Pokémon a print belongs to, so unmarking the Pokémon clears its cards too
  const rememberOwnedCards = useCallback((dexId: number, cardIds: string[]) => {
    setCardDex((prev) => {
      let next: Record<string, number> | null = null;
      for (const cardId of cardIds) {
        if (prev[cardId] === dexId) continue;
        next ??= { ...prev };
        next[cardId] = dexId;
      }
      return next ?? prev;
    });
  }, []);

  const toggleOwned = (id: number) => {
    const wasOwned = ownedPokemon.has(id);
    setOwnedPokemon(wasOwned ? withoutId(ownedPokemon, id) : new Set(ownedPokemon).add(id));
    // unmarking the Pokémon unmarks its prints: the cards tab must not stay half-owned
    if (wasOwned) setOwnedCards(clearCardsForDex(ownedCards, cardDex, id));
  };

  // one rule for both directions: the Pokémon follows its prints
  const applyCardChange = (dexId: number, next: Set<string>, cardIds: string[]) => {
    setOwnedCards(next);
    setOwnedPokemon((prev) =>
      ownsAnyCard(next, cardIds)
        ? prev.has(dexId)
          ? prev
          : new Set(prev).add(dexId)
        : withoutId(prev, dexId),
    );
  };

  const toggleOwnedCard = (dexId: number, cardId: string, cardIds: string[]) => {
    rememberOwnedCards(dexId, [cardId]);
    applyCardChange(dexId, toggleCardOwned(ownedCards, cardId), cardIds);
  };

  const toggleOwnedVariant = (
    dexId: number,
    cardId: string,
    variant: string,
    cardIds: string[],
  ) => {
    rememberOwnedCards(dexId, [cardId]);
    applyCardChange(dexId, toggleVariantOwned(ownedCards, cardId, variant), cardIds);
  };

  // legacy exports carry no card index: rebuild it from the prints as soon as they load
  const rememberLoadedCards = useCallback(
    (dexId: number, cardIds: string[]) => {
      const owned = cardIds.filter((cardId) => cardIsOwned(ownedCards, cardId));
      if (owned.length > 0) rememberOwnedCards(dexId, owned);
    },
    [ownedCards, rememberOwnedCards],
  );

  const markAllOwned = (ids: number[]) => {
    const previous = ownedPokemon;
    setOwnedPokemon(new Set([...previous, ...ids]));
    toast.success(t("complete_set_done", { total: ids.length }), {
      action: { label: t("undo"), onClick: () => setOwnedPokemon(previous) },
    });
  };

  const resetFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
  };

  const handleExport = async (format: ExportFormat) => {
    const contents = serializeCollection(Array.from(ownedPokemon), Array.from(ownedCards), format);
    const mime = format === "csv" ? "text/csv" : "application/json";
    const filename = `pokedex-export-${new Date().toISOString().split("T")[0]}.${format}`;
    const blob = new Blob([contents], { type: mime });

    const result = await downloadBlob(blob, filename);
    if (result === "saved") {
      toast.success(t("export_success"));
    } else if (result === "failed") {
      toast.error(t("download_error"));
    }
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      toast.error(t("import_error"));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const { pokemon, cards } = parseCollection(event.target?.result as string);
        // the panel shows the counts and asks for confirmation before replacing
        setPendingImport({ fileName: file.name, pokemon, cards });
      } catch {
        toast.error(t("import_error"));
      }
    };
    reader.onerror = () => toast.error(t("import_error"));
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    const previousPokemon = ownedPokemon;
    const previousCards = ownedCards;
    setOwnedPokemon(new Set(pendingImport.pokemon));
    setOwnedCards(new Set(pendingImport.cards));
    setPendingImport(null);
    setDataOpen(false);
    toast.success(t("import_success", { count: pendingImport.pokemon.length }), {
      action: {
        label: t("undo"),
        onClick: () => {
          setOwnedPokemon(previousPokemon);
          setOwnedCards(previousCards);
        },
      },
    });
  };

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={true}>
        <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
          <Toaster position="bottom-right" richColors />

          <Header searchTerm={searchTerm} onSearchChange={setSearchTerm} />

          <div className="flex flex-1 overflow-hidden">
            <Sidebar
              stats={stats}
              isLoading={statsLoading}
              isError={statsError}
              onRetry={() => refetchStats()}
              activeGen={activeGen}
              onGenChange={setActiveGen}
              onOpenData={() => setDataOpen(true)}
            />

            <main className="flex-1 overflow-y-auto bg-background pb-[env(safe-area-inset-bottom)]">
              <PokedexToolbar
                stat={activeStat}
                statusFilter={statusFilter}
                onStatusChange={setStatusFilter}
              />
              <div className="p-4 md:p-6">
                <PokedexGrid
                  activeGen={activeGen}
                  searchTerm={searchTerm}
                  statusFilter={statusFilter}
                  ownedPokemon={ownedPokemon}
                  onToggleOwned={toggleOwned}
                  ownedCards={ownedCards}
                  onToggleCard={toggleOwnedCard}
                  onToggleVariant={toggleOwnedVariant}
                  onCardsLoaded={rememberLoadedCards}
                  onMarkAllOwned={markAllOwned}
                  onGoToGeneration={setActiveGen}
                  onReset={resetFilters}
                />
              </div>
            </main>
          </div>
        </div>

        <input
          type="file"
          ref={fileInputRef}
          onChange={handleImport}
          accept=".json,.csv"
          className="hidden"
        />

        <DataPanel
          open={dataOpen}
          onOpenChange={(open) => {
            setDataOpen(open);
            if (!open) setPendingImport(null);
          }}
          pokemonCount={ownedPokemon.size}
          cardCount={new Set(Array.from(ownedCards, (key) => key.split("|")[0])).size}
          onExport={handleExport}
          onChooseFile={() => fileInputRef.current?.click()}
          pendingImport={
            pendingImport
              ? {
                  fileName: pendingImport.fileName,
                  pokemon: pendingImport.pokemon.length,
                  cards: pendingImport.cards.length,
                }
              : null
          }
          onConfirmImport={confirmImport}
          onCancelImport={() => setPendingImport(null)}
        />
      </SidebarProvider>
    </TooltipProvider>
  );
}
