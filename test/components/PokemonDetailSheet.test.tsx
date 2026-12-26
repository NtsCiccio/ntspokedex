import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PokemonDetailSheet } from "@/components/pokedex/PokemonDetailSheet";
import i18n from "@/i18n";
import { fetchPokemonDetail, fetchTypeTranslations } from "@/services/pokeapi";

vi.mock("@/services/pokeapi", () => ({
  fetchPokemonDetail: vi.fn(),
  fetchTypeTranslations: vi.fn(),
  fetchPokemonByGeneration: vi.fn(),
  fetchAllGenerationsWithRegions: vi.fn(),
  fetchSpeciesIndex: vi.fn(),
}));

const mockDetail = vi.mocked(fetchPokemonDetail);
const mockTypes = vi.mocked(fetchTypeTranslations);

beforeEach(() => {
  mockDetail.mockReset();
  mockTypes.mockReset();
  mockTypes.mockResolvedValue({});
  mockDetail.mockResolvedValue({
    id: 157,
    localizedName: "Typhlosion",
    sprite: "sprite.png",
    shinySprite: "shiny.png",
    types: ["fire"],
    height: 1.6,
    weight: 79.5,
    stats: [{ name: "HP", value: 78 }],
    forms: [{ form: "hisui", region: "hisui", breed: "", key: "typhlosion_hisui" }],
  });
});

function renderSheet(overrides: Partial<ComponentProps<typeof PokemonDetailSheet>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const props: ComponentProps<typeof PokemonDetailSheet> = {
    pokemonId: 157,
    isOpen: true,
    onClose: vi.fn(),
    isOwned: false,
    onToggleOwned: vi.fn(),
    ownedCards: new Set(),
    onToggleCard: vi.fn(),
    onToggleVariant: vi.fn(),
    onCardsLoaded: vi.fn(),
    position: 1,
    total: 1,
    cardQuantities: {},
    onSetCardQuantity: vi.fn(),
    wishlist: new Set(),
    onToggleWishlist: vi.fn(),
    isPokemonTargetOwned: vi.fn().mockReturnValue(false),
    onTogglePokemonTarget: vi.fn(),
    ...overrides,
  };
  render(
    <QueryClientProvider client={queryClient}>
      <PokemonDetailSheet {...props} />
    </QueryClientProvider>,
  );
  return props;
}

describe("PokemonDetailSheet", () => {
  it("shows shiny and regional form toggles with localized labels", async () => {
    const props = renderSheet();

    expect(await screen.findByText("Typhlosion")).toBeTruthy();
    expect(document.querySelector('img[src="shiny.png"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Typhlosion di Hisui" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Shiny" }));
    expect(props.onTogglePokemonTarget).toHaveBeenCalledWith(
      { dexId: 157, form: "", shiny: true },
      true,
    );

    fireEvent.click(screen.getByRole("button", { name: "Typhlosion di Hisui" }));
    expect(props.onTogglePokemonTarget).toHaveBeenCalledWith(
      { dexId: 157, form: "hisui", shiny: false },
      true,
    );
  });

  it("reflects owned targets and toggles the wishlist", async () => {
    const props = renderSheet({
      isPokemonTargetOwned: (target) => target.shiny || target.form === "hisui",
      wishlist: new Set(["pokemon:157"]),
    });

    expect(await screen.findByText("Typhlosion")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Shiny" }).getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.getByRole("button", { name: "Typhlosion di Hisui" }).getAttribute("aria-pressed"),
    ).toBe("true");

    const wishlist = screen.getByRole("button", {
      name: "Rimuovi Typhlosion dalla lista desideri",
    });
    expect(wishlist.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(wishlist);
    expect(props.onToggleWishlist).toHaveBeenCalledWith("pokemon", "pokemon:157", false);
  });

  it("shows the English regional label when the interface is in English", async () => {
    await i18n.changeLanguage("en");
    try {
      renderSheet();
      expect(await screen.findByRole("button", { name: "Hisuian Typhlosion" })).toBeTruthy();
    } finally {
      await i18n.changeLanguage("it");
    }
  });
});
