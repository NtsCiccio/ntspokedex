import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { localizePokemonName } from "@/lib/pokemonNames";
import { romanNumeral } from "@/lib/pokemonTypes";
import type { GenerationMatch } from "@/lib/search";

interface Props {
  matches: GenerationMatch[];
  onGoToGeneration: (name: string) => void;
}

const MAX_VISIBLE = 8;

export function OtherGenerationMatches({ matches, onGoToGeneration }: Props) {
  const { t, i18n } = useTranslation();

  const visible = matches.slice(0, MAX_VISIBLE);
  const hidden = matches.length - visible.length;

  return (
    <div className="mb-4 rounded-xl border border-dashed px-3 py-2">
      <p className="mb-2 text-xs font-medium text-muted-foreground">
        {t("found_in_other_generations")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {visible.map((match) => (
          <Button
            key={match.id}
            variant="outline"
            size="sm"
            onClick={() => onGoToGeneration(match.generationName)}
          >
            <span>{localizePokemonName(match.id, match.name, i18n.language)}</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              #{String(match.id).padStart(3, "0")}
            </span>
            <span className="text-xs text-muted-foreground">
              Gen {romanNumeral(match.generationId)}
            </span>
          </Button>
        ))}
        {hidden > 0 && (
          <span className="text-xs text-muted-foreground">
            {t("other_generations_more", { total: hidden })}
          </span>
        )}
      </div>
    </div>
  );
}
