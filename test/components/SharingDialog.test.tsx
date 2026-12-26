import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SharingDialog } from "@/components/layout/SharingDialog";
import type { SyncController } from "@/hooks/useSync";
import { emptySyncState, type SyncState } from "@/lib/syncModel";
import {
  compareCollections,
  getSharedCollection,
  listCollectionShares,
  listSharedCollections,
  listUsers,
  revokeCollectionShare,
  shareCollection,
} from "@/services/syncApi";

vi.mock("@/services/syncApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/syncApi")>();
  return {
    ...actual,
    listCollectionShares: vi.fn(),
    listUsers: vi.fn(),
    listSharedCollections: vi.fn(),
    shareCollection: vi.fn(),
    revokeCollectionShare: vi.fn(),
    getSharedCollection: vi.fn(),
    compareCollections: vi.fn(),
  };
});

function signedInState(): SyncState {
  return {
    ...emptySyncState(),
    serverUrl: "https://pokedex.example.com",
    token: "token",
    user: { id: "u1", username: "admin", role: "admin" },
  };
}

function makeSync(state: SyncState = signedInState()): SyncController {
  return {
    state,
    busy: false,
    connect: null,
    serverInfo: null,
    sessions: [],
    error: null,
    checkServer: vi.fn().mockResolvedValue(null),
    login: vi.fn().mockResolvedValue(undefined),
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

vi.mock("@/services/pokeapi", () => ({
  fetchSpeciesIndex: vi.fn().mockResolvedValue([
    { id: 4, name: "Charmander" },
    { id: 25, name: "Pikachu" },
  ]),
}));

function renderWithQuery(ui: ReactElement) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

const activeCollection = { id: "c1", name: "Main", order: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listCollectionShares).mockResolvedValue([]);
  vi.mocked(listUsers).mockResolvedValue([]);
  vi.mocked(listSharedCollections).mockResolvedValue([]);
});

describe("SharingDialog", () => {
  it("asks to sign in when logged out", () => {
    renderWithQuery(
      <SharingDialog
        open
        onOpenChange={vi.fn()}
        activeCollection={activeCollection}
        collections={[activeCollection]}
        sync={makeSync(emptySyncState())}
      />,
    );

    expect(screen.getByText(/Accedi per condividere/)).toBeTruthy();
    expect(listCollectionShares).not.toHaveBeenCalled();
  });

  it("shares, revokes, opens shared contents and compares collections", async () => {
    vi.mocked(listCollectionShares).mockResolvedValue([
      {
        id: "u2",
        userId: "u2",
        username: "member",
        displayUsername: "member",
        name: "member",
        createdAt: "2026-12-24T10:00:00.000Z",
      },
    ]);
    vi.mocked(listUsers).mockResolvedValue([
      {
        id: "u3",
        username: "other",
        displayUsername: "other",
        name: "other",
      },
    ]);
    vi.mocked(listSharedCollections).mockResolvedValue([
      {
        id: "s1",
        name: "Shared Main",
        sortOrder: 0,
        owner: { id: "u4", username: "friend", displayUsername: "friend", name: "friend" },
        sharedAt: "2026-12-24T10:00:00.000Z",
        updatedAt: "2026-12-24T10:00:00.000Z",
      },
    ]);
    vi.mocked(shareCollection).mockResolvedValue({
      id: "u3",
      userId: "u3",
      username: "other",
      displayUsername: "other",
      name: "other",
      createdAt: "2026-12-24T10:00:00.000Z",
    });
    vi.mocked(getSharedCollection).mockResolvedValue({
      id: "s1",
      name: "Shared Main",
      owner: { id: "u4", username: "friend", displayUsername: "friend", name: "friend" },
      updatedAt: "2026-12-24T10:00:00.000Z",
      pokemon: [{ dexId: 25, form: "", shiny: false }],
      cards: [
        {
          cardId: "sv1-1",
          variant: "",
          language: "",
          condition: "",
          quantity: 2,
          dexIds: [25],
        },
      ],
      wishlist: [],
    });
    vi.mocked(compareCollections).mockResolvedValue({
      mine: { id: "c1", name: "Main" },
      other: {
        id: "s1",
        name: "Shared Main",
        owner: { id: "u4", username: "friend", displayUsername: "friend", name: "friend" },
        shared: true,
      },
      pokemon: {
        missing: [{ dexId: 4, form: "", shiny: false }],
        extra: [{ dexId: 25, form: "", shiny: false }],
        common: [{ dexId: 1, form: "", shiny: false }],
      },
      cards: {
        missing: [
          {
            cardId: "card-3",
            variant: "",
            mine: 0,
            other: 2,
            mineDuplicate: false,
            otherDuplicate: true,
            dexIds: [4],
          },
        ],
        extra: [
          {
            cardId: "card-2",
            variant: "",
            mine: 1,
            other: 0,
            mineDuplicate: false,
            otherDuplicate: false,
            dexIds: [25],
          },
        ],
        common: [
          {
            cardId: "card-1",
            variant: "",
            mine: 2,
            other: 1,
            mineDuplicate: true,
            otherDuplicate: false,
            dexIds: [25],
          },
        ],
      },
    });

    renderWithQuery(
      <SharingDialog
        open
        onOpenChange={vi.fn()}
        activeCollection={activeCollection}
        collections={[activeCollection]}
        sync={makeSync()}
      />,
    );

    await waitFor(() => expect(screen.getByText("member")).toBeTruthy());
    expect(screen.getByText("Shared Main")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Revoca" }));
    await waitFor(() =>
      expect(revokeCollectionShare).toHaveBeenCalledWith(
        "https://pokedex.example.com",
        "token",
        "c1",
        "u2",
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Condividi" }));
    await waitFor(() =>
      expect(shareCollection).toHaveBeenCalledWith(
        "https://pokedex.example.com",
        "token",
        "c1",
        "u3",
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Apri" }));
    await waitFor(() => expect(screen.getByText(/1 Pokémon · 1 carte/)).toBeTruthy());
    expect(screen.getByText(/sv1-1/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Indietro" }));
    fireEvent.click(screen.getByRole("button", { name: "Confronta" }));
    await waitFor(() => expect(screen.getByText("Main vs Shared Main")).toBeTruthy());
    expect(screen.getAllByText(/Mancano a me: 1/)).toHaveLength(2);
    await waitFor(() => expect(screen.getByText("Charmander")).toBeTruthy());
    expect(screen.getByText(/Charmander · card-3/)).toBeTruthy();
    expect(screen.getAllByText(/doppio/)).toHaveLength(2);
  });

  it("compares the active collection with another own collection", async () => {
    vi.mocked(compareCollections).mockResolvedValue({
      mine: { id: "c1", name: "Main" },
      other: {
        id: "c2",
        name: "Second",
        owner: { id: "u1", username: "admin", displayUsername: "admin", name: "admin" },
        shared: false,
      },
      pokemon: { missing: [], extra: [], common: [] },
      cards: { missing: [], extra: [], common: [] },
    });

    renderWithQuery(
      <SharingDialog
        open
        onOpenChange={vi.fn()}
        activeCollection={activeCollection}
        collections={[activeCollection, { id: "c2", name: "Second", order: 1 }]}
        sync={makeSync()}
      />,
    );

    await waitFor(() => expect(screen.getByText("Second")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Confronta" }));
    await waitFor(() =>
      expect(compareCollections).toHaveBeenCalledWith(
        "https://pokedex.example.com",
        "token",
        "c1",
        "c2",
      ),
    );
    expect(screen.getByText("Main vs Second")).toBeTruthy();
  });
});
