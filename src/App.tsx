import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Header } from "@/components/layout/Header";
import { type PendingImport, SettingsSheet } from "@/components/layout/SettingsSheet";
import { SharingDialog } from "@/components/layout/SharingDialog";
import { Sidebar } from "@/components/layout/Sidebar";
import { PokedexGrid } from "@/components/pokedex/PokedexGrid";
import { PokedexToolbar } from "@/components/pokedex/PokedexToolbar";
import { Button } from "@/components/ui/button";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCollections } from "@/hooks/useCollections";
import { useGenerationStats } from "@/hooks/useGenerationStats";
import { type SyncController, useSync } from "@/hooks/useSync";
import { type StatusFilter, serializeOwnedIds } from "@/lib/collection";
import { getActiveCollectionId, getCollectionState, getCollections } from "@/lib/collectionDb";
import { type ImportMode, importWithBackup, prepareImport } from "@/lib/collectionImport";
import type { PokemonTarget, WishlistKind } from "@/lib/collectionModel";
import { buildCollectionExport, type CollectionExportV2 } from "@/lib/collectionTransfer";
import { collectionView, targetKey } from "@/lib/collectionView";
import { downloadBlob } from "@/lib/download";
import { inviteFromHash } from "@/lib/invite";
import { newId } from "@/lib/utils";
import type { TcgCardDetail } from "@/types/tcgdex";

interface PendingImportState extends PendingImport {
  document: CollectionExportV2;
}

function today(): string {
  return new Date().toISOString().split("T")[0];
}

