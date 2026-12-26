import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PokedexGrid } from "@/components/pokedex/PokedexGrid";
import { useGlobalSearch } from "@/hooks/useGlobalSearch";
import { downloadBlob } from "@/lib/download";
import {
  fetchPokemonByGeneration,
  fetchPokemonDetail,
  fetchTypeTranslations,
} from "@/services/pokeapi";
import type { Pokemon } from "@/types/pokemon";

vi.mock("@/services/pokeapi", () => ({
  fetchAllGenerationsWithRegions: vi.fn(),
  fetchSpeciesIndex: vi.fn(),
  fetchPokemonByGeneration: vi.fn(),
  fetchPokemonDetail: vi.fn(),
  fetchTypeTranslations: vi.fn(),
}));

vi.mock("@/hooks/useGlobalSearch", () => ({ useGlobalSearch: vi.fn() }));

vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn() }));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const bulbasaur: Pokemon = { id: 1, name: "Bulbasaur", sprite: "1.png", types: ["grass"] };
const pikachu: Pokemon = { id: 25, name: "Pikachu", sprite: "25.png", types: ["electric"] };

const mockGeneration = vi.mocked(fetchPokemonByGeneration);
const mockDetail = vi.mocked(fetchPokemonDetail);
const mockTypes = vi.mocked(fetchTypeTranslations);
const mockGlobalSearch = vi.mocked(useGlobalSearch);
const mockDownload = vi.mocked(downloadBlob);
const mockToastSuccess = vi.mocked(toast.success);
const mockToastError = vi.mocked(toast.error);

function setup(props: Partial<ComponentProps<typeof PokedexGrid>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (overrides: Partial<ComponentProps<typeof PokedexGrid>>) => (
    <QueryClientProvider client={queryClient}>
      <PokedexGrid
        activeGen="generation-i"
        searchTerm=""
        statusFilter="all"
        ownedPokemon={new Set()}
        onToggleOwned={() => {}}
        ownedCards={new Set()}
        onToggleCard={() => {}}
        onToggleVariant={() => {}}
        onCardsLoaded={() => {}}
        onMarkAllOwned={() => {}}
        onGoToGeneration={() => {}}
        onReset={() => {}}
        {...overrides}
      />
    </QueryClientProvider>
  );

  const result = render(ui(props));
  return {
    ...result,
    update: (overrides: Partial<ComponentProps<typeof PokedexGrid>>) =>
      result.rerender(ui(overrides)),
  };
}

beforeEach(() => {
  mockGeneration.mockReset();
  mockDetail.mockReset();
  mockTypes.mockReset();
  mockGlobalSearch.mockReset();
  mockDownload.mockReset();
  mockToastSuccess.mockReset();
  mockToastError.mockReset();
  mockDownload.mockResolvedValue("saved");
  mockGlobalSearch.mockReturnValue([]);
  mockGeneration.mockResolvedValue([bulbasaur, pikachu]);
  mockTypes.mockResolvedValue({});
  mockDetail.mockResolvedValue({
    id: 1,
    localizedName: "Bulbasaur",
    sprite: "1.png",
    types: ["grass"],
    height: 0.7,
    weight: 6.9,
    stats: [{ name: "HP", value: 45 }],
  });
});

