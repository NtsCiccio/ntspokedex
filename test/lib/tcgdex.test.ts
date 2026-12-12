import { describe, expect, it } from "vitest";
import {
  cardIsOwned,
  toggleCardOwned,
  toggleVariantOwned,
  variantIsOwned,
  variantKey,
} from "@/lib/collection";
import { cardImageUrl, cardVariants, formatPrice, mapLimit, pickCardPrice } from "@/lib/tcgdex";

describe("pickCardPrice", () => {
  it("prefers Cardmarket EUR", () => {
    const price = pickCardPrice({
      cardmarket: { unit: "EUR", avg: 0.1, low: 0.02, updated: "2026-12-11" },
      tcgplayer: { unit: "USD", normal: { marketPrice: 0.27 } },
    });
    expect(price).toEqual({ amount: 0.1, low: 0.02, currency: "EUR", updated: "2026-12-11" });
  });

  it("ignores TCGplayer USD while EUR is the only accepted currency", () => {
    const pricing = {
      tcgplayer: { unit: "USD", updated: "2026-12-11", normal: { marketPrice: 0.27 } },
    };
    expect(pickCardPrice(pricing)).toBeNull();
    expect(pickCardPrice(pricing, ["USD"])).toEqual({
      amount: 0.27,
      low: undefined,
      currency: "USD",
      updated: "2026-12-11",
    });
  });

  it("accepts another preferred currency without code changes", () => {
    const price = pickCardPrice({ tcgplayer: { unit: "USD", normal: { marketPrice: 0.27 } } }, [
      "USD",
    ]);
    expect(price?.currency).toBe("USD");
  });

  it("returns null when no provider has a usable price", () => {
    expect(pickCardPrice(undefined)).toBeNull();
    expect(pickCardPrice({ cardmarket: { unit: "EUR" } })).toBeNull();
    expect(pickCardPrice({ tcgplayer: { unit: "USD", normal: {} } })).toBeNull();
    expect(pickCardPrice({ cardmarket: { unit: "EUR", avg: 0.1 } }, ["USD"])).toBeNull();
  });

  it("uses the trend when the average is missing", () => {
    expect(pickCardPrice({ cardmarket: { unit: "EUR", trend: 0.12 } })).toEqual({
      amount: 0.12,
      low: undefined,
      currency: "EUR",
      updated: undefined,
    });
  });
});

describe("formatPrice", () => {
  it("formats with the requested locale", () => {
    const price = { amount: 0.1, currency: "EUR" };
    expect(formatPrice(price, "it")).toContain("0,10");
    expect(formatPrice(price, "en")).toContain("0.10");
  });

  it("falls back to plain text for a currency Intl does not know", () => {
    // the code comes from the API: an invalid one must not crash the card list
    expect(formatPrice({ amount: 1.5, currency: "NOT_A_CURRENCY" }, "it")).toMatch(/1[.,]50/);
  });
});

describe("cardImageUrl", () => {
  it("appends the thumbnail quality", () => {
    expect(cardImageUrl("https://assets.tcgdex.net/it/swsh/swsh3/136")).toBe(
      "https://assets.tcgdex.net/it/swsh/swsh3/136/low.webp",
    );
    expect(cardImageUrl(undefined)).toBeUndefined();
  });
});

describe("cardVariants", () => {
  it("keeps the display order and drops missing variants", () => {
    expect(cardVariants({ reverse: true, normal: true, holo: true })).toEqual([
      "normal",
      "reverse",
      "holo",
    ]);
    expect(cardVariants(undefined)).toEqual([]);
  });
});

describe("mapLimit", () => {
  it("keeps the order and never exceeds the limit", async () => {
    let active = 0;
    let peak = 0;
    const result = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return value * 2;
    });

    expect(result).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it("handles an empty list", async () => {
    await expect(mapLimit([], 2, async () => 1)).resolves.toEqual([]);
  });
});

describe("card ownership", () => {
  it("a flagged variant marks the card as owned", () => {
    const owned = new Set([variantKey("swsh3-136", "reverse")]);
    expect(cardIsOwned(owned, "swsh3-136")).toBe(true);
    expect(variantIsOwned(owned, "swsh3-136", "reverse")).toBe(true);
    expect(variantIsOwned(owned, "swsh3-136", "normal")).toBe(false);
  });

  it("unmarking the card drops its variants too", () => {
    const owned = new Set(["swsh3-136", variantKey("swsh3-136", "holo"), "base1-4"]);
    expect([...toggleCardOwned(owned, "swsh3-136")]).toEqual(["base1-4"]);
  });

  it("toggles a single variant on and off", () => {
    const owned = toggleVariantOwned(new Set(), "swsh3-136", "normal");
    expect([...owned]).toEqual([variantKey("swsh3-136", "normal")]);
    expect([...toggleVariantOwned(owned, "swsh3-136", "normal")]).toEqual([]);
  });
});
