import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { SyncController } from "@/hooks/useSync";
import type { Collection } from "@/lib/collectionModel";
import {
  type CompareResult,
  compareCollections,
  getSharedCollection,
  listCollectionShares,
  listSharedCollections,
  listUsers,
  type MemberInfo,
  revokeCollectionShare,
  type SharedCollectionContents,
  type SharedCollectionSummary,
  type ShareInfo,
  shareCollection,
} from "@/services/syncApi";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeCollection: Collection | null;
  collections: Collection[];
  sync: SyncController;
}

function pokemonLabel(entry: { dexId: number; form: string; shiny: boolean }, shinyLabel: string) {
  const parts = [`#${entry.dexId}`];
  if (entry.form) parts.push(entry.form);
  if (entry.shiny) parts.push(shinyLabel);
  return parts.join(" Â· ");
}

export function SharingDialog({ open, onOpenChange, activeCollection, collections, sync }: Props) {
  const { t } = useTranslation();
  const baseUrl = sync.state.serverUrl;
  const token = sync.state.token;
  const signedIn = Boolean(sync.state.user && baseUrl && token);

  const [shares, setShares] = useState<ShareInfo[]>([]);
  const [users, setUsers] = useState<MemberInfo[]>([]);
  const [sharedCollections, setSharedCollections] = useState<SharedCollectionSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<SharedCollectionContents | null>(null);
  const [comparison, setComparison] = useState<CompareResult | null>(null);

  useEffect(() => {
    if (!open) {
      setViewing(null);
      setComparison(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !signedIn || !baseUrl || !token) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      activeCollection
        ? listCollectionShares(baseUrl, token, activeCollection.id)
        : Promise.resolve([]),
      listUsers(baseUrl, token),
      listSharedCollections(baseUrl, token),
    ])
      .then(([nextShares, nextUsers, nextShared]) => {
        if (cancelled) return;
        setShares(nextShares);
        setUsers(nextUsers);
        setSharedCollections(nextShared);
      })
      .catch((caught) => {
        console.error("failed to load sharing data", caught);
        if (!cancelled) toast.error(t("sharing_error"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, signedIn, baseUrl, token, activeCollection, t]);

  const handleShare = async (userId: string) => {
    if (!baseUrl || !token || !activeCollection) return;
    setBusy(true);
    try {
      const share = await shareCollection(baseUrl, token, activeCollection.id, userId);
      setShares((current) =>
        [...current.filter((item) => item.userId !== share.userId), share].sort((left, right) =>
          left.username.localeCompare(right.username),
        ),
      );
    } catch (caught) {
      console.error("failed to share collection", caught);
      toast.error(t("sharing_error"));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (userId: string) => {
    if (!baseUrl || !token || !activeCollection) return;
    setBusy(true);
    try {
      await revokeCollectionShare(baseUrl, token, activeCollection.id, userId);
      setShares((current) => current.filter((item) => item.userId !== userId));
    } catch (caught) {
      console.error("failed to revoke share", caught);
      toast.error(t("sharing_error"));
    } finally {
      setBusy(false);
    }
  };

  const handleOpenShared = async (collectionId: string) => {
    if (!baseUrl || !token) return;
    setBusy(true);
    try {
      setViewing(await getSharedCollection(baseUrl, token, collectionId));
      setComparison(null);
    } catch (caught) {
      console.error("failed to load shared collection", caught);
      toast.error(t("sharing_error"));
    } finally {
      setBusy(false);
    }
  };

  const handleCompare = async (otherId: string) => {
    if (!baseUrl || !token || !activeCollection) return;
    setBusy(true);
    try {
      setComparison(await compareCollections(baseUrl, token, activeCollection.id, otherId));
      setViewing(null);
    } catch (caught) {
      console.error("failed to compare collections", caught);
      toast.error(t("sharing_error"));
    } finally {
      setBusy(false);
    }
  };

  const availableUsers = users.filter(
    (member) => !shares.some((share) => share.userId === member.id),
  );
  const otherOwnCollections = collections.filter(
    (collection) => collection.id !== activeCollection?.id,
  );
  const shinyLabel = t("shiny");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogTitle>{t("sharing_title")}</DialogTitle>

        {!signedIn ? (
          <p className="text-xs text-muted-foreground">{t("sharing_login_hint")}</p>
        ) : viewing ? (
          <div className="space-y-3">
            <Button
              variant="ghost"
              size="sm"
              className="max-sm:h-10"
              onClick={() => setViewing(null)}
            >
              {t("sharing_back")}
            </Button>
            <div>
              <p className="text-sm font-medium">{viewing.name}</p>
              <p className="text-xs text-muted-foreground">
                {t("sharing_owner", { owner: viewing.owner.displayUsername })}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("sharing_contents_summary", {
                  pokemon: viewing.pokemon.length,
                  cards: viewing.cards.length,
                })}
              </p>
            </div>
            {viewing.pokemon.length > 0 && (
              <div>
                <h4 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {t("sharing_pokemon")}
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {viewing.pokemon.map((entry) => (
                    <span
                      key={`${entry.dexId}:${entry.form}:${entry.shiny ? 1 : 0}`}
                      className="rounded bg-muted px-1.5 py-0.5 text-xs"
                    >
                      {pokemonLabel(entry, shinyLabel)}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {viewing.cards.length > 0 && (
              <div>
                <h4 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {t("sharing_cards")}
                </h4>
                <div className="space-y-1">
                  {viewing.cards.map((card) => (
                    <p
                      key={`${card.cardId}:${card.variant}:${card.language}:${card.condition}`}
                      className="text-xs"
                    >
                      {card.cardId}
                      {card.variant ? ` Â· ${card.variant}` : ""} Ã—{card.quantity}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : comparison ? (
          <div className="space-y-3">
            <Button
              variant="ghost"
              size="sm"
              className="max-sm:h-10"
              onClick={() => setComparison(null)}
            >
              {t("sharing_back")}
            </Button>
            <div>
              <p className="text-sm font-medium">
                {t("sharing_compare_title", {
                  mine: comparison.mine.name,
                  other: comparison.other.name,
                })}
              </p>
              {comparison.other.shared && (
                <p className="text-xs text-muted-foreground">
                  {t("sharing_owner", { owner: comparison.other.owner.displayUsername })}
                </p>
              )}
            </div>

            <div>
              <h4 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t("sharing_pokemon")}
              </h4>
              <p className="text-xs">
                {t("sharing_compare_missing", { total: comparison.pokemon.missing.length })}
              </p>
              {comparison.pokemon.missing.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {comparison.pokemon.missing
                    .map((entry) => pokemonLabel(entry, shinyLabel))
                    .join(", ")}
                </p>
              )}
              <p className="mt-1 text-xs">
                {t("sharing_compare_extra", { total: comparison.pokemon.extra.length })}
              </p>
              {comparison.pokemon.extra.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {comparison.pokemon.extra
                    .map((entry) => pokemonLabel(entry, shinyLabel))
                    .join(", ")}
                </p>
              )}
              <p className="mt-1 text-xs">
                {t("sharing_compare_common", { total: comparison.pokemon.common.length })}
              </p>
            </div>

            <div>
              <h4 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t("sharing_cards")}
              </h4>
              <p className="text-xs">
                {t("sharing_compare_missing", { total: comparison.cards.missing.length })}
              </p>
              {comparison.cards.missing.map((card) => (
                <p key={`missing:${card.cardId}:${card.variant}`} className="mt-1 text-xs">
                  {card.cardId}
                  {card.variant ? ` Â· ${card.variant}` : ""} Ã—{card.other}
                  {card.otherDuplicate && (
                    <span className="ml-1 rounded bg-muted px-1 py-0.5 text-[10px]">
                      {t("sharing_duplicate")}
                    </span>
                  )}
                </p>
              ))}
              <p className="mt-1 text-xs">
                {t("sharing_compare_extra", { total: comparison.cards.extra.length })}
              </p>
              {comparison.cards.extra.map((card) => (
                <p key={`extra:${card.cardId}:${card.variant}`} className="mt-1 text-xs">
                  {card.cardId}
                  {card.variant ? ` Â· ${card.variant}` : ""} Ã—{card.mine}
                  {card.mineDuplicate && (
                    <span className="ml-1 rounded bg-muted px-1 py-0.5 text-[10px]">
                      {t("sharing_duplicate")}
                    </span>
                  )}
                </p>
              ))}
              <p className="mt-1 text-xs">
                {t("sharing_compare_common", { total: comparison.cards.common.length })}
              </p>
              {comparison.cards.common.map((card) => (
                <p key={`common:${card.cardId}:${card.variant}`} className="mt-1 text-xs">
                  {card.cardId}
                  {card.variant ? ` Â· ${card.variant}` : ""} Â·{" "}
                  {t("sharing_compare_card_quantities", { mine: card.mine, other: card.other })}
                  {card.mineDuplicate && (
                    <span className="ml-1 rounded bg-muted px-1 py-0.5 text-[10px]">
                      {t("sharing_duplicate")}
                    </span>
                  )}
                  {card.otherDuplicate && (
                    <span className="ml-1 rounded bg-muted px-1 py-0.5 text-[10px]">
                      {t("sharing_duplicate")}
                    </span>
                  )}
                </p>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {loading && <p className="text-xs text-muted-foreground">{t("loading")}</p>}

            <section>
              <h4 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {activeCollection
                  ? t("sharing_active_collection", { name: activeCollection.name })
                  : t("sharing_no_active")}
              </h4>
              {activeCollection && (
                <>
                  {shares.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{t("sharing_no_shares")}</p>
                  ) : (
                    <div className="space-y-1.5">
                      {shares.map((share) => (
                        <div
                          key={share.userId}
                          className="flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs"
                        >
                          <span className="min-w-0 flex-1 truncate">{share.displayUsername}</span>
                          <Button
                            variant="outline"
                            size="sm"
                            className="max-sm:h-10"
                            disabled={busy}
                            onClick={() => void handleRevoke(share.userId)}
                          >
                            {t("sharing_revoke")}
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                  {availableUsers.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {availableUsers.map((member) => (
                        <div
                          key={member.id}
                          className="flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs"
                        >
                          <span className="min-w-0 flex-1 truncate">{member.displayUsername}</span>
                          <Button
                            size="sm"
                            className="max-sm:h-10"
                            disabled={busy}
                            onClick={() => void handleShare(member.id)}
                          >
                            {t("sharing_share")}
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>

            <section className="border-t pt-3">
              <h4 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t("sharing_with_me")}
              </h4>
              {sharedCollections.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("sharing_empty")}</p>
              ) : (
                <div className="space-y-1.5">
                  {sharedCollections.map((collection) => (
                    <div
                      key={collection.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{collection.name}</p>
                        <p className="truncate text-muted-foreground">
                          {t("sharing_owner", { owner: collection.owner.displayUsername })}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="max-sm:h-10"
                          disabled={busy}
                          onClick={() => void handleOpenShared(collection.id)}
                        >
                          {t("sharing_open")}
                        </Button>
                        {activeCollection && (
                          <Button
                            size="sm"
                            className="max-sm:h-10"
                            disabled={busy}
                            onClick={() => void handleCompare(collection.id)}
                          >
                            {t("sharing_compare")}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {activeCollection && otherOwnCollections.length > 0 && (
              <section className="border-t pt-3">
                <h4 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {t("sharing_other_own")}
                </h4>
                <div className="space-y-1.5">
                  {otherOwnCollections.map((collection) => (
                    <div
                      key={collection.id}
                      className="flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-xs"
                    >
                      <span className="min-w-0 flex-1 truncate">{collection.name}</span>
                      <Button
                        size="sm"
                        className="max-sm:h-10"
                        disabled={busy}
                        onClick={() => void handleCompare(collection.id)}
                      >
                        {t("sharing_compare")}
                      </Button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <Button
            variant="outline"
            size="sm"
            className="max-sm:h-10"
            onClick={() => onOpenChange(false)}
          >
            {t("close")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
