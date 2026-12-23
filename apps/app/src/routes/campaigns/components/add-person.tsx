/**
 * Adding one person by hand (CR-174): an import of one row, so the same
 * rules find their company by its domain and refuse a duplicate, an opted
 * out address or a do-not-contact company, with the reason in words.
 */
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Field,
  Input,
  Notice,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { t } from "../../../messages/index.ts";
import { cow } from "../../companies/components/messages.ts";
import { skipReason } from "../../companies/components/skipped-rows.tsx";
import { useImportSteps, type ImportSkip } from "../../companies/queries.ts";
import { lw } from "./messages.ts";

const EMPTY = { name: "", email: "", title: "", time_zone: "", domain: "" };
type FieldName = keyof typeof EMPTY;

const FIELDS: readonly { name: FieldName; label: string; hint?: string; required?: boolean }[] = [
  { name: "name", label: cow("companies.people.nameField"), required: true },
  { name: "email", label: cow("companies.people.email"), required: true },
  { name: "title", label: cow("companies.people.titleField") },
  {
    name: "time_zone",
    label: cow("companies.people.timeZone"),
    hint: cow("companies.people.timeZoneHint"),
  },
  { name: "domain", label: lw("campaigns.add.website"), hint: lw("campaigns.add.websiteHint") },
];

const quoted = (value: string) => `"${value.trim().replaceAll('"', '""')}"`;

/** One row with the headers an import reads by itself; empty fields are left out. */
function csvOf(values: Readonly<Record<FieldName, string>>): string {
  const filled = FIELDS.map(({ name }) => name).filter((name) => values[name].trim() !== "");
  return `${filled.join(",")}\n${filled.map((name) => quoted(values[name])).join(",")}`;
}

export function AddPersonDialog({ onClose }: { onClose: () => void }) {
  const [values, setValues] = useState(EMPTY);
  const [refused, setRefused] = useState<ImportSkip | null>(null);
  const { run } = useImportSteps();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    setRefused(null);
    run.mutate(
      { body: { source: "csv", csv: csvOf(values) } },
      {
        onSuccess: ({ contactsAdded, skipped }) => {
          const [first] = skipped;
          if (contactsAdded === 0 && first !== undefined) {
            setRefused(first);
            return;
          }
          toast(lw("campaigns.add.done", { name: values.name.trim() }));
          onClose();
        },
      },
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <form onSubmit={submit}>
          <DialogBody>
            <DialogTitle>{lw("campaigns.add.person")}</DialogTitle>
            <DialogDescription>{lw("campaigns.add.dialogText")}</DialogDescription>
            {FIELDS.map(({ name, label, hint, required = false }) => (
              <Field key={name} label={label} {...(hint === undefined ? {} : { hint })}>
                <Input
                  type={name === "email" ? "email" : "text"}
                  required={required}
                  autoComplete="off"
                  spellCheck={false}
                  value={values[name]}
                  onChange={(event) => {
                    setValues({ ...values, [name]: event.target.value });
                  }}
                />
              </Field>
            ))}
            {refused === null ? null : (
              <Notice tone="caution" role="alert" title={lw("campaigns.add.refused")}>
                {skipReason(refused)}
              </Notice>
            )}
            <ApiProblem area="companies" error={run.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={run.isPending}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" busy={run.isPending} disabled={run.isPending}>
              {lw("campaigns.add.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
