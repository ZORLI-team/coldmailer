/**
 * Archive or restore an offer, persona, sequence or company (CR-123,
 * FLOW-9). Archiving is asked first in the confirm dialog: the item leaves
 * its list (Show archived brings it back into view) but stays whole, and
 * one still in use is refused with the reason, said in a toast. Restoring needs no question.
 */
import {
  useArchiveCompany,
  useArchiveOffer,
  useArchivePersona,
  useArchiveSequence,
  useRestoreCompany,
  useRestoreOffer,
  useRestorePersona,
  useRestoreSequence,
  useApiClient,
  type ApiError,
} from "@ce/client";
import { Button, EmptyState, toast } from "@ce/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { t, type MessageKey } from "../messages/index.ts";
import { bulkAction, BulkBar } from "./bulk/bulk-bar.tsx";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { problemText } from "./problem/api-problem.tsx";
import type { ProblemArea } from "./problem/problems.ts";
import { CAMPAIGNS_LAUNCH, OFFERS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../lib/access.ts";
import type { Selection } from "../lib/selection.ts";

export type ArchiveKind = "offer" | "persona" | "sequence" | "company";

const HOOKS = {
  offer: { archive: useArchiveOffer, restore: useRestoreOffer, keys: ["listOffers", "getOffer"] },
  persona: {
    archive: useArchivePersona,
    restore: useRestorePersona,
    keys: ["listPersonas", "getPersona"],
  },
  sequence: {
    archive: useArchiveSequence,
    restore: useRestoreSequence,
    keys: ["listSequences", "getSequence"],
  },
  company: {
    archive: useArchiveCompany,
    restore: useRestoreCompany,
    keys: ["listCompanies", "countPlaces", "getCompany"],
  },
} as const;

const DIALOG_TEXT: Readonly<Record<ArchiveKind, MessageKey>> = {
  offer: "archive.dialog.text.offer",
  persona: "archive.dialog.text.persona",
  sequence: "archive.dialog.text.sequence",
  company: "archive.dialog.text.company",
};

const IN_USE: Readonly<Record<string, MessageKey>> = {
  campaign: "archive.inUse.campaign",
  enrollments: "archive.inUse.enrollments",
};

const AREA: Readonly<Record<ArchiveKind, ProblemArea>> = {
  offer: "offers",
  persona: "personas",
  sequence: "sequences",
  company: "companies",
};

/** Who may archive and restore each; nobody else sees the button. */
const NEEDS: Readonly<Record<ArchiveKind, string>> = {
  offer: OFFERS_UPDATE,
  persona: OFFERS_UPDATE,
  sequence: CAMPAIGNS_LAUNCH,
  company: CAMPAIGNS_LAUNCH,
};

function whyNot(error: ApiError, kind: ArchiveKind): string {
  if (error.code !== "archive.in_use") return problemText(error, AREA[kind]);
  const reason = String(error.details["reason"] ?? "");
  return t(IN_USE[reason] ?? "archive.inUse.campaign");
}

export function ArchiveControl({
  kind,
  id,
  name,
  archivedAt,
}: {
  kind: ArchiveKind;
  id: string;
  name: string;
  archivedAt: number | undefined;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const hooks = HOOKS[kind];
  const refresh = () =>
    Promise.all(hooks.keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  const archive = hooks.archive({ onSuccess: refresh });
  const restore = hooks.restore({ onSuccess: refresh });
  const busy = archive.isPending || restore.isPending;
  if (useHolds(NEEDS[kind]) === false) return null;

  if (archivedAt !== undefined)
    return (
      <Button
        busy={busy}
        onClick={() => {
          restore.mutate(
            { path: { id } },
            {
              onSuccess: () => toast(t("archive.restored", { name })),
              onError: (error) => {
                toast(t("archive.notRestored"), { description: whyNot(error, kind) });
              },
            },
          );
        }}
      >
        {t("archive.restore")}
      </Button>
    );
  return (
    <>
      <Button
        busy={busy}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t("archive.action")}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("archive.dialog.title", { name })}
        text={t(DIALOG_TEXT[kind])}
        confirmLabel={t("archive.action")}
        caution
        busy={busy}
        onConfirm={() => {
          archive.mutate(
            { path: { id } },
            {
              onSuccess: () => {
                setOpen(false);
                toast(t("archive.archived", { name }));
              },
              onError: (error) => {
                setOpen(false);
                toast(t("archive.problemTitle"), { description: whyNot(error, kind) });
              },
            },
          );
        }}
      />
    </>
  );
}

const BULK = {
  offer: { archive: "archiveOffer", restore: "restoreOffer" },
  persona: { archive: "archivePersona", restore: "restorePersona" },
  sequence: { archive: "archiveSequence", restore: "restoreSequence" },
  company: { archive: "archiveCompany", restore: "restoreCompany" },
} as const;

/** Archiving or restoring many of one kind (CR-237): each as its own Archive does it. */
export function useArchiveMany(kind: ArchiveKind, archived: boolean) {
  const client = useApiClient();
  const { archive, restore } = BULK[kind];
  const why = (error: ApiError) => whyNot(error, kind);
  return {
    may: useHolds(NEEDS[kind]) !== false,
    refresh: HOOKS[kind].keys,
    action: archived
      ? bulkAction<{ id: string }>({
          label: t("archive.restore"),
          run: ({ id }) => client.call(restore, { path: { id } }),
          done: (count) => t("archive.bulk.restored", { count }),
          why,
        })
      : bulkAction<{ id: string }>({
          label: t("archive.action"),
          confirm: (count) => ({
            title: t("archive.bulk.title", { count }),
            text: t("archive.bulk.text"),
          }),
          run: ({ id }) => client.call(archive, { path: { id } }),
          done: (count) => t("archive.bulk.archived", { count }),
          why,
        }),
  };
}

/** The bar of a list whose ticked rows can only be archived or restored. */
export function ArchiveBar<Row extends { id: string; name: string }>({
  kind,
  archived,
  selection,
}: {
  kind: ArchiveKind;
  archived: boolean;
  selection: Selection<Row>;
}) {
  const { refresh, action } = useArchiveMany(kind, archived);
  return (
    <BulkBar
      selection={selection}
      nameOf={({ name }) => name}
      area={AREA[kind]}
      refresh={refresh}
      actions={[action]}
    />
  );
}

/** What a list says when nothing in it is archived. */
export function NothingArchived() {
  return <EmptyState title={t("archive.emptyTitle")} text={t("archive.emptyText")} />;
}

/** The list's Show archived switch: the archived items instead of the others. */
export function ShowArchived({
  archived,
  onChange,
}: {
  archived: boolean;
  onChange: (archived: boolean) => void;
}) {
  return (
    <Button
      className="ce-app-show-archived"
      aria-pressed={archived}
      onClick={() => {
        onChange(!archived);
      }}
    >
      {archived ? t("archive.showCurrent") : t("archive.showArchived")}
    </Button>
  );
}
