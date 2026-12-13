import { cn } from "cn";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import type { ExportFormat } from "@/lib/collection";

export interface PendingImport {
  fileName: string;
  pokemon: number;
  cards: number;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pokemonCount: number;
  cardCount: number;
  onExport: (format: ExportFormat) => void;
  onChooseFile: () => void;
  pendingImport: PendingImport | null;
  onConfirmImport: () => void;
  onCancelImport: () => void;
}

export function DataPanel({
  open,
  onOpenChange,
  pokemonCount,
  cardCount,
  onExport,
  onChooseFile,
  pendingImport,
  onConfirmImport,
  onCancelImport,
}: Props) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "gap-0 p-0",
          // phone: sheet from the bottom, clear of the home indicator
          isMobile
            ? "max-h-[85dvh] rounded-t-xl pb-[env(safe-area-inset-bottom)]"
            : // desktop: centred dialog instead of a sidebar
              "data-[side=right]:top-1/2 data-[side=right]:bottom-auto data-[side=right]:left-1/2 data-[side=right]:right-auto data-[side=right]:h-auto data-[side=right]:max-h-[min(90dvh,40rem)] data-[side=right]:w-[min(30rem,calc(100vw-4rem))] data-[side=right]:max-w-none data-[side=right]:-translate-x-1/2 data-[side=right]:-translate-y-1/2 data-[side=right]:rounded-xl data-[side=right]:border data-[side=right]:shadow-2xl data-[side=right]:data-starting-style:-translate-x-1/2 data-[side=right]:data-starting-style:-translate-y-1/2 data-[side=right]:data-ending-style:-translate-x-1/2 data-[side=right]:data-ending-style:-translate-y-1/2",
        )}
      >
        <SheetHeader className="flex-row items-start gap-3 border-b p-4">
          <div className="min-w-0 flex-1">
            <SheetTitle>{t("data_title")}</SheetTitle>
            <SheetDescription>{t("data_hint")}</SheetDescription>
          </div>
          <SheetClose
            render={
              <Button variant="ghost" size="icon-sm" aria-label={t("close")} className="shrink-0" />
            }
          >
            <X className="h-4 w-4" />
          </SheetClose>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4">
          <section>
            <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {t("export")}
            </h3>
            <div className="flex flex-col gap-2">
              <Button
                variant="outline"
                onClick={() => onExport("json")}
                className="h-auto w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left whitespace-normal"
              >
                <span className="text-sm font-medium">{t("data_export_json_title")}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {t("data_export_json_hint", {
                    pokemon: pokemonCount,
                    cards: cardCount,
                  })}
                </span>
              </Button>
              <Button
                variant="outline"
                onClick={() => onExport("csv")}
                className="h-auto w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left whitespace-normal"
              >
                <span className="text-sm font-medium">{t("data_export_csv_title")}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {t("data_export_csv_hint", { pokemon: pokemonCount })}
                </span>
              </Button>
            </div>
          </section>

          <section className="mt-5 border-t pt-4">
            <h3 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {t("import")}
            </h3>
            {pendingImport ? (
              <div className="rounded-lg border border-dashed p-3">
                <p className="truncate text-sm">{pendingImport.fileName}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t("data_import_ready", {
                    pokemon: pendingImport.pokemon,
                    cards: pendingImport.cards,
                  })}
                </p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" onClick={onConfirmImport}>
                    {t("replace")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={onCancelImport}>
                    {t("cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="mb-3 text-xs text-muted-foreground">{t("data_import_hint")}</p>
                <Button variant="outline" className="w-full" onClick={onChooseFile}>
                  {t("data_choose_file")}
                </Button>
              </>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
