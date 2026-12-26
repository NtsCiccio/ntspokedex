import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SyncController } from "@/hooks/useSync";
import { downloadBlob } from "@/lib/download";
import { inviteLink } from "@/lib/invite";
import { formatDateTime } from "@/lib/utils";
import {
  type AdminBackupList,
  type AdminInvite,
  type AdminSettings,
  type AdminUser,
  type CreatedInvite,
  createAdminBackup,
  createAdminInvite,
  downloadAdminBackup,
  getAdminSettings,
  listAdminBackups,
  listAdminInvites,
  listAdminUserSessions,
  listAdminUsers,
  revokeAdminInvite,
  revokeAdminSession,
  type SessionInfo,
  setAdminUserDisabled,
  updateAdminSettings,
} from "@/services/syncApi";

interface Props {
  open: boolean;
  sync: SyncController;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AdminPanel({ open, sync }: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "it";
  const baseUrl = sync.state.serverUrl;
  const token = sync.state.token;

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [invites, setInvites] = useState<AdminInvite[]>([]);
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [backups, setBackups] = useState<AdminBackupList>({ backups: [], files: [] });
  const [groupName, setGroupName] = useState("");
  const [retention, setRetention] = useState("14");
  const [createdInvite, setCreatedInvite] = useState<CreatedInvite | null>(null);
  const [sessions, setSessions] = useState<{
    user: AdminUser;
    items: SessionInfo[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !baseUrl || !token) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      listAdminUsers(baseUrl, token),
      listAdminInvites(baseUrl, token),
      getAdminSettings(baseUrl, token),
      listAdminBackups(baseUrl, token),
    ])
      .then(([nextUsers, nextInvites, nextSettings, nextBackups]) => {
        if (cancelled) return;
        setUsers(nextUsers);
        setInvites(nextInvites);
        setSettings(nextSettings);
        setGroupName(nextSettings.groupName);
        setRetention(String(nextSettings.backupRetention));
        setBackups(nextBackups);
      })
      .catch((caught) => {
        console.error("failed to load admin data", caught);
        if (!cancelled) toast.error(t("admin_error"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, baseUrl, token, t]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (caught) {
      console.error("admin action failed", caught);
      toast.error(t("admin_error"));
    } finally {
      setBusy(false);
    }
  };

  const toggleDisabled = (user: AdminUser) => {
    if (!baseUrl || !token) return;
    if (
      !user.disabled &&
      !window.confirm(t("admin_disable_confirm", { username: user.displayUsername ?? user.name }))
    ) {
      return;
    }
    void run(async () => {
      const updated = await setAdminUserDisabled(baseUrl, token, user.id, !user.disabled);
      setUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    });
  };

  const openSessions = (user: AdminUser) => {
    if (!baseUrl || !token) return;
    void run(async () => {
      const items = await listAdminUserSessions(baseUrl, token, user.id);
      setSessions({ user, items });
    });
  };

  const revokeSession = (sessionId: string) => {
    if (!baseUrl || !token || !sessions) return;
    void run(async () => {
      await revokeAdminSession(baseUrl, token, sessionId);
      const items = await listAdminUserSessions(baseUrl, token, sessions.user.id);
      setSessions({ user: sessions.user, items });
    });
  };

  const createInvite = () => {
    if (!baseUrl || !token) return;
    void run(async () => {
      const invite = await createAdminInvite(baseUrl, token, 7);
      setCreatedInvite(invite);
      setInvites(await listAdminInvites(baseUrl, token));
    });
  };

  const revokeInvite = (invite: AdminInvite) => {
    if (!baseUrl || !token) return;
    if (!window.confirm(t("admin_invite_revoke_confirm"))) return;
    void run(async () => {
      await revokeAdminInvite(baseUrl, token, invite.id);
      setInvites((current) => current.filter((item) => item.id !== invite.id));
    });
  };

  const saveSettings = () => {
    if (!baseUrl || !token) return;
    const parsedRetention = Number(retention);
    if (!Number.isInteger(parsedRetention) || parsedRetention < 1 || parsedRetention > 365) {
      toast.error(t("admin_retention_invalid"));
      return;
    }
    if (groupName.trim().length === 0) return;
    void run(async () => {
      const updated = await updateAdminSettings(baseUrl, token, {
        groupName: groupName.trim(),
        backupRetention: parsedRetention,
      });
      setSettings(updated);
      setGroupName(updated.groupName);
      setRetention(String(updated.backupRetention));
      toast.success(t("admin_settings_saved"));
    });
  };

  const toggleOpenRegistration = () => {
    if (!baseUrl || !token || !settings) return;
    void run(async () => {
      const updated = await updateAdminSettings(baseUrl, token, {
        openRegistration: !settings.openRegistration,
      });
      setSettings(updated);
    });
  };

  const createBackup = () => {
    if (!baseUrl || !token) return;
    void run(async () => {
      await createAdminBackup(baseUrl, token);
      setBackups(await listAdminBackups(baseUrl, token));
      toast.success(t("admin_backup_created"));
    });
  };

  const downloadBackup = (filename: string) => {
    if (!baseUrl || !token) return;
    void run(async () => {
      const blob = await downloadAdminBackup(baseUrl, token, filename);
      if ((await downloadBlob(blob, filename)) === "failed") toast.error(t("download_error"));
    });
  };

  const copyInviteLink = (link: string) => {
    void run(async () => {
      await navigator.clipboard.writeText(link);
      toast.success(t("admin_invite_link_copied"));
    });
  };

  const createdLink = createdInvite && baseUrl ? inviteLink(baseUrl, createdInvite.token) : null;

  if (loading) {
    return <p className="text-xs text-muted-foreground">{t("loading")}</p>;
  }

  return (
    <div className="space-y-4">
      <section>
        <h4 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t("admin_settings_title")}
        </h4>
        <div className="space-y-2">
          <div className="space-y-1">
            <label htmlFor="admin-group-name" className="text-xs text-muted-foreground">
              {t("admin_group_name")}
            </label>
            <Input
              id="admin-group-name"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              className="max-sm:h-10"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="admin-retention" className="text-xs text-muted-foreground">
              {t("admin_backup_retention")}
            </label>
            <Input
              id="admin-retention"
              type="number"
              min={1}
              max={365}
              value={retention}
              onChange={(event) => setRetention(event.target.value)}
              className="max-sm:h-10"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="max-sm:h-10"
              disabled={busy || groupName.trim().length === 0}
              onClick={saveSettings}
            >
              {t("admin_save_settings")}
            </Button>
            <Button
              size="sm"
              variant={settings?.openRegistration ? "default" : "outline"}
              aria-pressed={Boolean(settings?.openRegistration)}
              className="max-sm:h-10"
              disabled={busy || !settings}
              onClick={toggleOpenRegistration}
            >
              {t("admin_open_registration")}:{" "}
              {settings?.openRegistration ? t("admin_enabled") : t("admin_disabled")}
            </Button>
          </div>
        </div>
      </section>

      <section className="border-t pt-3">
        <h4 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t("admin_users_title")}
        </h4>
        <div className="space-y-1.5">
          {users.map((user) => (
            <div key={user.id} className="rounded-lg border px-2 py-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{user.displayUsername ?? user.name}</span>
                  <span className="ml-1.5 text-muted-foreground">{user.role}</span>
                  {user.disabled && (
                    <span className="ml-1.5 rounded bg-muted px-1 py-0.5 text-[10px]">
                      {t("admin_disabled")}
                    </span>
                  )}
                </div>
                <div className="flex gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="max-sm:h-10"
                    disabled={busy}
                    onClick={() => openSessions(user)}
                  >
                    {t("admin_sessions")}
                  </Button>
                  <Button
                    variant={user.disabled ? "outline" : "destructive"}
                    size="sm"
                    className="max-sm:h-10"
                    disabled={busy}
                    onClick={() => toggleDisabled(user)}
                  >
                    {user.disabled ? t("admin_enable") : t("admin_disable")}
                  </Button>
                </div>
              </div>
              {sessions?.user.id === user.id && (
                <div className="mt-2 space-y-1 border-t pt-2">
                  {sessions.items.length === 0 ? (
                    <p className="text-muted-foreground">{t("settings_sessions_empty")}</p>
                  ) : (
                    sessions.items.map((session) => (
                      <div
                        key={session.id}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="min-w-0 flex-1 truncate text-muted-foreground">
                          {session.userAgent ?? t("settings_session_unknown_device")} ·{" "}
                          {formatDateTime(session.createdAt, language)}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          className="max-sm:h-10"
                          disabled={busy}
                          onClick={() => revokeSession(session.id)}
                        >
                          {t("settings_session_revoke")}
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="border-t pt-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {t("admin_invites_title")}
          </h4>
          <Button size="sm" className="max-sm:h-10" disabled={busy} onClick={createInvite}>
            {t("admin_invite_create")}
          </Button>
        </div>
        {createdInvite && createdLink && (
          <div className="mb-2 rounded-lg border border-dashed p-2 text-xs">
            <p className="text-muted-foreground">{t("admin_invite_created_hint")}</p>
            <p className="mt-2 text-muted-foreground">{t("admin_invite_link")}</p>
            <p className="font-mono break-all select-all">{createdLink}</p>
            {/* the clipboard is missing when the server is reached over plain HTTP */}
            {navigator.clipboard && (
              <Button
                variant="outline"
                size="sm"
                className="mt-1 max-sm:h-10"
                disabled={busy}
                onClick={() => copyInviteLink(createdLink)}
              >
                {t("admin_invite_copy_link")}
              </Button>
            )}
            <p className="mt-2 text-muted-foreground">{t("admin_invite_code")}</p>
            <p className="font-mono break-all select-all">{createdInvite.token}</p>
          </div>
        )}
        <div className="space-y-1.5">
          {invites.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("admin_invites_empty")}</p>
          ) : (
            invites.map((invite) => (
              <div
                key={invite.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs"
              >
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {formatDateTime(invite.createdAt, language)} ·{" "}
                  {invite.used
                    ? t("admin_invite_used")
                    : invite.expired
                      ? t("admin_invite_expired")
                      : t("admin_invite_active")}
                </span>
                {!invite.used && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="max-sm:h-10"
                    disabled={busy}
                    onClick={() => revokeInvite(invite)}
                  >
                    {t("sharing_revoke")}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      <section className="border-t pt-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {t("admin_backups_title")}
          </h4>
          <Button size="sm" className="max-sm:h-10" disabled={busy} onClick={createBackup}>
            {t("admin_backup_create")}
          </Button>
        </div>
        <p className="mb-2 text-xs text-muted-foreground">{t("admin_backup_hint")}</p>
        <div className="space-y-1.5">
          {backups.backups.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("admin_backups_empty")}</p>
          ) : (
            backups.backups.map((entry) => (
              <div key={entry.id} className="rounded-lg border px-2 py-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    {entry.filename ?? t("admin_backup_no_file")}
                  </span>
                  <span className="text-muted-foreground">
                    {entry.trigger} · {entry.status}
                  </span>
                </div>
                <p className="mt-0.5 text-muted-foreground">
                  {formatDateTime(entry.startedAt, language)}
                  {entry.size !== null ? ` · ${formatSize(entry.size)}` : ""}
                  {entry.error ? ` · ${entry.error}` : ""}
                </p>
                {backups.files.some((file) => file.filename === entry.filename) && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-1.5 max-sm:h-10"
                    disabled={busy}
                    onClick={() => entry.filename && downloadBackup(entry.filename)}
                  >
                    {t("admin_backup_download")}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
