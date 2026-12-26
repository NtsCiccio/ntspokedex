import { Check, ChevronDown, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { Collection } from "@/lib/collectionModel";

interface Props {
  collections: Collection[];
  activeCollectionId: string | null;
  onSelect: (collectionId: string) => void;
  onCreate: (name: string) => void | Promise<void>;
  onRename: (collectionId: string, name: string) => void | Promise<void>;
  onDelete: (collectionId: string) => void | Promise<void>;
  onShare: () => void;
}

type DialogState = { mode: "create" } | { mode: "rename"; id: string } | null;

export function CollectionSwitcher({
  collections,
  activeCollectionId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onShare,
}: Props) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [name, setName] = useState("");
  const active = collections.find((collection) => collection.id === activeCollectionId) ?? null;

  const openDialog = (next: Exclude<DialogState, null>) => {
    setName(next.mode === "rename" ? (active?.name ?? "") : "");
    setDialog(next);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length === 0 || !dialog) return;
    if (dialog.mode === "create") {
      void onCreate(trimmed);
    } else {
      void onRename(dialog.id, trimmed);
    }
    setDialog(null);
  };

  const confirmDelete = () => {
    if (!active) return;
    if (window.confirm(t("collection_delete_confirm", { name: active.name }))) {
      void onDelete(active.id);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              aria-label={t("collection_switch")}
              className="mb-3 h-auto w-full justify-between gap-2 px-2 py-2 text-sidebar-foreground hover:bg-black/20 hover:text-sidebar-foreground focus-visible:border-sidebar-foreground/60 focus-visible:ring-sidebar-foreground/30 max-sm:h-10 dark:hover:bg-black/20"
            />
          }
        >
          <span className="min-w-0 truncate text-[13px] font-semibold">
            {active?.name ?? t("collection")}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("collection")}</DropdownMenuLabel>
            {collections.map((collection) => (
              <DropdownMenuItem key={collection.id} onClick={() => onSelect(collection.id)}>
                <Check
                  className={collection.id === activeCollectionId ? "opacity-100" : "opacity-0"}
                />
                <span className="truncate">{collection.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => openDialog({ mode: "create" })}>
            <Plus />
            {t("collection_new")}
          </DropdownMenuItem>
          {active && (
            <DropdownMenuItem onClick={() => openDialog({ mode: "rename", id: active.id })}>
              <Pencil />
              {t("collection_rename")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={onShare}>
            <Share2 />
            {t("sharing_title")}
          </DropdownMenuItem>
          {active && (
            <DropdownMenuItem variant="destructive" onClick={confirmDelete}>
              <Trash2 />
              {t("collection_delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {dialog?.mode === "create" ? t("collection_new") : t("collection_rename")}
          </DialogTitle>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Input
              aria-label={t("collection_name_label")}
              placeholder={t("collection_name_placeholder")}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="max-sm:h-10"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="max-sm:h-10"
                onClick={() => setDialog(null)}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" className="max-sm:h-10" disabled={name.trim().length === 0}>
                {t("collection_save")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
