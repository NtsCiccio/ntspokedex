import { cn } from "cn";
import { CheckCircle2, Circle, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import { localizePokemonName } from "@/lib/pokemonNames";
import { typeClass } from "@/lib/pokemonTypes";
import type { Pokemon } from "@/types/pokemon";

interface Props {
  pokemon: Pokemon;
  isOwned: boolean;
  isWishlisted?: boolean;
  typeTranslations?: Record<string, string>;
  onSelect: () => void;
  onToggleOwned: (id: number) => void;
}

export function PokemonCard({
  pokemon,
  isOwned,
  isWishlisted,
  typeTranslations,
  onSelect,
  onToggleOwned,
}: Props) {
  const { t, i18n } = useTranslation();
  const displayName = localizePokemonName(pokemon.id, pokemon.name, i18n.language);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleOwned(pokemon.id);
  };

  return (
    <div
      className={cn(
        "group/card relative flex min-h-[168px] flex-col items-center justify-center rounded-xl border p-3 text-center transition-all",
        isOwned
          ? "border-primary/35 bg-primary/5"
          : "border-border/70 bg-card hover:border-primary/30 hover:bg-muted/30",
      )}
    >
      <button
        type="button"
        aria-label={t("open_pokemon", { name: displayName })}
        onClick={onSelect}
        className="absolute inset-0 z-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      <span className="pointer-events-none absolute top-2 left-2.5 z-0 text-[11px] tabular-nums text-muted-foreground">
        #{pokemon.id.toString().padStart(3, "0")}
      </span>
      {isWishlisted && (
        <Star
          aria-label={t("wishlist")}
          className="pointer-events-none absolute top-2 left-11 z-0 h-3.5 w-3.5 fill-amber-400 text-amber-400"
        />
      )}

      <button
        type="button"
        aria-pressed={isOwned}
        aria-label={isOwned ? t("remove_from_collection") : t("add_to_collection")}
        onClick={handleToggle}
        className="absolute top-1 right-1 z-10 flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground/40 transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:pointer-fine:h-8 sm:pointer-fine:w-8"
      >
        {isOwned ? (
          <CheckCircle2 className="h-5 w-5 text-primary sm:h-4 sm:w-4" />
        ) : (
          <Circle className="h-5 w-5 group-hover/card:text-muted-foreground sm:h-4 sm:w-4" />
        )}
      </button>

      <div className="pointer-events-none flex flex-col items-center">
        <img
          src={pokemon.sprite}
          alt=""
          className={cn(
            "h-20 w-20 object-contain transition-transform group-hover/card:scale-105",
            !isOwned && "opacity-45 grayscale",
          )}
          loading="lazy"
        />
        <div className="mt-1 w-full truncate text-xs font-semibold">{displayName}</div>
        <div className="mt-1 flex flex-wrap justify-center gap-1">
          {pokemon.types.map((type) => (
            <span
              key={type}
              className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", typeClass(type))}
            >
              {typeTranslations?.[type] || type}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
