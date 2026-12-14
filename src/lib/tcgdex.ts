import type { TcgCardPricing, TcgCardVariants } from "../types/tcgdex";

export const CARD_VARIANTS = ["normal", "reverse", "holo", "firstEdition", "wPromo"] as const;
export type CardVariant = (typeof CARD_VARIANTS)[number];

export const CARD_VARIANT_KEYS: Record<CardVariant, string> = {
  normal: "variant_normal",
  reverse: "variant_reverse",
  holo: "variant_holo",
  firstEdition: "variant_first_edition",
  wPromo: "variant_promo",
};

export interface PricePoint {
  amount: number;
  low?: number;
  currency: string;
  updated?: string;
}

export function cardVariants(variants: TcgCardVariants | undefined): CardVariant[] {
  return CARD_VARIANTS.filter((variant) => variants?.[variant]);
}

// EUR is the default; pass another list when the API starts reporting a preferred currency.
export function pickCardPrice(
  pricing: TcgCardPricing | undefined,
  currencies: readonly string[] = ["EUR"],
): PricePoint | null {
  const candidates: PricePoint[] = [];

  const cardmarket = pricing?.cardmarket;
  const cardmarketAmount = cardmarket?.avg ?? cardmarket?.trend;
  if (cardmarket?.unit && typeof cardmarketAmount === "number") {
    candidates.push({
      amount: cardmarketAmount,
      low: cardmarket.low,
      currency: cardmarket.unit,
      updated: cardmarket.updated,
    });
  }

  const tcgplayer = pricing?.tcgplayer;
  const tcgplayerAmount = tcgplayer?.normal?.marketPrice;
  if (tcgplayer?.unit && typeof tcgplayerAmount === "number") {
    candidates.push({
      amount: tcgplayerAmount,
      low: tcgplayer.normal?.lowPrice ?? undefined,
      currency: tcgplayer.unit,
      updated: tcgplayer.updated,
    });
  }

  return candidates.find((candidate) => currencies.includes(candidate.currency)) ?? null;
}

export function formatPrice(price: PricePoint, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: price.currency }).format(
      price.amount,
    );
  } catch {
    // the currency comes from the API: an unknown code must not crash the list
    return `${price.amount.toFixed(2)} ${price.currency}`;
  }
}

// low is a 245px thumbnail, high is the 600px scan
export function cardImageUrl(
  image: string | undefined,
  size: "low" | "high" = "low",
): string | undefined {
  return image ? `${image}/${size}.webp` : undefined;
}

// the API has no bulk detail endpoint: fetch a bounded number of cards at a time
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
