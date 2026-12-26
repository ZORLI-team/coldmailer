/**
 * Settings: Data and privacy (F-052, CR-139), for people who hold
 * `data.export`: export every table of the workspace to a zip and download
 * it, and delete a person everywhere for a deletion request (asked twice:
 * the sheet, then a confirmation). Both need a recent sign-in.
 */
import { BRAND } from "@ce/brand";
import { EXPORT_RETENTION_DAYS } from "@ce/core/constants";
import {
  Button,
  CheckboxField,
  Field,
  Input,
  Sheet,
  SheetClose,
  SheetContent,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { DATA_EXPORT } from "@ce/core/permissions";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { ApiProblem, type ProblemError } from "../../../../components/problem/api-problem.tsx";
import { useHolds } from "../../../../lib/access.ts";
import { formatCount, formatDate } from "../../../../lib/format.ts";
import { t } from "../../../../messages/index.ts";
import { SettingsRow } from "../../components/settings-row.tsx";
import {
  useAskForExport,
  useExports,
  useForgetPerson,
  useSaveExport,
  type DataExport,
} from "../queries.ts";
import { drw } from "./messages.ts";

const BYTES_PER_MEGABYTE = 1024 * 1024;

function exportText(latest: DataExport | undefined): string {
  if (latest === undefined) return drw("rights.export.none");
  if (latest.status === "pending") return drw("rights.export.pending");
  const date = formatDate(latest.completedAt ?? latest.requestedAt);
  if (latest.status === "failed") return drw("rights.export.failed", { date });
  if (latest.file === "gone") return drw("rights.export.gone", { days: EXPORT_RETENTION_DAYS });
  if (latest.file === "not_yours") return drw("rights.export.notYours", { date });
  return drw("rights.export.ready", {
    date,
    rows: formatCount(latest.rows ?? 0),
    size: formatCount(Math.max(1, Math.round((latest.bytes ?? 0) / BYTES_PER_MEGABYTE))),
  });
}

function ExportRow() {
  const exports = useExports();
  const ask = useAskForExport();
  const save = useSaveExport();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<ProblemError | null>(null);
  const latest = exports.data?.items[0];
  // A newer one that is still running, or failed, does not hide the last one that is ready (CR-226).
  const ready = exports.data?.items.find((item) => item.file === "ready");
  const text = exports.isError
    ? drw("rights.export.unavailable")
    : exports.data === undefined
      ? t("app.loading")
      : exportText(latest);
  const download = async (item: DataExport) => {
    setSaving(true);
    setSaveError(null);
    try {
      await save(item, `${BRAND.slug}-export-${item.id}.zip`);
    } catch (error) {
      setSaveError(error as ProblemError);
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsRow
      title={drw("rights.export.title")}
      text={text}
      action={
        <>
          {ready !== undefined ? (
            <Button busy={saving} onClick={() => void download(ready)}>
              {ready === latest
                ? drw("rights.export.download")
                : drw("rights.export.downloadOf", {
                    date: formatDate(ready.completedAt ?? ready.requestedAt),
                  })}
            </Button>
          ) : null}
          <Button
            busy={ask.isPending}
            disabled={exports.data === undefined || latest?.status === "pending"}
            onClick={() => {
              ask.mutate(
                {},
                {
                  onSuccess: () => {
                    toast(drw("rights.export.asked"));
                  },
                },
              );
            }}
          >
            {drw("rights.export.action")}
          </Button>
          <ApiProblem area="dataRights" error={ask.error ?? saveError} />
        </>
      }
    />
  );
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const forget = useForgetPerson();
  const [email, setEmail] = useState("");
  const [pages, setPages] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    setConfirming(true);
  };
  const onConfirm = () => {
    forget.mutate(
      { body: { email: email.trim(), researchPages: pages } },
      {
        onSuccess: (deleted) => {
          toast(
            drw("rights.delete.done", {
              contacts: deleted.contacts,
              messages: deleted.messages,
              drafts: deleted.drafts,
              suppressed: deleted.suppressed,
            }),
          );
          onClose();
        },
        onSettled: () => {
          setConfirming(false);
        },
      },
    );
  };
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={drw("rights.delete.sheetTitle")}
        description={drw("rights.delete.sheetText")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button type="submit" form="delete-person-form" variant="caution">
              {drw("rights.delete.submit")}
            </Button>
          </>
        }
      >
        <form id="delete-person-form" className="ce-app-form" onSubmit={onSubmit}>
          <Field label={drw("rights.delete.email")} hint={drw("rights.delete.emailHint")}>
            <Input
              type="email"
              required
              spellCheck={false}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
            />
          </Field>
          <CheckboxField
            label={drw("rights.delete.pages")}
            checked={pages}
            onCheckedChange={(checked) => {
              setPages(checked === true);
            }}
          />
          <ApiProblem area="dataRights" error={forget.error} />
        </form>
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={drw("rights.delete.confirmTitle", { email: email.trim() })}
          text={drw("rights.delete.confirmText")}
          confirmLabel={drw("rights.delete.confirm")}
          caution
          busy={forget.isPending}
          onConfirm={onConfirm}
        />
      </SheetContent>
    </Sheet>
  );
}

export function DataRightsSettings() {
  const holds = useHolds(DATA_EXPORT);
  const [deleting, setDeleting] = useState(false);
  if (holds !== true) return null;
  return (
    <section className="ce-app-settings" aria-label={drw("rights.heading")}>
      <h2 className="ui-title">{drw("rights.heading")}</h2>
      <ul className="ce-app-settings__list">
        <ExportRow />
        <SettingsRow
          title={drw("rights.delete.title")}
          text={drw("rights.delete.text")}
          action={
            <Button
              variant="caution"
              onClick={() => {
                setDeleting(true);
              }}
            >
              {drw("rights.delete.action")}
            </Button>
          }
        />
      </ul>
      {deleting ? (
        <DeleteSheet
          onClose={() => {
            setDeleting(false);
          }}
        />
      ) : null}
    </section>
  );
}
