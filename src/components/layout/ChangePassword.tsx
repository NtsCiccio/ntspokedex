import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SyncController } from "@/hooks/useSync";
import { changePassword, SyncApiError } from "@/services/syncApi";

const ERROR_KEYS: Record<string, string> = {
  invalid_password: "password_wrong",
  rate_limited: "password_rate_limited",
  network_error: "sync_error_network",
};

export function ChangePassword({ sync }: { sync: SyncController }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { serverUrl, token, user } = sync.state;

  const close = () => {
    setOpen(false);
    setCurrent("");
    setNext("");
    setRepeat("");
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!serverUrl || !token) return;
    if (next !== repeat) {
      setError(t("password_mismatch"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await changePassword(serverUrl, token, current, next);
      close();
      toast.success(t("password_changed"));
      void sync.refreshSessions();
    } catch (caught) {
      console.error("failed to change password", caught);
      const code = caught instanceof SyncApiError ? caught.code : "";
      setError(t(ERROR_KEYS[code] ?? "sync_error_generic"));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Button variant="outline" size="sm" className="max-sm:h-10" onClick={() => setOpen(true)}>
        {t("password_change")}
      </Button>
    );
  }

  const field = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    isNew: boolean,
  ) => (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <Input
        id={id}
        type="password"
        autoComplete={isNew ? "new-password" : "current-password"}
        minLength={isNew ? 8 : undefined}
        maxLength={128}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
      />
    </div>
  );

  return (
    <form className="w-full space-y-3 rounded-lg border p-3" onSubmit={submit}>
      {/* lets a password manager know which saved account to update */}
      <input
        type="text"
        autoComplete="username"
        value={user?.username ?? ""}
        readOnly
        className="hidden"
      />
      {field("password-current", t("password_current"), current, setCurrent, false)}
      {field("password-new", t("password_new"), next, setNext, true)}
      {field("password-repeat", t("password_repeat"), repeat, setRepeat, true)}
      <p className="text-xs text-muted-foreground">{t("password_hint")}</p>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="max-sm:h-10" disabled={busy}>
          {t("password_change")}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="max-sm:h-10" onClick={close}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
