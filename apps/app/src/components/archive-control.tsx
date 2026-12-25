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
  type ApiError,
} from "@ce/client";
import { Button, toast } from "@ce/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { t, type MessageKey } from "../messages/index.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";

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

function problemText(error: ApiError): string {
  if (error.code !== "archive.in_use") return error.message;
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

  if (archivedAt !== undefined)
    return (
      <Button
        disabled={busy}
        onClick={() => {
          restore.mutate(
            { path: { id } },
            { onSuccess: () => toast(t("archive.restored", { name })) },
          );
        }}
      >
        {t("archive.restore")}
      </Button>
    );
  return (
    <>
      <Button
        disabled={busy}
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
                toast(t("archive.problemTitle"), { description: problemText(error) });
              },
            },
          );
        }}
      />
    </>
  );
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
