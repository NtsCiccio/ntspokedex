import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { PokemonCard } from "@/components/pokedex/PokemonCard";
import type { Pokemon } from "@/types/pokemon";

const typeNull: Pokemon = {
  id: 772,
  name: "Type-null",
  sprite: "sprite.png",
  types: ["normal"],
};

function renderCard(overrides: Partial<ComponentProps<typeof PokemonCard>> = {}) {
  const props: ComponentProps<typeof PokemonCard> = {
    pokemon: typeNull,
    isOwned: false,
    onSelect: vi.fn(),
    onToggleOwned: vi.fn(),
    ...overrides,
  };
  render(<PokemonCard {...props} />);
  return props;
}

describe("PokemonCard", () => {
  it("shows the localized display name and the padded number", () => {
    renderCard();

    expect(screen.getByText("Tipo Zero")).toBeTruthy();
    expect(screen.getByText("#772")).toBeTruthy();
  });

  it("toggles the owned state without opening the detail", () => {
    const props = renderCard();
    const toggle = screen.getByRole("button", { name: "Aggiungi alla collezione" });

    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);

    expect(props.onToggleOwned).toHaveBeenCalledWith(772);
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("opens the detail from the card button", () => {
    const props = renderCard({ isOwned: true });

    fireEvent.click(screen.getByRole("button", { name: "Apri Tipo Zero" }));

    expect(props.onSelect).toHaveBeenCalledOnce();
  });

  it("uses the translated type names when provided", () => {
    renderCard({ typeTranslations: { normal: "Normale" } });

    expect(screen.getByText("Normale")).toBeTruthy();
  });
});
