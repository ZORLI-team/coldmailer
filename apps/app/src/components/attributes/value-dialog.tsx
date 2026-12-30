/**
 * Setting one attribute's value (CR-127): the dialog says what it means to
 * the AI and offers the control its type takes: text, a link (CR-255), a number, yes or no,
 * or one of its choices. The API checks the value against the type too.
 */
import { ATTRIBUTE_VALUE_MAX_CHARACTERS } from "@ce/core/constants";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../messages/index.ts";
import { ApiProblem } from "../problem/api-problem.tsx";
import { atw } from "./messages.ts";
import type { AttributeTarget, AttributeValue, ValueChanges } from "./queries.ts";

const YES = "yes";
const NO = "no";

/** How a value reads: yes and no in words, the rest as written. */
export function shownValue(item: Pick<AttributeValue, "value">): string {
  if (item.value === null) return atw("attributes.notSet");
  if (typeof item.value === "boolean") return atw(item.value ? "attributes.yes" : "attributes.no");
  return String(item.value);
}

function draftOf(item: AttributeValue): string {
  if (item.value === null) return "";
  if (typeof item.value === "boolean") return item.value ? YES : NO;
  return String(item.value);
}

/** The draft as the API takes it, or null while it is not one yet. */
function valueOf(item: AttributeValue, draft: string): string | number | boolean | null {
  const text = draft.trim();
  if (text === "") return null;
  if (item.valueType === "number") {
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
  }
  if (item.valueType === "yes_no") return text === YES;
  return text;
}

function Control(props: { item: AttributeValue; draft: string; onChange: (v: string) => void }) {
  const { item, draft, onChange } = props;
  const label = atw("attributes.value");
  if (item.valueType === "choice" || item.valueType === "yes_no") {
    const options =
      item.valueType === "choice"
        ? (item.choices ?? []).map((each) => [each, each] as const)
        : ([
            [YES, atw("attributes.yes")],
            [NO, atw("attributes.no")],
          ] as const);
    return (
      <Field label={label}>
        {(wiring) => (
          <Select value={draft} onValueChange={onChange}>
            <SelectTrigger {...wiring}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map(([value, text]) => (
                <SelectItem key={value} value={value}>
                  {text}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
    );
  }
  if (item.valueType === "number")
    return (
      <Field label={label} hint={atw("attributes.valueNumberHint")}>
        <Input
          type="number"
          inputMode="decimal"
          value={draft}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      </Field>
    );
  if (item.valueType === "link")
    return (
      <Field label={label} hint={atw("attributes.valueLinkHint")}>
        <Input
          type="url"
          inputMode="url"
          value={draft}
          maxLength={ATTRIBUTE_VALUE_MAX_CHARACTERS}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      </Field>
    );
  return (
    <Field label={label}>
      <Textarea
        value={draft}
        rows={3}
        maxLength={ATTRIBUTE_VALUE_MAX_CHARACTERS}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

export interface ValueDialogProps {
  target: AttributeTarget;
  entityId: string;
  item: AttributeValue;
  changes: ValueChanges;
  onClose: () => void;
}

export function ValueDialog({ target, entityId, item, changes, onClose }: ValueDialogProps) {
  const [draft, setDraft] = useState(draftOf(item));
  const value = valueOf(item, draft);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (value === null) return;
    changes.set.mutate(
      { path: { target, entityId, attributeId: item.attributeId }, body: { value } },
      {
        onSuccess: () => {
          toast(atw("attributes.saved", { title: item.title }));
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
        <form onSubmit={submit} aria-label={item.title}>
          <DialogBody>
            <DialogTitle>{item.title}</DialogTitle>
            <DialogDescription>
              {atw("attributes.dialogText", { description: item.description })}
            </DialogDescription>
            <Control item={item} draft={draft} onChange={setDraft} />
            <ApiProblem area="account" error={changes.set.error} />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" disabled={changes.set.isPending}>
                {t("app.cancel")}
              </Button>
            </DialogClose>
            <Button
              busy={changes.set.isPending}
              type="submit"
              variant="primary"
              disabled={changes.set.isPending || value === null}
            >
              {atw("attributes.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
