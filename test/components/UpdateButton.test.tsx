import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UpdateButton } from "@/components/layout/UpdateButton";
import { releasesUrl } from "@/lib/updates";

vi.mock("@tauri-apps/api/app", () => ({ getVersion: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

const mockVersion = vi.mocked(getVersion);
const mockOpenUrl = vi.mocked(openUrl);

function stubRelease(tag: string, ok = true) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue({ ok, json: async () => ({ tag_name: tag }) } as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  mockVersion.mockResolvedValue("0.6.0");
  mockOpenUrl.mockResolvedValue();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("UpdateButton", () => {
  it("stays hidden when the installed version is the latest one", async () => {
    const fetchMock = stubRelease("v0.6.0");
    render(<UpdateButton />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers the newer version and opens the releases page", async () => {
    stubRelease("v0.7.0");
    render(<UpdateButton />);

    const button = await screen.findByRole("button", {
      name: "Aggiornamento disponibile: v0.7.0",
    });
    fireEvent.click(button);

    expect(mockOpenUrl).toHaveBeenCalledWith(releasesUrl);
  });

  it("stays hidden when GitHub answers with an error", async () => {
    const fetchMock = stubRelease("", false);
    render(<UpdateButton />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("stays hidden outside the desktop app, where the version is unknown", async () => {
    mockVersion.mockRejectedValue(new Error("not in tauri"));
    stubRelease("v9.9.9");
    render(<UpdateButton />);

    await waitFor(() => expect(mockVersion).toHaveBeenCalled());
    expect(screen.queryByRole("button")).toBeNull();
  });
});