describe("PokedexGrid", () => {
  it("renders the fetched Pokémon", async () => {
    setup();

    expect(await screen.findByText("Bulbasaur")).toBeTruthy();
    expect(screen.getByText("Pikachu")).toBeTruthy();
  });

  it("filters the grid by the search term", async () => {
    setup({ searchTerm: "pika" });

    expect(await screen.findByText("Pikachu")).toBeTruthy();
    expect(screen.queryByText("Bulbasaur")).toBeNull();
  });

  it("shows the empty state and resets the filters", async () => {
    const onReset = vi.fn();
    setup({ searchTerm: "zzz", onReset });

    expect(await screen.findByText("Nessun Pokémon trovato")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Azzera filtri" }));

    expect(onReset).toHaveBeenCalledOnce();
  });

  it("shows the error state and retries the request", async () => {
    mockGeneration.mockRejectedValue(new Error("boom"));
    setup();

    expect(await screen.findByText("Qualcosa è andato storto")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));

    await waitFor(() => expect(mockGeneration).toHaveBeenCalledTimes(2));
  });

  it("confirms a saved missing list with a success toast", async () => {
    setup();

    fireEvent.click(await screen.findByRole("button", { name: "Scarica i mancanti" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "TXT · numerato" }));

    await waitFor(() => expect(mockToastSuccess).toHaveBeenCalledWith("File salvato"));
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("reports a failed save with an error toast", async () => {
    mockDownload.mockResolvedValue("failed");
    setup();

    fireEvent.click(await screen.findByRole("button", { name: "Scarica i mancanti" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "TXT · numerato" }));

    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("Salvataggio non riuscito"));
    expect(mockToastSuccess).not.toHaveBeenCalled();
  });

  it("stays silent when the user cancels the save picker", async () => {
    mockDownload.mockResolvedValue("cancelled");
    setup();

    fireEvent.click(await screen.findByRole("button", { name: "Scarica i mancanti" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "CSV · numero e nome" }));

    await waitFor(() => expect(mockDownload).toHaveBeenCalledOnce());
    expect(mockToastSuccess).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("marks the whole set as owned after confirmation", async () => {
    const onMarkAllOwned = vi.fn();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setup({ onMarkAllOwned });

    fireEvent.click(await screen.findByRole("button", { name: "Completa il set" }));

    expect(onMarkAllOwned).toHaveBeenCalledWith([1, 25]);
  });

  it("offers matches from other generations and switches to them", async () => {
    const onGoToGeneration = vi.fn();
    mockGlobalSearch.mockReturnValue([
      { id: 4, name: "Charmander", generationId: 1, generationName: "generation-i" },
      { id: 152, name: "Chikorita", generationId: 2, generationName: "generation-ii" },
    ]);
    setup({ searchTerm: "c", onGoToGeneration });

    // Chikorita is outside the active generation, Charmander is inside it
    expect(await screen.findByText("Chikorita")).toBeTruthy();
    expect(screen.queryByText("Charmander")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Chikorita/ }));

    expect(onGoToGeneration).toHaveBeenCalledWith("generation-ii");
  });

  it("hides matches in other generations that the status filter excludes", async () => {
    mockGlobalSearch.mockReturnValue([
      { id: 152, name: "Chikorita", generationId: 2, generationName: "generation-ii" },
    ]);
    setup({ searchTerm: "c", statusFilter: "missing", ownedPokemon: new Set([152]) });

    await screen.findByText("Pikachu");
    expect(screen.queryByText("Chikorita")).toBeNull();
  });

  it("closes the detail sheet when the selected Pokémon is filtered out", async () => {
    const { update } = setup();

    fireEvent.click(await screen.findByRole("button", { name: "Apri Bulbasaur" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();

    update({ searchTerm: "pikachu" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the detail sheet open when marking the Pokémon owned hides it from the grid", async () => {
    const { update } = setup({ statusFilter: "missing" });

    fireEvent.click(await screen.findByRole("button", { name: "Apri Bulbasaur" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();

    update({ statusFilter: "missing", ownedPokemon: new Set([1]) });

    // the filters did not change: only marking the Pokémon must not close the sheet
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeNull());
  });

  it("shows the wishlist indicator and filters to wishlisted Pokémon", async () => {
    setup({ statusFilter: "wishlist", wishlist: new Set(["pokemon:25"]) });

    expect(await screen.findByText("Pikachu")).toBeTruthy();
    expect(screen.queryByText("Bulbasaur")).toBeNull();
    expect(screen.getByLabelText("Lista desideri")).toBeTruthy();
  });
});
