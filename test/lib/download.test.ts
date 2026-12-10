import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadBlob } from "@/lib/download";

const blob = new Blob(["hello"], { type: "text/plain" });
const createObjectURL = vi.fn(() => "blob:mock-url");
const revokeObjectURL = vi.fn();

type SavePicker = NonNullable<Window["showSaveFilePicker"]>;

function stubPicker(impl: () => Promise<unknown>) {
  window.showSaveFilePicker = impl as unknown as SavePicker;
}

beforeEach(() => {
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  delete window.showSaveFilePicker;
});

describe("downloadBlob", () => {
  it("writes through the save picker when available", async () => {
    const write = vi.fn(async () => {});
    const close = vi.fn(async () => {});
    stubPicker(async () => ({ createWritable: async () => ({ write, close }) }));

    await expect(downloadBlob(blob, "pokedex-missing-generation-i.txt")).resolves.toBe("saved");

    expect(write).toHaveBeenCalledWith(blob);
    expect(close).toHaveBeenCalledOnce();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("returns cancelled and downloads nothing when the picker is cancelled", async () => {
    stubPicker(async () => {
      throw new DOMException("closed", "AbortError");
    });

    await expect(downloadBlob(blob, "file.txt")).resolves.toBe("cancelled");

    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("falls back to the anchor download when the picker fails", async () => {
    stubPicker(async () => {
      throw new Error("picker broken");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(downloadBlob(blob, "file.txt")).resolves.toBe("saved");

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
  });

  it("uses the anchor download when there is no picker", async () => {
    await expect(downloadBlob(blob, "file.txt")).resolves.toBe("saved");

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
  });

  it("returns failed when even the anchor download throws", async () => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
      throw new Error("navigation blocked");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(downloadBlob(blob, "file.txt")).resolves.toBe("failed");

    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
  });
});