export default function App() {
  const { t } = useTranslation();
  const [activeGen, setActiveGen] = useState("generation-i");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [invite] = useState(() => inviteFromHash(window.location.hash));
  const [settingsOpen, setSettingsOpen] = useState(invite !== "");
  const [sharingOpen, setSharingOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImportState | null>(null);
  const [backupTotals, setBackupTotals] = useState({ pokemon: 0, cards: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const syncRef = useRef<SyncController | null>(null);
  const handleLocalChange = useCallback(() => syncRef.current?.notifyLocalChange(), []);

  const {
    ready,
    loadFailed,
    retry: retryLoad,
    reload,
    collections,
    activeCollectionId,
    state,
    selectCollection,
    createCollection,
    renameCollection,
    deleteCollection,
    togglePokemon,
    setPokemonMany,
    toggleCard,
    toggleVariant,
    setCardQuantity,
    completeCardDex,
    toggleWishlist,
    replaceAll,
  } = useCollections({ onLocalChange: handleLocalChange });
  const sync = useSync({ ready, onDataChanged: reload });
  syncRef.current = sync;

  const view = useMemo(() => collectionView(state), [state]);
  const stateRef = useRef(state);
  stateRef.current = state;
  // card details are loaded only in the sheet: remember their dex list for rule 12
  const cardDexRef = useRef(new Map<string, { dexIds: number[]; incomplete: boolean }>());

  const {
    stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = useGenerationStats(view.ownedPokemon);
  const activeStat = stats.find((stat) => stat.name === activeGen);

  useEffect(() => {
    // the code is single use: do not leave it in the address bar or in a bookmark
    if (invite) window.history.replaceState(null, "", window.location.pathname);
  }, [invite]);

  useEffect(() => {
    if (!settingsOpen) return;
    let cancelled = false;
    const run = async () => {
      try {
        const list = await getCollections();
        const states = await Promise.all(
          list.map((collection) => getCollectionState(collection.id)),
        );
        if (cancelled) return;
        setBackupTotals({
          pokemon: states.reduce((sum, item) => sum + item.pokemon.length, 0),
          cards: states.reduce((sum, item) => sum + item.cards.length, 0),
        });
      } catch (error) {
        console.error("failed to count collections for backup", error);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [settingsOpen]);

  const rememberLoadedCards = useCallback(
    (dexId: number, cards: TcgCardDetail[]) => {
      const loaded = new Map<string, number[]>();
      for (const card of cards) {
        const apiDexIds = card.dexId?.filter((id) => Number.isInteger(id) && id > 0) ?? [];
        const dexIds = apiDexIds.length > 0 ? apiDexIds : [dexId];
        cardDexRef.current.set(card.id, { dexIds, incomplete: apiDexIds.length === 0 });
        // The fallback dex id keeps new entries usable, but only API data completes legacy entries.
        if (apiDexIds.length > 0) loaded.set(card.id, apiDexIds);
      }
      const current = stateRef.current;
      for (const entry of current.cards) {
        if (!entry.dexIdsIncomplete) continue;
        const dexIds = loaded.get(entry.cardId);
        if (!dexIds) continue;
        void completeCardDex(
          {
            cardId: entry.cardId,
            variant: entry.variant,
            language: entry.language,
            condition: entry.condition,
          },
          dexIds,
        );
      }
    },
    [completeCardDex],
  );

  const lookupCardDex = (dexId: number, cardId: string) =>
    cardDexRef.current.get(cardId) ?? { dexIds: [dexId], incomplete: true };

  const toggleOwned = (id: number) => {
    void togglePokemon({ dexId: id, form: "", shiny: false }, !view.ownedPokemon.has(id));
  };

  const handleToggleCard = (dexId: number, cardId: string) => {
    const { dexIds, incomplete } = lookupCardDex(dexId, cardId);
    void toggleCard(cardId, dexIds, incomplete);
  };

  const handleToggleVariant = (dexId: number, cardId: string, variant: string) => {
    const { dexIds, incomplete } = lookupCardDex(dexId, cardId);
    void toggleVariant(cardId, variant, dexIds, incomplete);
  };

  const handleSetCardQuantity = (
    dexId: number,
    cardId: string,
    variant: string,
    quantity: number,
  ) => {
    const { dexIds, incomplete } = lookupCardDex(dexId, cardId);
    void setCardQuantity(cardId, variant, quantity, dexIds, incomplete);
  };

  const markAllOwned = (ids: number[]) => {
    const targets: PokemonTarget[] = ids.map((dexId) => ({ dexId, form: "", shiny: false }));
    void setPokemonMany(targets, true).then((saved) => {
      if (!saved) return;
      toast.success(t("complete_set_done", { total: ids.length }), {
        action: {
          label: t("undo"),
          onClick: () => {
            void setPokemonMany(targets, false);
          },
        },
      });
    });
  };

  const handleTogglePokemonTarget = useCallback(
    (target: PokemonTarget, owned: boolean) => {
      void togglePokemon(target, owned);
    },
    [togglePokemon],
  );

  const handleToggleWishlist = useCallback(
    (kind: WishlistKind, itemKey: string, present: boolean) => {
      void toggleWishlist(kind, itemKey, present);
    },
    [toggleWishlist],
  );

  const resetFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
  };

  const buildCurrentExport = useCallback(async (): Promise<CollectionExportV2> => {
    const list = await getCollections();
    const bundles = await Promise.all(
      list.map(async (collection) => ({
        collection,
        state: await getCollectionState(collection.id),
      })),
    );
    return buildCollectionExport(bundles, await getActiveCollectionId());
  }, []);

  const handleExport = async (format: "json" | "csv") => {
    try {
      if (format === "csv") {
        const contents = serializeOwnedIds(Array.from(view.ownedPokemon), "csv");
        const blob = new Blob([contents], { type: "text/csv" });
        const result = await downloadBlob(blob, `pokedex-export-${today()}.csv`);
        if (result === "saved") toast.success(t("export_success"));
        else if (result === "failed") toast.error(t("download_error"));
        return;
      }
      const document = await buildCurrentExport();
      const blob = new Blob([JSON.stringify(document, null, 2)], { type: "application/json" });
      const result = await downloadBlob(blob, `pokedex-backup-${today()}.json`);
      if (result === "saved") toast.success(t("export_success"));
      else if (result === "failed") toast.error(t("download_error"));
    } catch (error) {
      console.error("failed to export collection data", error);
      toast.error(t("storage_error"));
    }
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // a full backup of a large card collection is several MB and must stay restorable
    if (file.size > 32 * 1024 * 1024) {
      toast.error(t("import_error"));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const { document, legacy } = prepareImport(event.target?.result as string, {
          id: newId(),
          name: t("collection_default_name"),
          order: 0,
        });
        setPendingImport({
          fileName: file.name,
          legacy,
          document,
          collections: document.collections.length,
          pokemon: document.collections.reduce((sum, item) => sum + item.pokemon.length, 0),
          cards: document.collections.reduce((sum, item) => sum + item.cards.length, 0),
        });
      } catch {
        toast.error(t("import_error"));
      }
    };
    reader.onerror = () => toast.error(t("import_error"));
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const confirmImport = async (mode: ImportMode) => {
    if (!pendingImport) return;
    try {
      const result = await importWithBackup(pendingImport.document, mode, {
        buildCurrentDocument: buildCurrentExport,
        download: downloadBlob,
        replaceAll,
        date: today(),
      });
      if (result.status === "backup-failed") {
        toast.error(t("download_error"));
        return;
      }
      if (result.status !== "imported") return;
      setPendingImport(null);
      setSettingsOpen(false);
      toast.success(t("import_success", { count: pendingImport.pokemon }), {
        action: {
          label: t("undo"),
          onClick: () => {
            void replaceAll(result.previousDocument);
          },
        },
      });
    } catch (error) {
      console.error("failed to import collection data", error);
      toast.error(t("storage_error"));
    }
  };

  if (!ready) {
    return (
      <div className="flex h-dvh items-center justify-center gap-3 bg-background text-sm text-muted-foreground">
        <LoaderCircle className="h-5 w-5 animate-spin" />
        {t("loading")}
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="text-sm text-muted-foreground">{t("load_error")}</p>
        <Button variant="outline" size="sm" onClick={retryLoad}>
          {t("retry")}
        </Button>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={true}>
        <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
          <Toaster position="bottom-right" richColors />

          <Header searchTerm={searchTerm} onSearchChange={setSearchTerm} />

          <div className="relative flex flex-1 overflow-hidden">
            <Sidebar
              stats={stats}
              isLoading={statsLoading}
              isError={statsError}
              onRetry={() => refetchStats()}
              activeGen={activeGen}
              onGenChange={setActiveGen}
              onOpenSettings={() => setSettingsOpen(true)}
              collections={collections}
              activeCollectionId={activeCollectionId}
              onCollectionSelect={(id) => void selectCollection(id)}
              onCollectionCreate={createCollection}
              onCollectionRename={renameCollection}
              onCollectionDelete={deleteCollection}
              onShareCollection={() => setSharingOpen(true)}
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
                  ownedPokemon={view.ownedPokemon}
                  onToggleOwned={toggleOwned}
                  ownedCards={view.ownedCards}
                  onToggleCard={handleToggleCard}
                  onToggleVariant={handleToggleVariant}
                  onCardsLoaded={rememberLoadedCards}
                  onMarkAllOwned={markAllOwned}
                  onGoToGeneration={setActiveGen}
                  onReset={resetFilters}
                  wishlist={view.wishlist}
                  onToggleWishlist={handleToggleWishlist}
                  isPokemonTargetOwned={(target) => view.ownedTargets.has(targetKey(target))}
                  onTogglePokemonTarget={handleTogglePokemonTarget}
                  cardQuantities={view.cardQuantities}
                  onSetCardQuantity={handleSetCardQuantity}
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

        <SettingsSheet
          open={settingsOpen}
          onOpenChange={(open) => {
            setSettingsOpen(open);
            if (!open) setPendingImport(null);
          }}
          collectionsCount={collections.length}
          pokemonCount={view.ownedPokemon.size}
          totalPokemonCount={backupTotals.pokemon}
          totalCardCount={backupTotals.cards}
          onExport={(format) => void handleExport(format)}
          onChooseFile={() => fileInputRef.current?.click()}
          pendingImport={pendingImport ? { ...pendingImport } : null}
          onConfirmImport={(mode) => void confirmImport(mode)}
          onCancelImport={() => setPendingImport(null)}
          invite={invite}
          sync={sync}
        />

        <SharingDialog
          open={sharingOpen}
          onOpenChange={setSharingOpen}
          activeCollection={
            collections.find((collection) => collection.id === activeCollectionId) ?? null
          }
          collections={collections}
          sync={sync}
        />
      </SidebarProvider>
    </TooltipProvider>
  );
}
