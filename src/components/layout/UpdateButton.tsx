import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { fetchLatestVersion, isNewerVersion, releasesUrl } from "@/lib/updates";

interface Props {
  className?: string;
}

export function UpdateButton({ className }: Props) {
  const { t } = useTranslation();
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      try {
        const current = await getVersion();
        const latest = await fetchLatestVersion();
        if (!cancelled && latest && isNewerVersion(latest, current)) {
          setVersion(latest.replace(/^v/, ""));
        }
      } catch {
        // browser preview or offline: stay silent, the check is informational
      }
    };

    check();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!version) return null;

  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      aria-label={t("update_available", { version })}
      onClick={() => {
        openUrl(releasesUrl).catch((error) => {
          console.error("failed to open the releases page", error);
        });
      }}
    >
      <Download className="h-4 w-4" />
      <span className="text-xs font-semibold tabular-nums">v{version}</span>
    </Button>
  );
}
