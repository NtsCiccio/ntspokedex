import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import { PokedexGrid } from "@/components/pokedex/PokedexGrid";
import { PokedexToolbar } from "@/components/pokedex/PokedexToolbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useGenerationStats } from "@/hooks/useGenerationStats";
import { type ExportFormat, parseOwnedIds, serializeOwnedIds } from "@/lib/collection";
import { downloadBlob } from "@/lib/download";

function loadOwnedIds(): number[] {
  try {
    return parseOwnedIds(localStorage.getItem("ownedPokemon") ?? "[]");
  } catch {
    // localStorage is user-editable: a corrupted value must not block startup
    return [];
  }
}

export default function App() {
  const { t } = useTranslation();
  const [activeGen, setActiveGen] = useState("generation-i");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [ownedPokemon, setOwnedPokemon] = useState<Set<number>>(() => new Set(loadOwnedIds()));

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

  const toggleOwned = (id: number) => {
    setOwnedPokemon((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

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
    const contents = serializeOwnedIds(Array.from(ownedPokemon), format);
    const mime = format === "csv" ? "text/csv" : "application/json";
    const filename = `pokedex-export-${new Date().toISOString().split("T")[0]}.${format}`;
    const blob = new Blob([contents], { type: mime });

    // Save picker lets the user choose the folder (WebView2/Chromium); the anchor
    // keeps older engines working by falling back to the default download folder.
    const picker = window.showSaveFilePicker;
    if (picker) {
      try {
        const handle = await picker({
          suggestedName: filename,
          types: [{ description: format.toUpperCase(), accept: { [mime]: [`.${format}`] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        toast.success(t("export_success"));
        return;
      } catch (error) {
        // the user closing the dialog must not trigger a second download
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    downloadBlob(blob, filename);
    toast.success(t("export_success"));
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
        const importedIds = parseOwnedIds(event.target?.result as string);
        // importing replaces the whole collection: confirm before losing current data
        if (!window.confirm(t("import_confirm", { total: importedIds.length }))) return;
        const previous = ownedPokemon;
        setOwnedPokemon(new Set(importedIds));
        toast.success(t("import_success", { count: importedIds.length }), {
          action: { label: t("undo"), onClick: () => setOwnedPokemon(previous) },
        });
      } catch {
        toast.error(t("import_error"));
      }
    };
    reader.onerror = () => toast.error(t("import_error"));
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={true}>
        <div className="flex h-screen w-full flex-col overflow-hidden bg-background">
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
              onExport={handleExport}
              onImportClick={() => fileInputRef.current?.click()}
            />

            <main className="flex-1 overflow-y-auto bg-background">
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
      </SidebarProvider>
    </TooltipProvider>
  );
}
