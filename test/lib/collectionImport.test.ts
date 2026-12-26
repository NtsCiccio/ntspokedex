import { describe, expect, it, vi } from "vitest";
import { importWithBackup, mergeDocuments, prepareImport } from "@/lib/collectionImport";
import type { CollectionExportV2 } from "@/lib/collectionTransfer";

const defaults = { id: "legacy-id", name: "Main", order: 0 };

const previousDocument: CollectionExportV2 = {
  version: 2,
  activeCollectionId: "old",
  collections: [
    {
      id: "old",
      name: "Old",
      order: 0,
      pokemon: [{ dexId: 1, form: "", shiny: false }],
      cards: [],
      wishlist: [],
    },
  ],
};

const importedDocument: CollectionExportV2 = {
  version: 2,
  activeCollectionId: "new",
  collections: [
    {
      id: "new",
      name: "New",
      order: 0,
      pokemon: [{ dexId: 25, form: "", shiny: false }],
      cards: [],
      wishlist: [],
    },
  ],
};

describe("collectionImport", () => {
  it("converts legacy JSON and CSV files and passes v2 documents through", () => {
    const legacy = prepareImport('{"pokemon":[25],"cards":["swsh3-136|reverse"]}', defaults);
    expect(legacy.legacy).toBe(true);
    expect(legacy.document.collections).toEqual([
      {
        id: "legacy-id",
        name: "Main",
        order: 0,
        pokemon: [{ dexId: 25, form: "", shiny: false }],
        cards: [
          {
            cardId: "swsh3-136",
            variant: "reverse",
            language: "",
            condition: "",
            quantity: 1,
            dexIds: [],
            dexIdsIncomplete: true,
          },
        ],
        wishlist: [],
      },
    ]);

    const csv = prepareImport("1\n25", defaults);
    expect(csv.legacy).toBe(true);
    expect(csv.document.collections[0].pokemon.map((entry) => entry.dexId)).toEqual([1, 25]);

    const v2 = prepareImport(JSON.stringify(importedDocument), defaults);
    expect(v2).toEqual({ document: importedDocument, legacy: false });
  });

  it("downloads the current data before replacing and returns it for undo", async () => {
    const calls: string[] = [];
    let current = previousDocument;
    const download = vi.fn(async (_blob: Blob, _filename: string) => {
      calls.push("download");
      return "saved" as const;
    });
    const replaceAll = vi.fn(async (document: CollectionExportV2) => {
      calls.push("replace");
      current = document;
      return true;
    });

    const result = await importWithBackup(importedDocument, "replace", {
      buildCurrentDocument: async () => {
        calls.push("build");
        return previousDocument;
      },
      download,
      replaceAll,
      date: "2026-12-24",
    });

    expect(calls).toEqual(["build", "download", "replace"]);
    expect(download.mock.calls[0]?.[1]).toBe("pokedex-backup-before-import-2026-12-24.json");
    expect(download.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    expect(replaceAll).toHaveBeenCalledWith(importedDocument);
    expect(result).toEqual({ status: "imported", previousDocument });
    expect(current).toEqual(importedDocument);

    if (result.status !== "imported") throw new Error("import failed");
    await replaceAll(result.previousDocument);
    expect(current).toEqual(previousDocument);
  });

  it("merges by collection without losing or double counting anything", () => {
    const card = (cardId: string, quantity: number) => ({
      cardId,
      variant: "",
      language: "",
      condition: "",
      quantity,
      dexIds: [4],
      dexIdsIncomplete: false,
    });
    const [old] = previousDocument.collections;
    const current = {
      ...previousDocument,
      collections: [{ ...old, cards: [card("a", 3), card("b", 1)] }],
    };
    const incoming: CollectionExportV2 = {
      version: 2,
      activeCollectionId: "x",
      collections: [
        // same name, other device: a different id
        {
          ...old,
          id: "x",
          name: " old ",
          pokemon: [{ dexId: 4, form: "", shiny: false }],
          cards: [card("a", 2), card("b", 5)],
        },
        ...importedDocument.collections,
      ],
    };

    const merged = mergeDocuments(current, incoming);

    expect(merged.activeCollectionId).toBe("old");
    expect(merged.collections.map((item) => [item.id, item.name, item.order])).toEqual([
      ["old", "Old", 0],
      ["new", "New", 1],
    ]);
    const [first] = merged.collections;
    expect(first.pokemon.map((entry) => entry.dexId).sort()).toEqual([1, 4]);
    expect(first.cards.map((entry) => [entry.cardId, entry.quantity])).toEqual([
      ["a", 3],
      ["b", 5],
    ]);
    expect(mergeDocuments(merged, incoming)).toEqual(merged);
  });

  it("aborts the import when the backup fails or is cancelled", async () => {
    for (const backup of ["failed", "cancelled"] as const) {
      const replaceAll = vi.fn(async () => true);
      const result = await importWithBackup(importedDocument, "replace", {
        buildCurrentDocument: async () => previousDocument,
        download: async () => backup,
        replaceAll,
        date: "2026-12-24",
      });

      expect(result.status).toBe(backup === "failed" ? "backup-failed" : "cancelled");
      expect(replaceAll).not.toHaveBeenCalled();
    }
  });

  it("stops after the backup when replacing the data fails", async () => {
    const result = await importWithBackup(importedDocument, "replace", {
      buildCurrentDocument: async () => previousDocument,
      download: async () => "saved",
      replaceAll: async () => false,
      date: "2026-12-24",
    });

    expect(result).toEqual({ status: "replace-failed" });
  });
});
