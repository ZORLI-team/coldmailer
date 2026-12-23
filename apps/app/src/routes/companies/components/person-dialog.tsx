/**
 * Editing a person at a company (CR-163): their name, job title, address and
 * time zone. Only what changed is sent. A name, address or time zone can be
 * corrected but not emptied; a title can be removed.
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
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { TimeZoneField } from "../../../components/time-zone/time-zone-field.tsx";
import { t } from "../../../messages/index.ts";
import { usePersonSave, type Person } from "../queries.ts";
import { cow, type CompaniesWord } from "./messages.ts";

type FieldName = "name" | "title" | "email" | "timeZone";
type Values = Record<FieldName, string>;

/** What is typed; the time zone is picked (CR-174). */
const FIELDS: readonly { name: FieldName; label: CompaniesWord; hint?: CompaniesWord }[] = [
  { name: "name", label: "companies.people.nameField" },
  { name: "title", label: "companies.people.titleField" },
  { name: "email", label: "companies.people.email", hint: "companies.people.emailHint" },
];

const valuesOf = (person: Person): Values => ({
  name: person.name ?? "",
  title: person.title ?? "",
  email: person.email ?? "",
  timeZone: person.timeZone ?? "",
});

/** What changed, a removed title as null. */
function changesOf(before: Values, after: Values) {
  const names = [...FIELDS.map(({ name }) => name), "timeZone" as const];
  const changed = names
    .map((name) => [name, after[name].trim()] as const)
    .filter(([name, value]) => value !== before[name]);
  return Object.fromEntries(
    changed.map(([name, value]) => [name, name === "title" && value === "" ? null : value]),
  );
}

export function PersonDialog({
  person,
  address,
  onClose,
}: {
  person: Person;
  /** An address someone chose for them, filled in but not saved yet (CR-172). */
  address?: string | undefined;
  onClose: () => void;
}) {
  const before = valuesOf(person);
  const [values, setValues] = useState({ ...before, email: address ?? before.email });
  const save = usePersonSave();
  const changes = changesOf(before, values);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    save.mutate(
      { path: { id: person.id }, body: changes },
      {
        onSuccess: ({ contact }) => {
          const name = contact.name ?? contact.email ?? cow("companies.people.noName");
          toast(cow("companies.people.saved", { name }));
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
            <DialogTitle>{cow("companies.people.editTitle")}</DialogTitle>
            <DialogDescription>{cow("companies.people.editText")}</DialogDescription>
            {FIELDS.map(({ name, label, hint }) => (
              <Field
                key={name}
                label={cow(label)}
                {...(hint === undefined ? {} : { hint: cow(hint) })}
              >
                <Input
                  type={name === "email" ? "email" : "text"}
                  required={name !== "title" && before[name] !== ""}
                  spellCheck={false}
                  value={values[name]}
                  onChange={(event) => {
                    setValues({ ...values, [name]: event.target.value });
                  }}
                />
              </Field>
            ))}
            <TimeZoneField
              label={cow("companies.people.timeZone")}
              hint={cow("companies.people.timeZoneHint")}
              value={values.timeZone}
              onChange={(timeZone) => {
                setValues({ ...values, timeZone });
              }}
              {...(before.timeZone === "" ? { noneLabel: cow("companies.people.noTimeZone") } : {})}
            />
            <ApiProblem area="companies" error={save.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={save.isPending}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="primary"
              busy={save.isPending}
              disabled={save.isPending || Object.keys(changes).length === 0}
            >
              {cow("companies.people.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
