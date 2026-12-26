import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminPanel } from "@/components/layout/AdminPanel";
import type { SyncController } from "@/hooks/useSync";
import { emptySyncState, type SyncState } from "@/lib/syncModel";
import {
  createAdminBackup,
  createAdminInvite,
  getAdminSettings,
  listAdminBackups,
  listAdminInvites,
  listAdminUserSessions,
  listAdminUsers,
  revokeAdminInvite,
  setAdminUserDisabled,
  updateAdminSettings,
} from "@/services/syncApi";

vi.mock("@/services/syncApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/syncApi")>();
  return {
    ...actual,
    listAdminUsers: vi.fn(),
    setAdminUserDisabled: vi.fn(),
    listAdminUserSessions: vi.fn(),
    revokeAdminSession: vi.fn(),
    listAdminInvites: vi.fn(),
    createAdminInvite: vi.fn(),
    revokeAdminInvite: vi.fn(),
    getAdminSettings: vi.fn(),
    updateAdminSettings: vi.fn(),
    listAdminBackups: vi.fn(),
    createAdminBackup: vi.fn(),
  };
});

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function signedInState(): SyncState {
  return {
    ...emptySyncState(),
    serverUrl: "https://pokedex.example.com",
    token: "token",
    user: { id: "u1", username: "admin", role: "admin" },
  };
}

function makeSync(): SyncController {
  return {
    state: signedInState(),
    busy: false,
    connect: null,
    serverInfo: null,
    sessions: [],
    oidc: null,
    oidcPending: false,
    error: null,
    checkServer: vi.fn().mockResolvedValue(null),
    loadOidcConfig: vi.fn().mockResolvedValue(undefined),
    login: vi.fn().mockResolvedValue(undefined),
    loginWithOidc: vi.fn().mockResolvedValue(undefined),
    cancelOidc: vi.fn(),
    register: vi.fn().mockResolvedValue(undefined),
    confirmConnect: vi.fn().mockResolvedValue(undefined),
    cancelConnect: vi.fn().mockResolvedValue(undefined),
    syncNow: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    refreshSessions: vi.fn().mockResolvedValue(undefined),
    revokeSession: vi.fn().mockResolvedValue(undefined),
    notifyLocalChange: vi.fn(),
    clearError: vi.fn(),
  };
}

const member = {
  id: "u2",
  username: "member",
  displayUsername: "member",
  name: "Member",
  email: null,
  role: "member" as const,
  disabled: false,
  createdAt: "2026-12-24T10:00:00.000Z",
  updatedAt: "2026-12-24T10:00:00.000Z",
};

const settings = {
  groupName: "Gruppo",
  openRegistration: false,
  backupRetention: 14,
  smtpConfigured: false,
  oidcConfigured: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listAdminUsers).mockResolvedValue([member]);
  vi.mocked(listAdminInvites).mockResolvedValue([
    {
      id: "i1",
      createdBy: "u1",
      createdAt: "2026-12-24T10:00:00.000Z",
      expiresAt: "2026-12-31T10:00:00.000Z",
      usedAt: null,
      usedBy: null,
      used: false,
      expired: false,
    },
  ]);
  vi.mocked(getAdminSettings).mockResolvedValue(settings);
  vi.mocked(listAdminBackups).mockResolvedValue({ backups: [], files: [] });
  vi.mocked(setAdminUserDisabled).mockResolvedValue({ ...member, disabled: true });
  vi.mocked(listAdminUserSessions).mockResolvedValue([]);
  vi.mocked(createAdminInvite).mockResolvedValue({
    id: "i2",
    token: "invite-token",
    expiresAt: "2026-12-31T10:00:00.000Z",
    createdAt: "2026-12-24T10:00:00.000Z",
  });
  vi.mocked(updateAdminSettings).mockResolvedValue({ ...settings, groupName: "Nuovo" });
  vi.mocked(createAdminBackup).mockResolvedValue({
    filename: "pokedex.sqlite",
    size: 1024,
    createdAt: "2026-12-24T10:00:00.000Z",
  });
});

describe("AdminPanel", () => {
  it("loads admin data and performs user, invite, settings and backup actions", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<AdminPanel open sync={makeSync()} />);

    await waitFor(() => expect(screen.getByRole("button", { name: "Disattiva" })).toBeTruthy());
    expect((screen.getByLabelText("Nome del gruppo") as HTMLInputElement).value).toBe("Gruppo");

    fireEvent.click(screen.getByRole("button", { name: "Disattiva" }));
    await waitFor(() =>
      expect(setAdminUserDisabled).toHaveBeenCalledWith(
        "https://pokedex.example.com",
        "token",
        "u2",
        true,
      ),
    );
    expect(screen.getByText("Attiva")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Sessioni" }));
    await waitFor(() =>
      expect(listAdminUserSessions).toHaveBeenCalledWith(
        "https://pokedex.example.com",
        "token",
        "u2",
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Crea invito" }));
    await waitFor(() => expect(screen.getByText("invite-token")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Revoca" }));
    await waitFor(() =>
      expect(revokeAdminInvite).toHaveBeenCalledWith("https://pokedex.example.com", "token", "i1"),
    );

    fireEvent.change(screen.getByLabelText("Nome del gruppo"), {
      target: { value: "Nuovo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salva impostazioni" }));
    await waitFor(() =>
      expect(updateAdminSettings).toHaveBeenCalledWith("https://pokedex.example.com", "token", {
        groupName: "Nuovo",
        backupRetention: 14,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Crea backup" }));
    await waitFor(() =>
      expect(createAdminBackup).toHaveBeenCalledWith("https://pokedex.example.com", "token"),
    );
    confirm.mockRestore();
  });

  it("does not disable a user when confirmation is cancelled", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<AdminPanel open sync={makeSync()} />);

    await waitFor(() => expect(screen.getByRole("button", { name: "Disattiva" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Disattiva" }));

    expect(confirm).toHaveBeenCalled();
    expect(setAdminUserDisabled).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});
