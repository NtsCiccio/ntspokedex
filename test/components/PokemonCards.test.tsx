import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PokemonCards } from "@/components/pokedex/PokemonCards";
import { variantKey } from "@/lib/collection";
import { cardWishlistKey, type WishlistKind } from "@/lib/collectionModel";
import type { TcgCardDetail } from "@/types/tcgdex";

const card: TcgCardDetail = {
  id: "swsh3-136",
  localId: "136",
  name: "Furret",
  image: "https://assets.tcgdex.net/it/swsh/swsh3/136",
  rarity: "Non comune",
  set: { id: "swsh3", name: "Fiamme Oscure", cardCount: { official: 189, total: 201 } },
  variants: { normal: true, reverse: true },
  pricing: { cardmarket: { unit: "EUR", avg: 0.1, low: 0.02 } },
};

interface Props {
  ownedCards?: Set<string>;
  onToggleCard?: (cardId: string) => void;
  onToggleVariant?: (cardId: string, variant: string) => void;
  cardQuantities?: Record<string, number>;
  onSetQuantity?: (cardId: string, variant: string, quantity: number) => void;
  wishlist?: Set<string>;
  onToggleWishlist?: (kind: WishlistKind, itemKey: string, present: boolean) => void;
}

function setup({ ownedCards = new Set<string>(), ...overrides }: Props = {}) {
  const onToggleCard = overrides.onToggleCard ?? vi.fn();
  const onToggleVariant = overrides.onToggleVariant ?? vi.fn();
  const onSetQuantity = overrides.onSetQuantity ?? vi.fn();
  const onToggleWishlist = overrides.onToggleWishlist ?? vi.fn();
  render(
    <PokemonCards
      cards={[card]}
      isLoading={false}
      isError={false}
      onRetry={() => {}}
      ownedCards={ownedCards}
      onToggleCard={onToggleCard}
      onToggleVariant={onToggleVariant}
      cardQuantities={overrides.cardQuantities}
      onSetQuantity={overrides.onSetQuantity}
      wishlist={overrides.wishlist}
      onToggleWishlist={overrides.onToggleWishlist}
    />,
  );
  return { onToggleCard, onToggleVariant, onSetQuantity, onToggleWishlist };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PokemonCards", () => {
  it("shows set, number, rarity and the indicative price", () => {
    setup();

    expect(screen.getByText("Furret")).toBeTruthy();
    expect(screen.getByText("Fiamme Oscure")).toBeTruthy();
    expect(screen.getByText("#136/201 · Non comune")).toBeTruthy();
    expect(screen.getByText(/0,10/)).toBeTruthy();
    expect(screen.getByText(/prezzi sono indicativi/i)).toBeTruthy();
  });

  it("flags the whole card", () => {
    const { onToggleCard } = setup();

    fireEvent.click(screen.getByRole("button", { name: "Carta posseduta" }));

    expect(onToggleCard).toHaveBeenCalledWith("swsh3-136");
  });

  it("flags a single variant", () => {
    const { onToggleVariant } = setup();

    fireEvent.click(screen.getByRole("button", { name: "Reverse" }));

    expect(onToggleVariant).toHaveBeenCalledWith("swsh3-136", "reverse");
  });

  it("treats a flagged variant as an owned card", () => {
    setup({ ownedCards: new Set([variantKey("swsh3-136", "reverse")]) });

    expect(screen.getByRole("button", { name: "Reverse" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(
      screen.getByRole("button", { name: "Carta posseduta" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("shows the empty state", () => {
    render(
      <PokemonCards
        cards={[]}
        isLoading={false}
        isError={false}
        onRetry={() => {}}
        ownedCards={new Set()}
        onToggleCard={() => {}}
        onToggleVariant={() => {}}
      />,
    );

    expect(screen.getByText("Nessuna carta TCG trovata")).toBeTruthy();
  });

  it("opens the printing at its native size", async () => {
    setup();

    fireEvent.click(screen.getByRole("button", { name: "Apri Furret a dimensione piena" }));

    const scan = await screen.findByAltText("Furret");
    expect(scan.getAttribute("src")).toBe("https://assets.tcgdex.net/it/swsh/swsh3/136/high.webp");
  });

  it("shows a labelled placeholder when the API has no scan", () => {
    render(
      <PokemonCards
        cards={[{ ...card, image: undefined }]}
        isLoading={false}
        isError={false}
        onRetry={() => {}}
        ownedCards={new Set()}
        onToggleCard={() => {}}
        onToggleVariant={() => {}}
      />,
    );

    expect(screen.getByText("Immagine non presente nelle API")).toBeTruthy();
  });

  it("steps the quantity of an owned variant and the unspecified card", () => {
    const { onSetQuantity } = setup({
      ownedCards: new Set([variantKey("swsh3-136", "reverse")]),
      cardQuantities: { [variantKey("swsh3-136", "reverse")]: 2, "swsh3-136": 3 },
      onSetQuantity: vi.fn(),
    });

    fireEvent.click(screen.getByRole("button", { name: "Aumenta quantità di Furret Reverse" }));
    expect(onSetQuantity).toHaveBeenCalledWith("swsh3-136", "reverse", 3);

    fireEvent.click(screen.getByRole("button", { name: "Diminuisci quantità di Furret Reverse" }));
    expect(onSetQuantity).toHaveBeenCalledWith("swsh3-136", "reverse", 1);

    fireEvent.click(screen.getByRole("button", { name: "Aumenta quantità di Furret" }));
    expect(onSetQuantity).toHaveBeenCalledWith("swsh3-136", "", 4);

    fireEvent.click(screen.getByRole("button", { name: "Diminuisci quantità di Furret" }));
    expect(onSetQuantity).toHaveBeenCalledWith("swsh3-136", "", 2);
  });

  it("shows the base stepper for a card owned only by a variant", () => {
    const onSetQuantity = vi.fn();
    setup({
      ownedCards: new Set([variantKey("swsh3-136", "reverse")]),
      cardQuantities: {},
      onSetQuantity,
    });

    expect(screen.getByRole("button", { name: "Aumenta quantità di Furret Reverse" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aumenta quantità di Furret" }));
    expect(onSetQuantity).toHaveBeenCalledWith("swsh3-136", "", 1);
  });

  it("hides quantity controls until the card is owned", () => {
    setup({ cardQuantities: {}, onSetQuantity: vi.fn() });

    expect(screen.queryByRole("button", { name: "Aumenta quantità di Furret" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Furret Reverse/ })).toBeNull();
  });

  it("adds and removes a card from the wishlist", () => {
    const key = cardWishlistKey({
      cardId: "swsh3-136",
      variant: "",
      language: "",
      condition: "",
    });

    const first = setup({ onToggleWishlist: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi Furret alla lista desideri" }));
    expect(first.onToggleWishlist).toHaveBeenCalledWith("card", key, true);

    cleanup();
    const second = setup({
      wishlist: new Set([key]),
      onToggleWishlist: vi.fn(),
    });
    const remove = screen.getByRole("button", { name: "Rimuovi Furret dalla lista desideri" });
    expect(remove.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(remove);
    expect(second.onToggleWishlist).toHaveBeenCalledWith("card", key, false);
  });
});
