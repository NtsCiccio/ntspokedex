import { Check, RotateCw, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Progress } from "@/components/ui/progress";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  Sidebar as SidebarRoot,
  useSidebar,
} from "@/components/ui/sidebar";
import type { GenerationStat } from "@/hooks/useGenerationStats";
import type { Collection } from "@/lib/collectionModel";
import { romanNumeral } from "@/lib/pokemonTypes";
import { capitalize } from "@/lib/utils";
import { CollectionSwitcher } from "./CollectionSwitcher";

interface Props {
  stats: GenerationStat[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  activeGen: string;
  onGenChange: (value: string) => void;
  onOpenSettings: () => void;
  collections: Collection[];
  activeCollectionId: string | null;
  onCollectionSelect: (collectionId: string) => void;
  onCollectionCreate: (name: string) => void | Promise<void>;
  onCollectionRename: (collectionId: string, name: string) => void | Promise<void>;
  onCollectionDelete: (collectionId: string) => void | Promise<void>;
  onShareCollection: () => void;
}

function regionLabel(stat: GenerationStat): string {
  if (!stat.region) return `Gen ${romanNumeral(stat.id)}`;
  return capitalize(stat.region);
}

// 90% and up gets the check mark: "almost complete" in the UI
const ALMOST_COMPLETE = 90;

export function Sidebar({
  stats,
  isLoading,
  isError,
  onRetry,
  activeGen,
  onGenChange,
  onOpenSettings,
  collections,
  activeCollectionId,
  onCollectionSelect,
  onCollectionCreate,
  onCollectionRename,
  onCollectionDelete,
  onShareCollection,
}: Props) {
  const { t } = useTranslation();
  const { setOpenMobile } = useSidebar();

  const selectGeneration = (name: string) => {
    onGenChange(name);
    setOpenMobile(false);
  };

  const selectCollection = (collectionId: string) => {
    onCollectionSelect(collectionId);
    setOpenMobile(false);
  };

  const total = stats.reduce((sum, stat) => sum + stat.total, 0);
  const owned = stats.reduce((sum, stat) => sum + stat.owned, 0);
  const progress = total > 0 ? (owned / total) * 100 : 0;

  return (
    // absolute: the generated component is fixed to the viewport and would cover the header
    <SidebarRoot collapsible="icon" className="absolute h-full">
      <SidebarContent className="pt-[calc(0.75rem_+_env(safe-area-inset-top))] md:pt-3">
        <div className="group-data-[collapsible=icon]:hidden">
          <div className="mx-2 mb-3 border-b border-black/20 px-2 pb-3">
            <CollectionSwitcher
              collections={collections}
              activeCollectionId={activeCollectionId}
              onSelect={selectCollection}
              onCreate={onCollectionCreate}
              onRename={onCollectionRename}
              onDelete={onCollectionDelete}
              onShare={onShareCollection}
            />
            <div className="flex items-baseline justify-between text-[11px] text-sidebar-foreground/80">
              <span>{t("collection")}</span>
              <span className="tabular-nums text-sidebar-foreground">
                {owned}/{total} · {Math.round(progress)}%
              </span>
            </div>
            <Progress
              value={progress}
              aria-label={t("collection")}
              className="mt-1.5 h-1 [&_[data-slot=progress-indicator]]:bg-sidebar-foreground [&_[data-slot=progress-track]]:bg-sidebar-foreground/20"
            />
          </div>
        </div>
        <SidebarGroup>
          <SidebarGroupLabel>{t("generation")}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {isLoading ? (
                Array.from({ length: 9 }, (_, index) => `gen-skeleton-${index}`).map((key) => (
                  <SidebarMenuItem key={key}>
                    <SidebarMenuSkeleton showIcon />
                  </SidebarMenuItem>
                ))
              ) : isError ? (
                <SidebarMenuItem>
                  <SidebarMenuButton onClick={onRetry} tooltip={t("retry")}>
                    <RotateCw className="h-4 w-4" />
                    <span>{t("retry")}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : (
                stats.map((stat) => {
                  const percentage = stat.total > 0 ? (stat.owned / stat.total) * 100 : 0;
                  const label = regionLabel(stat);

                  return (
                    <SidebarMenuItem key={stat.name}>
                      <SidebarMenuButton
                        isActive={activeGen === stat.name}
                        tooltip={`${label} · ${stat.owned}/${stat.total}${
                          percentage >= ALMOST_COMPLETE ? ` · ${t("almost_complete")}` : ""
                        }`}
                        onClick={() => selectGeneration(stat.name)}
                        className="h-auto flex-col items-stretch gap-1.5 py-2"
                      >
                        <span className="flex w-full items-center gap-2">
                          <span className="w-5 shrink-0 text-[11px] font-semibold tabular-nums text-sidebar-foreground/80 group-data-[active]/menu-button:text-sidebar-foreground">
                            {romanNumeral(stat.id)}
                          </span>
                          <span className="truncate text-[13px] font-medium">{label}</span>
                          <span className="ml-auto shrink-0 text-[11px] tabular-nums text-sidebar-foreground/80 group-data-[active]/menu-button:text-sidebar-foreground group-data-[collapsible=icon]:hidden">
                            {stat.owned}/{stat.total}
                          </span>
                          {percentage >= ALMOST_COMPLETE && (
                            <Check
                              aria-hidden="true"
                              className="h-3 w-3 shrink-0 text-sidebar-foreground group-data-[collapsible=icon]:hidden"
                            />
                          )}
                        </span>
                        <span className="h-1 w-full overflow-hidden rounded-full bg-sidebar-foreground/20 group-data-[collapsible=icon]:hidden">
                          <span
                            className="block h-full rounded-full bg-sidebar-foreground/90"
                            style={{ width: `${percentage}%` }}
                          />
                        </span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-black/20 px-2 pt-2 pb-[calc(0.5rem_+_env(safe-area-inset-bottom))]">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={onOpenSettings}
              tooltip={t("settings_title")}
              className="pointer-coarse:h-10 max-sm:h-10"
            >
              <Settings className="h-4 w-4" />
              <span>{t("settings_title")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </SidebarRoot>
  );
}
