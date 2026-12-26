import { cn } from "cn";
import { Database, Info, Languages, RefreshCw, Server, Shield, X } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import type { SyncController } from "@/hooks/useSync";
import { isBrowserPwa } from "@/lib/pwa";
import type { ConnectChoice } from "@/lib/syncConnect";
import { AdminPanel } from "./AdminPanel";

export interface PendingImport {
  fileName: string;
  collections: number;
  pokemon: number;
  cards: number;
  legacy: boolean;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  collectionsCount: number;
  pokemonCount: number;
  totalPokemonCount: number;
  totalCardCount: number;
  onExport: (format: "json" | "csv") => void;
  onChooseFile: () => void;
  pendingImport: PendingImport | null;
  onConfirmImport: () => void;
  onCancelImport: () => void;
  sync: SyncController;
}

function Section({
  icon,
  title,
  children,
  className,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("border-t pt-4 first:border-t-0 first:pt-0", className)}>
      <h3 className="mb-2 flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function formatSessionDate(value: string, language: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(language === "en" ? "en-US" : "it-IT", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export function SettingsSheet({
  open,
  onOpenChange,
  collectionsCount,
  pokemonCount,
  totalPokemonCount,
  totalCardCount,
  onExport,
  onChooseFile,
  pendingImport,
  onConfirmImport,
  onCancelImport,
  sync,
}: Props) {
  const { t, i18n } = useTranslation();
  const isMobile = useIsMobile();
  const language = i18n.language.startsWith("en") ? "en" : "it";

  const isPwa = isBrowserPwa();
  const [serverInput, setServerInput] = useState(
    sync.state.serverUrl || (isPwa ? window.location.origin : ""),
  );
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState("");
  const [logoutOpen, setLogoutOpen] = useState(false);

  useEffect(() => {
    if (sync.state.serverUrl) setServerInput(sync.state.serverUrl);
    else if (isPwa) setServerInput(window.location.origin);
  }, [sync.state.serverUrl, isPwa]);

  const { refreshSessions, loadOidcConfig } = sync;
  const userId = sync.state.user?.id;
  useEffect(() => {
    if (open && userId) void refreshSessions();
  }, [open, refreshSessions, userId]);
  useEffect(() => {
    if (!open || userId) return;
    const timer = window.setTimeout(() => void loadOidcConfig(serverInput), 300);
    return () => window.clearTimeout(timer);
  }, [open, loadOidcConfig, serverInput, userId]);

  const submitAuth = (event: FormEvent) => {
    event.preventDefault();
    if (authMode === "login") {
      void sync.login(serverInput, username.trim(), password);
      return;
    }
    void sync.register(serverInput, {
      username: username.trim(),
      password,
      email: email.trim() || undefined,
      invite: invite.trim() || undefined,
    });
  };

  const closeConnect = () => {
    setPassword("");
    void sync.cancelConnect();
  };

  const statusLabel = (() => {
    switch (sync.state.lastSyncStatus) {
      case "syncing":
        return t("sync_status_syncing");
      case "error":
        return t("sync_status_error");
      case "offline":
        return t("sync_status_offline");
      default:
        return t("sync_status_idle");
    }
  })();

  const choiceText = (choice: ConnectChoice) => {
    switch (choice) {
      case "add":
        return { title: t("sync_choice_add_title"), hint: t("sync_choice_add_hint") };
      case "use_server":
        return {
          title: t("sync_choice_use_server_title"),
          hint: t("sync_choice_use_server_hint"),
        };
      default:
        return {
          title: t("sync_choice_overwrite_server_title"),
          hint: t("sync_choice_overwrite_server_hint"),
        };
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "gap-0 p-0",
          isMobile
            ? "max-h-[85dvh] rounded-t-xl pb-[env(safe-area-inset-bottom)]"
            : "data-[side=right]:top-1/2 data-[side=right]:bottom-auto data-[side=right]:left-1/2 data-[side=right]:right-auto data-[side=right]:h-auto data-[side=right]:max-h-[min(90dvh,44rem)] data-[side=right]:w-[min(32rem,calc(100vw-4rem))] data-[side=right]:max-w-none data-[side=right]:-translate-x-1/2 data-[side=right]:-translate-y-1/2 data-[side=right]:rounded-xl data-[side=right]:border data-[side=right]:shadow-2xl data-[side=right]:data-starting-style:-translate-x-1/2 data-[side=right]:data-starting-style:-translate-y-1/2 data-[side=right]:data-ending-style:-translate-x-1/2 data-[side=right]:data-ending-style:-translate-y-1/2",
        )}
      >
        <SheetHeader className="flex-row items-start gap-3 border-b p-4">
          <div className="min-w-0 flex-1">
            <SheetTitle>{t("settings_title")}</SheetTitle>
            <SheetDescription>{t("settings_description")}</SheetDescription>
          </div>
          <SheetClose
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("close")}
                className="shrink-0 max-sm:h-10 max-sm:w-10"
              />
            }
          >
            <X className="h-4 w-4" />
          </SheetClose>
        </SheetHeader>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          <Section icon={<Server className="h-3.5 w-3.5" />} title={t("settings_server")}>
            {sync.connect ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">{t("sync_conflict_title")}</p>
                <p className="text-xs text-muted-foreground">{t("sync_conflict_description")}</p>
                <div className="flex flex-col gap-2">
                  {sync.connect.choices.map((choice) => {
                    const text = choiceText(choice);
                    return (
                      <Button
                        key={choice}
                        variant={choice === "add" ? "default" : "outline"}
                        className="h-auto w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left whitespace-normal"
                        disabled={sync.busy}
                        onClick={() => void sync.confirmConnect(choice)}
                      >
                        <span className="text-sm font-medium">{text.title}</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {text.hint}
                        </span>
                      </Button>
                    );
                  })}
                </div>
                <Button variant="ghost" size="sm" onClick={closeConnect}>
                  {t("cancel")}
                </Button>
              </div>
            ) : sync.state.user ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {t("settings_account_signed_in", {
                    username: sync.state.user.username,
                    server: sync.state.serverUrl,
                  })}
                </p>
                {logoutOpen ? (
                  <div className="mt-3 space-y-2 rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">
                      {sync.state.pending.length > 0
                        ? t("settings_logout_pending_warning", {
                            count: sync.state.pending.length,
                          })
                        : t("settings_logout_description")}
                    </p>
                    <div className="flex flex-col gap-2">
                      <Button
                        disabled={sync.busy}
                        onClick={() => {
                          setLogoutOpen(false);
                          void sync.logout(true);
                        }}
                      >
                        {t("settings_logout_keep")}
                      </Button>
                      <Button
                        variant="destructive"
                        disabled={sync.busy}
                        onClick={() => {
                          setLogoutOpen(false);
                          void sync.logout(false);
                        }}
                      >
                        {t("settings_logout_remove")}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setLogoutOpen(false)}>
                        {t("cancel")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                        {t("settings_sessions")}
                      </h4>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="max-sm:h-10"
                        disabled={sync.busy}
                        onClick={() => void sync.refreshSessions()}
                      >
                        {t("settings_sessions_refresh")}
                      </Button>
                    </div>
                    {sync.sessions.length === 0 ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t("settings_sessions_empty")}
                      </p>
                    ) : (
                      <div className="mt-2 space-y-2">
                        {sync.sessions.map((session) => (
                          <div key={session.id} className="rounded-lg border p-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="min-w-0 flex-1 truncate">
                                {session.userAgent ?? t("settings_session_unknown_device")}
                              </span>
                              {session.current && (
                                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px]">
                                  {t("settings_session_current")}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-muted-foreground">
                              {t("settings_session_details", {
                                ip: session.ipAddress ?? "—",
                                created: formatSessionDate(session.createdAt, language),
                                expires: formatSessionDate(session.expiresAt, language),
                              })}
                            </p>
                            {!session.current && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="mt-2 max-sm:h-10"
                                disabled={sync.busy}
                                onClick={() => void sync.revokeSession(session.id)}
                              >
                                {t("settings_session_revoke")}
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3 max-sm:h-10"
                      disabled={sync.busy}
                      onClick={() => setLogoutOpen(true)}
                    >
                      {t("settings_logout")}
                    </Button>
                  </>
                )}
              </>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  {isPwa ? t("settings_pwa_hint") : t("settings_server_hint")}
                </p>
                <form className="mt-3 space-y-3" onSubmit={submitAuth}>
                  {isPwa ? (
                    <p className="text-xs text-muted-foreground">
                      {t("settings_pwa_server_hint", { server: serverInput })}
                    </p>
                  ) : (
                    <div className="space-y-1">
                      <label
                        htmlFor="settings-server-url"
                        className="text-xs text-muted-foreground"
                      >
                        {t("settings_server_url")}
                      </label>
                      <div className="flex gap-2">
                        <Input
                          id="settings-server-url"
                          type="url"
                          inputMode="url"
                          autoComplete="url"
                          placeholder="https://pokedex.example.com"
                          value={serverInput}
                          onChange={(event) => {
                            setServerInput(event.target.value);
                            sync.clearError();
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="shrink-0 max-sm:h-10"
                          disabled={sync.busy || serverInput.trim().length === 0}
                          onClick={() => void sync.checkServer(serverInput)}
                        >
                          {t("settings_server_check")}
                        </Button>
                      </div>
                      {sync.serverInfo && (
                        <p className="text-xs text-muted-foreground">
                          {t("settings_server_verified", {
                            name: sync.serverInfo.groupName,
                            version: sync.serverInfo.serverVersion,
                          })}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex gap-1 rounded-lg border-0 bg-muted/60 p-0.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={authMode === "login" ? "default" : "ghost"}
                      aria-pressed={authMode === "login"}
                      className="flex-1 max-sm:h-10"
                      onClick={() => {
                        setAuthMode("login");
                        sync.clearError();
                      }}
                    >
                      {t("settings_login")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={authMode === "register" ? "default" : "ghost"}
                      aria-pressed={authMode === "register"}
                      className="flex-1 max-sm:h-10"
                      onClick={() => {
                        setAuthMode("register");
                        sync.clearError();
                      }}
                    >
                      {t("settings_register")}
                    </Button>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="settings-username" className="text-xs text-muted-foreground">
                      {t("settings_username")}
                    </label>
                    <Input
                      id="settings-username"
                      autoComplete="username"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="settings-password" className="text-xs text-muted-foreground">
                      {t("settings_password")}
                    </label>
                    <Input
                      id="settings-password"
                      type="password"
                      autoComplete={authMode === "login" ? "current-password" : "new-password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                    />
                  </div>
                  {authMode === "register" && (
                    <>
                      <div className="space-y-1">
                        <label htmlFor="settings-invite" className="text-xs text-muted-foreground">
                          {t("settings_invite")}
                        </label>
                        <Input
                          id="settings-invite"
                          value={invite}
                          onChange={(event) => setInvite(event.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="settings-email" className="text-xs text-muted-foreground">
                          {t("settings_email")}
                        </label>
                        <Input
                          id="settings-email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                        />
                      </div>
                    </>
                  )}
                  {authMode === "login" && sync.oidc?.inviteRequired && (
                    <div className="space-y-1">
                      <label htmlFor="settings-invite" className="text-xs text-muted-foreground">
                        {t("settings_invite")}
                      </label>
                      <Input
                        id="settings-invite"
                        value={invite}
                        onChange={(event) => setInvite(event.target.value)}
                      />
                    </div>
                  )}
                  <Button
                    type="submit"
                    className="w-full max-sm:h-10"
                    disabled={sync.busy || serverInput.trim().length === 0}
                  >
                    {sync.busy
                      ? t("sync_in_progress")
                      : authMode === "login"
                        ? t("settings_login")
                        : t("settings_register")}
                  </Button>
                </form>
                {sync.oidc && (
                  <div className="mt-3 space-y-2 border-t pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full max-sm:h-10"
                      disabled={sync.busy || serverInput.trim().length === 0}
                      onClick={() =>
                        void sync.loginWithOidc(serverInput, {
                          invite: invite.trim() || undefined,
                        })
                      }
                    >
                      {sync.oidcPending
                        ? t("settings_oidc_waiting")
                        : t("settings_oidc_login", { provider: sync.oidc.displayName })}
                    </Button>
                    {sync.oidcPending && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-full max-sm:h-10"
                        onClick={sync.cancelOidc}
                      >
                        {t("cancel")}
                      </Button>
                    )}
                  </div>
                )}
              </>
            )}
            {sync.error && <p className="mt-2 text-xs text-destructive">{sync.error}</p>}
          </Section>

          <Section icon={<RefreshCw className="h-3.5 w-3.5" />} title={t("settings_sync")}>
            {sync.state.user ? (
              <>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">{t("settings_sync_status")}</dt>
                  <dd>{statusLabel}</dd>
                  <dt className="text-muted-foreground">{t("settings_sync_last")}</dt>
                  <dd>
                    {sync.state.lastSyncAt
                      ? formatSessionDate(new Date(sync.state.lastSyncAt).toISOString(), language)
                      : t("settings_sync_never")}
                  </dd>
                  <dt className="text-muted-foreground">{t("settings_sync_pending")}</dt>
                  <dd>{t("sync_pending_count", { count: sync.state.pending.length })}</dd>
                  <dt className="text-muted-foreground">{t("settings_sync_epoch")}</dt>
                  <dd className="truncate font-mono">{sync.state.epoch ?? "—"}</dd>
                </dl>
                <Button
                  className="mt-3 w-full max-sm:h-10"
                  disabled={sync.busy}
                  onClick={() => void sync.syncNow()}
                >
                  {sync.busy ? t("sync_in_progress") : t("settings_sync_now")}
                </Button>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">{t("settings_sync_hint")}</p>
            )}
          </Section>

          {sync.state.user?.role === "admin" && (
            <Section icon={<Shield className="h-3.5 w-3.5" />} title={t("admin_title")}>
              <AdminPanel open={open} sync={sync} />
            </Section>
          )}

          <Section icon={<Database className="h-3.5 w-3.5" />} title={t("data_title")}>
            <p className="mb-3 text-xs text-muted-foreground">{t("data_hint")}</p>

            <h4 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {t("export")}
            </h4>
            <div className="flex flex-col gap-2">
              <Button
                variant="outline"
                onClick={() => onExport("json")}
                className="h-auto w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left whitespace-normal"
              >
                <span className="text-sm font-medium">{t("data_export_json_title")}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {t("data_export_json_hint", {
                    collections: collectionsCount,
                    pokemon: totalPokemonCount,
                    cards: totalCardCount,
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

            <h4 className="mt-5 border-t pt-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {t("import")}
            </h4>
            {pendingImport ? (
              <div className="mt-2 rounded-lg border border-dashed p-3">
                <p className="truncate text-sm">{pendingImport.fileName}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t("data_import_ready", {
                    collections: pendingImport.collections,
                    pokemon: pendingImport.pokemon,
                    cards: pendingImport.cards,
                  })}
                </p>
                {pendingImport.legacy && (
                  <p className="mt-2 text-xs text-amber-400">{t("data_import_legacy_warning")}</p>
                )}
                {sync.state.user && (
                  <p className="mt-2 text-xs text-amber-400">{t("data_import_server_warning")}</p>
                )}
                <p className="mt-2 text-xs text-muted-foreground">{t("data_import_backup_note")}</p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" className="max-sm:h-10" onClick={onConfirmImport}>
                    {t("replace")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="max-sm:h-10"
                    onClick={onCancelImport}
                  >
                    {t("cancel")}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-2 mb-3 text-xs text-muted-foreground">{t("data_import_hint")}</p>
                <Button variant="outline" className="w-full max-sm:h-10" onClick={onChooseFile}>
                  {t("data_choose_file")}
                </Button>
              </>
            )}
          </Section>

          <Section
            icon={<Languages className="h-3.5 w-3.5" />}
            title={t("settings_language_label")}
          >
            <fieldset className="m-0 flex gap-1 rounded-lg border-0 bg-muted/60 p-0.5">
              <legend className="sr-only">{t("settings_language_label")}</legend>
              <Button
                size="sm"
                variant={language === "it" ? "default" : "ghost"}
                aria-pressed={language === "it"}
                onClick={() => i18n.changeLanguage("it")}
                className="flex-1 max-sm:h-10"
              >
                {t("language_italian")}
              </Button>
              <Button
                size="sm"
                variant={language === "en" ? "default" : "ghost"}
                aria-pressed={language === "en"}
                onClick={() => i18n.changeLanguage("en")}
                className="flex-1 max-sm:h-10"
              >
                {t("language_english")}
              </Button>
            </fieldset>
          </Section>

          <Section icon={<Info className="h-3.5 w-3.5" />} title={t("settings_info")}>
            <p className="text-xs text-muted-foreground">{t("settings_info_hint")}</p>
          </Section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
