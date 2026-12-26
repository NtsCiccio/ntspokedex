import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ChangePassword } from "@/components/layout/ChangePassword";
import type { SyncController } from "@/hooks/useSync";
import { emptySyncState } from "@/lib/syncModel";
import { changePassword, SyncApiError } from "@/services/syncApi";

vi.mock("@/services/syncApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/syncApi")>()),
  changePassword: vi.fn(),
}));

const refreshSessions = vi.fn().mockResolvedValue(undefined);
const sync = {
  state: {
    ...emptySyncState(),
    serverUrl: "https://pokedex.example.com",
    token: "token",
    user: { id: "u1", username: "ash", role: "member" },
  },
  refreshSessions,
} as unknown as SyncController;

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => vi.clearAllMocks());

it("stops on a mismatch, reports a wrong password and closes on success", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  render(<ChangePassword sync={sync} />);
  fireEvent.click(screen.getByRole("button", { name: "Cambia password" }));
  fill("Password attuale", "old-password");
  fill("Nuova password", "new-password");
  fill("Ripeti la nuova password", "new-passwrod");
  const submit = () => fireEvent.click(screen.getByRole("button", { name: "Cambia password" }));

  submit();
  expect(screen.getByRole("alert").textContent).toBe("Le due nuove password non coincidono");
  expect(changePassword).not.toHaveBeenCalled();

  fill("Ripeti la nuova password", "new-password");
  vi.mocked(changePassword).mockRejectedValueOnce(new SyncApiError(400, "invalid_password", ""));
  submit();
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toBe("La password attuale non è corretta"),
  );

  vi.mocked(changePassword).mockResolvedValueOnce(undefined);
  submit();
  await waitFor(() => expect(screen.queryByLabelText("Password attuale")).toBeNull());
  expect(changePassword).toHaveBeenLastCalledWith(
    "https://pokedex.example.com",
    "token",
    "old-password",
    "new-password",
  );
  expect(refreshSessions).toHaveBeenCalledOnce();
});
