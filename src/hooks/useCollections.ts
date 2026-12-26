import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  completeCardDexIds,
  createCollection as createCollectionDb,
  deleteCollection as deleteCollectionDb,
  getActiveCollectionId,
  getCollectionState,
  getCollections,
  migrateLegacyData,
  renameCollection as renameCollectionDb,
  replaceAllData as replaceAllDataDb,
  setActiveCollection as setActiveCollectionDb,
  setCardQuantityTotal as setCardQuantityTotalDb,
  setPokemonOwned as setPokemonOwnedDb,
  setPokemonOwnedMany as setPokemonOwnedManyDb,
  setWishlistEntry as setWishlistEntryDb,
  toggleCardPresence as toggleCardPresenceDb,
} from "@/lib/collectionDb";
import {
  type CardIdentity,
  type Collection,
  type CollectionState,
  emptyCollectionState,
  type PokemonTarget,
  type WishlistKind,
} from "@/lib/collectionModel";
import type { CollectionExportV2 } from "@/lib/collectionTransfer";

interface UseCollectionsOptions {
  onLocalChange?: () => void;
}

export function useCollections(options: UseCollectionsOptions = {}) {
  const { t } = useTranslation();
  const onLocalChange = options.onLocalChange;
  const [collections, setCollections] = useState<Collection[]>([]);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [state, setState] = useState<CollectionState>(emptyCollectionState);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const activeIdRef = useRef<string | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const startedRef = useRef(false);

  const showSaveError = useCallback(() => {
    toast.error(t("storage_error"));
  }, [t]);

  const enqueue = useCallback(<T>(task: () => Promise<T>): Promise<T> => {
    const next = queueRef.current.then(task, task);
    queueRef.current = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }, []);

  const applyLoaded = useCallback(async (list: Collection[], collectionId: string) => {
    const nextState = await getCollectionState(collectionId);
    activeIdRef.current = collectionId;
    setCollections(list);
    setActiveCollectionId(collectionId);
    setState(nextState);
  }, []);

  const loadAll = useCallback(async () => {
    let list = await getCollections();
    if (list.length === 0) {
      await createCollectionDb(t("collection_default_name"));
      list = await getCollections();
    }
    let active = await getActiveCollectionId();
    if (!active || !list.some((collection) => collection.id === active)) {
      active = list[0].id;
      await setActiveCollectionDb(active);
    }
    await applyLoaded(list, active);
  }, [applyLoaded, t]);

  const load = useCallback(async () => {
    setReady(false);
    setLoadFailed(false);
    try {
      await migrateLegacyData(t("collection_default_name"));
      await loadAll();
    } catch (error) {
      console.error("failed to load local collection data", error);
      setLoadFailed(true);
    } finally {
      setReady(true);
    }
  }, [loadAll, t]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void load();
  }, [load]);

  const mutateState = useCallback(
    async (task: (collectionId: string) => Promise<void>): Promise<boolean> => {
      const collectionId = activeIdRef.current;
      if (!collectionId) return false;
      try {
        await enqueue(async () => {
          await task(collectionId);
          const next = await getCollectionState(collectionId);
          if (activeIdRef.current === collectionId) setState(next);
        });
        onLocalChange?.();
        return true;
      } catch (error) {
        console.error("failed to save collection data", error);
        showSaveError();
        return false;
      }
    },
    [enqueue, onLocalChange, showSaveError],
  );

  const selectCollection = useCallback(
    async (collectionId: string) => {
      if (collectionId === activeIdRef.current) return;
      try {
        await enqueue(async () => {
          await setActiveCollectionDb(collectionId);
          const next = await getCollectionState(collectionId);
          activeIdRef.current = collectionId;
          setActiveCollectionId(collectionId);
          setState(next);
        });
      } catch (error) {
        console.error("failed to switch collection", error);
        showSaveError();
      }
    },
    [enqueue, showSaveError],
  );

  const createCollection = useCallback(
    async (name: string) => {
      try {
        await enqueue(async () => {
          const created = await createCollectionDb(name);
          await setActiveCollectionDb(created.id);
          await loadAll();
        });
        onLocalChange?.();
      } catch (error) {
        console.error("failed to create collection", error);
        showSaveError();
      }
    },
    [enqueue, loadAll, onLocalChange, showSaveError],
  );

  const renameCollection = useCallback(
    async (collectionId: string, name: string) => {
      try {
        await enqueue(async () => {
          await renameCollectionDb(collectionId, name);
          setCollections(await getCollections());
        });
        onLocalChange?.();
      } catch (error) {
        console.error("failed to rename collection", error);
        showSaveError();
      }
    },
    [enqueue, onLocalChange, showSaveError],
  );

  const deleteCollection = useCallback(
    async (collectionId: string) => {
      try {
        await enqueue(async () => {
          await deleteCollectionDb(collectionId);
          await loadAll();
        });
        onLocalChange?.();
      } catch (error) {
        console.error("failed to delete collection", error);
        showSaveError();
      }
    },
    [enqueue, loadAll, onLocalChange, showSaveError],
  );

  const togglePokemon = useCallback(
    (target: PokemonTarget, owned: boolean) =>
      mutateState((collectionId) => setPokemonOwnedDb(collectionId, target, owned)),
    [mutateState],
  );

  const setPokemonMany = useCallback(
    (targets: PokemonTarget[], owned: boolean) =>
      mutateState((collectionId) => setPokemonOwnedManyDb(collectionId, targets, owned)),
    [mutateState],
  );

  const toggleCard = useCallback(
    (cardId: string, dexIds: number[], dexIdsIncomplete: boolean) =>
      mutateState((collectionId) =>
        toggleCardPresenceDb(
          collectionId,
          { cardId, variant: "", dexIds, dexIdsIncomplete },
          "card",
        ),
      ),
    [mutateState],
  );

  const toggleVariant = useCallback(
    (cardId: string, variant: string, dexIds: number[], dexIdsIncomplete: boolean) =>
      mutateState((collectionId) =>
        toggleCardPresenceDb(
          collectionId,
          { cardId, variant, dexIds, dexIdsIncomplete },
          "variant",
        ),
      ),
    [mutateState],
  );

  const setCardQuantity = useCallback(
    (
      cardId: string,
      variant: string,
      quantity: number,
      dexIds: number[],
      dexIdsIncomplete: boolean,
    ) =>
      mutateState((collectionId) =>
        setCardQuantityTotalDb(
          collectionId,
          { cardId, variant, dexIds, dexIdsIncomplete },
          quantity,
        ),
      ),
    [mutateState],
  );

  const completeCardDex = useCallback(
    (identity: CardIdentity, dexIds: number[]) =>
      mutateState((collectionId) => completeCardDexIds(collectionId, identity, dexIds)),
    [mutateState],
  );

  const toggleWishlist = useCallback(
    (kind: WishlistKind, itemKey: string, present: boolean) =>
      mutateState((collectionId) => setWishlistEntryDb(collectionId, kind, itemKey, present)),
    [mutateState],
  );

  const replaceAll = useCallback(
    async (document: CollectionExportV2): Promise<boolean> => {
      try {
        await enqueue(async () => {
          await replaceAllDataDb(document);
          await loadAll();
        });
        onLocalChange?.();
        return true;
      } catch (error) {
        console.error("failed to replace collection data", error);
        showSaveError();
        return false;
      }
    },
    [enqueue, loadAll, onLocalChange, showSaveError],
  );

  const reload = useCallback(async (): Promise<boolean> => {
    try {
      await enqueue(loadAll);
      return true;
    } catch (error) {
      console.error("failed to reload collection data", error);
      showSaveError();
      return false;
    }
  }, [enqueue, loadAll, showSaveError]);

  return {
    ready,
    loadFailed,
    retry: () => void load(),
    reload,
    collections,
    activeCollectionId,
    state,
    selectCollection,
    createCollection,
    renameCollection,
    deleteCollection,
    togglePokemon,
    setPokemonMany,
    toggleCard,
    toggleVariant,
    setCardQuantity,
    completeCardDex,
    toggleWishlist,
    replaceAll,
  };
}
