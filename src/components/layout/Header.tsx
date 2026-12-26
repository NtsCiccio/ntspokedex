import { Languages, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { UpdateButton } from "./UpdateButton";

interface Props {
  searchTerm: string;
  onSearchChange: (value: string) => void;
}

const headerButtonClass =
  "text-sidebar-foreground hover:bg-black/20 hover:text-sidebar-foreground focus-visible:border-sidebar-foreground/60 focus-visible:ring-sidebar-foreground/30 max-sm:h-10 dark:hover:bg-black/20";

export function Header({ searchTerm, onSearchChange }: Props) {
  const { t, i18n } = useTranslation();

  const toggleLanguage = () => {
    i18n.changeLanguage(i18n.language === "it" ? "en" : "it");
  };

  return (
    <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-black/25 bg-sidebar px-3 pt-[env(safe-area-inset-top)] text-sidebar-foreground md:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger
          aria-label={t("toggle_sidebar")}
          className="text-sidebar-foreground hover:bg-black/20 hover:text-sidebar-foreground focus-visible:border-sidebar-foreground/60 focus-visible:ring-sidebar-foreground/30 max-sm:size-10 dark:hover:bg-black/20"
        />
        <span
          aria-hidden="true"
          className="relative ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[3px] border-sidebar-foreground/90 bg-ring"
        >
          <span className="absolute top-1 left-1 h-1.5 w-1.5 rounded-full bg-white/85" />
        </span>
        <h1 className="hidden truncate text-base font-semibold tracking-tight sm:block">
          {t("app_title")}
        </h1>
      </div>

      <div className="min-w-0 flex-1 sm:max-w-sm">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-sidebar-foreground/60" />
          <Input
            type="search"
            aria-label={t("search")}
            placeholder={t("search_placeholder")}
            className="h-9 border-transparent bg-black/25 pl-9 text-sidebar-foreground placeholder:text-sidebar-foreground/75 focus-visible:border-sidebar-foreground/50 focus-visible:ring-sidebar-foreground/30 dark:bg-black/25"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
      </div>

      <div className="flex items-center gap-1">
        <UpdateButton className={headerButtonClass} />
        <Button
          variant="ghost"
          size="sm"
          onClick={toggleLanguage}
          aria-label={`${t("toggle_language")} (${i18n.language === "it" ? "IT" : "EN"})`}
          className={headerButtonClass}
        >
          <Languages className="h-4 w-4" />
          <span className="text-xs font-semibold tabular-nums">
            {i18n.language === "it" ? "IT" : "EN"}
          </span>
        </Button>
      </div>
    </header>
  );
}
