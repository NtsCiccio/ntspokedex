import {
  buildCollectionExport,
  type CollectionExportV2,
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
  deps: ImportDeps,
): Promise<ImportResult> {
  const previousDocument = await deps.buildCurrentDocument();
  const backup = await deps.download(
    new Blob([JSON.stringify(previousDocument, null, 2)], { type: "application/json" }),
    `pokedex-backup-before-import-${deps.date}.json`,
  );
  if (backup === "failed") return { status: "backup-failed" };
  if (backup === "cancelled") return { status: "cancelled" };

  const replaced = await deps.replaceAll(document);
  if (!replaced) return { status: "replace-failed" };
  return { status: "imported", previousDocument };
}
