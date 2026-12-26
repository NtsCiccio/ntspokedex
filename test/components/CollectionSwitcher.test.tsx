import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CollectionSwitcher } from "@/components/layout/CollectionSwitcher";
import i18n from "@/i18n";

afterEach(cleanup);

it("opens the collection menu and reaches sharing", async () => {
  const onShare = vi.fn();
  render(
    <CollectionSwitcher
      collections={[{ id: "c1", name: "Main", order: 0 }]}
      activeCollectionId="c1"
      onSelect={vi.fn()}
      onCreate={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onShare={onShare}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: i18n.t("collection_switch") }));
  fireEvent.click(await screen.findByRole("menuitem", { name: i18n.t("sharing_title") }));
  expect(onShare).toHaveBeenCalledOnce();
});
