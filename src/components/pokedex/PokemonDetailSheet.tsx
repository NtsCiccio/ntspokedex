import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  LoaderCircle,
  Ruler,
  Scale,
  Star,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { usePokemonCards } from "@/hooks/usePokemonCards";
import { useTypeTranslations } from "@/hooks/useTypeTranslations";
import { type PokemonTarget, pokemonWishlistKey, type WishlistKind } from "@/lib/collectionModel";
import { localizePokemonForm } from "@/lib/pokemonForms";
import { typeClass } from "@/lib/pokemonTypes";
import { fetchPokemonDetail } from "@/services/pokeapi";
import type { TcgCardDetail } from "@/types/tcgdex";
import { PokemonCards } from "./PokemonCards";
import { StateMessage } from "./StateMessage";

interface Props {
  pokemonId: number | null;
  isOpen: boolean;
  onClose: () => void;
  isOwned: boolean;
  onToggleOwned: (id: number) => void;
  ownedCards: Set<string>;
  onToggleCard: (dexId: number, cardId: string) => void;
  onToggleVariant: (dexId: number, cardId: string, variant: string) => void;
  onCardsLoaded: (dexId: number, cards: TcgCardDetail[]) => void;
  position: number;
  total: number;
  onPrevious?: () => void;
  onNext?: () => void;
  cardQuantities?: Record<string, number>;
  onSetCardQuantity?: (dexId: number, cardId: string, variant: string, quantity: number) => void;
  wishlist?: Set<string>;
  onToggleWishlist?: (kind: WishlistKind, itemKey: string, present: boolean) => void;
  isPokemonTargetOwned?: (target: PokemonTarget) => boolean;
  onTogglePokemonTarget?: (target: PokemonTarget, owned: boolean) => void;
}

