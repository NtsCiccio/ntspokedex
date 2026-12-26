import type { CollectionExportV2 } from "./collectionTransfer";
import {
  buildOverwriteServerMutations,
  emptyDocument,
  hasLocalData,
  remapLocalCollections,
  type SyncMutation,
} from "./syncModel";

export type ConnectChoice = "add" | "use_server" | "overwrite_server";

export interface ConnectPlan {
  choice: ConnectChoice;
  localDocument: CollectionExportV2;
  pending: SyncMutation[];
  backup: "local" | "server" | null;
  replaceLocal: boolean;
}

export function connectChoices(
  localDocument: CollectionExportV2,
  serverHasData: boolean,
): ConnectChoice[] {
  const localHasData = hasLocalData(localDocument);
  if (serverHasData && localHasData) return ["add", "use_server", "overwrite_server"];
  if (serverHasData) return ["use_server"];
  if (localHasData) return ["overwrite_server"];
  return ["overwrite_server"];
}

export function prepareConnectPlan(
  choice: ConnectChoice,
  localDocument: CollectionExportV2,
  serverCollectionIds: string[],
): ConnectPlan {
  const serverHasData = serverCollectionIds.length > 0;
  if (choice === "add") {
    const remapped = remapLocalCollections(localDocument);
    return {
      choice,
      localDocument: remapped.document,
      pending: remapped.mutations,
      backup: null,
      replaceLocal: true,
    };
  }
  if (choice === "use_server") {
    return {
      choice,
      localDocument: emptyDocument(),
      pending: [],
      // a new device has nothing to save: asking for an empty backup only blocks the sign-in
      backup: hasLocalData(localDocument) ? "local" : null,
      replaceLocal: true,
    };
  }
  return {
    choice: "overwrite_server",
    localDocument,
    pending: buildOverwriteServerMutations(serverCollectionIds, localDocument),
    backup: serverHasData ? "server" : null,
    replaceLocal: false,
  };
}
