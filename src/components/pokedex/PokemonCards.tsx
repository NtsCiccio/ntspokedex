import { Check, Circle, ImageOff, LoaderCircle, SearchX, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cardIsOwned, variantIsOwned } from "@/lib/collection";
import {
  CARD_VARIANT_KEYS,
  cardImageUrl,
  cardVariants,
  formatPrice,
  type PricePoint,
  pickCardPrice,
} from "@/lib/tcgdex";
import type { TcgCardDetail } from "@/types/tcgdex";
import { StateMessage } from "./StateMessage";

interface Props {
  cards: TcgCardDetail[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  ownedCards: Set<string>;
  onToggleCard: (cardId: string) => void;
  onToggleVariant: (cardId: string, variant: string) => void;
}

function CardThumbnail({ card, onOpen }: { card: TcgCardDetail; onOpen: () => void }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const src = cardImageUrl(card.image);

  // TCGdex has no scan for every printing: show a placeholder instead of an empty box
  if (!src || failed) {
    return (
      <div
        title={t("card_image_missing")}
        aria-label={t("card_image_missing")}
        role="img"
        className="flex h-20 w-14 shrink-0 flex-col items-center justify-center gap-1 rounded border border-dashed bg-muted/30 px-1 text-center text-[9px] leading-tight text-muted-foreground"
      >
        <ImageOff className="h-4 w-4 shrink-0" />
        <span>{t("card_image_missing")}</span>
      </div>
    );
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={t("card_open_full", { name: card.name })}
      onClick={onOpen}
      className="h-20 w-14 shrink-0 rounded p-0"
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="h-20 w-14 rounded object-cover"
      />
    </Button>
  );
}

function Price({ price, locale }: { price: PricePoint | null; locale: string }) {
  const { t } = useTranslation();
  if (!price) {
    return <span className="text-xs text-muted-foreground">{t("price_unavailable")}</span>;
  }
  return (
    <span className="text-xs tabular-nums">
      ≈ {formatPrice(price, locale)}
      {price.low !== undefined && (
        <span className="text-muted-foreground">
          {" "}
          · {t("price_min", { price: formatPrice({ ...price, amount: price.low }, locale) })}
        </span>
      )}
    </span>
  );
}

export function PokemonCards({
  cards,
  isLoading,
  isError,
  onRetry,
  ownedCards,
  onToggleCard,
  onToggleVariant,
}: Props) {
  const { t, i18n } = useTranslation();
  const [zoomed, setZoomed] = useState<TcgCardDetail | null>(null);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-12 text-muted-foreground">
        <LoaderCircle className="h-6 w-6 animate-spin" />
        <p className="text-sm">{t("loading")}</p>
      </div>
    );
  }

  if (isError) {
    return (
      <StateMessage
        icon={<TriangleAlert className="h-8 w-8 text-destructive" />}
        title={t("error_title")}
        hint={t("error_hint")}
        action={
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t("retry")}
          </Button>
        }
      />
    );
  }

  if (cards.length === 0) {
    return (
      <StateMessage
        icon={<SearchX className="h-8 w-8 text-muted-foreground" />}
        title={t("cards_empty")}
        hint={t("cards_empty_hint")}
      />
    );
  }

  return (
    <div>
      <ul className="divide-y">
        {cards.map((card) => {
          const owned = cardIsOwned(ownedCards, card.id);
          return (
            <li key={card.id} className="flex gap-3 p-3">
              <CardThumbnail card={card} onOpen={() => setZoomed(card)} />

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{card.name}</p>
                <p className="truncate text-xs text-muted-foreground">{card.set.name}</p>
                <p className="truncate text-xs tabular-nums text-muted-foreground">
                  #{card.localId}
                  {card.set.cardCount ? `/${card.set.cardCount.total}` : ""}
                  {card.rarity ? ` · ${card.rarity}` : ""}
                </p>
                <Price price={pickCardPrice(card.pricing)} locale={i18n.language} />

                <fieldset className="mt-1.5 flex flex-wrap items-center gap-1 border-0 p-0">
                  <legend className="sr-only">{t("cards_variants")}</legend>
                  {cardVariants(card.variants).map((variant) => {
                    const variantOwned = variantIsOwned(ownedCards, card.id, variant);
                    return (
                      <Button
                        key={variant}
                        size="sm"
                        variant={variantOwned ? "default" : "outline"}
                        aria-pressed={variantOwned}
                        onClick={() => onToggleVariant(card.id, variant)}
                        className="h-7 px-2 text-[11px]"
                      >
                        {t(CARD_VARIANT_KEYS[variant])}
                      </Button>
                    );
                  })}
                </fieldset>
              </div>

              <Button
                size="icon-sm"
                variant={owned ? "default" : "outline"}
                aria-label={t("card_owned")}
                aria-pressed={owned}
                onClick={() => onToggleCard(card.id)}
                className="shrink-0 self-start"
              >
                {owned ? <Check className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
              </Button>
            </li>
          );
        })}
      </ul>

      <p className="border-t px-3 py-3 text-[11px] leading-relaxed text-muted-foreground">
        {t("cards_price_disclaimer")}
      </p>

      <Dialog open={zoomed !== null} onOpenChange={(open) => !open && setZoomed(null)}>
        {/* the artwork is wider than the default 384px cap, and cn cannot drop a sm: variant */}
        <DialogContent className="w-auto max-w-none gap-2 bg-transparent p-0 shadow-none sm:max-w-none">
          <DialogTitle className="sr-only">{zoomed?.name}</DialogTitle>
          {zoomed && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-xs text-muted-foreground">
                  {zoomed.name} · {zoomed.set.name}
                </p>
                <DialogClose
                  aria-label={t("close")}
                  render={<Button variant="secondary" size="icon-sm" />}
                >
                  <X />
                </DialogClose>
              </div>
              <img
                src={cardImageUrl(zoomed.image, "high")}
                alt={zoomed.name}
                className="max-h-[80dvh] w-auto max-w-[min(92vw,600px)] rounded-lg bg-muted/40 object-contain shadow-2xl"
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
