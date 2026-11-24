/**
 * A secret shown once (AC-F048-1, AC-F048-3): a new endpoint's signing
 * secret or a new API key, in a read-only field to copy, until the person
 * says they have saved it. It is never shown again.
 */
import { Button, Field, Input, Notice } from "@ce/ui";
import { dvw } from "./messages.ts";

export interface ShownOnceProps {
  title: string;
  label: string;
  value: string;
  onDone: () => void;
}

export function ShownOnce({ title, label, value, onDone }: ShownOnceProps) {
  return (
    <Notice title={title} role="status">
      <span>{dvw("developers.shownOnce")}</span>
      <Field label={label}>
        <Input
          readOnly
          value={value}
          spellCheck={false}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
      </Field>
      <div className="ce-app-form__actions">
        <Button variant="secondary" onClick={onDone}>
          {dvw("developers.saved")}
        </Button>
      </div>
    </Notice>
  );
}
