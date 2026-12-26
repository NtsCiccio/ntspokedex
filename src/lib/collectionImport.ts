import {
  buildCollectionExport,
  type CollectionExportV2,
  type ExportCardEntry,
  type ExportCollection,
  legacyToCollection,
  parseCollectionExport,
} from "./collectionTransfer";
import type { DownloadResult } from "./download";

export interface PreparedImport {
  document: CollectionExportV2;
  legacy: boolean;
}

export function prepareImport(
  text: string,
  defaults: { id: string; name: string; order: number },
): PreparedImport {
  const parsed = parseCollectionExport(text);
  if (parsed.version === 2) return { document: parsed, legacy: false };
  const bundle = legacyToCollection(parsed, defaults);
  return {
    document: buildCollectionExport([bundle], bundle.collection.id),
    legacy: true,
  };
}

export type ImportMode = "merge" | "replace";

function unionBy<T>(current: T[], incoming: T[], key: (item: T) => string): T[] {
  return [...new Map([...incoming, ...current].map((item) => [key(item), item])).values()];
}

function mergeCollection(current: ExportCollection, incoming: ExportCollection): ExportCollection {
  const cards = new Map(current.cards.map((card) => [cardKey(card), card]));
  for (const card of incoming.cards) {
    const mine = cards.get(cardKey(card));
    cards.set(
      cardKey(card),
      mine
        ? {
            ...mine,
            // the highest count, not the sum: importing the same file twice must change nothing
            quantity: Math.max(mine.quantity, card.quantity),
            dexIds: [...new Set([...mine.dexIds, ...card.dexIds])],
            dexIdsIncomplete: mine.dexIdsIncomplete && card.dexIdsIncomplete,
          }
        : card,
    );
  }
  return {
    ...current,
    pokemon: unionBy(current.pokemon, incoming.pokemon, (entry) =>
      JSON.stringify([entry.dexId, entry.form, entry.shiny]),
    ),
    cards: [...cards.values()],
    wishlist: unionBy(current.wishlist, incoming.wishlist, (entry) =>
      JSON.stringify([entry.kind, entry.itemKey]),
    ),
  };
}

function cardKey(card: ExportCardEntry): string {
  return JSON.stringify([card.cardId, card.variant, card.language, card.condition]);
}

const sameName = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

/** Adds the imported data to the current one. Nothing already owned is ever removed. */
export function mergeDocuments(
  current: CollectionExportV2,
  incoming: CollectionExportV2,
): CollectionExportV2 {
  const collections = [...current.collections];
  let order = Math.max(-1, ...collections.map((item) => item.order));
  for (const item of incoming.collections) {
    let index = collections.findIndex((candidate) => candidate.id === item.id);
    if (index < 0) index = collections.findIndex((other) => sameName(other.name, item.name));
    if (index >= 0) {
      collections[index] = mergeCollection(collections[index], item);
    } else {
      order += 1;
      collections.push({ ...item, order });
    }
  }
  return {
    version: 2,
    activeCollectionId: current.activeCollectionId ?? incoming.activeCollectionId,
    collections,
  };
}

export interface ImportDeps {
  buildCurrentDocument: () => Promise<CollectionExportV2>;
  download: (blob: Blob, filename: string) => Promise<DownloadResult>;
  replaceAll: (document: CollectionExportV2) => Promise<boolean>;
  date: string;
}

export type ImportResult =
  | { status: "backup-failed" }
  | { status: "cancelled" }
  | { status: "replace-failed" }
  | { status: "imported"; previousDocument: CollectionExportV2 };

export async function importWithBackup(
  document: CollectionExportV2,
  mode: ImportMode,
  deps: ImportDeps,
): Promise<ImportResult> {
  const previousDocument = await deps.buildCurrentDocument();
  const backup = await deps.download(
    new Blob([JSON.stringify(previousDocument, null, 2)], { type: "application/json" }),
    `pokedex-backup-before-import-${deps.date}.json`,
  );
  if (backup === "failed") return { status: "backup-failed" };
  if (backup === "cancelled") return { status: "cancelled" };

  const replaced = await deps.replaceAll(
    mode === "merge" ? mergeDocuments(previousDocument, document) : document,
  );
  if (!replaced) return { status: "replace-failed" };
  return { status: "imported", previousDocument };
}
