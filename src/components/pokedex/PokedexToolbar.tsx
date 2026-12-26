import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { GenerationStat } from "@/hooks/useGenerationStats";
import type { StatusFilter } from "@/lib/collection";
import { romanNumeral } from "@/lib/pokemonTypes";
import { capitalize } from "@/lib/utils";

interface Props {
  stat: GenerationStat | undefined;
  statusFilter: StatusFilter;
  onStatusChange: (value: StatusFilter) => void;
}

const STATUS_OPTIONS: readonly StatusFilter[] = ["all", "owned", "missing", "wishlist"];

export function PokedexToolbar({ stat, statusFilter, onStatusChange }: Props) {
  const { t } = useTranslation();

  const percentage = stat && stat.total > 0 ? (stat.owned / stat.total) * 100 : 0;

  return (
    <div className="sticky top-0 z-20 border-b bg-background/95 px-4 py-3 backdrop-blur md:px-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2 max-sm:basis-full sm:block">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="truncate text-lg font-semibold tracking-tight">
              {stat ? (stat.region ? capitalize(stat.region) : t("generation")) : t("loading")}
            </h2>
            {stat && (
              <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                {t("generation_singular")} {romanNumeral(stat.id)}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:mt-1">
            <Progress
              value={percentage}
              aria-label={
                stat ? `${t("generation_singular")} ${romanNumeral(stat.id)}` : t("loading")
              }
              className="hidden h-1 w-24 sm:block"
            />
            <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
              {stat ? `${stat.owned}/${stat.total}` : "—"} · {Math.round(percentage)}%
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 max-sm:w-full">
          <fieldset className="m-0 flex min-w-0 max-sm:flex-1 items-center gap-0.5 rounded-lg border-0 bg-muted/60 p-0.5">
            <legend className="sr-only">{t("status")}</legend>
            {STATUS_OPTIONS.map((option) => (
              <Button
                key={option}
                size="sm"
                variant={statusFilter === option ? "default" : "ghost"}
                aria-pressed={statusFilter === option}
                onClick={() => onStatusChange(option)}
                className="max-sm:h-10 max-sm:flex-1"
              >
                {t(`status_${option}`)}
              </Button>
            ))}
          </fieldset>
        </div>
      </div>
    </div>
  );
}