export function PokemonDetailSheet({
  pokemonId,
  isOpen,
  onClose,
  isOwned,
  onToggleOwned,
  ownedCards,
  onToggleCard,
  onToggleVariant,
  onCardsLoaded,
  position,
  total,
  onPrevious,
  onNext,
  cardQuantities,
  onSetCardQuantity,
  wishlist,
  onToggleWishlist,
  isPokemonTargetOwned,
  onTogglePokemonTarget,
}: Props) {
  const { t, i18n } = useTranslation();
  const { data: typeTranslations } = useTypeTranslations();
  const [tab, setTab] = useState<"details" | "cards">("details");
  const cardsQuery = usePokemonCards(pokemonId, i18n.language, isOpen && tab === "cards");

  useEffect(() => {
    if (pokemonId === null || cardsQuery.cards.length === 0) return;
    onCardsLoaded(pokemonId, cardsQuery.cards);
  }, [pokemonId, cardsQuery.cards, onCardsLoaded]);

  const statLabels: Record<string, string> = {
    hp: t("stat_hp"),
    attack: t("stat_attack"),
    defense: t("stat_defense"),
    "special-attack": t("stat_special_attack"),
    "special-defense": t("stat_special_defense"),
    speed: t("stat_speed"),
  };

  const selectTab = (next: "details" | "cards") => {
    setTab(next);
    // keyboard users expect focus to follow the selected tab
    document.getElementById(`pokemon-${next}-tab`)?.focus();
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["pokemonDetail", pokemonId, i18n.language],
    queryFn: () => (pokemonId ? fetchPokemonDetail(pokemonId, i18n.language) : null),
    enabled: !!pokemonId && isOpen,
    staleTime: 1000 * 60 * 60 * 24,
  });

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          // reopening starts again from the details tab
          setTab("details");
          onClose();
        }
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className={cn(
          "w-full gap-0 p-0",
          // phone: full-screen panel that stays below the status bar and above the home indicator
          "max-sm:data-[side=right]:top-[env(safe-area-inset-top)] max-sm:data-[side=right]:bottom-[env(safe-area-inset-bottom)] max-sm:data-[side=right]:h-auto max-sm:data-[side=right]:w-full max-sm:data-[side=right]:border-0",
          // desktop: large centred modal instead of a sidebar
          "sm:data-[side=right]:top-1/2 sm:data-[side=right]:bottom-auto sm:data-[side=right]:left-1/2 sm:data-[side=right]:right-auto sm:data-[side=right]:h-[min(90dvh,52rem)] sm:data-[side=right]:w-[min(48rem,calc(100vw-4rem))] sm:data-[side=right]:max-w-none sm:data-[side=right]:-translate-x-1/2 sm:data-[side=right]:-translate-y-1/2 sm:data-[side=right]:rounded-xl sm:data-[side=right]:border sm:data-[side=right]:shadow-2xl",
          // keep the modal centred while it fades out
          "sm:data-[side=right]:data-starting-style:-translate-x-1/2 sm:data-[side=right]:data-starting-style:-translate-y-1/2 sm:data-[side=right]:data-ending-style:-translate-x-1/2 sm:data-[side=right]:data-ending-style:-translate-y-1/2",
        )}
      >
        <div className="flex shrink-0 items-center gap-1 border-b p-2">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("previous")}
            disabled={!onPrevious}
            onClick={onPrevious}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("next")}
            disabled={!onNext}
            onClick={onNext}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          {position > 0 && (
            <span className="ml-1 text-xs tabular-nums text-muted-foreground">
              {position} / {total}
            </span>
          )}
          <SheetClose
            render={
              <Button variant="ghost" size="icon-sm" aria-label={t("close")} className="ml-auto" />
            }
          >
            <X className="h-4 w-4" />
          </SheetClose>
        </div>

        <div
          className="flex shrink-0 gap-1 border-b p-1.5"
          role="tablist"
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            selectTab(tab === "details" ? "cards" : "details");
          }}
        >
          <Button
            role="tab"
            id="pokemon-details-tab"
            aria-selected={tab === "details"}
            aria-controls="pokemon-tab-panel"
            tabIndex={tab === "details" ? 0 : -1}
            size="sm"
            variant={tab === "details" ? "secondary" : "ghost"}
            className="flex-1"
            onClick={() => selectTab("details")}
          >
            {t("details_tab")}
          </Button>
          <Button
            role="tab"
            id="pokemon-cards-tab"
            aria-selected={tab === "cards"}
            aria-controls="pokemon-tab-panel"
            tabIndex={tab === "cards" ? 0 : -1}
            size="sm"
            variant={tab === "cards" ? "secondary" : "ghost"}
            className="flex-1"
            onClick={() => selectTab("cards")}
          >
            {t("cards_tab")}
            {cardsQuery.cards.length > 0 ? ` (${cardsQuery.cards.length})` : ""}
          </Button>
        </div>

        {tab === "cards" && (
          <SheetTitle className="sr-only">
            {data?.localizedName ? `${data.localizedName} · ${t("cards_tab")}` : t("cards_tab")}
          </SheetTitle>
        )}

        <div
          role="tabpanel"
          id="pokemon-tab-panel"
          aria-labelledby={tab === "details" ? "pokemon-details-tab" : "pokemon-cards-tab"}
          className="flex-1 overflow-y-auto"
        >
          {tab === "cards" ? (
            <PokemonCards
              cards={cardsQuery.cards}
              isLoading={cardsQuery.isLoading}
              isError={cardsQuery.isError}
              onRetry={() => cardsQuery.refetch()}
              ownedCards={ownedCards}
              onToggleCard={(cardId) => {
                if (pokemonId !== null) onToggleCard(pokemonId, cardId);
              }}
              onToggleVariant={(cardId, variant) => {
                if (pokemonId !== null) onToggleVariant(pokemonId, cardId, variant);
              }}
              cardQuantities={cardQuantities}
              onSetQuantity={
                onSetCardQuantity && pokemonId !== null
                  ? (cardId, variant, quantity) =>
                      onSetCardQuantity(pokemonId, cardId, variant, quantity)
                  : undefined
              }
              wishlist={wishlist}
              onToggleWishlist={onToggleWishlist}
            />
          ) : isError ? (
            <StateMessage
              icon={<TriangleAlert className="h-8 w-8 text-destructive" />}
              title={t("error_title")}
              hint={t("error_hint")}
              action={
                <Button variant="outline" size="sm" onClick={() => refetch()}>
                  {t("retry")}
                </Button>
              }
            />
          ) : isLoading || !data ? (
            <div className="flex flex-col items-center justify-center gap-3 p-12 text-muted-foreground">
              <LoaderCircle className="h-6 w-6 animate-spin" />
              <p className="text-sm">{t("loading")}</p>
            </div>
          ) : (
            <>
              <SheetHeader className="items-center gap-1 px-4 pt-5 pb-2 text-center">
                <div className="flex h-28 w-28 items-center justify-center rounded-2xl bg-muted/40">
                  <img src={data.sprite} alt="" className="h-24 w-24 object-contain" />
                </div>
                <SheetTitle className="mt-1 text-2xl capitalize">{data.localizedName}</SheetTitle>
                <SheetDescription className="tabular-nums">
                  #{data.id.toString().padStart(3, "0")}
                </SheetDescription>
                <div className="mt-1 flex flex-wrap justify-center gap-1.5">
                  {data.types.map((type) => (
                    <span
                      key={type}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-semibold",
                        typeClass(type),
                      )}
                    >
                      {typeTranslations?.[type] || type}
                    </span>
                  ))}
                </div>
              </SheetHeader>

              <div className="mx-4 mt-2 grid grid-cols-2 gap-2 border-y py-3">
                <div className="flex items-center justify-center gap-2">
                  <Ruler className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">{data.height} m</span>
                </div>
                <div className="flex items-center justify-center gap-2">
                  <Scale className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">{data.weight} kg</span>
                </div>
              </div>

              <div className="space-y-3 px-4 py-4">
                <h3 className="text-sm font-semibold">{t("base_stats")}</h3>
                {data.stats.map((stat) => (
                  <div key={stat.name} className="flex items-center gap-3 text-xs">
                    <span className="w-28 text-right font-medium text-muted-foreground">
                      {statLabels[stat.name] ?? stat.name}
                    </span>
                    <Progress value={(stat.value / 255) * 100} className="h-1.5 flex-1" />
                    <span className="w-8 text-right font-semibold tabular-nums">{stat.value}</span>
                  </div>
                ))}
              </div>

              {onTogglePokemonTarget && (
                <div className="mx-4 mb-4 space-y-2 border-t pt-4">
                  <h3 className="text-sm font-semibold">{t("forms_and_shiny")}</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {(() => {
                      const shinyTarget: PokemonTarget = { dexId: data.id, form: "", shiny: true };
                      const shinyOwned = isPokemonTargetOwned?.(shinyTarget) ?? false;
                      return (
                        <>
                          <Button
                            size="sm"
                            variant={shinyOwned ? "default" : "outline"}
                            aria-pressed={shinyOwned}
                            className="max-sm:h-10"
                            onClick={() => onTogglePokemonTarget(shinyTarget, !shinyOwned)}
                          >
                            {shinyOwned ? (
                              <CheckCircle2 className="h-4 w-4" />
                            ) : (
                              <Circle className="h-4 w-4" />
                            )}
                            {t("shiny")}
                          </Button>
                          {data.shinySprite && (
                            <img
                              src={data.shinySprite}
                              alt=""
                              className="h-10 w-10 object-contain"
                            />
                          )}
                        </>
                      );
                    })()}
                    {(data.forms ?? []).map((form) => {
                      const target: PokemonTarget = {
                        dexId: data.id,
                        form: form.form,
                        shiny: false,
                      };
                      const owned = isPokemonTargetOwned?.(target) ?? false;
                      const regionLabel =
                        form.region === "alola"
                          ? t("form_region_alola")
                          : form.region === "galar"
                            ? t("form_region_galar")
                            : form.region === "hisui"
                              ? t("form_region_hisui")
                              : t("form_region_paldea");
                      const breedLabel =
                        form.breed === "combat-breed"
                          ? t("form_breed_combat_breed")
                          : form.breed === "blaze-breed"
                            ? t("form_breed_blaze_breed")
                            : form.breed === "aqua-breed"
                              ? t("form_breed_aqua_breed")
                              : undefined;
                      const label = localizePokemonForm(
                        data.localizedName,
                        form,
                        i18n.language,
                        regionLabel,
                        breedLabel,
                      );
                      return (
                        <Button
                          key={form.form}
                          size="sm"
                          variant={owned ? "default" : "outline"}
                          aria-pressed={owned}
                          className="max-sm:h-10"
                          onClick={() => onTogglePokemonTarget(target, !owned)}
                        >
                          {owned ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                          {label}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {data && tab === "details" && (
          <SheetFooter className="flex-col gap-2 border-t p-4 sm:flex-row">
            <Button
              className="w-full max-sm:h-10 sm:w-auto sm:flex-1"
              variant={isOwned ? "secondary" : "default"}
              onClick={() => onToggleOwned(data.id)}
            >
              {isOwned ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  {t("remove_from_collection")}
                </>
              ) : (
                <>
                  <Circle className="h-4 w-4" />
                  {t("add_to_collection")}
                </>
              )}
            </Button>
            {onToggleWishlist &&
              (() => {
                const key = pokemonWishlistKey(data.id);
                const wishlisted = wishlist?.has(key) ?? false;
                return (
                  <Button
                    variant={wishlisted ? "default" : "outline"}
                    className="w-full max-sm:h-10 sm:w-auto"
                    aria-pressed={wishlisted}
                    aria-label={t(wishlisted ? "wishlist_remove_item" : "wishlist_add_item", {
                      name: data.localizedName,
                    })}
                    onClick={() => onToggleWishlist("pokemon", key, !wishlisted)}
                  >
                    <Star className={wishlisted ? "h-4 w-4 fill-current" : "h-4 w-4"} />
                    {t("wishlist")}
                  </Button>
                );
              })()}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
