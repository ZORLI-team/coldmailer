/**
 * Saved views (F-028): a member's named mixes of view, mailbox, filter and
 * search. Choosing one opens it; the current mix can be saved under a name
 * (replacing one of the same name), and a saved view that is open can be
 * removed.
 */
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  toast,
} from "@ce/ui";
import { useState } from "react";
import { t } from "../../../messages/index.ts";
import {
  savedFilters,
  useSavedViewChanges,
  useSavedViews,
  type SavedView,
  type ViewFilters,
} from "../queries.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { TextDialog } from "./text-dialog.tsx";

/** The API's limit on a saved view's name (`PUT /v1/saved-views/{name}`). */
const VIEW_NAME_CHARACTERS = 80;

function sameFilters(a: ViewFilters, b: SavedView["filters"]): boolean {
  return (
    a.view === b.view && a.mailboxId === b.mailboxId && a.filter === b.filter && a.query === b.query
  );
}

export interface SavedViewsProps {
  current: ViewFilters;
  onOpen: (filters: ViewFilters) => void;
}

export function SavedViews({ current, onOpen }: SavedViewsProps) {
  const views = useSavedViews();
  const changes = useSavedViewChanges();
  const [naming, setNaming] = useState(false);
  const items = views.data?.items ?? [];
  const open = items.find((view) => sameFilters(current, view.filters));
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm">
            {open === undefined
              ? t("inbox.views.menu")
              : t("inbox.views.menuOpen", { name: open.name })}
            <Icon name="openMenu" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>{t("inbox.views.heading")}</DropdownMenuLabel>
          {items.length === 0 ? (
            <DropdownMenuItem disabled>{t("inbox.views.none")}</DropdownMenuItem>
          ) : (
            items.map((view) => (
              <DropdownMenuItem
                key={view.name}
                onSelect={() => {
                  onOpen(savedFilters(view.filters));
                }}
              >
                {view.name}
              </DropdownMenuItem>
            ))
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              setNaming(true);
            }}
          >
            {t("inbox.views.save")}
          </DropdownMenuItem>
          {open === undefined ? null : (
            <DropdownMenuItem
              danger
              onSelect={() => {
                changes.remove.mutate(
                  { path: { name: open.name } },
                  { onSuccess: () => toast(t("inbox.views.removed", { name: open.name })) },
                );
              }}
            >
              {t("inbox.views.remove", { name: open.name })}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ApiProblem area="inbox" error={changes.save.error ?? changes.remove.error} />
      <TextDialog
        open={naming}
        onOpenChange={setNaming}
        title={t("inbox.views.saveTitle")}
        text={t("inbox.views.saveText")}
        label={t("inbox.views.name")}
        submitLabel={t("inbox.views.saveAction")}
        maxLength={VIEW_NAME_CHARACTERS}
        busy={changes.save.isPending}
        onSubmit={(name) => {
          changes.save.mutate(
            { path: { name }, body: { filters: current } },
            {
              onSuccess: () => {
                setNaming(false);
                toast(t("inbox.views.saved", { name }));
              },
            },
          );
        }}
      />
    </>
  );
}
