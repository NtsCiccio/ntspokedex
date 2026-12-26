import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type PendingImport, SettingsSheet } from "@/components/layout/SettingsSheet";
import type { SyncController } from "@/hooks/useSync";
import { emptySyncState, type SyncState } from "@/lib/syncModel";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

function makeSync(overrides: Partial<SyncController> = {}): SyncController {
  return {
    state: emptySyncState(),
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
    ...overrides,
  };
}

function signedInState(overrides: Partial<SyncState> = {}): SyncState {
  return {
    ...emptySyncState(),
    serverUrl: "https://pokedex.example.com",
    token: "token",
    user: { id: "u1", username: "admin", role: "admin" },
    epoch: "epoch-1",
    since: 7,
    lastSyncAt: Date.UTC(2026, 11, 24, 10, 30),
    lastSyncStatus: "idle",
    ...overrides,
  };
}

function setup(overrides: Partial<ComponentProps<typeof SettingsSheet>> = {}) {
  const props: ComponentProps<typeof SettingsSheet> = {
    open: true,
    onOpenChange: vi.fn(),
    collectionsCount: 2,
    pokemonCount: 3,
    totalPokemonCount: 5,
    totalCardCount: 4,
    onExport: vi.fn(),
    onChooseFile: vi.fn(),
    pendingImport: null,
    onConfirmImport: vi.fn(),
    onCancelImport: vi.fn(),
    sync: makeSync(),
    ...overrides,
  };
  render(<SettingsSheet {...props} />);
  return props;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SettingsSheet", () => {
  it("shows counts and triggers exports", () => {
    const props = setup();

    expect(screen.getByText("Impostazioni")).toBeTruthy();
    expect(screen.getByText(/2 collezioni/)).toBeTruthy();
    expect(screen.getByText(/3 righe della collezione attiva/)).toBeTruthy();
    expect(screen.getByText(/Collega un server self-hosted/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Backup completo/ }));
    fireEvent.click(screen.getByRole("button", { name: /Solo elenco Pokémon/ }));
    fireEvent.click(screen.getByRole("button", { name: "Scegli file" }));

    expect(props.onExport).toHaveBeenCalledWith("json");
    expect(props.onExport).toHaveBeenCalledWith("csv");
    expect(props.onChooseFile).toHaveBeenCalledOnce();
  });

  it("checks the server URL and signs in with username and password", async () => {
    const sync = makeSync();
    setup({ sync });

    fireEvent.change(screen.getByLabelText("Indirizzo del server"), {
      target: { value: "https://pokedex.example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verifica" }));
    expect(sync.checkServer).toHaveBeenCalledWith("https://pokedex.example.com");

    fireEvent.change(screen.getByLabelText("Nome utente"), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    const loginButtons = screen.getAllByRole("button", { name: "Accedi" });
    fireEvent.click(loginButtons[loginButtons.length - 1]);

    await waitFor(() =>
      expect(sync.login).toHaveBeenCalledWith("https://pokedex.example.com", "admin", "secret123"),
    );
  });

  it("offers OIDC sign-in with provider name and optional invite", async () => {
    const sync = makeSync({
      oidc: {
        baseUrl: "https://pokedex.example.com",
        displayName: "Test SSO",
        inviteRequired: true,
      },
    });
    setup({ sync });

    await waitFor(() => expect(sync.loadOidcConfig).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Indirizzo del server"), {
      target: { value: "https://pokedex.example.com" },
    });
    fireEvent.change(screen.getByLabelText("Codice invito"), { target: { value: "invite-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Continua con Test SSO" }));

    await waitFor(() =>
      expect(sync.loginWithOidc).toHaveBeenCalledWith("https://pokedex.example.com", {
        invite: "invite-1",
      }),
    );
  });

  it("shows OIDC waiting state and lets the user cancel", () => {
    const sync = makeSync({
      busy: true,
      oidcPending: true,
      oidc: {
        baseUrl: "https://pokedex.example.com",
        displayName: "Test SSO",
        inviteRequired: false,
      },
    });
    setup({ sync });

    const waiting = screen.getByRole("button", {
      name: "Completa l'accesso nel browser...",
    }) as HTMLButtonElement;
    expect(waiting.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(sync.cancelOidc).toHaveBeenCalledOnce();
  });

  it("registers with invite and optional email", async () => {
    const sync = makeSync();
    setup({ sync });

    fireEvent.click(screen.getByRole("button", { name: "Registrati" }));
    fireEvent.change(screen.getByLabelText("Indirizzo del server"), {
      target: { value: "https://pokedex.example.com" },
    });
    fireEvent.change(screen.getByLabelText("Nome utente"), { target: { value: "newbie" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.change(screen.getByLabelText("Codice invito"), { target: { value: "invite-1" } });
    fireEvent.change(screen.getByLabelText("Email (facoltativa)"), {
      target: { value: "newbie@example.com" },
    });
    const registerButtons = screen.getAllByRole("button", { name: "Registrati" });
    fireEvent.click(registerButtons[registerButtons.length - 1]);

    await waitFor(() =>
      expect(sync.register).toHaveBeenCalledWith("https://pokedex.example.com", {
        username: "newbie",
        password: "secret123",
        email: "newbie@example.com",
        invite: "invite-1",
      }),
    );
  });

  it("shows the first-login choices and warns about server import replacement", () => {
    const sync = makeSync({
      state: signedInState(),
      connect: {
        baseUrl: "https://pokedex.example.com",
        auth: {
          token: "token",
          user: { id: "u1", username: "admin", role: "admin" },
        },
        info: {
          apiVersion: 1,
          serverVersion: "0.1.0",
          groupName: "Test",
          minAppVersion: "0.10.3",
          serverEpoch: "epoch-1",
        },
        localDocument: { version: 2, activeCollectionId: null, collections: [] },
        serverCollectionIds: ["server-c1"],
        choices: ["add", "use_server", "overwrite_server"],
      },
    });
    setup({
      sync,
      pendingImport: {
        fileName: "backup.json",
        collections: 1,
        pokemon: 1,
        cards: 0,
        legacy: false,
      },
    });

    expect(screen.getByText("Primo accesso a questo server")).toBeTruthy();
    expect(screen.getByText(/sostituisce le collezioni anche sul server/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Aggiungi come collezioni separate/ }));
    expect(sync.confirmConnect).toHaveBeenCalledWith("add");
  });

  it("shows account, sessions and sync controls when signed in", async () => {
    const sync = makeSync({
      state: signedInState({ pending: [] }),
      sessions: [
        {
          id: "s1",
          createdAt: "2026-12-24T09:00:00.000Z",
          updatedAt: "2026-12-24T09:00:00.000Z",
          expiresAt: "2027-01-24T09:00:00.000Z",
          ipAddress: "127.0.0.1",
          userAgent: "Test browser",
          current: true,
        },
        {
          id: "s2",
          createdAt: "2026-12-23T09:00:00.000Z",
          updatedAt: "2026-12-23T09:00:00.000Z",
          expiresAt: "2027-01-23T09:00:00.000Z",
          ipAddress: null,
          userAgent: null,
          current: false,
        },
      ],
    });
    setup({ sync });

    expect(screen.getByText(/Connesso come admin/)).toBeTruthy();
    expect(screen.getByText("Test browser")).toBeTruthy();
    expect(screen.getByText("Sincronizzato")).toBeTruthy();
    expect(screen.getByText("epoch-1")).toBeTruthy();
    expect(sync.refreshSessions).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Revoca" }));
    expect(sync.revokeSession).toHaveBeenCalledWith("s2");

    fireEvent.click(screen.getByRole("button", { name: "Sincronizza ora" }));
    expect(sync.syncNow).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Esci" }));
    expect(screen.getByText(/mantenere i dati locali/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mantieni dati locali" }));
    expect(sync.logout).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Esci" }));
    fireEvent.click(screen.getByRole("button", { name: "Rimuovi da questo dispositivo" }));
    expect(sync.logout).toHaveBeenCalledWith(false);
  });

  it("warns about unsynced changes before logout", () => {
    const sync = makeSync({
      state: signedInState({
        pending: [
          {
            id: "m1",
            type: "collection.upsert",
            collectionId: "c1",
            name: "Main",
            order: 0,
          },
        ],
      }),
    });
    setup({ sync });

    fireEvent.click(screen.getByRole("button", { name: "Esci" }));
    expect(screen.getByText(/1 modifica non sincronizzata/)).toBeTruthy();
  });

  it("previews a pending v2 import and confirms or cancels it", () => {
    const pendingImport: PendingImport = {
      fileName: "backup.json",
      collections: 2,
      pokemon: 5,
      cards: 4,
      legacy: false,
    };
    const props = setup({ pendingImport });

    expect(screen.getByText("backup.json")).toBeTruthy();
    expect(screen.getByText(/^2 collezioni.*5 Pokémon.*4 carte$/)).toBeTruthy();
    expect(screen.queryByText(/formato vecchio/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Sostituisci" }));
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));

    expect(props.onConfirmImport).toHaveBeenCalledOnce();
    expect(props.onCancelImport).toHaveBeenCalledOnce();
  });

  it("warns that a legacy import becomes a new collection", () => {
    setup({
      pendingImport: {
        fileName: "old.json",
        collections: 1,
        pokemon: 2,
        cards: 0,
        legacy: true,
      },
    });

    expect(screen.getByText(/convertito in una nuova collezione/)).toBeTruthy();
  });

  it("switches the interface language", () => {
    setup();

    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Italiano" }));
    expect(screen.getByRole("heading", { name: "Impostazioni" })).toBeTruthy();
  });
});
